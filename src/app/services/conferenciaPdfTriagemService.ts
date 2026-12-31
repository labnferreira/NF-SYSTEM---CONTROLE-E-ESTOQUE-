import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import { amostrasListEvents, amostrasListUnits, type AmostrasSampleEvent, type AmostrasUnit } from '../utils/amostrasApi';
import { obterNomeCanonicoUnidade, normalizarTexto } from '../utils/planilhaFaturamentoParser';
import { buildAuthHeaders } from '../utils/requestAuth';
import { getSession } from '../utils/session';
import { listarUnidades, type UnidadeResumo } from '../utils/unidadesApi';
import { obterColetas, sincronizarColetasRemotas } from './coletaService';
import type { ColetaAtendimento } from '../types/coleta';

// Configura o worker local empacotado pelo Vite (100% compatível com produção na Vercel)
if (typeof window !== 'undefined' && pdfjsLib.GlobalWorkerOptions) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
}

const API_BASE = `https://${projectId}.supabase.co/functions/v1/server`;

export interface EtiquetaWorklabExtraida {
  codigo_etiqueta: string;
  atendimento_id: string;
  paciente: string;
  data_nascimento: string;
  unidade_sigla: string;
  material: string;
  exames: string[];
  quantidade_tubos: number;
  pagina?: number;
}

export interface PaginaPdfTexto {
  pagina: number;
  texto: string;
}

export interface ResultadoExtracaoPdf {
  data_referencia: string;
  total_paginas: number;
  paginas_com_texto: number;
  paginas_cobertas: number;
  total_lotes: number;
  total_etiquetas_brutas: number;
  etiquetas: EtiquetaWorklabExtraida[];
}

export interface ComparacaoUnidadeConferencia {
  unidade_sigla: string;
  unidade_nome: string;
  unidade_slug: string;
  total_etiquetas_pdf: number;
  total_tubos_pdf: number;
  total_cadastradas_amostras: number;
  total_tubos_cadastrados: number;
  total_pendentes: number;
  total_tubos_pendentes: number;
  etiquetas_cadastradas: EtiquetaWorklabExtraida[];
  etiquetas_pendentes: EtiquetaWorklabExtraida[];
  eh_matriz: boolean;
}

export interface RelatorioConferenciaPdfTriagem {
  data_referencia: string;
  data_inicio: string;
  data_fim: string;
  ignorar_matriz: boolean;
  total_etiquetas_pdf: number;
  total_tubos_pdf: number;
  total_etiquetas_consideradas: number;
  total_tubos_considerados: number;
  total_etiquetas_matriz: number;
  total_tubos_matriz: number;
  total_cadastradas: number;
  total_tubos_cadastrados: number;
  total_pendentes: number;
  total_tubos_pendentes: number;
  unidades: ComparacaoUnidadeConferencia[];
  unidade_matriz: ComparacaoUnidadeConferencia | null;
  gerado_em: string;
}

export interface AlertaEtiquetasPendentesUnidade {
  id: string;
  matriz_slug: string;
  data_referencia: string;
  unidade_sigla: string;
  unidade_nome: string;
  unidade_slug: string;
  total_pendentes: number;
  total_tubos_pendentes: number;
  etiquetas_pendentes: EtiquetaWorklabExtraida[];
  observacao?: string;
  criado_por_nome: string;
  criado_por_email: string;
  criado_em: string;
  status: 'pendente' | 'ciente';
  ciente_por_nome?: string;
  ciente_por_email?: string;
  ciente_em?: string;
  usuarios_notificados?: number;
}

const getHeaders = () => ({
  'Content-Type': 'application/json',
  Authorization: `Bearer ${publicAnonKey}`,
  ...buildAuthHeaders(),
});

// =============================================================================
// 1. Extração de texto client-side por página com pdfjs-dist
// =============================================================================

export async function extrairTextoPdfPorPagina(
  file: File,
  onProgress?: (paginaAtual: number, totalPaginas: number) => void
): Promise<{ totalPaginas: number; paginas: PaginaPdfTexto[] }> {
  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) });
  const pdf = await loadingTask.promise;
  const totalPaginas = pdf.numPages;
  const paginas: PaginaPdfTexto[] = [];

  for (let num = 1; num <= totalPaginas; num += 1) {
    const page = await pdf.getPage(num);
    const textContent = await page.getTextContent();
    const rawItems = (textContent.items || []) as Array<any>;

    // Reconstrói texto preservando ordem natural + quebras de linha (suporta etiquetas horizontais e rotacionadas do TCPDF)
    const partesOrdenadas: string[] = [];
    let linhaAtual = '';
    let ultimoY: number | null = null;

    for (const rawItem of rawItems) {
      const str = String(rawItem?.str ?? '');
      const hasEOL = Boolean(rawItem?.hasEOL);
      const transform = Array.isArray(rawItem?.transform) ? rawItem.transform : null;
      const y = transform ? Number(transform[5]) : null;

      if (ultimoY !== null && y !== null && Math.abs(ultimoY - y) > 3.5 && linhaAtual.trim()) {
        partesOrdenadas.push(linhaAtual.replace(/\s+/g, ' ').trim());
        linhaAtual = '';
      }

      if (str) {
        linhaAtual = linhaAtual ? `${linhaAtual} ${str}` : str;
      }

      if (hasEOL && linhaAtual.trim()) {
        partesOrdenadas.push(linhaAtual.replace(/\s+/g, ' ').trim());
        linhaAtual = '';
      }

      if (y !== null) {
        ultimoY = y;
      }
    }

    if (linhaAtual.trim()) {
      partesOrdenadas.push(linhaAtual.replace(/\s+/g, ' ').trim());
    }

    let textoPagina = partesOrdenadas.filter(Boolean).join('\n');

    // Fallback bruto caso algum item tenha sido ignorado
    if (!textoPagina.trim() && rawItems.length > 0) {
      textoPagina = rawItems
        .map((it) => String(it?.str || '').trim())
        .filter(Boolean)
        .join(' ');
    }

    paginas.push({ pagina: num, texto: textoPagina });
    onProgress?.(num, totalPaginas);
  }

  return { totalPaginas, paginas };
}

export function dividirPaginasEmLotes(
  paginas: PaginaPdfTexto[],
  tamanhoLote = 8,
  maxCaracteresPorLote = 8000
): PaginaPdfTexto[][] {
  const tamanhoSeguro = Math.max(1, Math.min(50, Math.floor(tamanhoLote)));
  const lotes: PaginaPdfTexto[][] = [];
  let loteAtual: PaginaPdfTexto[] = [];
  let charsAtual = 0;

  for (const pag of paginas) {
    const len = pag.texto.length;
    const estouraPaginas = loteAtual.length >= tamanhoSeguro;
    const estouraChars = loteAtual.length > 0 && charsAtual + len > maxCaracteresPorLote;

    if (estouraPaginas || estouraChars) {
      lotes.push(loteAtual);
      loteAtual = [];
      charsAtual = 0;
    }
    loteAtual.push(pag);
    charsAtual += len;
  }

  if (loteAtual.length > 0) {
    lotes.push(loteAtual);
  }
  return lotes;
}

// =============================================================================
// 2. Normalização, Herança de Unidade e Deduplicação Cross-Lote
// =============================================================================

const TERMOS_INVALIDOS_UNIDADE = new Set([
  'U113',
  'REC',
  'RECR1',
  'ALP',
  'ALPR1',
  'APOIO',
  'DB',
  'PARDINI',
  'ALVARO',
  'LAB',
  'SORO',
  'URI',
  'URINA',
  'SANTOT',
  'PLASMA',
  'FEZES',
  'SWAB',
  'EDTA',
  'ROXO',
  'CINZA',
  'AZUL',
  'AMARELO',
  'SEMUNIDADE',
]);

export const sanitizarUnidadeSigla = (siglaRaw?: string): string => {
  const limpa = String(siglaRaw || '')
    .replace(/^uni\s*:\s*/i, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .trim()
    .toUpperCase();
  if (!limpa) return '';
  if (/\d/.test(limpa)) return '';
  if (limpa.length < 2 || limpa.length > 5) return '';
  if (TERMOS_INVALIDOS_UNIDADE.has(limpa)) return '';
  return limpa;
};

const TERMOS_INVALIDOS_PACIENTE = new Set([
  'SANTOT',
  'SANGUE TOTAL',
  'SANGUETOTAL',
  'SORO',
  'URI',
  'URINA',
  'PLASMA',
  'FEZES',
  'SWAB',
  'LCR',
  'SALIVA',
  'EDTA',
  'CITRATO',
  'FLUORETO',
  'HEPARINA',
  'ROXO',
  'CINZA',
  'AZUL',
  'AMARELO',
  'VERDE',
  'BRANCO',
  'BIOANALISE',
  'APOIO',
  'TBAMAR',
  'TBACBO',
  'FRHEM',
  'BACTAL',
  'DB',
  'PARDINI',
  'ALVARO',
  'HEMOGRAMA',
]);

export const sanitizarNomePaciente = (nomeRaw?: string): string => {
  const limpo = String(nomeRaw || '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
  if (!limpo) return '';
  const semAcento = limpo
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  if (TERMOS_INVALIDOS_PACIENTE.has(semAcento)) return '';
  if (!semAcento.includes(' ') && (semAcento.length <= 7 || /\d/.test(semAcento))) {
    return '';
  }
  return limpo;
};

const escolherMelhorNomePaciente = (atual: string | undefined, candidato: string): string => {
  if (!candidato) return atual || '';
  if (!atual) return candidato;
  const palavrasAtual = atual.split(' ').filter(Boolean).length;
  const palavrasCand = candidato.split(' ').filter(Boolean).length;
  if (palavrasCand > palavrasAtual) return candidato;
  if (palavrasCand === palavrasAtual && candidato.length > atual.length) return candidato;
  return atual;
};

const normalizarPacienteChave = (nome?: string): string =>
  String(nome || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();

export const normalizarAtendimentoId = (
  atendimentoRaw?: string,
  codigoEtiqueta?: string
): string => {
  const digitsAtend = String(atendimentoRaw || '').replace(/\D/g, '');
  if (digitsAtend.length === 7 && digitsAtend.startsWith('0')) {
    return digitsAtend.slice(1);
  }
  if (digitsAtend.length >= 6) {
    return digitsAtend.slice(0, 6);
  }
  const digitsCod = String(codigoEtiqueta || '').replace(/\D/g, '');
  if (digitsCod.length === 8) {
    return digitsCod.slice(0, 6);
  }
  if (digitsCod.length === 7 && digitsCod.startsWith('0')) {
    return digitsCod.slice(1);
  }
  return digitsAtend || digitsCod.slice(0, 6);
};

export function consolidarEtiquetasExtraidas(
  etiquetasBrutas: Partial<EtiquetaWorklabExtraida>[]
): EtiquetaWorklabExtraida[] {
  const limpas: EtiquetaWorklabExtraida[] = [];

  for (const item of etiquetasBrutas || []) {
    const codigo = String(item?.codigo_etiqueta || '')
      .replace(/\s+/g, '')
      .trim();
    if (!codigo) continue;

    const atendimentoId = normalizarAtendimentoId(item?.atendimento_id, codigo);
    const paciente = sanitizarNomePaciente(item?.paciente);
    const dataNasc = String(item?.data_nascimento || '').trim();
    const unidadeSigla = sanitizarUnidadeSigla(item?.unidade_sigla);
    const material = String(item?.material || '').trim();
    const exames = Array.isArray(item?.exames)
      ? Array.from(
          new Set(
            item.exames
              .map((e) => String(e || '').trim().toUpperCase())
              .filter(Boolean)
          )
        )
      : [];
    const qtdRaw = Number(item?.quantidade_tubos);
    const quantidadeTubos =
      Number.isFinite(qtdRaw) && qtdRaw >= 1 ? Math.floor(qtdRaw) : 1;
    const paginaNum = Number(item?.pagina);

    limpas.push({
      codigo_etiqueta: codigo,
      atendimento_id: atendimentoId,
      paciente,
      data_nascimento: dataNasc,
      unidade_sigla: unidadeSigla,
      material,
      exames,
      quantidade_tubos: quantidadeTubos,
      ...(Number.isFinite(paginaNum) && paginaNum > 0 ? { pagina: Math.floor(paginaNum) } : {}),
    });
  }

  // Herança de unidade (Padrão 2 Apoio sem "Uni:" herda de mesmo atendimento_id ou mesmo paciente)
  const unidadePorAtendimento = new Map<string, string>();
  const unidadePorPaciente = new Map<string, string>();
  const pacientePorAtendimento = new Map<string, string>();
  const nascPorAtendimento = new Map<string, string>();

  for (const et of limpas) {
    if (et.atendimento_id && et.unidade_sigla && !unidadePorAtendimento.has(et.atendimento_id)) {
      unidadePorAtendimento.set(et.atendimento_id, et.unidade_sigla);
    }
    const pacKey = normalizarPacienteChave(et.paciente);
    if (pacKey && et.unidade_sigla && !unidadePorPaciente.has(pacKey)) {
      unidadePorPaciente.set(pacKey, et.unidade_sigla);
    }
    if (et.atendimento_id && et.paciente) {
      const melhor = escolherMelhorNomePaciente(
        pacientePorAtendimento.get(et.atendimento_id),
        et.paciente
      );
      if (melhor) pacientePorAtendimento.set(et.atendimento_id, melhor);
    }
    if (et.atendimento_id && et.data_nascimento && !nascPorAtendimento.has(et.atendimento_id)) {
      nascPorAtendimento.set(et.atendimento_id, et.data_nascimento);
    }
  }

  // Deduplicação por codigo_etiqueta somando quantidade_tubos e unindo exames
  const porCodigo = new Map<string, EtiquetaWorklabExtraida>();

  for (const et of limpas) {
    const pacKey = normalizarPacienteChave(et.paciente);
    const unidadeResolvida =
      et.unidade_sigla ||
      (et.atendimento_id ? unidadePorAtendimento.get(et.atendimento_id) : '') ||
      (pacKey ? unidadePorPaciente.get(pacKey) : '') ||
      '';
    const pacienteResolvido = escolherMelhorNomePaciente(
      et.paciente,
      et.atendimento_id ? pacientePorAtendimento.get(et.atendimento_id) || '' : ''
    );
    const nascResolvida =
      et.data_nascimento ||
      (et.atendimento_id ? nascPorAtendimento.get(et.atendimento_id) : '') ||
      '';

    // Se o código for apenas o atendimento_id (<=6 dígitos), inclui o material na chave para não fundir tubos diferentes do mesmo paciente
    const codigoUpper = et.codigo_etiqueta.toUpperCase();
    const chaveCodigo =
      codigoUpper.length <= 6 && et.material
        ? `${codigoUpper}__${normalizarTexto(et.material)}`
        : codigoUpper;
    const existente = porCodigo.get(chaveCodigo);
    if (!existente) {
      porCodigo.set(chaveCodigo, {
        ...et,
        unidade_sigla: unidadeResolvida,
        paciente: pacienteResolvido,
        data_nascimento: nascResolvida,
      });
    } else {
      existente.quantidade_tubos += et.quantidade_tubos;
      if (!existente.unidade_sigla && unidadeResolvida) {
        existente.unidade_sigla = unidadeResolvida;
      }
      if (!existente.paciente && pacienteResolvido) {
        existente.paciente = pacienteResolvido;
      }
      if (!existente.data_nascimento && nascResolvida) {
        existente.data_nascimento = nascResolvida;
      }
      if (!existente.material && et.material) {
        existente.material = et.material;
      }
      existente.exames = Array.from(new Set([...existente.exames, ...et.exames]));
    }
  }

  // 3b. Herança complementar para etiquetas de apoio que só possuem exames terceirizados (sem etiqueta BIOANALISE no mesmo atendimento):
  // - Se todas as etiquetas com unidade do PDF forem da mesma unidade, aplica essa unidade.
  // - Caso haja múltiplas unidades no PDF, herda pela vizinhança de número de página (ou atendimento_id mais próximo).
  const etiquetasFinais = Array.from(porCodigo.values());
  const unidadesIdentificadasSet = new Set<string>();
  const comUnidadeOrdenadasPagina: Array<{ pagina: number; atendimentoNum: number; sigla: string }> = [];

  for (const et of etiquetasFinais) {
    if (et.unidade_sigla) {
      unidadesIdentificadasSet.add(et.unidade_sigla);
      const atdNum = Number(String(et.atendimento_id || '').replace(/\D/g, ''));
      comUnidadeOrdenadasPagina.push({
        pagina: Number(et.pagina) || 0,
        atendimentoNum: Number.isFinite(atdNum) ? atdNum : 0,
        sigla: et.unidade_sigla,
      });
    }
  }

  if (unidadesIdentificadasSet.size === 1) {
    const unicaSigla = Array.from(unidadesIdentificadasSet)[0];
    for (const et of etiquetasFinais) {
      if (!et.unidade_sigla) {
        et.unidade_sigla = unicaSigla;
      }
    }
  } else if (comUnidadeOrdenadasPagina.length > 0) {
    const comPagina = comUnidadeOrdenadasPagina
      .filter((x) => x.pagina > 0)
      .sort((a, b) => a.pagina - b.pagina);
    const comAtendimento = comUnidadeOrdenadasPagina
      .filter((x) => x.atendimentoNum > 0)
      .sort((a, b) => a.atendimentoNum - b.atendimentoNum);

    for (const et of etiquetasFinais) {
      if (et.unidade_sigla) continue;

      // 1) Tenta vizinhança de página no PDF (WorkLab imprime sequencialmente por unidade)
      const pag = Number(et.pagina) || 0;
      if (pag > 0 && comPagina.length > 0) {
        let anterior: { pagina: number; sigla: string } | null = null;
        let posterior: { pagina: number; sigla: string } | null = null;
        for (const item of comPagina) {
          if (item.pagina <= pag) anterior = item;
          if (item.pagina >= pag && !posterior) posterior = item;
        }
        if (anterior && posterior && anterior.sigla === posterior.sigla) {
          et.unidade_sigla = anterior.sigla;
          continue;
        }
        if (anterior && posterior) {
          et.unidade_sigla =
            pag - anterior.pagina <= posterior.pagina - pag ? anterior.sigla : posterior.sigla;
          continue;
        }
        if (anterior) {
          et.unidade_sigla = anterior.sigla;
          continue;
        }
        if (posterior) {
          et.unidade_sigla = posterior.sigla;
          continue;
        }
      }

      // 2) Fallback: atendimento_id numericamente mais próximo
      const atdNum = Number(String(et.atendimento_id || '').replace(/\D/g, ''));
      if (atdNum > 0 && comAtendimento.length > 0) {
        let melhor = comAtendimento[0];
        let menorDist = Math.abs(atdNum - melhor.atendimentoNum);
        for (const item of comAtendimento) {
          const d = Math.abs(atdNum - item.atendimentoNum);
          if (d < menorDist) {
            menorDist = d;
            melhor = item;
          }
        }
        et.unidade_sigla = melhor.sigla;
      }
    }
  }

  return etiquetasFinais;
}

// =============================================================================
// 3. Envio em lotes (40–50 páginas) para a Supabase Edge Function com IA
// =============================================================================

async function enviarLoteComAutoSplit(
  lote: PaginaPdfTexto[],
  indiceLote: number,
  totalLotes: number,
  signal?: AbortSignal
): Promise<{
  data_referencia: string;
  etiquetas: EtiquetaWorklabExtraida[];
  paginas_cobertas: number;
  total_bruto_lote: number;
}> {
  if (signal?.aborted) {
    throw new Error('Processamento cancelado pelo usuário.');
  }

  const res = await fetch(`${API_BASE}/coleta/conferencia-pdf/extrair`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify({
      paginas: lote,
      indiceLote,
      totalLotes,
    }),
    signal,
  });

  const data = await res.json().catch(() => ({}));
  if (res.ok && data?.ok) {
    const etiquetas = Array.isArray(data?.etiquetas)
      ? (data.etiquetas as EtiquetaWorklabExtraida[])
      : [];
    return {
      data_referencia: String(data?.data_referencia || '').trim(),
      etiquetas,
      paginas_cobertas: Number(data?.paginas_cobertas ?? lote.length),
      total_bruto_lote: Number(data?.total_bruto_lote ?? etiquetas.length),
    };
  }

  const msgErro = String(
    data?.error || `Falha ao processar o lote ${indiceLote}/${totalLotes} na IA (HTTP ${res.status}).`
  );

  // Se o lote deu timeout ou erro de tamanho/JSON e tem mais de 1 página, divide ao meio e reprocessa automaticamente
  const podeDividir =
    lote.length > 1 &&
    (res.status === 502 ||
      res.status === 504 ||
      res.status === 500 ||
      /timeout|tempo limite|json|token|limit/i.test(msgErro));

  if (podeDividir) {
    const meio = Math.ceil(lote.length / 2);
    const parte1 = await enviarLoteComAutoSplit(lote.slice(0, meio), indiceLote, totalLotes, signal);
    const parte2 = await enviarLoteComAutoSplit(lote.slice(meio), indiceLote, totalLotes, signal);
    return {
      data_referencia: parte1.data_referencia || parte2.data_referencia,
      etiquetas: [...parte1.etiquetas, ...parte2.etiquetas],
      paginas_cobertas: parte1.paginas_cobertas + parte2.paginas_cobertas,
      total_bruto_lote: parte1.total_bruto_lote + parte2.total_bruto_lote,
    };
  }

  throw new Error(msgErro);
}

export async function extrairEtiquetasPdfEmLotes(
  paginas: PaginaPdfTexto[],
  opcoes?: {
    tamanhoLote?: number;
    concorrencia?: number;
    onLoteProgress?: (loteAtual: number, totalLotes: number, etiquetasAcumuladas: number) => void;
    signal?: AbortSignal;
  }
): Promise<ResultadoExtracaoPdf> {
  const paginasComTexto = paginas.filter((p) => p.texto.trim().length > 0);
  const lotes = dividirPaginasEmLotes(paginasComTexto, opcoes?.tamanhoLote ?? 8, 8000);

  const todasEtiquetasBrutas: EtiquetaWorklabExtraida[] = [];
  const datasDetectadas = new Map<string, number>();
  let lotesConcluidos = 0;
  let paginasCobertasTotal = 0;
  let totalBrutoAcumulado = 0;
  let proximoIndice = 0;
  const concorrencia = Math.max(1, Math.min(4, opcoes?.concorrencia ?? 4));

  const executarWorker = async () => {
    while (proximoIndice < lotes.length) {
      const idx = proximoIndice;
      proximoIndice += 1;
      const lote = lotes[idx];

      const resultadoLote = await enviarLoteComAutoSplit(
        lote,
        idx + 1,
        lotes.length,
        opcoes?.signal
      );

      if (/^\d{4}-\d{2}-\d{2}$/.test(resultadoLote.data_referencia)) {
        datasDetectadas.set(
          resultadoLote.data_referencia,
          (datasDetectadas.get(resultadoLote.data_referencia) || 0) + 1
        );
      }

      todasEtiquetasBrutas.push(...resultadoLote.etiquetas);
      paginasCobertasTotal += resultadoLote.paginas_cobertas;
      totalBrutoAcumulado += resultadoLote.total_bruto_lote;
      lotesConcluidos += 1;
      opcoes?.onLoteProgress?.(lotesConcluidos, lotes.length, totalBrutoAcumulado);
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(concorrencia, Math.max(1, lotes.length)) }, () =>
      executarWorker()
    )
  );

  // Consolidação cross-lote (herança de unidade entre lotes + deduplicação global)
  const etiquetasConsolidadas = consolidarEtiquetasExtraidas(todasEtiquetasBrutas);

  // Data de referência predominante entre os lotes
  let dataPredominante = '';
  let maiorFreq = 0;
  for (const [dt, freq] of datasDetectadas.entries()) {
    if (freq > maiorFreq) {
      maiorFreq = freq;
      dataPredominante = dt;
    }
  }

  return {
    data_referencia: dataPredominante,
    total_paginas: paginas.length,
    paginas_com_texto: paginasComTexto.length,
    paginas_cobertas: Math.min(paginasComTexto.length, paginasCobertasTotal),
    total_lotes: lotes.length,
    total_etiquetas_brutas: totalBrutoAcumulado,
    etiquetas: etiquetasConsolidadas,
  };
}

// =============================================================================
// 4. Comparação Sequencial (Unidade após Unidade) contra Amostras do Dia
// =============================================================================

const normalizarCodigoComparacao = (codigo?: string): string =>
  String(codigo || '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .trim()
    .toUpperCase();

const gerarChavesCodigo = (codigo?: string): string[] => {
  const norm = normalizarCodigoComparacao(codigo);
  if (!norm) return [];
  const semZerosEsquerda = norm.replace(/^0+/, '');
  return semZerosEsquerda && semZerosEsquerda !== norm ? [norm, semZerosEsquerda] : [norm];
};

const isoParaBr = (iso: string): string => {
  const s = String(iso || '').trim();
  const intervalo = s.match(/^(\d{4}-\d{2}-\d{2})\s+a\s+(\d{4}-\d{2}-\d{2})$/);
  if (intervalo) {
    return `${isoParaBr(intervalo[1])} a ${isoParaBr(intervalo[2])}`;
  }
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return s;
  return `${m[3]}/${m[2]}/${m[1]}`;
};

export const normalizarDataParaIso = (valor?: string): string => {
  const s = String(valor || '').trim();
  if (!s) return '';
  const isoPrefix = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoPrefix) return isoPrefix[1];
  const brPrefix = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (brPrefix) return `${brPrefix[3]}-${brPrefix[2]}-${brPrefix[1]}`;
  return '';
};

export const formatarIntervaloReferenciaIso = (dataInicioIso: string, dataFimIso: string): string => {
  if (!dataFimIso || dataInicioIso === dataFimIso) return dataInicioIso;
  return `${dataInicioIso} a ${dataFimIso}`;
};

export const resolverMetadadosUnidadePorSigla = (
  siglaRaw: string,
  unidadesCadastradas: UnidadeResumo[] = [],
  amostrasUnits: AmostrasUnit[] = []
): { sigla: string; nome: string; slug: string; ehMatriz: boolean } => {
  const sigla = String(siglaRaw || '').trim().toUpperCase() || 'SEM_UNIDADE';
  if (sigla === 'SEM_UNIDADE') {
    return {
      sigla: 'SEM_UNIDADE',
      nome: 'Sem Unidade Identificada',
      slug: 'sem-unidade',
      ehMatriz: false,
    };
  }

  const nomeCanonico = obterNomeCanonicoUnidade(sigla) || sigla;
  const ehMatriz = sigla === 'MTZ' || normalizarTexto(nomeCanonico) === 'matriz';
  const normCanonico = normalizarTexto(nomeCanonico);
  const normSigla = normalizarTexto(sigla);

  // Tenta localizar na lista oficial de unidades (/unidades)
  const matchUnidade = unidadesCadastradas.find((u) => {
    const uSlug = normalizarTexto(u.slug);
    const uNome = normalizarTexto(u.nome);
    const uCanon = normalizarTexto(obterNomeCanonicoUnidade(u.nome || u.slug));
    return (
      uSlug === normSigla ||
      uSlug === normCanonico ||
      uNome === normCanonico ||
      uCanon === normCanonico ||
      (normCanonico.length >= 4 && (uSlug.includes(normCanonico) || uNome.includes(normCanonico)))
    );
  });

  if (matchUnidade) {
    return {
      sigla,
      nome: matchUnidade.nome || nomeCanonico,
      slug: matchUnidade.slug || normCanonico,
      ehMatriz,
    };
  }

  // Tenta localizar em /amostras/units
  const matchAmostrasUnit = amostrasUnits.find((u) => {
    const uCode = normalizarTexto(u.code);
    const uName = normalizarTexto(u.name);
    const uCanon = normalizarTexto(obterNomeCanonicoUnidade(u.name || u.code));
    return uCode === normSigla || uName === normCanonico || uCanon === normCanonico;
  });

  if (matchAmostrasUnit) {
    return {
      sigla,
      nome: matchAmostrasUnit.name || nomeCanonico,
      slug: (matchAmostrasUnit.code || normCanonico).toLowerCase(),
      ehMatriz,
    };
  }

  return {
    sigla,
    nome: nomeCanonico,
    slug: normCanonico || sigla.toLowerCase(),
    ehMatriz,
  };
};

export function executarComparacaoSequencialPura(params: {
  etiquetas: EtiquetaWorklabExtraida[];
  codigosCadastradosAmostras: Set<string> | Map<string, number>;
  dataReferenciaIso: string;
  dataFimIso?: string;
  ignorarMatriz: boolean;
  unidadesCadastradas?: UnidadeResumo[];
  amostrasUnits?: AmostrasUnit[];
}): RelatorioConferenciaPdfTriagem {
  const {
    etiquetas,
    codigosCadastradosAmostras,
    dataReferenciaIso,
    dataFimIso,
    ignorarMatriz,
    unidadesCadastradas = [],
    amostrasUnits = [],
  } = params;

  const dataInicioNorm = normalizarDataParaIso(dataReferenciaIso) || dataReferenciaIso;
  const dataFimNorm = normalizarDataParaIso(dataFimIso) || dataInicioNorm;
  const [inicioOrdenado, fimOrdenado] =
    dataInicioNorm <= dataFimNorm ? [dataInicioNorm, dataFimNorm] : [dataFimNorm, dataInicioNorm];
  const labelReferencia = formatarIntervaloReferenciaIso(inicioOrdenado, fimOrdenado);

  // Normaliza mapa de quantidade de tubos cadastrados por código no período
  const mapaQtdCadastradaPorCodigo = new Map<string, number>();
  if (codigosCadastradosAmostras instanceof Map) {
    for (const [cod, qtd] of codigosCadastradosAmostras.entries()) {
      const qtdNum = Math.max(1, Number(qtd) || 1);
      for (const chave of gerarChavesCodigo(cod)) {
        const atual = mapaQtdCadastradaPorCodigo.get(chave) || 0;
        if (qtdNum > atual) {
          mapaQtdCadastradaPorCodigo.set(chave, qtdNum);
        }
      }
    }
  } else {
    for (const cod of codigosCadastradosAmostras) {
      for (const chave of gerarChavesCodigo(cod)) {
        // Quando recebido como Set simples, considera como suficiente para cobrir o código
        mapaQtdCadastradaPorCodigo.set(chave, Number.MAX_SAFE_INTEGER);
      }
    }
  }

  // Agrupa etiquetas por sigla de unidade para comparação sequencial (unidade após unidade)
  const gruposPorSigla = new Map<string, EtiquetaWorklabExtraida[]>();
  for (const et of etiquetas) {
    const sigla = String(et.unidade_sigla || '').trim().toUpperCase() || 'SEM_UNIDADE';
    const lista = gruposPorSigla.get(sigla);
    if (lista) {
      lista.push(et);
    } else {
      gruposPorSigla.set(sigla, [et]);
    }
  }

  const siglasOrdenadas = Array.from(gruposPorSigla.keys()).sort((a, b) => a.localeCompare(b));
  const comparacoesExternas: ComparacaoUnidadeConferencia[] = [];
  let comparacaoMatriz: ComparacaoUnidadeConferencia | null = null;

  // Comparação sequencial: unidade após unidade
  for (const sigla of siglasOrdenadas) {
    const etiquetasUnidade = gruposPorSigla.get(sigla) || [];
    const meta = resolverMetadadosUnidadePorSigla(sigla, unidadesCadastradas, amostrasUnits);

    const cadastradas: EtiquetaWorklabExtraida[] = [];
    const pendentes: EtiquetaWorklabExtraida[] = [];
    let totalTubosCadastradosUnidade = 0;
    let totalTubosPendentesUnidade = 0;

    for (const et of etiquetasUnidade) {
      const qtdEsperada = Math.max(1, Number(et.quantidade_tubos) || 1);
      const chaves = gerarChavesCodigo(et.codigo_etiqueta);
      let qtdCadastrada = 0;
      for (const ch of chaves) {
        const encontrada = mapaQtdCadastradaPorCodigo.get(ch) || 0;
        if (encontrada > qtdCadastrada) qtdCadastrada = encontrada;
      }

      const tubosAtendidos = Math.min(qtdEsperada, qtdCadastrada);
      const tubosFaltantes = Math.max(0, qtdEsperada - tubosAtendidos);
      totalTubosCadastradosUnidade += tubosAtendidos;
      totalTubosPendentesUnidade += tubosFaltantes;

      if (tubosFaltantes === 0) {
        cadastradas.push(et);
      } else {
        pendentes.push({
          ...et,
          quantidade_tubos: tubosFaltantes,
        });
      }
    }

    // Ordena pendentes por nome do paciente e depois código de etiqueta
    pendentes.sort((a, b) => {
      const cmpPac = String(a.paciente || '').localeCompare(String(b.paciente || ''));
      if (cmpPac !== 0) return cmpPac;
      return String(a.codigo_etiqueta || '').localeCompare(String(b.codigo_etiqueta || ''));
    });

    const totalTubosPdf = etiquetasUnidade.reduce((acc, e) => acc + Math.max(1, Number(e.quantidade_tubos) || 1), 0);

    const resumoUnidade: ComparacaoUnidadeConferencia = {
      unidade_sigla: meta.sigla,
      unidade_nome: meta.nome,
      unidade_slug: meta.slug,
      total_etiquetas_pdf: etiquetasUnidade.length,
      total_tubos_pdf: totalTubosPdf,
      total_cadastradas_amostras: cadastradas.length,
      total_tubos_cadastrados: totalTubosCadastradosUnidade,
      total_pendentes: pendentes.length,
      total_tubos_pendentes: totalTubosPendentesUnidade,
      etiquetas_cadastradas: cadastradas,
      etiquetas_pendentes: pendentes,
      eh_matriz: meta.ehMatriz,
    };

    if (meta.ehMatriz) {
      comparacaoMatriz = resumoUnidade;
    } else {
      comparacoesExternas.push(resumoUnidade);
    }
  }

  const unidadesFinais = ignorarMatriz
    ? comparacoesExternas
    : comparacaoMatriz
      ? [...comparacoesExternas, comparacaoMatriz]
      : comparacoesExternas;

  // Ordena por maior número de tubos pendentes primeiro, depois nome da unidade
  unidadesFinais.sort((a, b) => {
    if (b.total_tubos_pendentes !== a.total_tubos_pendentes) {
      return b.total_tubos_pendentes - a.total_tubos_pendentes;
    }
    return a.unidade_nome.localeCompare(b.unidade_nome);
  });

  const totalTubosPdfGeral = etiquetas.reduce(
    (acc, e) => acc + Math.max(1, Number(e.quantidade_tubos) || 1),
    0
  );
  const totalConsideradas = unidadesFinais.reduce((acc, u) => acc + u.total_etiquetas_pdf, 0);
  const totalTubosConsiderados = unidadesFinais.reduce((acc, u) => acc + u.total_tubos_pdf, 0);
  const totalCadastradas = unidadesFinais.reduce((acc, u) => acc + u.total_cadastradas_amostras, 0);
  const totalTubosCadastrados = unidadesFinais.reduce((acc, u) => acc + u.total_tubos_cadastrados, 0);
  const totalPendentes = unidadesFinais.reduce((acc, u) => acc + u.total_pendentes, 0);
  const totalTubosPendentes = unidadesFinais.reduce((acc, u) => acc + u.total_tubos_pendentes, 0);

  return {
    data_referencia: labelReferencia,
    data_inicio: inicioOrdenado,
    data_fim: fimOrdenado,
    ignorar_matriz: ignorarMatriz,
    total_etiquetas_pdf: etiquetas.length,
    total_tubos_pdf: totalTubosPdfGeral,
    total_etiquetas_consideradas: totalConsideradas,
    total_tubos_considerados: totalTubosConsiderados,
    total_etiquetas_matriz: comparacaoMatriz?.total_etiquetas_pdf || 0,
    total_tubos_matriz: comparacaoMatriz?.total_tubos_pdf || 0,
    total_cadastradas: totalCadastradas,
    total_tubos_cadastrados: totalTubosCadastrados,
    total_pendentes: totalPendentes,
    total_tubos_pendentes: totalTubosPendentes,
    unidades: unidadesFinais,
    unidade_matriz: comparacaoMatriz,
    gerado_em: new Date().toISOString(),
  };
}

export async function compararEtiquetasComAmostrasDoDia(
  etiquetas: EtiquetaWorklabExtraida[],
  dataInicioIso: string,
  opcoes?: {
    dataFimIso?: string;
    ignorarMatriz?: boolean;
    coletasExtras?: ColetaAtendimento[];
  }
): Promise<RelatorioConferenciaPdfTriagem> {
  const ignorarMatriz = opcoes?.ignorarMatriz !== false;
  const agora = new Date();
  const hoje = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}-${String(agora.getDate()).padStart(2, '0')}`;
  const inicioRaw = normalizarDataParaIso(dataInicioIso) || hoje;
  const fimRaw = normalizarDataParaIso(opcoes?.dataFimIso) || inicioRaw;
  const [startDate, endDate] = inicioRaw <= fimRaw ? [inicioRaw, fimRaw] : [fimRaw, inicioRaw];

  // Busca TODOS os eventos do período no módulo Amostras (sent + received) + coletas sincronizadas do Supabase + cadastro de unidades
  const [eventosPeriodo, coletasRemotas, unidadesCadastradas, amostrasUnits] = await Promise.all([
    amostrasListEvents({
      start_date: startDate,
      end_date: endDate,
    }).catch((): AmostrasSampleEvent[] => []),
    sincronizarColetasRemotas().catch((): ColetaAtendimento[] => obterColetas()),
    listarUnidades().catch((): UnidadeResumo[] => []),
    amostrasListUnits().catch((): AmostrasUnit[] => []),
  ]);

  // Conta quantos tubos de cada código foram cadastrados em Amostras e em Coletas (pegando o maior valor sem duplicar entre fontes)
  const contagemEventosSent = new Map<string, number>();
  const contagemEventosReceived = new Map<string, number>();
  for (const ev of eventosPeriodo || []) {
    const bc = normalizarCodigoComparacao(ev?.barcode);
    if (!bc || bc === 'BOX') continue;
    const alvoMap = ev?.event_type === 'received' ? contagemEventosReceived : contagemEventosSent;
    alvoMap.set(bc, (alvoMap.get(bc) || 0) + 1);
  }

  // Deduplica coletas por id antes de somar tubos
  const coletasUnicasPorId = new Map<string, ColetaAtendimento>();
  for (const col of [
    ...(coletasRemotas || []),
    ...(obterColetas() || []),
    ...(opcoes?.coletasExtras || []),
  ]) {
    if (col?.id && !coletasUnicasPorId.has(col.id)) {
      coletasUnicasPorId.set(col.id, col);
    }
  }

  const contagemColetas = new Map<string, number>();
  for (const col of coletasUnicasPorId.values()) {
    const colDataIso =
      normalizarDataParaIso(col?.data) || normalizarDataParaIso(col?.criadoEm);
    if (!colDataIso || colDataIso < startDate || colDataIso > endDate) continue;
    for (const am of col.amostras || []) {
      const bc = normalizarCodigoComparacao(am?.codigoBarrasEtiqueta);
      if (!bc || bc === 'BOX') continue;
      const qtd = Math.max(1, Number(am?.quantidadeTubos || 1));
      contagemColetas.set(bc, Math.max(contagemColetas.get(bc) || 0, qtd));
    }
  }

  const mapaCodigosCadastrados = new Map<string, number>();
  const mesclarContagem = (origem: Map<string, number>) => {
    for (const [bc, qtd] of origem.entries()) {
      mapaCodigosCadastrados.set(bc, Math.max(mapaCodigosCadastrados.get(bc) || 0, qtd));
    }
  };
  mesclarContagem(contagemEventosSent);
  mesclarContagem(contagemEventosReceived);
  mesclarContagem(contagemColetas);

  return executarComparacaoSequencialPura({
    etiquetas,
    codigosCadastradosAmostras: mapaCodigosCadastrados,
    dataReferenciaIso: startDate,
    dataFimIso: endDate,
    ignorarMatriz,
    unidadesCadastradas,
    amostrasUnits,
  });
}

// =============================================================================
// 5. Notificações direcionadas para unidades e consulta ao abrir o sistema
// =============================================================================

export async function notificarUnidadePendenciasPdf(params: {
  unidade: ComparacaoUnidadeConferencia;
  dataReferencia: string;
  observacao?: string;
}): Promise<{
  ok: boolean;
  alerta?: AlertaEtiquetasPendentesUnidade;
  usuariosNotificados: number;
  pushEnviados: number;
  error?: string;
}> {
  const session = getSession();
  const res = await fetch(`${API_BASE}/coleta/conferencia-pdf/notificar-unidade`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify({
      data_referencia: params.dataReferencia,
      unidade_sigla: params.unidade.unidade_sigla,
      unidade_nome: params.unidade.unidade_nome,
      unidade_slug: params.unidade.unidade_slug,
      etiquetas_pendentes: params.unidade.etiquetas_pendentes,
      observacao: params.observacao,
      criado_por_nome: session?.nome || session?.email || 'Triagem',
      matrizSlug: session?.matrizSlug,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.ok) {
    return {
      ok: false,
      usuariosNotificados: 0,
      pushEnviados: 0,
      error: String(data?.error || `Erro ao notificar unidade (HTTP ${res.status}).`),
    };
  }

  return {
    ok: true,
    alerta: data.alerta as AlertaEtiquetasPendentesUnidade,
    usuariosNotificados: Number(data.usuariosNotificados || 0),
    pushEnviados: Number(data.pushEnviados || 0),
  };
}

export async function buscarMeusAlertasEtiquetasPendentes(): Promise<AlertaEtiquetasPendentesUnidade[]> {
  try {
    const res = await fetch(`${API_BASE}/coleta/conferencia-pdf/alertas/minha-unidade`, {
      method: 'GET',
      headers: getHeaders(),
    });
    if (!res.ok) return [];
    const data = await res.json().catch(() => ({}));
    return Array.isArray(data?.alertas) ? (data.alertas as AlertaEtiquetasPendentesUnidade[]) : [];
  } catch {
    return [];
  }
}

export async function confirmarCienciaAlertaEtiquetas(alertaId: string): Promise<boolean> {
  try {
    const session = getSession();
    const res = await fetch(
      `${API_BASE}/coleta/conferencia-pdf/alertas/${encodeURIComponent(alertaId)}/ciente`,
      {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({
          nome: session?.nome || session?.email || 'Usuário da Unidade',
        }),
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

export async function listarHistoricoAlertasConferenciaPdf(): Promise<AlertaEtiquetasPendentesUnidade[]> {
  try {
    const res = await fetch(`${API_BASE}/coleta/conferencia-pdf/alertas`, {
      method: 'GET',
      headers: getHeaders(),
    });
    if (!res.ok) return [];
    const data = await res.json().catch(() => ({}));
    return Array.isArray(data?.alertas) ? (data.alertas as AlertaEtiquetasPendentesUnidade[]) : [];
  } catch {
    return [];
  }
}

// =============================================================================
// 6. Exportação de Relatório CSV das Pendências
// =============================================================================

export function gerarCsvRelatorioPendencias(
  relatorio: RelatorioConferenciaPdfTriagem,
  unidadeSiglaFiltro?: string
): string {
  const cabecalho = [
    'Data Referência',
    'Unidade Sigla',
    'Unidade Nome',
    'Atendimento',
    'Código Etiqueta',
    'Paciente',
    'Data Nascimento',
    'Material/Tubo',
    'Exames',
    'Qtd Tubos',
  ];

  const escapar = (v: unknown) => {
    const s = String(v ?? '').replace(/"/g, '""');
    return `"${s}"`;
  };

  const unidadesAlvo = unidadeSiglaFiltro
    ? relatorio.unidades.filter((u) => u.unidade_sigla === unidadeSiglaFiltro)
    : relatorio.unidades;

  const linhas: string[] = [cabecalho.map(escapar).join(';')];
  const dataBr = isoParaBr(relatorio.data_referencia);

  for (const un of unidadesAlvo) {
    for (const et of un.etiquetas_pendentes) {
      linhas.push(
        [
          dataBr,
          un.unidade_sigla,
          un.unidade_nome,
          et.atendimento_id,
          et.codigo_etiqueta,
          et.paciente,
          et.data_nascimento,
          et.material,
          et.exames.join(', '),
          et.quantidade_tubos,
        ]
          .map(escapar)
          .join(';')
      );
    }
  }

  return '\uFEFF' + linhas.join('\r\n');
}

export function baixarCsvRelatorioPendencias(
  relatorio: RelatorioConferenciaPdfTriagem,
  unidadeSiglaFiltro?: string
): void {
  if (typeof window === 'undefined') return;
  const csv = gerarCsvRelatorioPendencias(relatorio, unidadeSiglaFiltro);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const sufixo = unidadeSiglaFiltro ? `_${unidadeSiglaFiltro}` : '_TODAS_UNIDADES';
  const periodoArquivo =
    relatorio.data_inicio && relatorio.data_fim && relatorio.data_inicio !== relatorio.data_fim
      ? `${relatorio.data_inicio}_a_${relatorio.data_fim}`
      : relatorio.data_inicio || relatorio.data_referencia;
  a.href = url;
  a.download = `conferencia_etiquetas_pendentes_${periodoArquivo}${sufixo}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
