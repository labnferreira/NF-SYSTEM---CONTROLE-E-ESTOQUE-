-- =============================================================================
-- Migração: RPC atômica para movimentação de saldo de estoque na kv_store_6f68749b
-- Elimina race conditions de leitura/gravação concorrente usando SELECT ... FOR UPDATE
-- e garante permissões/RLS consistentes na tabela kv_store_6f68749b.
-- =============================================================================

ALTER TABLE IF EXISTS public.kv_store_6f68749b ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "kv_store_allow_all" ON public.kv_store_6f68749b;

CREATE POLICY "kv_store_allow_all" ON public.kv_store_6f68749b
  FOR ALL
  TO public
  USING (true)
  WITH CHECK (true);

GRANT ALL ON TABLE public.kv_store_6f68749b TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.movimentar_estoque_kv(
  p_key text,
  p_operacao text,
  p_quantidade numeric,
  p_produto_patch jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_atual jsonb;
  v_saldo_anterior numeric := 0;
  v_saldo_novo numeric := 0;
  v_op text := lower(trim(coalesce(p_operacao, '')));
  v_qtd numeric := coalesce(p_quantidade, 0);
  v_novo_valor jsonb;
BEGIN
  IF coalesce(trim(p_key), '') = '' THEN
    RAISE EXCEPTION 'Chave do produto obrigatória (p_key).';
  END IF;

  IF v_op NOT IN ('entrada', 'saida', 'ajuste') THEN
    RAISE EXCEPTION 'Operação inválida: %. Use entrada, saida ou ajuste.', v_op;
  END IF;

  IF v_qtd < 0 OR (v_op IN ('entrada', 'saida') AND v_qtd <= 0) THEN
    RAISE EXCEPTION 'Quantidade inválida para operação %: %.', v_op, v_qtd;
  END IF;

  -- Lock pessimista na linha do produto para impedir race condition entre requisições simultâneas
  SELECT value
    INTO v_atual
    FROM public.kv_store_6f68749b
   WHERE key = p_key
   FOR UPDATE;

  IF v_atual IS NULL THEN
    IF v_op = 'saida' THEN
      RAISE EXCEPTION 'Produto não encontrado no estoque para saída (%).', p_key;
    END IF;
    v_atual := coalesce(p_produto_patch, '{}'::jsonb);
    v_saldo_anterior := 0;
  ELSE
    v_saldo_anterior := coalesce((v_atual ->> 'qtdDisponivel')::numeric, 0);
  END IF;

  IF v_op = 'entrada' THEN
    v_saldo_novo := round((v_saldo_anterior + v_qtd)::numeric, 4);
  ELSIF v_op = 'saida' THEN
    IF v_saldo_anterior < v_qtd THEN
      RAISE EXCEPTION 'Saldo insuficiente no servidor (disponível: %, solicitado: %).', v_saldo_anterior, v_qtd;
    END IF;
    v_saldo_novo := round(greatest(0, v_saldo_anterior - v_qtd)::numeric, 4);
  ELSE
    v_saldo_novo := round(greatest(0, v_qtd)::numeric, 4);
  END IF;

  v_novo_valor := coalesce(v_atual, '{}'::jsonb)
    || coalesce(p_produto_patch, '{}'::jsonb)
    || jsonb_build_object('qtdDisponivel', v_saldo_novo);

  INSERT INTO public.kv_store_6f68749b (key, value)
  VALUES (p_key, v_novo_valor)
  ON CONFLICT (key) DO UPDATE
    SET value = EXCLUDED.value;

  RETURN jsonb_build_object(
    'ok', true,
    'key', p_key,
    'operacao', v_op,
    'saldoAnterior', v_saldo_anterior,
    'saldoAtual', v_saldo_novo,
    'produto', v_novo_valor
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.movimentar_estoque_kv(text, text, numeric, jsonb)
  TO anon, authenticated, service_role;
