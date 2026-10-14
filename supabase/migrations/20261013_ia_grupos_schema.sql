-- =============================================================================
-- Migração: Esquema de Inteligência Artificial para Vínculo de Grupos de Estoque
-- Arquitetura: Hub Central Multitenant com pgvector e isolamento por tenant_id
-- =============================================================================

-- 1. Extensões essenciais
create extension if not exists vector;
create extension if not exists "uuid-ossp";

-- 2. Camada 0: Memória de Vínculos Confirmados
-- Armazena mapeamentos determinísticos de produtos que já foram confirmados
-- por humanos no sistema (por CNPJ do fornecedor + código cProd, EAN ou hash de descrição)
create table if not exists grupo_vinculo_memoria (
  id               uuid primary key default gen_random_uuid(),
  tenant_id        text not null,
  chave_tipo       text not null check (chave_tipo in ('cnpj_cprod', 'ean', 'desc_hash')),
  chave_valor      text not null,
  grupo_id         text not null,
  confirmacoes     int not null default 1,
  contestacoes     int not null default 0,
  ultima_descricao text,
  criado_em        timestamptz not null default now(),
  atualizado_em    timestamptz not null default now(),
  constraint uq_grupo_memoria unique (tenant_id, chave_tipo, chave_valor)
);

create index if not exists idx_grupo_memoria_lookup
  on grupo_vinculo_memoria (tenant_id, chave_tipo, chave_valor);

create index if not exists idx_grupo_memoria_tenant_grupo
  on grupo_vinculo_memoria (tenant_id, grupo_id);

-- 3. Camada 2: Índice Vetorial de Grupos e Exemplos (pgvector)
-- Armazena os embeddings (768 dimensões para text-embedding-004 ou gemini-embedding-001)
-- de perfis de grupos de estoque e de descrições reais confirmadas (few-shot)
create table if not exists grupo_embedding (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   text not null,
  grupo_id    text not null,
  origem      text not null check (origem in ('perfil', 'exemplo')),
  texto       text not null,
  embedding   vector(768) not null,
  modelo      text not null default 'text-embedding-004',
  criado_em   timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

-- Índice HNSW com distância cosseno para busca ultra-rápida (top-K)
create index if not exists idx_grupo_embedding_hnsw
  on grupo_embedding using hnsw (embedding vector_cosine_ops)
  with (m = 16, ef_construction = 64);

create index if not exists idx_grupo_embedding_tenant_origem
  on grupo_embedding (tenant_id, origem);

create index if not exists idx_grupo_embedding_tenant_grupo
  on grupo_embedding (tenant_id, grupo_id);

-- 4. Camada de Auditoria e Aprendizado Contínuo: Log de Decisões e Feedback
-- Registra cada inferência da IA e a ação final do usuário para métricas de qualidade
create table if not exists grupo_classificacao_log (
  id                uuid primary key default gen_random_uuid(),
  tenant_id         text not null,
  usuario_id        text,
  chave_nfe         text,
  cnpj_emitente     text,
  cprod             text,
  ean               text,
  ncm               text,
  descricao         text not null,
  sugestao_grupo_id text,
  sugestao_conf     numeric(4, 3),
  faixa             text check (faixa in ('auto', 'sugestao', 'revisao')),
  camada_decisora   text check (camada_decisora in ('memoria', 'lexical', 'vetorial', 'llm')),
  top3              jsonb,
  decisao_final     text,
  acao_usuario      text check (acao_usuario in ('manteve', 'aceitou', 'trocou', 'limpou', 'criou_grupo')),
  versao_pipeline   text not null default 'v1.0',
  latencia_ms       int,
  criado_em         timestamptz not null default now()
);

create index if not exists idx_grupo_log_tenant_data
  on grupo_classificacao_log (tenant_id, criado_em desc);

create index if not exists idx_grupo_log_faixa_acao
  on grupo_classificacao_log (tenant_id, faixa, acao_usuario);

-- 5. Função de busca por similaridade semântica filtrada por tenant
create or replace function buscar_grupos_por_similaridade(
  p_tenant_id text,
  p_embedding vector(768),
  p_limite int default 10,
  p_min_similaridade float default 0.60
)
returns table (
  grupo_id text,
  origem text,
  texto text,
  similaridade float
)
language sql
stable
as $$
  select
    ge.grupo_id,
    ge.origem,
    ge.texto,
    1 - (ge.embedding <=> p_embedding) as similaridade
  from grupo_embedding ge
  where ge.tenant_id = p_tenant_id
    and (1 - (ge.embedding <=> p_embedding)) >= p_min_similaridade
  order by ge.embedding <=> p_embedding asc
  limit p_limite;
$$;
