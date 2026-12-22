export type EstoqueConfigItemInput = {
  id?: string;
  codigo?: string;
  produto?: string;
  classificacao?: string;
  apresentacao?: string;
  categoria?: string;
  unidade?: string;
  fornecedor?: string;
  localizacao?: string;
  qtd?: number | string;
  qtdPorApresentacao?: number | string;
  unidadesPorConteudo?: string;
  observacoes?: string;
  grupoId?: string;
};

export type GrupoUnificadoOrigemInput = {
  id?: string;
  nome?: string;
  unificadoEm?: string;
};

export type EstoqueGrupoInput = {
  id?: string;
  nome?: string;
  descricao?: string;
  classificacao?: string;
  padraoReferencia?: string;
  estoqueMinimo?: number | string;
  unidade?: string;
  palavrasChave?: string[] | string;
  gruposUnificadosOrigem?: GrupoUnificadoOrigemInput[];
};

export type EstoqueClassificacaoInput = string;

const MAX_TEXT = 160;

const normalizeText = (value: unknown, max = MAX_TEXT) =>
  String(value ?? "")
    .trim()
    .slice(0, max);

const normalizeNumber = (value: unknown) => {
  const parsed =
    typeof value === "number"
      ? value
      : parseFloat(String(value ?? "").replace(",", ".").trim());
  if (!Number.isFinite(parsed)) return 0;
  return Math.round(parsed * 100) / 100;
};

export const normalizePalavrasChave = (
  valor: unknown,
  maxTags = 100,
): string[] => {
  if (!valor) return [];
  const listaBruta: string[] = [];
  if (Array.isArray(valor)) {
    for (const item of valor) {
      if (typeof item === "string") {
        item.split(/[,;\n]+/).forEach((parte) => listaBruta.push(parte.trim()));
      }
    }
  } else if (typeof valor === "string") {
    valor.split(/[,;\n]+/).forEach((parte) => listaBruta.push(parte.trim()));
  }

  const vistas = new Set<string>();
  const resultado: string[] = [];
  for (const item of listaBruta) {
    const limpo = item.trim();
    const chave = limpo
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
    if (limpo && !vistas.has(chave)) {
      vistas.add(chave);
      resultado.push(limpo);
      if (typeof maxTags === "number" && maxTags > 0 && resultado.length >= maxTags) break;
    }
  }
  return resultado;
};

export const estoqueConfiguracaoKey = (unidadeId: string) =>
  `estoqueConfig:${String(unidadeId || "").trim()}`;

export const estoqueCatalogoKey = (matrizSlug: string) =>
  `estoqueCatalogo:${String(matrizSlug || "").trim()}`;

export const normalizeEstoqueConfigItem = (item: EstoqueConfigItemInput, now = new Date().toISOString()) => {
  const produto = normalizeText(item?.produto, 180);
  const codigo = normalizeText(item?.codigo, 80);
  const classificacao = normalizeText(item?.classificacao, 80);
  const apresentacao = normalizeText(item?.apresentacao, 80);
  const categoria = normalizeText(item?.categoria, 80);
  const unidade = normalizeText(item?.unidade, 20) || "UN";
  const fornecedor = normalizeText(item?.fornecedor, 120);
  const localizacao = normalizeText(item?.localizacao, 120);
  const unidadesPorConteudo = normalizeText(item?.unidadesPorConteudo, 20) || "UN";
  const observacoes = normalizeText(item?.observacoes, 300);
  const grupoId = normalizeText(item?.grupoId, 80);
  const qtd = normalizeNumber(item?.qtd);
  const qtdPorApresentacao = normalizeNumber(item?.qtdPorApresentacao);
  const id =
    normalizeText(item?.id, 80) ||
    crypto.randomUUID();

  return {
    id,
    codigo,
    produto,
    classificacao,
    apresentacao,
    categoria,
    unidade,
    fornecedor,
    localizacao,
    qtd,
    qtdPorApresentacao,
    unidadesPorConteudo,
    observacoes,
    grupoId: grupoId || undefined,
    updatedAt: now,
  };
};

export const normalizeEstoqueGrupo = (grupo: EstoqueGrupoInput, now = new Date().toISOString()) => {
  const nome = normalizeText(grupo?.nome, 120);
  const descricao = normalizeText(grupo?.descricao, 240);
  const classificacao = normalizeText(grupo?.classificacao, 80);
  const padraoReferencia = normalizeText(grupo?.padraoReferencia, 120);
  const estoqueMinimo = Math.max(0, normalizeNumber(grupo?.estoqueMinimo));
  const unidade = normalizeText(grupo?.unidade, 20).toUpperCase();
  const palavrasChave = normalizePalavrasChave(grupo?.palavrasChave);
  const gruposUnificadosOrigem = Array.isArray(grupo?.gruposUnificadosOrigem)
    ? grupo.gruposUnificadosOrigem
        .map((orig) => ({
          id: normalizeText(orig?.id, 80),
          nome: normalizeText(orig?.nome, 120),
          unificadoEm: normalizeText(orig?.unificadoEm, 40) || undefined,
        }))
        .filter((orig) => Boolean(orig.id || orig.nome))
    : undefined;
  const id =
    normalizeText(grupo?.id, 80) ||
    crypto.randomUUID();

  return {
    id,
    nome,
    descricao,
    classificacao: classificacao || undefined,
    padraoReferencia: padraoReferencia || undefined,
    estoqueMinimo,
    unidade: unidade || undefined,
    palavrasChave,
    ...(gruposUnificadosOrigem && gruposUnificadosOrigem.length > 0
      ? { gruposUnificadosOrigem }
      : {}),
    updatedAt: now,
  };
};

export const normalizeEstoqueClassificacao = (value: EstoqueClassificacaoInput) =>
  normalizeText(value, 80);

export const validateEstoqueConfigItems = (items: EstoqueConfigItemInput[]) => {
  if (!Array.isArray(items)) return "Os itens de configuração devem ser enviados em uma lista.";
  if (items.length > 500) return "Limite de 500 itens por unidade excedido.";

  const ids = new Set<string>();

  for (const rawItem of items) {
    const item = normalizeEstoqueConfigItem(rawItem, new Date(0).toISOString());
    if (!item.produto || item.produto.length < 2) {
      return "Cada item precisa informar o produto com pelo menos 2 caracteres.";
    }
    if (item.qtd < 0) {
      return "A quantidade configurada não pode ser negativa.";
    }
    if (item.qtdPorApresentacao <= 0) {
      return "A quantidade por apresentação deve ser maior que 0.";
    }
    if (!item.unidadesPorConteudo) {
      return "Informe a unidade por conteúdo.";
    }
    if (ids.has(item.id)) {
      return "Existem itens duplicados na configuração enviada.";
    }
    ids.add(item.id);
  }

  return "";
};

export const validateEstoqueGrupos = (groups: EstoqueGrupoInput[]) => {
  if (!Array.isArray(groups)) return "Os grupos do estoque devem ser enviados em uma lista.";
  if (groups.length > 500) return "Limite de 500 grupos excedido.";

  const ids = new Set<string>();
  const nomes = new Set<string>();

  for (const rawGroup of groups) {
    const grupo = normalizeEstoqueGrupo(rawGroup, new Date(0).toISOString());
    if (!grupo.nome || grupo.nome.length < 2) {
      return "Cada grupo precisa informar um nome com pelo menos 2 caracteres.";
    }
    if (grupo.estoqueMinimo < 0) {
      return "O estoque mínimo do grupo não pode ser negativo.";
    }
    const nomeKey = grupo.nome.toLowerCase();
    if (ids.has(grupo.id)) {
      return "Existem grupos duplicados na configuração enviada.";
    }
    if (nomes.has(nomeKey)) {
      return "Existem grupos com o mesmo nome na configuração enviada.";
    }
    ids.add(grupo.id);
    nomes.add(nomeKey);
  }

  return "";
};

export const validateEstoqueClassificacoes = (classificacoes: EstoqueClassificacaoInput[]) => {
  if (!Array.isArray(classificacoes)) return "As classificações do estoque devem ser enviadas em uma lista.";
  if (classificacoes.length > 200) return "Limite de 200 classificações excedido.";

  const nomes = new Set<string>();
  for (const rawClassificacao of classificacoes) {
    const nome = normalizeEstoqueClassificacao(rawClassificacao);
    if (!nome || nome.length < 2) {
      return "Cada classificação precisa ter pelo menos 2 caracteres.";
    }
    const key = nome.toLowerCase();
    if (nomes.has(key)) {
      return "Existem classificações duplicadas na configuração enviada.";
    }
    nomes.add(key);
  }

  return "";
};
