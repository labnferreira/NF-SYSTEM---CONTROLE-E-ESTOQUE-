import { calcularTotalItemConsolidado, normalizarUnidadeConteudo } from './conteudo';
import { EstoqueConfiguracao, EstoqueConfiguracaoItem } from './estoqueConfiguracoesApi';

type ProdutoResumo = {
  codigo?: string;
  nome?: string;
  classificacao?: string;
  grupoId?: string;
  qtdDisponivel?: number;
  qtdPorApresentacao?: number;
  unidadesPorConteudo?: string;
  nfeDetails?: {
    qtdPorApresentacao?: number;
    unidadesPorConteudo?: string;
    grupoId?: string;
  };
};

const normalizeText = (value: unknown) =>
  String(value || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

const buildItemLookup = (itens: EstoqueConfiguracaoItem[]) => {
  const byCode = new Map<string, EstoqueConfiguracaoItem>();
  const byName = new Map<string, EstoqueConfiguracaoItem>();

  for (const item of itens || []) {
    const codeKey = normalizeText(item.codigo);
    const nameKey = `${normalizeText(item.produto)}|${normalizeText(item.classificacao)}`;
    if (codeKey) byCode.set(codeKey, item);
    if (normalizeText(item.produto)) byName.set(nameKey, item);
  }

  return { byCode, byName };
};

const resolveItem = (
  produto: ProdutoResumo,
  lookup: ReturnType<typeof buildItemLookup>,
) => {
  const codeKey = normalizeText(produto.codigo);
  if (codeKey && lookup.byCode.has(codeKey)) return lookup.byCode.get(codeKey) || null;

  const nameKey = `${normalizeText(produto.nome)}|${normalizeText(produto.classificacao)}`;
  if (lookup.byName.has(nameKey)) return lookup.byName.get(nameKey) || null;

  return null;
};

const getProdutoTotal = (produto: ProdutoResumo, item: EstoqueConfiguracaoItem | null) => {
  const qtdPorApresentacao =
    item?.qtdPorApresentacao ??
    (produto as any)?.qtdPorApresentacao ??
    produto.nfeDetails?.qtdPorApresentacao;
  const unidadesPorConteudo =
    item?.unidadesPorConteudo ||
    (produto as any)?.unidadesPorConteudo ||
    produto.nfeDetails?.unidadesPorConteudo;

  return calcularTotalItemConsolidado(
    produto.qtdDisponivel,
    qtdPorApresentacao,
    unidadesPorConteudo,
    (produto as any)?.unidade ?? (produto as any)?.uCom
  );
};

export type EstoqueGrupoResumo = {
  id: string;
  nome: string;
  descricao?: string;
  classificacao?: string;
  categoria?: string;
  categorias?: string[];
  estoqueMinimo: number;
  totalAtual: number;
  unidade: string;
  itensRelacionados: number;
  status: 'ok' | 'proximo' | 'baixo' | 'zerado';
  quantidadeSolicitada?: number;
  quantidadeTotal?: number;
  qtdPorApresentacao?: number;
  unidadeConteudo?: string;
  unidadeEmbalagem?: string;
  qtdPorApresentacaoFormatada?: string;
  justificativaNaoCotado?: string;
};

type ApresentacaoRegistro = {
  qtdPorApresentacao: number;
  unidadeConteudo: string;
  unidadeEmbalagem: string;
};

export const calcularResumoGrupos = (
  configuracao: EstoqueConfiguracao | null | undefined,
  produtos: ProdutoResumo[],
): EstoqueGrupoResumo[] => {
  const grupos = configuracao?.grupos || [];
  const itens = configuracao?.itens || [];
  if (!grupos.length) return [];

  const lookup = buildItemLookup(itens);
  const grouped = new Map<
    string,
    {
      total: number;
      quantidadeTotal: number;
      unidade: string;
      unidadeEmbalagem?: string;
      itensRelacionados: number;
      apresentacoes: ApresentacaoRegistro[];
    }
  >();
  const groupCategoriasMap = new Map<string, Set<string>>();
  const groupApresentacoesCatalogo = new Map<string, ApresentacaoRegistro[]>();

  for (const item of itens || []) {
    if (item.grupoId) {
      const set = groupCategoriasMap.get(item.grupoId) || new Set<string>();
      if (item.categoria) set.add(item.categoria.trim());
      if (item.classificacao) set.add(item.classificacao.trim());
      groupCategoriasMap.set(item.grupoId, set);

      const porApres = Number(item.qtdPorApresentacao || 0) || 0;
      if (porApres > 0 || item.unidadesPorConteudo || item.unidade) {
        const apresList = groupApresentacoesCatalogo.get(item.grupoId) || [];
        apresList.push({
          qtdPorApresentacao: porApres > 0 ? porApres : 1,
          unidadeConteudo: normalizarUnidadeConteudo(item.unidadesPorConteudo) || item.unidadesPorConteudo || 'UN',
          unidadeEmbalagem: item.unidade || 'UN',
        });
        groupApresentacoesCatalogo.set(item.grupoId, apresList);
      }
    }
  }

  for (const produto of produtos || []) {
    const item = resolveItem(produto, lookup);
    const grupoId = item?.grupoId || String(produto.grupoId || produto.nfeDetails?.grupoId || '').trim();
    if (!grupoId) continue;

    const set = groupCategoriasMap.get(grupoId) || new Set<string>();
    if ((produto as any)?.categoria) set.add(String((produto as any).categoria).trim());
    if (produto.classificacao) set.add(produto.classificacao.trim());
    if (item?.categoria) set.add(item.categoria.trim());
    if (item?.classificacao) set.add(item.classificacao.trim());
    groupCategoriasMap.set(grupoId, set);

    const total = getProdutoTotal(produto, item);
    const unidadeBase = item?.unidadesPorConteudo || (produto as any)?.unidadesPorConteudo || produto.nfeDetails?.unidadesPorConteudo;
    const unidade = normalizarUnidadeConteudo(unidadeBase) || unidadeBase || 'UN';
    const qtdFisica = Number(produto.qtdDisponivel || 0) || 0;

    const rawQtdApres =
      item?.qtdPorApresentacao ??
      (produto as any)?.qtdPorApresentacao ??
      produto.nfeDetails?.qtdPorApresentacao;
    const porApresNum =
      rawQtdApres !== undefined && rawQtdApres !== null && !isNaN(Number(rawQtdApres)) && Number(rawQtdApres) > 0
        ? Number(rawQtdApres)
        : 1;

    const uniEmbalagem =
      item?.unidade ||
      (produto as any)?.unidade ||
      (produto as any)?.uCom ||
      'UN';

    const current = grouped.get(grupoId) || {
      total: 0,
      quantidadeTotal: 0,
      unidade,
      unidadeEmbalagem: uniEmbalagem,
      itensRelacionados: 0,
      apresentacoes: [],
    };

    current.apresentacoes.push({
      qtdPorApresentacao: porApresNum,
      unidadeConteudo: unidade,
      unidadeEmbalagem: uniEmbalagem,
    });

    grouped.set(grupoId, {
      total: current.total + total,
      quantidadeTotal: current.quantidadeTotal + qtdFisica,
      unidade: current.unidade || unidade,
      unidadeEmbalagem: current.unidadeEmbalagem || uniEmbalagem,
      itensRelacionados: current.itensRelacionados + 1,
      apresentacoes: current.apresentacoes,
    });
  }

  return grupos.map((grupo) => {
    const current = grouped.get(grupo.id) || {
      total: 0,
      quantidadeTotal: 0,
      unidade: 'UN',
      unidadeEmbalagem: 'UN',
      itensRelacionados: 0,
      apresentacoes: [],
    };
    const nearThreshold = grupo.estoqueMinimo > 0
      ? grupo.estoqueMinimo + Math.max(1, Math.ceil(grupo.estoqueMinimo * 0.2))
      : 1;

    let status: EstoqueGrupoResumo['status'] = 'ok';
    if (current.total <= 0) status = 'zerado';
    else if (current.total <= grupo.estoqueMinimo) status = 'baixo';
    else if (current.total <= nearThreshold) status = 'proximo';

    const classificacaoOficial = String(grupo.classificacao || '').trim();
    let categoriaPrincipal: string;

    if (classificacaoOficial) {
      categoriaPrincipal = classificacaoOficial;
    } else {
      const catSet = groupCategoriasMap.get(grupo.id) || new Set<string>();
      const catsEncontradas = Array.from(catSet).filter(Boolean);
      categoriaPrincipal = catsEncontradas[0] || 'Sem Classificação';
    }

    const classificacaoFinal = classificacaoOficial || categoriaPrincipal;
    const categorias = [classificacaoFinal];

    const unidadeDefinida = String(grupo.unidade || '').trim().toUpperCase();
    const unidadeFinal = unidadeDefinida || current.unidade || current.unidadeEmbalagem || 'UN';

    const apresentacoes = current.apresentacoes.length > 0
      ? current.apresentacoes
      : (groupApresentacoesCatalogo.get(grupo.id) || []);

    const qtdTotalEfetiva = current.quantidadeTotal ?? current.total;
    const isZerado = current.total <= 0 || qtdTotalEfetiva <= 0;

    let qtdPorApresentacao = isZerado ? 0 : 1;
    let unidadeConteudo = current.unidade || 'UN';
    let unidadeEmbalagem = unidadeDefinida || current.unidadeEmbalagem || 'UN';

    if (apresentacoes.length > 0) {
      qtdPorApresentacao = isZerado ? 0 : apresentacoes[0].qtdPorApresentacao;
      unidadeConteudo = apresentacoes[0].unidadeConteudo || unidadeConteudo;
      unidadeEmbalagem = unidadeDefinida || apresentacoes[0].unidadeEmbalagem || unidadeEmbalagem;
    }

    const formatarItemApres = (ap: ApresentacaoRegistro) => {
      const uCont = ap.unidadeConteudo === 'ML' ? 'mL' : (ap.unidadeConteudo || 'UN');
      const uEmb = (unidadeDefinida || ap.unidadeEmbalagem || '').trim().toUpperCase();
      const qtdApres = isZerado ? 0 : ap.qtdPorApresentacao;
      if (uEmb && uEmb !== 'UN' && uEmb !== uCont) {
        return `${qtdApres} ${uCont}/${uEmb}`;
      }
      if (unidadeDefinida && uCont === 'UN' && (isZerado || ap.qtdPorApresentacao <= 1)) {
        return `${qtdApres} ${unidadeDefinida}`;
      }
      return `${qtdApres} ${uCont}`;
    };

    let qtdPorApresentacaoFormatada = '';
    if (apresentacoes.length > 0) {
      const uniqueStrings = Array.from(new Set(apresentacoes.map(formatarItemApres)));
      qtdPorApresentacaoFormatada = uniqueStrings.join(', ');
    } else {
      const uFinal = (unidadeDefinida || unidadeFinal) === 'ML' ? 'mL' : (unidadeDefinida || unidadeFinal);
      qtdPorApresentacaoFormatada = isZerado ? `0 ${uFinal}` : `1 ${uFinal}`;
    }

    return {
      id: grupo.id,
      nome: grupo.nome,
      descricao: grupo.descricao,
      classificacao: classificacaoFinal,
      categoria: classificacaoFinal,
      categorias,
      estoqueMinimo: grupo.estoqueMinimo,
      totalAtual: current.total,
      quantidadeTotal: current.quantidadeTotal,
      qtdPorApresentacao,
      unidadeConteudo,
      unidadeEmbalagem: unidadeDefinida || unidadeEmbalagem,
      qtdPorApresentacaoFormatada,
      unidade: unidadeDefinida || unidadeFinal,
      itensRelacionados: current.itensRelacionados,
      status,
    };
  });
};

export const obterCategoriaCanonicaGrupo = (grupo?: {
  classificacao?: string | null;
  categoria?: string | null;
} | null): string => {
  if (!grupo) return 'Sem Classificação';
  return String(grupo.classificacao || grupo.categoria || '').trim() || 'Sem Classificação';
};

