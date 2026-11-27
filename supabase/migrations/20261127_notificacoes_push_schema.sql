-- =============================================================================
-- Migration: Sistema de Notificações Internas e Web Push por Cargo
-- Tabelas: push_subscriptions e notificacoes com RLS restrito à service_role
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Tabela de Inscrições Push Web (PWA / Navegadores)
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     TEXT NOT NULL,
  endpoint    TEXT NOT NULL,
  p256dh      TEXT NOT NULL,
  auth        TEXT NOT NULL,
  user_agent  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_push_subscription_endpoint UNIQUE (endpoint)
);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user_id 
  ON public.push_subscriptions (user_id);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_endpoint 
  ON public.push_subscriptions (endpoint);

-- 2. Tabela de Notificações Internas (Central de Avisos / Sininho)
CREATE TABLE IF NOT EXISTS public.notificacoes (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      TEXT NOT NULL,
  tipo_evento  TEXT NOT NULL,
  titulo       TEXT NOT NULL,
  mensagem     TEXT NOT NULL,
  url_destino  TEXT,
  lida         BOOLEAN NOT NULL DEFAULT false,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notificacoes_user_lida_created 
  ON public.notificacoes (user_id, lida, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notificacoes_created_at 
  ON public.notificacoes (created_at DESC);

-- 3. Habilitação de RLS (Row Level Security)
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notificacoes ENABLE ROW LEVEL SECURITY;

-- 4. Políticas de Segurança: Acesso EXCLUSIVO à service_role
DROP POLICY IF EXISTS "service_role_all_push_subscriptions" ON public.push_subscriptions;
CREATE POLICY "service_role_all_push_subscriptions" 
  ON public.push_subscriptions FOR ALL TO service_role 
  USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "service_role_all_notificacoes" ON public.notificacoes;
CREATE POLICY "service_role_all_notificacoes" 
  ON public.notificacoes FOR ALL TO service_role 
  USING (true) WITH CHECK (true);

-- 5. Revogação de acesso direto de anon / authenticated / public
REVOKE ALL ON TABLE public.push_subscriptions FROM anon, authenticated, public;
REVOKE ALL ON TABLE public.notificacoes FROM anon, authenticated, public;

-- Concessão total de acesso para service_role
GRANT ALL ON TABLE public.push_subscriptions TO service_role;
GRANT ALL ON TABLE public.notificacoes TO service_role;
