-- Garante que a tabela kv_store_6f68749b permita inserção, atualização e leitura públicas (anon e authenticated)
ALTER TABLE public.kv_store_6f68749b ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "kv_store_allow_all" ON public.kv_store_6f68749b;

CREATE POLICY "kv_store_allow_all" ON public.kv_store_6f68749b
  FOR ALL
  TO public
  USING (true)
  WITH CHECK (true);

GRANT ALL ON TABLE public.kv_store_6f68749b TO anon, authenticated, service_role;
