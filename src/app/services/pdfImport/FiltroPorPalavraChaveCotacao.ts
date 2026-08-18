import { obterCotacaoPdfBibliotecaPorId } from '../../utils/cotacaoPdfBiblioteca';
import {
  calcularScoreFidelidadeEntreTextos,
  normalizarTextoMatcher,
  expandirTokensComAbreviacoes,
  ngramas,
} from './AbreviacoesSinonimos';
import { normalizarTexto } from '../../utils/textos';

const STOP_WORDS = new Set([
  'de', 'da', 'do', 'das', 'dos', 'e', 'em', 'para', 'por', 'com', 'sem',
  'a', 'o', 'as', 'os', 'um', 'uma', 'na', 'no', 'nas', 'nos', 'ao', 'aos',
  'ate', 'ateh', 'ate´', 'nº', 'n', 'ref', 'item', 'cod', 'codigo', 'código',
  'qtde', 'qtd', 'total', 'vl', 'valor', 'unit', 'unidade', 'desc',
  'desconto', 'obs', 'observacao', 'observações', 'produto', 'produtos',
  'oferta', 'cotacao', 'cotação', 'pedido', 'requisicao', 'requisição',
  'solicitacao', 'solicitação', 'compras', 'geral', 'outros', 'tabela',
  'proposta', 'comercial', 'cliente', 'vendedor', 'representante',
  'condicoes', 'condições', 'pagamento', 'frete', 'entrega', 'prazo',
  'contato', 'telefone', 'email', 'site', 'cnpj', 'cpf', 'dados',
  'bancarios', 'bancários', 'banco', 'agencia', 'agência', 'conta',
  'pix', 'boleto', 'subtotal', 'liquido', 'líquido', 'bruto',
  'impostos', 'icms', 'ipi', 'iss', 'pis', 'cofins', 'marca',
  'fabricante', 'fornecedor', 'modelo', 'tipo', 'linha', 'embalagem',
]);

const tokenizarTexto = (value: string): string[] =>
  Array.from(
    new Set(
      normalizarTextoMatcher(value)
        .split(' ')
        .map((t) => t.trim())
        .filter((t) => t.length >= 2 && !STOP_WORDS.has(t)),
    ),
  );

const TOKENS_DESAMBIGUACAO_IGNORADOS = new Set([
  ...Array.from(STOP_WORDS),
  'reagente',
  'reagentes',
  'solucao',
  'solucaoes',
  'soluções',
  'solução',
  'liquido',
  'líquido',
  'kit',
  'kits',
  'caixa',
  'caixas',
  'cx',
  'frasco',
  'frascos',
  'fr',
  'ampola',
  'ampolas',
  'amp',
  'unidade',
  'unidades',
  'un',
  'und',
  'ml',
  'mls',
  'l',
  'lt',
  'lts',
  'kg',
  'g',
  'gr',
  'mg',
  'cm',
  'mm',
  'pct',
  'pacote',
  'rolo',
  'rl',
  'descartavel',
  'descartável',
  'esteril',
  'estéril',
  'esterilizado',
  'esterilizada',
  'hospitalar',
  'laboratorial',
  'clinico',
  'clínico',
  'teste',
  'testes',
]);

const escapeRegex = (value: string) => String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const tokenizarTextoFlex = (value: string): string[] =>
  Array.from(
    new Set(
      normalizarTextoMatcher(value)
        .split(' ')
        .map((t) => t.trim())
        .filter((t) => t.length >= 1 && /[a-z0-9]/i.test(t) && !STOP_WORDS.has(t)),
    ),
  );

const contemTokenFlex = (textoNormalizado: string, token: string): boolean => {
  const texto = String(textoNormalizado || '').trim();
  const termo = String(token || '').trim();
  if (!texto || !termo) return false;
  return new RegExp(`(?:^|\\s)${escapeRegex(termo)}(?=\\s|$)`, 'i').test(texto);
};

const montarFamiliaComparavelProduto = (...campos: string[]): string =>
  tokenizarTextoFlex(campos.join(' '))
    .filter((token) => token.length >= 2 && !TOKENS_DESAMBIGUACAO_IGNORADOS.has(token))
    .join(' ');

export type ProdutoCotacaoReferencia = {
  id?: string;
  codigo: string;
  nomeProduto: string;
  grupo: string;
  fabricante: string;
  apresentacao: string;
  tokens: string[];
  ngrams: string[];
  textoAssinatura: string;
  nomeNormalizado: string;
  grupoNormalizado: string;
  codigoNormalizado: string;
  fabricanteNormalizado: string;
  apresentacaoNormalizada: string;
  tokensDistintivos: string[];
  familiaComparavel: string;
  tokensExclusivos: string[];
};

export type LinhaPdfFiltroResultado = {
  linhaId: string;
  pagina: number;
  texto: string;
  tokensLinha: string[];
  score: number;
  pctCatalogo: number;
  pctLinha: number;
  maxHits: number;
  totalHits: number;
  correspondeProduto?: ProdutoCotacaoReferencia;
  matchTokens: string[];
  manter: boolean;
  motivoDescarte?: string;
  scoreLlm?: number | null;
  llmAprovado?: boolean | null;
};

export type FiltroPorPalavraChaveResultado = {
  cotaçãoReferência: {
    id: string;
    nome: string;
    subgrupoNome: string;
    totalProdutosChave: number;
    fonte: string;
  } | null;
  palavrasChaveTotal: number;
  linhaAnalisadas: number;
  linhasMantidas: LinhaPdfFiltroResultado[];
  linhasDescartadas: LinhaPdfFiltroResultado[];
  executado: boolean;
  mensagem: string;
  necessitaVincularCotacao: boolean;
  regras: {
    limiarMinHits: number;
    limiarMinScore: number;
    limiarMinPctCatalogo: number;
    limiarMinPctLinha: number;
  };
  integridadeGrupos?: IntegridadeGruposRelatorio | null;
};

export type IntegridadeGruposRelatorio = {
  gruposEsperadosIds: string[];
  gruposEsperadosNomes: string[];
  gruposEsperadosQuantidade: number;
  gruposCorrespondentes: string[];
  gruposCorrespondentesQuantidade: number;
  gruposFaltantes: string[];
  gruposExtras: string[];
  consistente: boolean;
  mensagem: string;
};

const LINHA_VAZIA_RXN = /^[\s\-\—\–\.]+$/;
const LINHA_RUIDO_RXN =
  /\b(cnpj|endereco|endereço|avenida|av\b|rua|bairro|cep|pagina|página|natal\b|rn\b|telefone|email|e-mail|centro de diagnostico|centro de diagnóstico|dados bancarios|dados bancários|banco\s+\d+|agencia\s+\d+|chave pix|pix:\s*|proposta comercial|validade da proposta|condicoes de pagamento|condições de pagamento|prazo de entrega|frete por conta|total geral da proposta|subtotal da proposta)\b/i;

const contemTrechoNormalizado = (textoNormalizado: string, termoNormalizado: string): boolean => {
  const texto = String(textoNormalizado || '').trim();
  const termo = String(termoNormalizado || '').trim();
  if (!texto || !termo) return false;
  return (` ${texto} `).includes(` ${termo} `) || texto.includes(termo);
};

const criarId = (): string =>
  String(typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `item-${Date.now()}-${Math.random()}`);

const extrairProdutosReferencia = (
  cotacaoPdfId: string | undefined,
): { lista: ProdutoCotacaoReferencia[]; fonte: string; metadados: { nome: string; subgrupoNome: string; id: string } | null } => {
  const id = String(cotacaoPdfId || '').trim();
  if (!id) return { lista: [], fonte: 'nenhum', metadados: null };
  const cotacaoBiblioteca = obterCotacaoPdfBibliotecaPorId(id);
  if (!cotacaoBiblioteca) return { lista: [], fonte: 'não encontrada', metadados: null };

  const produtos: ProdutoCotacaoReferencia[] = [];
  const vistos = new Set<string>();
  const adiciona = (
    p: Omit<
      ProdutoCotacaoReferencia,
      | 'tokens'
      | 'ngrams'
      | 'textoAssinatura'
      | 'nomeNormalizado'
      | 'grupoNormalizado'
      | 'codigoNormalizado'
      | 'fabricanteNormalizado'
      | 'apresentacaoNormalizada'
      | 'tokensDistintivos'
      | 'familiaComparavel'
      | 'tokensExclusivos'
    >,
  ) => {
    const nomeNorm = normalizarTextoMatcher(String(p.nomeProduto || ''));
    const codNorm = normalizarTextoMatcher(String(p.codigo || ''));
    if (!nomeNorm && !codNorm) return;
    const grupo = normalizarTextoMatcher(String(p.grupo || ''));
    const fabricante = normalizarTextoMatcher(String(p.fabricante || ''));
    const apresentacao = normalizarTextoMatcher(String(p.apresentacao || ''));
    const chave = `${codNorm}|${nomeNorm}|${grupo}|${apresentacao}`;
    if (vistos.has(chave)) return;
    vistos.add(chave);
    const tokensBrutos = [
      ...tokenizarTexto(p.nomeProduto),
      ...tokenizarTexto(p.grupo),
      ...tokenizarTexto(p.fabricante),
      ...tokenizarTexto(p.apresentacao),
      ...tokenizarTexto(p.codigo),
    ];
    const tokens = expandirTokensComAbreviacoes(tokensBrutos);
    const ngramsTokens = ngramas(tokensBrutos, 2, 3);
    const textoAssinatura = [codNorm, grupo, fabricante, nomeNorm, apresentacao].filter(Boolean).join(' | ');
    const tokensDistintivos = tokenizarTextoFlex([p.nomeProduto, p.grupo, p.fabricante, p.codigo].filter(Boolean).join(' '))
      .filter((token) => token.length >= 2 && !TOKENS_DESAMBIGUACAO_IGNORADOS.has(token));
    produtos.push({
      id: p.id || criarId(),
      codigo: p.codigo,
      nomeProduto: p.nomeProduto,
      grupo: p.grupo,
      fabricante: p.fabricante,
      apresentacao: p.apresentacao,
      tokens,
      ngrams: ngramsTokens,
      textoAssinatura,
      nomeNormalizado: nomeNorm,
      grupoNormalizado: grupo,
      codigoNormalizado: codNorm,
      fabricanteNormalizado: fabricante,
      apresentacaoNormalizada: apresentacao,
      tokensDistintivos,
      familiaComparavel: montarFamiliaComparavelProduto(p.nomeProduto, p.grupo),
      tokensExclusivos: [],
    });
  };

  const gruposIdsSubgrupo = new Set<string>();
  if (Array.isArray(cotacaoBiblioteca.subgrupo?.grupos)) {
    for (const g of cotacaoBiblioteca.subgrupo.grupos) {
      if (g.id) gruposIdsSubgrupo.add(String(g.id).trim());
      adiciona({
        codigo: String(g.id || ''),
        nomeProduto: String(g.nome || ''),
        grupo: String(g.nome || ''),
        fabricante: '',
        apresentacao: String(g.descricao || ''),
      });
    }
  }

  // Enriquece com produtos cadastrados no catálogo de estoque associados a esses grupos
  if (typeof localStorage !== 'undefined') {
    try {
      const rawConfig = localStorage.getItem('estoque-configuracoes');
      if (rawConfig) {
        const parsed = JSON.parse(rawConfig);
        const itens = Array.isArray(parsed?.itens) ? parsed.itens : [];
        for (const item of itens) {
          const itemGrupoId = String(item.grupoId || '').trim();
          if (gruposIdsSubgrupo.has(itemGrupoId) || !gruposIdsSubgrupo.size) {
            const grupoNome = cotacaoBiblioteca.subgrupo?.grupos?.find((g) => g.id === itemGrupoId)?.nome || item.classificacao || '';
            adiciona({
              codigo: String(item.codigo || ''),
              nomeProduto: String(item.produto || ''),
              grupo: grupoNome,
              fabricante: String(item.fornecedor || ''),
              apresentacao: String(item.apresentacao || item.unidadesPorConteudo || ''),
            });
          }
        }
      }
    } catch {
      // fallback silencioso se não conseguir ler storage
    }
  }

  if (produtos.length === 0 && String(cotacaoBiblioteca.nome || '').trim()) {
    adiciona({
      codigo: String(cotacaoBiblioteca.id || ''),
      nomeProduto: String(cotacaoBiblioteca.nome || ''),
      grupo: String(cotacaoBiblioteca.subgrupo?.nome || ''),
      fabricante: '',
      apresentacao: '',
    });
  }

  const produtosPorFamilia = new Map<string, ProdutoCotacaoReferencia[]>();
  for (const produto of produtos) {
    if (!produto.familiaComparavel) continue;
    const familiaAtual = produtosPorFamilia.get(produto.familiaComparavel) || [];
    familiaAtual.push(produto);
    produtosPorFamilia.set(produto.familiaComparavel, familiaAtual);
  }
  for (const familia of produtosPorFamilia.values()) {
    if (familia.length <= 1) continue;
    for (const produto of familia) {
      produto.tokensExclusivos = produto.tokensDistintivos.filter((token) =>
        familia.every((concorrente) => concorrente === produto || !concorrente.tokensDistintivos.includes(token)),
      );
    }
  }

  return {
    lista: produtos,
    fonte: produtos.length > 0 ? 'grupos da cotação de referência' : 'cotação de referência',
    metadados: {
      id: cotacaoBiblioteca.id,
      nome: String(cotacaoBiblioteca.nome || ''),
      subgrupoNome: String(cotacaoBiblioteca.subgrupo?.nome || ''),
    },
  };
};

const LIMIAR_MIN_HITS_DEFAULT = 2;
const LIMIAR_MIN_SCORE_DEFAULT = 0.20;
const LIMIAR_MIN_PCT_CATALOGO_DEFAULT = 0.25;
const LIMIAR_MIN_PCT_LINHA_DEFAULT = 0.10;

export const filtrarLinhasPdfPorCotacaoReferencia = (
  params: {
    cotacaoPdfId?: string;
    linhas: Array<{ id: string; pagina: number; texto: string }>;
    limiarMinimoHits?: number;
    limiarMinimoScore?: number;
    limiarMinimoPctCatalogo?: number;
    limiarMinimoPctLinha?: number;
  },
): FiltroPorPalavraChaveResultado => {
  const {
    cotacaoPdfId,
    linhas,
    limiarMinimoHits = LIMIAR_MIN_HITS_DEFAULT,
    limiarMinimoScore = LIMIAR_MIN_SCORE_DEFAULT,
    limiarMinimoPctCatalogo = LIMIAR_MIN_PCT_CATALOGO_DEFAULT,
    limiarMinimoPctLinha = LIMIAR_MIN_PCT_LINHA_DEFAULT,
  } = params;

  const vazia: FiltroPorPalavraChaveResultado = {
    cotaçãoReferência: null,
    palavrasChaveTotal: 0,
    linhaAnalisadas: 0,
    linhasMantidas: [],
    linhasDescartadas: [],
    executado: false,
    mensagem: '',
    necessitaVincularCotacao: false,
    regras: {
      limiarMinHits: limiarMinimoHits,
      limiarMinScore: limiarMinimoScore,
      limiarMinPctCatalogo: limiarMinimoPctCatalogo,
      limiarMinPctLinha: limiarMinimoPctLinha,
    },
  };

  if (!String(cotacaoPdfId || '').trim()) {
    return {
      ...vazia,
      executado: false,
      necessitaVincularCotacao: true,
      mensagem:
        'Cotação de referência não vinculada. Selecione uma cotação no campo "Cotação (referência)" antes de importar o PDF do fornecedor para ativar a filtragem automática por palavras-chave.',
    };
  }

  const { lista: produtosRef, fonte, metadados } = extrairProdutosReferencia(cotacaoPdfId);
  if (produtosRef.length === 0) {
    return {
      ...vazia,
      executado: true,
      necessitaVincularCotacao: false,
      cotaçãoReferência: metadados
        ? { id: metadados.id, nome: metadados.nome, subgrupoNome: metadados.subgrupoNome, totalProdutosChave: 0, fonte }
        : null,
      mensagem:
        `Cotação "${metadados?.nome || cotacaoPdfId}" não tem produtos cadastrados para busca. ` +
        'Salve pelo menos um pedido final nessa cotação, ou cadastre os grupos no subgrupo, para ativar a filtragem por palavras-chave.',
    };
  }

  const palavrasChave = Array.from(new Set(produtosRef.flatMap((p) => p.tokens)));
  const produtosPorFamilia = new Map<string, ProdutoCotacaoReferencia[]>();
  for (const produto of produtosRef) {
    if (!produto.familiaComparavel) continue;
    const familiaAtual = produtosPorFamilia.get(produto.familiaComparavel) || [];
    familiaAtual.push(produto);
    produtosPorFamilia.set(produto.familiaComparavel, familiaAtual);
  }
  const todasLinhas = Array.isArray(linhas) ? linhas : [];
  const mantidas: LinhaPdfFiltroResultado[] = [];
  const descartadas: LinhaPdfFiltroResultado[] = [];

  for (const linha of todasLinhas) {
    const texto = String(linha.texto || '');
    const textoNormalizado = normalizarTexto(texto);
    const resultado: LinhaPdfFiltroResultado = {
      linhaId: linha.id,
      pagina: linha.pagina,
      texto,
      tokensLinha: tokenizarTexto(texto),
      score: 0,
      pctCatalogo: 0,
      pctLinha: 0,
      maxHits: 0,
      totalHits: 0,
      manter: false,
      matchTokens: [],
    };

    if (!texto || LINHA_VAZIA_RXN.test(texto)) {
      resultado.manter = false;
      resultado.motivoDescarte = 'Linha vazia ou sem conteúdo.';
      descartadas.push(resultado);
      continue;
    }
    if (resultado.tokensLinha.length === 0) {
      resultado.manter = false;
      resultado.motivoDescarte = 'Nenhum token significativo (stopwords ou muito curtos).';
      descartadas.push(resultado);
      continue;
    }

    // Linhas que contêm exclusivamente ruído de proposta/documento são descartadas de imediato
    if (LINHA_RUIDO_RXN.test(texto)) {
      // Só continua se contiver explicitamente nome de algum analito ou código longo
      const temNomeForte = produtosRef.some(
        (p) =>
          (p.codigoNormalizado.length >= 4 && contemTrechoNormalizado(textoNormalizado, p.codigoNormalizado)) ||
          (p.nomeNormalizado.length >= 4 && contemTrechoNormalizado(textoNormalizado, p.nomeNormalizado)),
      );
      if (!temNomeForte) {
        resultado.manter = false;
        resultado.motivoDescarte = 'Linha com termos comerciais, endereço ou dados bancários do PDF.';
        descartadas.push(resultado);
        continue;
      }
    }

    let melhorCorrespondecia: ProdutoCotacaoReferencia | undefined;
    let melhorScore = -1;
    let melhorMaxHits = 0;
    let melhorPctCatalogo = 0;
    let melhorPctLinha = 0;
    let melhorMatch: string[] = [];
    let melhorTemMatchExato = false;
    let melhorTemMatchNgram = false;
    let melhorTemTokenDistintivo = false;
    let melhorTemTokenExclusivo = false;
    const linhaTokensFlex = tokenizarTextoFlex(textoNormalizado);

    for (const prod of produtosRef) {
      const rBase = calcularScoreFidelidadeEntreTextos(texto, prod.textoAssinatura);
      const nomeNorm = prod.nomeNormalizado;
      const grupoNorm = prod.grupoNormalizado;
      const codigoNorm = prod.codigoNormalizado;
      const matchNomeExato = nomeNorm.length >= 3 && contemTrechoNormalizado(textoNormalizado, nomeNorm);
      const matchGrupoExato = grupoNorm.length >= 3 && contemTrechoNormalizado(textoNormalizado, grupoNorm);
      const matchCodigoExato = codigoNorm.length >= 3 && contemTrechoNormalizado(textoNormalizado, codigoNorm);
      const temMatchExato = matchNomeExato || matchGrupoExato || matchCodigoExato;
      const matchTokens = [...rBase.matchTokens];
      if (matchNomeExato) matchTokens.push(`exact:nome:${nomeNorm}`);
      if (matchGrupoExato) matchTokens.push(`exact:grupo:${grupoNorm}`);
      if (matchCodigoExato) matchTokens.push(`exact:codigo:${codigoNorm}`);

      const tokensDistintivosPresentes = prod.tokensDistintivos.filter(
        (token) => linhaTokensFlex.includes(token) || contemTokenFlex(textoNormalizado, token),
      );
      const temTokenDistintivo = tokensDistintivosPresentes.length > 0;

      const concorrentesMesmaFamilia = prod.familiaComparavel ? (produtosPorFamilia.get(prod.familiaComparavel) || []) : [];
      const linhaTemTokenExclusivoProduto = prod.tokensExclusivos.some((token) =>
        linhaTokensFlex.includes(token) || contemTokenFlex(textoNormalizado, token),
      );
      const linhaTemTokenExclusivoConcorrente = concorrentesMesmaFamilia.some(
        (outro) =>
          outro.id !== prod.id &&
          outro.tokensExclusivos.some((token) => linhaTokensFlex.includes(token) || contemTokenFlex(textoNormalizado, token)),
      );
      if (linhaTemTokenExclusivoProduto) matchTokens.push(`exclusive:${prod.tokensExclusivos.join('|')}`);

      let scoreAjustado =
        rBase.score +
        (matchNomeExato ? 0.55 : 0) +
        (matchGrupoExato ? 0.40 : 0) +
        (matchCodigoExato ? 0.35 : 0) +
        (linhaTemTokenExclusivoProduto ? 0.35 : 0) +
        (temTokenDistintivo ? 0.20 * tokensDistintivosPresentes.length : 0);

      // Penalização forte se a linha bateu em token exclusivo de outro produto concorrente
      if (prod.tokensExclusivos.length > 0 && !linhaTemTokenExclusivoProduto && linhaTemTokenExclusivoConcorrente) {
        scoreAjustado -= 0.85;
      } else if (!temTokenDistintivo && !temMatchExato) {
        // Se não bateu nenhum token distintivo nem match exato, penaliza
        scoreAjustado -= 0.30;
      }

      scoreAjustado = Math.max(0, Math.min(1, scoreAjustado));
      const hitsAjustados =
        rBase.hits +
        (matchNomeExato ? 3 : 0) +
        (matchGrupoExato ? 2 : 0) +
        (matchCodigoExato ? 2 : 0) +
        (linhaTemTokenExclusivoProduto ? 2 : 0);

      const pctCatalogoAjustado = Math.min(
        1,
        Math.max(rBase.pctCatalogo, matchNomeExato ? 0.95 : 0, matchGrupoExato ? 0.75 : 0, matchCodigoExato ? 0.50 : 0),
      );
      const pctLinhaAjustado = Math.min(
        1,
        Math.max(rBase.pctLinha, matchNomeExato ? 0.25 : 0, matchGrupoExato ? 0.20 : 0, matchCodigoExato ? 0.15 : 0),
      );
      const temMatchNgram = matchTokens.some((m) => m.startsWith('ng:'));
      const melhorAtualPontuaExclusivo = Number(melhorTemTokenExclusivo);
      const candidatoPontuaExclusivo = Number(linhaTemTokenExclusivoProduto);
      const melhorAtualPontuaExato = Number(melhorTemMatchExato);
      const candidatoPontuaExato = Number(temMatchExato);

      if (
        scoreAjustado > melhorScore ||
        (scoreAjustado === melhorScore && hitsAjustados > melhorMaxHits) ||
        (scoreAjustado === melhorScore && hitsAjustados === melhorMaxHits && candidatoPontuaExato > melhorAtualPontuaExato) ||
        (scoreAjustado === melhorScore && hitsAjustados === melhorMaxHits && candidatoPontuaExato === melhorAtualPontuaExato && candidatoPontuaExclusivo > melhorAtualPontuaExclusivo)
      ) {
        melhorCorrespondecia = prod;
        melhorScore = scoreAjustado;
        melhorMaxHits = hitsAjustados;
        melhorPctCatalogo = pctCatalogoAjustado;
        melhorPctLinha = pctLinhaAjustado;
        melhorMatch = matchTokens;
        melhorTemMatchExato = temMatchExato;
        melhorTemMatchNgram = temMatchNgram;
        melhorTemTokenDistintivo = temTokenDistintivo;
        melhorTemTokenExclusivo = linhaTemTokenExclusivoProduto;
      }
    }

    resultado.maxHits = melhorMaxHits;
    resultado.totalHits = melhorMaxHits;
    resultado.score = melhorScore;
    resultado.pctCatalogo = melhorPctCatalogo;
    resultado.pctLinha = melhorPctLinha;
    resultado.matchTokens = melhorMatch;

    // Só associa diretamente o produto de referência se houver confiança genuína
    const confiavelParaAssociacao =
      melhorTemMatchExato ||
      melhorTemTokenExclusivo ||
      (melhorTemTokenDistintivo && melhorScore >= 0.22) ||
      melhorScore >= 0.35;

    if (confiavelParaAssociacao && melhorCorrespondecia) {
      resultado.correspondeProduto = melhorCorrespondecia;
    }

    const passouHits = melhorMaxHits >= limiarMinimoHits;
    const passouScore = melhorScore >= limiarMinimoScore;
    const passouPctCat = melhorPctCatalogo >= limiarMinimoPctCatalogo;
    const passouPctLinha = melhorPctLinha >= limiarMinimoPctLinha;

    const temAderenciaReal =
      melhorTemMatchExato ||
      melhorTemMatchNgram ||
      melhorTemTokenExclusivo ||
      (melhorTemTokenDistintivo && (passouScore || passouHits || passouPctLinha));

    const passou = temAderenciaReal && ((passouHits && passouScore) || passouPctCat || passouPctLinha);

    if (passou) {
      resultado.manter = true;
      mantidas.push(resultado);
      continue;
    }

    resultado.manter = false;
    const motivos: string[] = [];
    if (!temAderenciaReal) motivos.push('sem nome de produto ou analito correspondente à cotação');
    else if (!passouHits) motivos.push(`${melhorMaxHits} palavra(s) coincidente(s) (mínimo ${limiarMinimoHits})`);
    else if (!passouScore) motivos.push(`score ${(melhorScore * 100).toFixed(0)}% (mínimo ${(limiarMinimoScore * 100).toFixed(0)}%)`);
    resultado.motivoDescarte =
      'Não corresponde à cotação: ' +
      (motivos.length > 0 ? motivos.join('; ') : 'sem correspondência significativa.');
    descartadas.push(resultado);
  }

  const borderlineMantidas = 0;
  const integridadeGrupos = ((): IntegridadeGruposRelatorio | null => {
    if (!produtosRef || produtosRef.length === 0) return null;
    const gruposEsperados = new Map<string, string>();
    for (const p of produtosRef) {
      const nomeOriginal = String(p.grupo || '').trim();
      const nomeNormalizado = normalizarTexto(nomeOriginal);
      if (!nomeNormalizado) continue;
      if (!gruposEsperados.has(nomeNormalizado)) gruposEsperados.set(nomeNormalizado, nomeOriginal);
    }
    const gruposCorrespondentes = new Map<string, string>();
    const gruposPorProdutoRef = new Map<string, string>();
    for (const p of produtosRef) {
      const nomeOriginal = String(p.grupo || '').trim();
      const norm = normalizarTexto(nomeOriginal);
      if (!norm) continue;
      const idProduto = String(p.id || `${String(p.codigo || '')}|${normalizarTexto(p.nomeProduto)}`);
      gruposPorProdutoRef.set(idProduto, norm);
    }
    const produtosCorrespondentes = new Set<string>();
    for (const mantida of mantidas) {
      const prod = mantida.correspondeProduto;
      if (!prod) continue;
      const idProduto = String(prod.id || `${String(prod.codigo || '')}|${normalizarTexto(prod.nomeProduto)}`);
      produtosCorrespondentes.add(idProduto);
      const nomeOriginal = String(prod.grupo || '').trim();
      const norm = normalizarTexto(nomeOriginal);
      if (!norm) continue;
      if (!gruposCorrespondentes.has(norm)) gruposCorrespondentes.set(norm, nomeOriginal);
    }
    const gruposEsperadosNomes = Array.from(gruposEsperados.values());
    const gruposCorrespondentesNomes = Array.from(gruposCorrespondentes.values());
    const gruposFaltantes: string[] = [];
    for (const [norm, original] of gruposEsperados) {
      if (!gruposCorrespondentes.has(norm)) gruposFaltantes.push(original);
    }
    const gruposExtras: string[] = [];
    for (const [norm, original] of gruposCorrespondentes) {
      if (!gruposEsperados.has(norm)) gruposExtras.push(original);
    }
    const qtdEsperados = gruposEsperados.size;
    const qtdCorrespondentes = gruposCorrespondentes.size;
    const qtdProdutosRef = produtosRef.length;
    const qtdProdutosCorrespondentes = produtosCorrespondentes.size;
    const consistenteGrupos = qtdEsperados > 0 && qtdEsperados === qtdCorrespondentes && gruposFaltantes.length === 0 && gruposExtras.length === 0;
    const produtosFaltantes = Math.max(0, qtdProdutosRef - qtdProdutosCorrespondentes);
    const mensagem = consistenteGrupos
      ? `Integridade OK: ${qtdEsperados} grupo(s) esperado(s) = ${qtdCorrespondentes} grupo(s) correspondente(s). ${qtdProdutosCorrespondentes}/${qtdProdutosRef} produto(s) encontrado(s) no PDF.`
      : `Inconsistência: esperado ${qtdEsperados} grupo(s) e ${qtdProdutosRef} produto(s). Correspondentes: ${qtdCorrespondentes} grupo(s), ${qtdProdutosCorrespondentes} produto(s) no PDF. Faltam ${gruposFaltantes.length} grupo(s) e ${produtosFaltantes} produto(s). Extras ${gruposExtras.length} grupo(s).`;
    return {
      gruposEsperadosIds: Array.from(gruposEsperados.keys()),
      gruposEsperadosNomes,
      gruposEsperadosQuantidade: qtdEsperados,
      gruposCorrespondentes: gruposCorrespondentesNomes,
      gruposCorrespondentesQuantidade: qtdCorrespondentes,
      gruposFaltantes,
      gruposExtras,
      consistente: consistenteGrupos,
      mensagem,
    };
  })();

  const mensagem =
    mantidas.length === 0
      ? `Nenhuma linha do PDF coincidiu com os ${produtosRef.length} produto(s) da cotação "${metadados?.nome || cotacaoPdfId}" (${palavrasChave.length} palavras-chave + abreviações). Revise o PDF ou o cadastro da cotação.${integridadeGrupos && !integridadeGrupos.consistente ? ` ${integridadeGrupos.mensagem}` : ''}`
      : `Filtro por palavras-chave: ${mantidas.length}/${todasLinhas.length} linha(s) mantida(s). ${descartadas.length} descartada(s). ${borderlineMantidas > 0 ? `${borderlineMantidas} linha(s) em zona de borda foram mantidas automaticamente para revisão. ` : ''}Uso de sinônimos, abreviações, prefixos ≥3 e n-grams ativados.${integridadeGrupos ? ` ${integridadeGrupos.consistente ? 'Integridade de grupos OK.' : integridadeGrupos.mensagem}` : ''}`;

  return {
    executado: true,
    necessitaVincularCotacao: false,
    palavrasChaveTotal: palavrasChave.length,
    linhaAnalisadas: todasLinhas.length,
    linhasMantidas: mantidas,
    linhasDescartadas: descartadas,
    cotaçãoReferência: metadados
      ? {
          id: metadados.id,
          nome: metadados.nome,
          subgrupoNome: metadados.subgrupoNome,
          totalProdutosChave: produtosRef.length,
          fonte,
        }
      : null,
    mensagem,
    regras: {
      limiarMinHits: limiarMinimoHits,
      limiarMinScore: limiarMinimoScore,
      limiarMinPctCatalogo: limiarMinimoPctCatalogo,
      limiarMinPctLinha: limiarMinimoPctLinha,
    },
    integridadeGrupos,
  };
};

export type LlmMatcherCotacaoInput = {
  apiKey: string;
  modelo?: string;
  linhasCandidatas: Array<{ id: string; texto: string; pagina: number }>;
  produtosReferencia: Array<{ id: string; nome: string; grupo: string; fabricante: string; apresentacao: string }>;
  temperatura?: number;
};

export const matchLinhasComLLM = async (input: LlmMatcherCotacaoInput): Promise<Array<{ linhaId: string; aprovado: boolean; confianca: number }>> => {
  const {
    apiKey,
    modelo = 'gpt-4o-mini',
    linhasCandidatas,
    produtosReferencia,
    temperatura = 0.05,
  } = input;

  const retorno: Array<{ linhaId: string; aprovado: boolean; confianca: number }> = linhasCandidatas.map((l) => ({
    linhaId: l.id,
    aprovado: false,
    confianca: 0,
  }));

  if (!apiKey || !linhasCandidatas.length || !produtosReferencia.length) return retorno;
  if (typeof fetch !== 'function') return retorno;

  try {
    const corpo = {
      model: modelo,
      temperature: temperatura,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content:
            'Você é um auxiliar de matching 100% fiel entre linhas de um PDF de fornecedor e produtos esperados de uma cotação. ' +
            'Regras: (1) considerar ABREVIAÇÕES e SINÔNIMOS exatos para cada token (pt-br). ' +
            '(2) considerar SINÔNIMOS de fabricantes: hmg/human, bioclin/quibasa, abbott, roche/cobas, siemens/advia, beckman/coulter, mindray. ' +
            '(3) considerar SINÔNIMOS de unidades: ml/l/lt, g/kg/mg, un/und, cx, fr/frasco, amp, rl/rolo, cx2/10/20/50/100, kit/pal etc. ' +
            '(4) considerar prefixos >=3 caracteres e acrônimos 2-4 letras (GPT/ALT/TGP, GOT/AST/TGO, IFCC, PVC, OCR). ' +
            '(5) APROVAR apenas se pelo menos 2 tokens/significativos da linha correspondem a tokens de UM ÚNICO produto da cotação. ' +
            '(6) retornar JSON EXATO no formato: {resultados: [{linhaId: string, aprovado: boolean, confianca: 0..1, motivo: string}]}. ' +
            '(7) Não inventar produtos, não usar conhecimento externo além da lista fornecida. ',
        },
        {
          role: 'user',
          content: JSON.stringify({
            produtosReferencia,
            linhasPdf: linhasCandidatas,
          }),
        },
      ],
    };

    const resposta = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(corpo),
    });
    if (!resposta.ok) return retorno;
    const json = await resposta.json();
    const texto = json?.choices?.[0]?.message?.content || '{}';
    const obj = (() => {
      try { return JSON.parse(texto); } catch { return {}; }
    })();
    const arr: any[] = Array.isArray(obj.resultados) ? obj.resultados : [];
    for (const item of arr) {
      const i = retorno.findIndex((r) => r.linhaId === String(item.linhaId || ''));
      if (i === -1) continue;
      retorno[i] = {
        linhaId: String(item.linhaId || ''),
        aprovado: Boolean(item.aprovado),
        confianca: Number(item.confianca || 0),
      };
    }
  } catch {
    /* ignora erros LLM: matching local tem precedência */
  }
  return retorno;
};
