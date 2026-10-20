import type { EstoqueGrupo } from './estoqueConfiguracoesApi';

export const ESTOQUE_GRUPOS_PADRAO = [
  'Seringa 3 ml',
  'Seringa 5 ml',
  'Seringa 10 ml',
  'Seringa 20 ml',
  'Tubo EDTA',
  'Tubo Fluoreto',
  'Tubo Citrato',
  'Tubo Soro',
  'Tubo Heparina',
  'Tubo Sex Fetal',
  'Tubo Trace',
  'Tubo Pediátrico EDTA',
  'Tubo Pediátrico Soro',
  'Tubo Cortisol Salivete',
  'Coletor de Urina',
  'Coletor Urina Infantil',
  'Coletor Fezes',
  'Blood Stop Infantil',
  'Blood Stop Adulto',
  'Agulha a Vácuo',
  'Agulha 23G',
  'Escalpe',
  'Certificados M',
  'Certificados F',
  'Certificados Pezinho',
  'Tubos Citológicos',
  'Lactose',
  'Dextrose',
  'Lanceta',
  'Sacola Lixo Comum',
  'Sacola Lixo Hospitalar',
  'Kit DNA',
  'Kit Toxicológico',
  'Adesivos para Exames',
  'Sacola Timbrada P',
  'Sacola Timbrada M',
  'Luvas',
  'Algodão',
  'Álcool',
  'Depósitos 24h',
  'Cartão de Visita',
  'Cartão Fidelidade',
  'Sacolas para Exames',
  'Lâminas Foscas',
  'Conector a Vácuo',
  'Tubo de Ensaio',
  'Papel Filtro',
  'Papel Timbrado',
  'Folha Ofício',
  'Pano de Chão',
  'Vassoura',
  'Rodo',
  'Pá',
  'MIF',
  'Café',
  'Biscoitos',
  'Água Sanitária',
  'Pastilhas Sanitárias',
  'Papel Higiênico',
  'Papel Toalha',
  'Bom Ar',
  'Desinfetante',
  'Detergente',
  'Mexedor de Café',
  'Açúcar',
  'Sachê de Açúcar',
  'Máscaras',
  'Máscara N95',
  'Copo para Descarte de Água',
  'Copo para Descarte de Café',
  'Grampos',
  'Caixa Perfurocortante',
  'Sabão em Pó',
  'Fita Durex Larga',
  'Fita de Identificação',
  'Bombons',
  'Envelope Caixa',
  'Tinta Impressora Azul',
  'Tinta Impressora Amarela',
  'Tinta Impressora Preto',
  'Tinta Impressora Magenta',
  'Pasta para Exame',
] as const;

export const normalizarTextoGrupoEstoque = (value: string) =>
  String(value || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

const criarIdGrupoPadrao = (nome: string) => {
  const slug = normalizarTextoGrupoEstoque(nome)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `grupo-padrao-${slug || 'item'}`;
};

export const isNomeGrupoPadrao = (nome: string) =>
  ESTOQUE_GRUPOS_PADRAO.some((item) => normalizarTextoGrupoEstoque(item) === normalizarTextoGrupoEstoque(nome));

export const mergeGruposPadrao = (grupos: EstoqueGrupo[]) => {
  const gruposAtuais = Array.isArray(grupos) ? grupos : [];
  const gruposPorReferenciaPadrao = new Map<string, EstoqueGrupo>();
  const gruposPorNome = new Map<string, EstoqueGrupo>();

  for (const grupo of gruposAtuais) {
    const nome = String(grupo.nome || '').trim();
    const referenciaPadrao = String(grupo.padraoReferencia || '').trim();
    const referenciaKey = normalizarTextoGrupoEstoque(referenciaPadrao);
    const key = normalizarTextoGrupoEstoque(nome);
    if (referenciaPadrao && referenciaKey && !gruposPorReferenciaPadrao.has(referenciaKey)) {
      gruposPorReferenciaPadrao.set(referenciaKey, grupo);
    }
    if (!nome || gruposPorNome.has(key)) continue;
    gruposPorNome.set(key, grupo);
  }

  const gruposPadrao = ESTOQUE_GRUPOS_PADRAO.map((nome) => {
    const key = normalizarTextoGrupoEstoque(nome);
    const existente = gruposPorReferenciaPadrao.get(key) || gruposPorNome.get(key);
    if (existente) {
      return {
        ...existente,
        padraoReferencia: String(existente.padraoReferencia || '').trim() || nome,
      };
    }

    return {
      id: criarIdGrupoPadrao(nome),
      nome,
      descricao: '',
      classificacao: '',
      padraoReferencia: nome,
      estoqueMinimo: 0,
      unidade: 'UN',
    } satisfies EstoqueGrupo;
  });

  const nomesPadrao = new Set(ESTOQUE_GRUPOS_PADRAO.map((nome) => normalizarTextoGrupoEstoque(nome)));
  const gruposExtras = gruposAtuais.filter((grupo) => {
    const referenciaPadrao = String(grupo.padraoReferencia || '').trim();
    if (referenciaPadrao && nomesPadrao.has(normalizarTextoGrupoEstoque(referenciaPadrao))) {
      return false;
    }
    return !nomesPadrao.has(normalizarTextoGrupoEstoque(grupo.nome));
  });

  return [...gruposPadrao, ...gruposExtras];
};
