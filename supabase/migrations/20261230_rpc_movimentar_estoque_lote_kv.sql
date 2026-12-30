-- =============================================================================
-- Migração: RPC atômica em lote para bloqueio exclusivo, movimentação e
-- reafirmação imediata do saldo na kv_store_6f68749b.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.movimentar_estoque_lote_kv(
  p_movimentos jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_item jsonb;
  v_key text;
  v_op text;
  v_qtd numeric;
  v_patch jsonb;
  v_atual jsonb;
  v_saldo_anterior numeric := 0;
  v_saldo_novo numeric := 0;
  v_saldo_confirmado numeric := 0;
  v_novo_valor jsonb;
  v_resultados jsonb := '[]'::jsonb;
  v_chaves_ordenadas text[];
  v_lock_key text;
BEGIN
  IF p_movimentos IS NULL OR jsonb_typeof(p_movimentos) <> 'array' OR jsonb_array_length(p_movimentos) = 0 THEN
    RAISE EXCEPTION 'Lista de movimentações obrigatória (p_movimentos).';
  END IF;

  -- Ordena todas as chaves envolvidas para adquirir locks em ordem determinística (evita deadlocks)
  SELECT array_agg(DISTINCT trim(coalesce(elem ->> 'key', '')) ORDER BY trim(coalesce(elem ->> 'key', '')))
    INTO v_chaves_ordenadas
    FROM jsonb_array_elements(p_movimentos) AS elem;

  IF v_chaves_ordenadas IS NULL OR array_length(v_chaves_ordenadas, 1) IS NULL THEN
    RAISE EXCEPTION 'Nenhuma chave de produto válida informada.';
  END IF;

  FOREACH v_lock_key IN ARRAY v_chaves_ordenadas LOOP
    IF coalesce(v_lock_key, '') = '' THEN
      RAISE EXCEPTION 'Chave do produto obrigatória em todos os itens.';
    END IF;
    -- Bloqueio exclusivo transacional por chave (funciona inclusive para itens novos ainda sem linha)
    PERFORM pg_advisory_xact_lock(hashtext(v_lock_key));
    PERFORM 1 FROM public.kv_store_6f68749b WHERE key = v_lock_key FOR UPDATE;
  END LOOP;

  -- Aplica todas as movimentações na ordem informada, lendo e persistindo atomicamente
  FOR v_item IN SELECT value FROM jsonb_array_elements(p_movimentos) LOOP
    v_key := trim(coalesce(v_item ->> 'key', ''));
    v_op := lower(trim(coalesce(v_item ->> 'operacao', '')));
    v_qtd := coalesce((v_item ->> 'quantidade')::numeric, 0);
    v_patch := coalesce(v_item -> 'produtoPatch', '{}'::jsonb);

    IF v_op NOT IN ('entrada', 'saida', 'ajuste') THEN
      RAISE EXCEPTION 'Operação inválida para %: %. Use entrada, saida ou ajuste.', v_key, v_op;
    END IF;

    IF v_qtd < 0 OR (v_op IN ('entrada', 'saida') AND v_qtd <= 0) THEN
      RAISE EXCEPTION 'Quantidade inválida para % na operação %: %.', v_key, v_op, v_qtd;
    END IF;

    SELECT value
      INTO v_atual
      FROM public.kv_store_6f68749b
     WHERE key = v_key
     FOR UPDATE;

    IF v_atual IS NULL THEN
      IF v_op = 'saida' THEN
        RAISE EXCEPTION 'Produto não encontrado no estoque para saída (%).', v_key;
      END IF;
      v_atual := v_patch;
      v_saldo_anterior := 0;
    ELSE
      v_saldo_anterior := coalesce((v_atual ->> 'qtdDisponivel')::numeric, 0);
    END IF;

    IF v_op = 'entrada' THEN
      v_saldo_novo := round((v_saldo_anterior + v_qtd)::numeric, 4);
    ELSIF v_op = 'saida' THEN
      IF v_saldo_anterior + 0.0001 < v_qtd THEN
        RAISE EXCEPTION 'Saldo insuficiente no servidor para % (disponível: %, solicitado: %).', v_key, v_saldo_anterior, v_qtd;
      END IF;
      v_saldo_novo := round(greatest(0, v_saldo_anterior - v_qtd)::numeric, 4);
    ELSE
      v_saldo_novo := round(greatest(0, v_qtd)::numeric, 4);
    END IF;

    v_novo_valor := coalesce(v_atual, '{}'::jsonb)
      || v_patch
      || jsonb_build_object('qtdDisponivel', v_saldo_novo);

    INSERT INTO public.kv_store_6f68749b (key, value)
    VALUES (v_key, v_novo_valor)
    ON CONFLICT (key) DO UPDATE
      SET value = EXCLUDED.value;

    -- Reafirma imediatamente a quantidade gravada no banco
    SELECT (value ->> 'qtdDisponivel')::numeric
      INTO v_saldo_confirmado
      FROM public.kv_store_6f68749b
     WHERE key = v_key;

    IF v_saldo_confirmado IS NULL OR abs(v_saldo_confirmado - v_saldo_novo) > 0.0001 THEN
      RAISE EXCEPTION 'Falha ao reafirmar saldo no estoque para % (esperado: %, confirmado: %).', v_key, v_saldo_novo, v_saldo_confirmado;
    END IF;

    v_resultados := v_resultados || jsonb_build_array(
      jsonb_build_object(
        'key', v_key,
        'operacao', v_op,
        'saldoAnterior', v_saldo_anterior,
        'saldoAtual', v_saldo_novo,
        'saldoConfirmado', v_saldo_confirmado,
        'verificado', true,
        'produto', v_novo_valor
      )
    );
  END LOOP;

  RETURN jsonb_build_object(
    'ok', true,
    'verificado', true,
    'resultados', v_resultados
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.movimentar_estoque_lote_kv(jsonb)
  TO anon, authenticated, service_role;
