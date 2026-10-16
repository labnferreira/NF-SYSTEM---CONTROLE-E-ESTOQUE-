-- =============================================================================
-- Migração: Garantir acesso completo (RLS) à tabela kv_store_6f68749b
-- Permite leitura e escrita (upsert) para anon, authenticated e service_role
-- =============================================================================

ALTER TABLE IF EXISTS public.kv_store_6f68749b ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "kv_store_allow_all" ON public.kv_store_6f68749b;

CREATE POLICY "kv_store_allow_all" ON public.kv_store_6f68749b
  FOR ALL
  TO public
  USING (true)
  WITH CHECK (true);

GRANT ALL ON TABLE public.kv_store_6f68749b TO anon, authenticated, service_role;
