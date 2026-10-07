import {
  processarPlanilhaFaturamentoDiario,
  normalizarTexto,
  obterNomeCanonicoUnidade,
} from '../../utils/planilhaFaturamentoParser';
import type { FaturamentoDiarioUnidadeItem } from '../../services/faturamentoUnidadesService';
import { UNIDADES_WORKLAB_8188 } from './constants';
import type { ResultadoLoteWorklab, StatusArquivoUnidade, UnidadeWorklabConfig } from './types';

/**
 * Identifica o código da unidade da Matriz 8188 a partir do nome do arquivo
 */
export const identificarCodigoUnidadePorNomeArquivo = (
  nomeArquivo: string,
  unidadesConfiguradas?: UnidadeWorklabConfig[]
): string | null => {
  const limpo = nomeArquivo.toLowerCase().replace(/[\-_]/g, ' ');

  // 1. Caso especial: CFS / Cartão Fidelidade Serra Negra tem precedência estrita
  if (
    limpo.includes('sne cfs') ||
    limpo.includes('sne_cfs') ||
    limpo.includes('cfs') ||
    limpo.includes('fidelidade')
  ) {
    return 'SNE_CFS';
  }

  const lista = unidadesConfiguradas && unidadesConfiguradas.length > 0
    ? unidadesConfiguradas
    : UNIDADES_WORKLAB_8188;

  // 2. Busca por código exato de unidade (delimitado por fronteiras de palavra ou underline)
  for (const u of lista) {
    if (u.codigo === 'SNE_CFS') continue;
    const cod = u.codigo.toLowerCase();
    const regexCod = new RegExp(`(^|\\W|_)${cod}($|\\W|_)`, 'i');
    if (regexCod.test(limpo)) {
      return u.codigo;
    }
  }

  // 3. Busca por termo ou nome de busca configurado (mínimo 3 caracteres)
  const limpoSemEspacos = normalizarTexto(nomeArquivo);
  for (const u of lista) {
    if (u.codigo === 'SNE_CFS') continue;
    const termos = [u.termoBusca, u.nomeNFSystem, u.nomeWorklab]
      .filter(Boolean)
      .map((t) => normalizarTexto(t!).toLowerCase().trim());

    for (const t of termos) {
      if (t.length >= 3 && (limpo.includes(t) || limpoSemEspacos.includes(t))) {
        return u.codigo;
      }
    }
  }

  // 4. Fallback das 9 siglas originais com regex específicas
  const matches: Array<{ regex: RegExp; codigo: string }> = [
    { regex: /\b(sne|serra negra)\b/i, codigo: 'SNE' },
    { regex: /\b(cac|cacimba)\b/i, codigo: 'CAC' },
    { regex: /\b(det|detran)\b/i, codigo: 'DET' },
    { regex: /\b(jtb|jatoba)\b/i, codigo: 'JTB' },
    { regex: /\b(sbg|sabugi)\b/i, codigo: 'SBG' },
    { regex: /\b(vis|vista serrana|vista)\b/i, codigo: 'VIS' },
    { regex: /\b(sje|espinharas)\b/i, codigo: 'SJE' },
    { regex: /\b(con|condado)\b/i, codigo: 'CON' },
    { regex: /\b(mtz|matriz)\b/i, codigo: 'MTZ' },
  ];

  for (const m of matches) {
    if (m.regex.test(limpo)) {
      return m.codigo;
    }
  }

  return null;
};

/**
 * Processa um lote completo de arquivos do Worklab para a Matriz 8188
 */
export const processarLoteArquivosWorklab = async (
  arquivos: FileList | File[],
  nomesUnidadesCadastradas: string[],
  anoPadrao: number,
  mesPadrao: number,
  unidadesParaMapear?: UnidadeWorklabConfig[]
): Promise<ResultadoLoteWorklab> => {
  const files = Array.from(arquivos);
  const listaUnidades = unidadesParaMapear && unidadesParaMapear.length > 0
    ? unidadesParaMapear
    : UNIDADES_WORKLAB_8188;

  // Inicializa mapa de status com as unidades mapeadas
  const statusUnidades: Record<string, StatusArquivoUnidade> = {};
  for (const u of listaUnidades) {
    statusUnidades[u.codigo] = {
      codigo: u.codigo,
      nomeExibicao: u.nomeNFSystem,
      divisaoExibicao: u.divisaoNome,
      arquivoRecebido: false,
      valorTotal: 0,
      valorDinheiro: 0,
      valorPix: 0,
      valorDebito: 0,
      valorCredito: 0,
      valorOutros: 0,
      linhasQtd: 0,
    };
  }

  const erros: string[] = [];
  const itensParaGravar: FaturamentoDiarioUnidadeItem[] = [];
  const datasEncontradas = new Set<string>();

  for (const file of files) {
    try {
      let codigoDetectado = identificarCodigoUnidadePorNomeArquivo(file.name, listaUnidades);

      // Processa o arquivo individual pelo parser diário
      const res = await processarPlanilhaFaturamentoDiario(file, nomesUnidadesCadastradas, {
        anoPadrao,
        mesPadrao,
      });

      if (!res.linhas || res.linhas.length === 0) {
        erros.push(`O arquivo "${file.name}" não contém linhas de faturamento válidas.`);
        continue;
      }

      // Se não identificou pelo nome do arquivo, tenta identificar pelo conteúdo da primeira linha
      if (!codigoDetectado) {
        const uNome = res.linhas[0].unidadeIdentificada || res.linhas[0].unidadeOriginal;
        const norm = normalizarTexto(uNome);
        const match = listaUnidades.find((cfg) => {
          if (cfg.codigo === 'SNE_CFS') return false;
          const tBusca = normalizarTexto(cfg.termoBusca || cfg.nomeWorklab || cfg.nomeNFSystem);
          return norm.includes(tBusca) || tBusca.includes(norm);
        });
        if (match) {
          codigoDetectado = match.codigo;
        }
      }

      if (!codigoDetectado) {
        erros.push(`Não foi possível associar o arquivo "${file.name}" a nenhuma das ${listaUnidades.length} unidades mapeadas da Matriz 8188.`);
        continue;
      }

      const configUnidade = listaUnidades.find((u) => u.codigo === codigoDetectado);
      if (!configUnidade) continue;

      // Consolida totais do arquivo
      const valorTotal = Math.round(res.linhas.reduce((acc, l) => acc + (l.valorTotal || 0), 0) * 100) / 100;
      const valorDinheiro = Math.round(res.linhas.reduce((acc, l) => acc + (l.valorDinheiro || 0), 0) * 100) / 100;
      const valorPix = Math.round(res.linhas.reduce((acc, l) => acc + (l.valorPix || 0), 0) * 100) / 100;
      const valorDebito = Math.round(res.linhas.reduce((acc, l) => acc + (l.valorDebito || 0), 0) * 100) / 100;
      const valorCredito = Math.round(res.linhas.reduce((acc, l) => acc + (l.valorCredito || 0), 0) * 100) / 100;
      const valorOutros = Math.round(res.linhas.reduce((acc, l) => acc + (l.valorOutros || 0), 0) * 100) / 100;

      // Obtém data de referência da linha
      const primeiraLinha = res.linhas[0];
      const dataIso = primeiraLinha.data || `${anoPadrao}-${String(mesPadrao).padStart(2, '0')}-01`;
      const partes = dataIso.split('-');
      const anoItem = parseInt(partes[0], 10) || anoPadrao;
      const mesItem = parseInt(partes[1], 10) || mesPadrao;
      const diaItem = parseInt(partes[2], 10) || 1;
      datasEncontradas.add(dataIso);

      // Atualiza status da unidade
      statusUnidades[codigoDetectado] = {
        codigo: codigoDetectado,
        nomeExibicao: configUnidade.nomeNFSystem,
        divisaoExibicao: configUnidade.divisaoNome,
        arquivoRecebido: true,
        nomeArquivo: file.name,
        dataDetectada: dataIso,
        diaDetectado: diaItem,
        valorTotal,
        valorDinheiro,
        valorPix,
        valorDebito,
        valorCredito,
        valorOutros,
        linhasQtd: res.linhas.length,
      };

      // Cria o item canônico de faturamento diário
      const ehSNE_CFS = codigoDetectado === 'SNE_CFS';
      const canonU = obterNomeCanonicoUnidade(configUnidade.nomeNFSystem);
      const divId = ehSNE_CFS ? 'div_2' : undefined;
      const divNome = ehSNE_CFS ? 'CARTÃO FIDELIDADE - SN' : undefined;
      const divIndex = ehSNE_CFS ? 1 : 0;
      const idCanonico = ehSNE_CFS
        ? `fatdia_${dataIso}_${normalizarTexto(canonU)}__div_2`
        : `fatdia_${dataIso}_${normalizarTexto(canonU)}__geral`;

      itensParaGravar.push({
        id: idCanonico,
        ano: anoItem,
        mes: mesItem,
        dia: diaItem,
        data: dataIso,
        unidadeNome: canonU,
        divisaoId: divId,
        divisaoNome: divNome,
        divisaoIndex: divIndex,
        valorTotal,
        valorDinheiro,
        valorPix,
        valorDebito,
        valorCredito,
        valorOutros,
        nomeArquivoOrigem: file.name,
        importadoEm: new Date().toISOString(),
      });
    } catch (err: any) {
      erros.push(`Erro ao processar "${file.name}": ${err?.message || 'Arquivo corrompido ou formato inválido'}`);
    }
  }

  // Agrega totais de todas as unidades reconhecidas
  let totalGeral = 0;
  let totalDinheiro = 0;
  let totalPix = 0;
  let totalDebito = 0;
  let totalCredito = 0;
  let totalOutros = 0;
  let totalReconhecidos = 0;

  Object.values(statusUnidades).forEach((st) => {
    if (st.arquivoRecebido) {
      totalReconhecidos++;
      totalGeral += st.valorTotal;
      totalDinheiro += st.valorDinheiro;
      totalPix += st.valorPix;
      totalDebito += st.valorDebito;
      totalCredito += st.valorCredito;
      totalOutros += st.valorOutros;
    }
  });

  const arrayDatas = Array.from(datasEncontradas).sort();
  const dataReferencia = arrayDatas.length > 0 ? arrayDatas[0] : undefined;
  let anoRef: number | undefined;
  let mesRef: number | undefined;
  if (dataReferencia) {
    const p = dataReferencia.split('-');
    anoRef = parseInt(p[0], 10);
    mesRef = parseInt(p[1], 10);
  }

  return {
    statusUnidades,
    totalArquivos: files.length,
    totalReconhecidos,
    totalGeral: Math.round(totalGeral * 100) / 100,
    totalDinheiro: Math.round(totalDinheiro * 100) / 100,
    totalPix: Math.round(totalPix * 100) / 100,
    totalDebito: Math.round(totalDebito * 100) / 100,
    totalCredito: Math.round(totalCredito * 100) / 100,
    totalOutros: Math.round(totalOutros * 100) / 100,
    dataReferencia,
    anoReferencia: anoRef || anoPadrao,
    mesReferencia: mesRef || mesPadrao,
    itensParaGravar,
    erros,
  };
};
