// supabase/functions/server/conferencia_pdf_triagem.ts
// Módulo backend para Conferência Diária de Etiquetas via PDF (WorkLab Web) + IA na Triagem

import { geminiGenerateContent, GeminiApiError } from "./gemini_client.ts";
import { KvStore } from "./kv_store.tsx";
import {
  carregarUsuariosKv,
  enviarNotificacaoCentralizada,
} from "./notificacoes_push.ts";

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

export interface ResultadoExtracaoLotePdf {
  data_referencia: string;
  etiquetas: EtiquetaWorklabExtraida[];
  paginas_recebidas: number;
  paginas_cobertas: number;
  total_bruto_lote: number;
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
  status: "pendente" | "ciente";
  ciente_por_nome?: string;
  ciente_por_email?: string;
  ciente_em?: string;
  usuarios_notificados?: number;
}

const SYSTEM_PROMPT_ETIQUETAS_WORKLAB = `Você é um extrator especialista em etiquetas laboratoriais exportadas em PDF pelo sistema WorkLab Web (TCPDF).
Você receberá o texto extraído de um lote de páginas de um PDF de etiquetas.

O texto mistura DOIS padrões de etiquetas:
1. Padrão 1 — BIOANALISE (Etiqueta interna):
   - Contém nome do paciente, data/hora, idade, sigla da unidade no formato "Uni: BRE", "Uni: CON", "Uni: DET", "Uni: CAC", "Uni: JTB", "Uni: VIS", "Uni: SNE", "Uni: PST", "Uni: PSJ", "Uni: MTZ", etc.
   - Contém material/tubo (ex: "roxo", "cinza", "amarelo/soro", "azul", "urina", "fezes", "verde", "branco", etc.).
   - Contém código de barras numérico (ex: "15817437" - geralmente 8 dígitos, onde os 6 primeiros são o atendimento_id e os 2 últimos são o tipo de tubo/exame).
   - Contém siglas dos exames (ex: "GSA", "HEM", "COA", "GLI", "TSH", etc.) e data de nascimento após "NASC:" (formato DD/MM/AAAA).

2. Padrão 2 — Apoio / Terceirizado (ex: "REC.R.1", "U113", "ALP.R.1", DB, Pardini, Alvaro, etc.):
   - NÃO exibe "Uni:". ATENÇÃO: "U113", "REC.R.1", "ALP.R.1" são códigos de laboratório de apoio/rota — JAMAIS coloque "U113", "REC", "ALP" ou qualquer código com números no campo "unidade_sigla" (deixe "unidade_sigla": "" para herança).
   - Possui o nome do paciente impresso na etiqueta, o número base de atendimento de 6 dígitos (às vezes com zero à esquerda, ex: "0158171" -> "158171") e o código de barras da etiqueta de apoio (geralmente 12 dígitos).

REGRAS OBRIGATÓRIAS:
1. Extraia TODAS as etiquetas de TODAS as páginas fornecidas ('--- PAG N ---'). NUNCA pule, resuma ou omita nenhuma página.
2. "pagina": informe o número inteiro N da página ('--- PAG N ---') de onde a etiqueta foi extraída.
3. "data_referencia": identifique a data principal das etiquetas no formato "YYYY-MM-DD" (converta de DD/MM/AAAA se necessário). Se não houver data no lote, retorne "".
4. "codigo_etiqueta": código de barras da etiqueta (apenas dígitos/alfanumérico limpo, sem espaços). Em etiquetas de apoio, se não houver código de 8/12 dígitos explícito, use o código impresso na etiqueta de apoio (ex: "0158171" ou o código do tubo/apoio).
5. "atendimento_id": número base do atendimento com 6 dígitos (ex: se o código for "15817437", o atendimento_id é "158174"; se no apoio aparecer "0158171", remova o zero à esquerda -> "158171").
6. "unidade_sigla": SOMENTE sigla alfabética de unidade real extraída de "Uni: XXX" (ex: "BRE", "CON", "DET", "CAC", "JTB", "VIS", "SNE", "PST", "PSJ", "MTZ"). NUNCA use códigos com números ou siglas de apoio como "U113", "REC", "ALP".
   - HERANÇA DE UNIDADE: se uma etiqueta de apoio não exibir "Uni:", herde a "unidade_sigla" de outra etiqueta do mesmo "atendimento_id" ou mesmo "paciente" neste lote. Se não for possível identificar neste lote, retorne "".
7. "paciente": OBRIGATÓRIO extrair o nome COMPLETO da pessoa em MAIÚSCULO impresso na etiqueta (tanto no Padrão 1 quanto no Padrão 2 de Apoio, ex: "MARIA JOSE DA SILVA"). NUNCA deixe vazio se houver nome na página e NUNCA coloque siglas de material/tubo ou apoio ("SANTOT", "SORO", "URI", "URINA", "PLASMA", "FEZES", "SWAB", "U113", "REC.R.1", "ALP.R.1", "BIOANALISE", "TBAMAR", "TBACBO", "FRHEM", "BACTAL").
8. "data_nascimento": formato "DD/MM/AAAA" (ou "" se ausente).
9. "material": cor do tubo ou material biológico (ex: "roxo", "amarelo/soro", "cinza", "azul", "urina", "apoio", etc.).
10. "exames": array de strings com as siglas/nomes dos exames daquela etiqueta (ex: ["GSA", "HEM"]).
11. "quantidade_tubos": informe 1 para cada ocorrência extraída (ou a contagem consolidada se agrupar etiquetas idênticas do mesmo codigo_etiqueta).

Retorne APENAS JSON válido seguindo estritamente o schema fornecido.`;

const GEMINI_ETIQUETAS_SCHEMA = {
  type: "OBJECT",
  properties: {
    data_referencia: {
      type: "STRING",
      description: "Data de referência principal no formato YYYY-MM-DD (ou string vazia se não identificada).",
    },
    etiquetas: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          pagina: { type: "INTEGER" },
          codigo_etiqueta: { type: "STRING" },
          atendimento_id: { type: "STRING" },
          paciente: { type: "STRING" },
          data_nascimento: { type: "STRING" },
          unidade_sigla: { type: "STRING" },
          material: { type: "STRING" },
          exames: {
            type: "ARRAY",
            items: { type: "STRING" },
          },
          quantidade_tubos: { type: "INTEGER" },
        },
        required: [
          "pagina",
          "codigo_etiqueta",
          "atendimento_id",
          "paciente",
          "data_nascimento",
          "unidade_sigla",
          "material",
          "exames",
          "quantidade_tubos",
        ],
      },
    },
  },
  required: ["data_referencia", "etiquetas"],
};

const normalizarTextoSimples = (valor?: unknown): string =>
  String(valor || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]/g, "")
    .toLowerCase()
    .trim();

const TERMOS_INVALIDOS_UNIDADE = new Set([
  "U113",
  "REC",
  "RECR1",
  "ALP",
  "ALPR1",
  "APOIO",
  "DB",
  "PARDINI",
  "ALVARO",
  "LAB",
  "SORO",
  "URI",
  "URINA",
  "SANTOT",
  "PLASMA",
  "FEZES",
  "SWAB",
  "EDTA",
  "ROXO",
  "CINZA",
  "AZUL",
  "AMARELO",
  "SEMUNIDADE",
]);

export const sanitizarUnidadeSigla = (siglaRaw?: unknown): string => {
  const limpa = String(siglaRaw || "")
    .replace(/^uni\s*:\s*/i, "")
    .replace(/[^a-zA-Z0-9]/g, "")
    .trim()
    .toUpperCase();
  if (!limpa) return "";
  // Siglas reais de unidade não possuem dígitos (rejeita U113, REC1, R1, etc.) e têm 2-5 letras
  if (/\d/.test(limpa)) return "";
  if (limpa.length < 2 || limpa.length > 5) return "";
  if (TERMOS_INVALIDOS_UNIDADE.has(limpa)) return "";
  return limpa;
};

const TERMOS_INVALIDOS_PACIENTE = new Set([
  "SANTOT",
  "SANGUE TOTAL",
  "SANGUETOTAL",
  "SORO",
  "URI",
  "URINA",
  "PLASMA",
  "FEZES",
  "SWAB",
  "LCR",
  "SALIVA",
  "EDTA",
  "CITRATO",
  "FLUORETO",
  "HEPARINA",
  "ROXO",
  "CINZA",
  "AZUL",
  "AMARELO",
  "VERDE",
  "BRANCO",
  "BIOANALISE",
  "APOIO",
  "TBAMAR",
  "TBACBO",
  "FRHEM",
  "BACTAL",
  "DB",
  "PARDINI",
  "ALVARO",
  "HEMOGRAMA",
]);

export const sanitizarNomePaciente = (nomeRaw?: unknown): string => {
  const limpo = String(nomeRaw || "")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
  if (!limpo) return "";
  const semAcento = limpo
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
  if (TERMOS_INVALIDOS_PACIENTE.has(semAcento)) return "";
  // Rejeita códigos puros ou siglas curtas de 1 palavra sem espaço (ex: "SANTOT", "URI", "SORO", "U113")
  if (!semAcento.includes(" ") && (semAcento.length <= 7 || /\d/.test(semAcento))) {
    return "";
  }
  return limpo;
};

const escolherMelhorNomePaciente = (atual: string | undefined, candidato: string): string => {
  if (!candidato) return atual || "";
  if (!atual) return candidato;
  const palavrasAtual = atual.split(" ").filter(Boolean).length;
  const palavrasCand = candidato.split(" ").filter(Boolean).length;
  if (palavrasCand > palavrasAtual) return candidato;
  if (palavrasCand === palavrasAtual && candidato.length > atual.length) return candidato;
  return atual;
};
const normalizarPacienteChave = (nome?: unknown): string =>
  String(nome || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();

export const normalizarAtendimentoId = (
  atendimentoRaw?: unknown,
  codigoEtiqueta?: unknown
): string => {
  const digitsAtend = String(atendimentoRaw || "").replace(/\D/g, "");
  if (digitsAtend.length === 7 && digitsAtend.startsWith("0")) {
    return digitsAtend.slice(1);
  }
  if (digitsAtend.length >= 6) {
    return digitsAtend.slice(0, 6);
  }
  const digitsCod = String(codigoEtiqueta || "").replace(/\D/g, "");
  if (digitsCod.length === 8) {
    return digitsCod.slice(0, 6);
  }
  if (digitsCod.length === 7 && digitsCod.startsWith("0")) {
    return digitsCod.slice(1);
  }
  return digitsAtend || digitsCod.slice(0, 6);
};

export const normalizarDataReferenciaIso = (raw?: unknown): string => {
  const s = String(raw || "").trim();
  if (!s) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  return "";
};

export const aplicarHerancaUnidadeEDeduplicacao = (
  etiquetasBrutas: Partial<EtiquetaWorklabExtraida>[]
): EtiquetaWorklabExtraida[] => {
  // 1. Limpeza inicial
  const limpas: EtiquetaWorklabExtraida[] = [];
  for (const item of etiquetasBrutas || []) {
    const rawCodigo = String(item?.codigo_etiqueta || "")
      .replace(/\s+/g, "")
      .trim();
    const rawAtendimento = String(item?.atendimento_id || "")
      .replace(/\s+/g, "")
      .trim();
    const codigo = rawCodigo || rawAtendimento;
    if (!codigo) continue;

    const atendimentoId = normalizarAtendimentoId(rawAtendimento, codigo);
    const paciente = sanitizarNomePaciente(item?.paciente);
    const dataNasc = String(item?.data_nascimento || "").trim();
    const unidadeSigla = sanitizarUnidadeSigla(item?.unidade_sigla);
    const material = String(item?.material || "").trim();
    const exames = Array.isArray(item?.exames)
      ? Array.from(
          new Set(
            item.exames
              .map((e) => String(e || "").trim().toUpperCase())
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

  // 2. Mapas de herança de unidade (atendimento_id e paciente)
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

  // 3. Aplicar herança e deduplicar por codigo_etiqueta
  const porCodigo = new Map<string, EtiquetaWorklabExtraida>();

  for (const et of limpas) {
    const pacKey = normalizarPacienteChave(et.paciente);
    const unidadeResolvida =
      et.unidade_sigla ||
      (et.atendimento_id ? unidadePorAtendimento.get(et.atendimento_id) : "") ||
      (pacKey ? unidadePorPaciente.get(pacKey) : "") ||
      "";
    const pacienteResolvido =
      escolherMelhorNomePaciente(
        et.paciente,
        et.atendimento_id ? pacientePorAtendimento.get(et.atendimento_id) || "" : ""
      );
    const nascResolvida =
      et.data_nascimento ||
      (et.atendimento_id ? nascPorAtendimento.get(et.atendimento_id) : "") ||
      "";

    // Se o código for apenas o atendimento_id (<=6 dígitos), inclui o material na chave para não fundir tubos diferentes do mesmo paciente
    const codigoUpper = et.codigo_etiqueta.toUpperCase();
    const chaveCodigo =
      codigoUpper.length <= 6 && et.material
        ? `${codigoUpper}__${normalizarTextoSimples(et.material)}`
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
      const examesSet = new Set([...existente.exames, ...et.exames]);
      existente.exames = Array.from(examesSet);
    }
  }

  return Array.from(porCodigo.values());
};

const MODELOS_EXTRACAO_PDF = [
  "gemini-2.5-flash-lite",
  "gemini-2.5-flash",
  "gemini-2.0-flash",
];

const extrairNomePacienteDeterministicoTexto = (texto: string): string => {
  const linhas = String(texto || "")
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  for (const linha of linhas) {
    // Remove prefixos/sufixos comuns (datas, horas, idades, códigos numéricos, "Uni:", "NASC:")
    const limpa = linha
      .replace(/\b\d{2}\/\d{2}\/\d{2,4}\b/g, " ")
      .replace(/\b\d{2}:\d{2}(\s*hrs?)?\b/gi, " ")
      .replace(/\bNASC\s*:.*$/i, " ")
      .replace(/\bUni\s*:\s*[A-Za-z0-9]+/gi, " ")
      .replace(/\b(U\d{2,4}|REC\.R\.\d+|ALP\.R\.\d+)\b/gi, " ")
      .replace(/\b\d{6,14}\b/g, " ")
      .replace(/\b\d{1,3}[AMD]\b/gi, " ")
      .replace(/[^A-Za-zÀ-Úà-ú\s'.-]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .toUpperCase();

    if (!limpa || !limpa.includes(" ")) continue;
    if (
      /\b(BIOANALISE|UNIDADE|LABORATORIO|SORO|SANTOT|SANGUE TOTAL|URINA|PLASMA|FEZES|SWAB|ROXO|AZUL|CINZA|AMARELO|FRASCO|ESTERIL|TBAMAR|TBACBO|FRHEM|BACTAL|FRAGDI|FRAEST|TECTUM|BLPARA)\b/i.test(
        limpa
      )
    ) {
      continue;
    }
    const palavras = limpa.split(" ").filter((p) => p.length >= 2);
    if (palavras.length >= 2) {
      const candidato = sanitizarNomePaciente(limpa);
      if (candidato) return candidato;
    }
  }
  return "";
};

const extrairFallbackDeterministicoPagina = (
  pagina: number,
  texto: string
): Partial<EtiquetaWorklabExtraida> | null => {
  const limpo = String(texto || "").trim();
  if (!limpo) return null;

  // Tenta extrair código de barras (12 dígitos terceirizado ou 8 dígitos local ou 7 dígitos apoio)
  const match12 = limpo.match(/\b(\d{12})\b/);
  const match8 = limpo.match(/\b(\d{8})\b/);
  const match7 = limpo.match(/\b(0\d{6})\b/);
  const codigo = match12?.[1] || match8?.[1] || match7?.[1] || "";
  if (!codigo) return null;

  const matchUni = limpo.match(/Uni\s*:\s*([A-Za-z0-9]{2,6})/i);
  const matchNasc = limpo.match(/NASC\s*:\s*(\d{2}\/\d{2}\/\d{4})/i);
  const linhaPaciente = extrairNomePacienteDeterministicoTexto(limpo);

  return {
    pagina,
    codigo_etiqueta: codigo,
    atendimento_id: normalizarAtendimentoId(match7?.[1] || "", codigo),
    paciente: linhaPaciente,
    data_nascimento: matchNasc?.[1] || "",
    unidade_sigla: sanitizarUnidadeSigla(matchUni?.[1] || ""),
    material: "",
    exames: [],
    quantidade_tubos: 1,
  };
};

async function chamarIaParaPaginas(
  paginas: Array<{ pagina: number; texto: string }>,
  modelos: string[],
  contextoLote?: { indiceLote?: number; totalLotes?: number }
): Promise<{ data_referencia: string; etiquetasBrutas: Partial<EtiquetaWorklabExtraida>[] }> {
  const textoConsolidado = paginas
    .map((p) => `--- PAG ${p.pagina} ---\n${p.texto}`)
    .join("\n\n");

  const promptUsuario = `Extraia TODAS as etiquetas WorkLab Web das ${paginas.length} página(s) abaixo${
    contextoLote?.indiceLote && contextoLote?.totalLotes
      ? ` (Lote ${contextoLote.indiceLote}/${contextoLote.totalLotes})`
      : ""
  }. Garanta que TODAS as páginas listadas (${paginas.map((p) => p.pagina).join(", ")}) sejam processadas no JSON.\n\n${textoConsolidado}`;

  let lastError: unknown = null;

  for (const model of modelos) {
    try {
      const resp = await geminiGenerateContent(promptUsuario, {
        model,
        systemInstruction: SYSTEM_PROMPT_ETIQUETAS_WORKLAB,
        temperature: 0,
        maxOutputTokens: 32768,
        responseMimeType: "application/json",
        responseSchema: GEMINI_ETIQUETAS_SCHEMA,
        timeoutMs: 110000,
        maxRetries: 0,
      });

      const parsed = (resp.parsedJson || JSON.parse(resp.text)) as {
        data_referencia?: string;
        etiquetas?: Partial<EtiquetaWorklabExtraida>[];
      };

      return {
        data_referencia: normalizarDataReferenciaIso(parsed?.data_referencia),
        etiquetasBrutas: Array.isArray(parsed?.etiquetas) ? parsed.etiquetas : [],
      };
    } catch (err) {
      lastError = err;
      if (
        err instanceof GeminiApiError &&
        (err.type === "RATE_LIMIT" ||
          err.type === "TIMEOUT" ||
          err.type === "INVALID_JSON_RESPONSE" ||
          err.status === 404 ||
          err.status === 503)
      ) {
        console.warn(
          `[conferencia-pdf-triagem] Modelo ${model} falhou (${err.type}). Tentando fallback...`
        );
        continue;
      }
      throw err;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Não foi possível extrair as etiquetas do lote via IA.");
}

export async function extrairEtiquetasLotePdfComIa(
  paginasTexto: Array<{ pagina: number; texto: string }>,
  contextoLote?: { indiceLote?: number; totalLotes?: number }
): Promise<ResultadoExtracaoLotePdf> {
  const paginasValidas = (paginasTexto || [])
    .map((p) => ({
      pagina: Number(p?.pagina) || 0,
      texto: String(p?.texto || "")
        .replace(/[ \t]+/g, " ")
        .replace(/\n{2,}/g, "\n")
        .trim(),
    }))
    .filter((p) => p.texto.length > 0);

  if (paginasValidas.length === 0) {
    return {
      data_referencia: "",
      etiquetas: [],
      paginas_recebidas: 0,
      paginas_cobertas: 0,
      total_bruto_lote: 0,
    };
  }

  const primeiraPassada = await chamarIaParaPaginas(
    paginasValidas,
    MODELOS_EXTRACAO_PDF,
    contextoLote
  );

  let dataRef = primeiraPassada.data_referencia;
  const etiquetasBrutasAcumuladas: Partial<EtiquetaWorklabExtraida>[] = [
    ...primeiraPassada.etiquetasBrutas,
  ];

  // Verifica se alguma página do lote foi omitida pela IA
  const paginasCobertasSet = new Set<number>();
  for (const et of etiquetasBrutasAcumuladas) {
    const pNum = Number(et?.pagina);
    if (Number.isFinite(pNum) && pNum > 0) {
      paginasCobertasSet.add(Math.floor(pNum));
    }
  }

  const paginasFaltantes = paginasValidas.filter((p) => !paginasCobertasSet.has(p.pagina));

  // Se a IA pulou páginas do lote, reprocessa apenas as páginas faltantes com modelo mais forte (gemini-2.5-flash)
  if (paginasFaltantes.length > 0 && paginasFaltantes.length < paginasValidas.length) {
    try {
      const segundaPassada = await chamarIaParaPaginas(
        paginasFaltantes,
        ["gemini-2.5-flash", "gemini-2.5-flash-lite"],
        contextoLote
      );
      if (!dataRef && segundaPassada.data_referencia) {
        dataRef = segundaPassada.data_referencia;
      }
      for (const et of segundaPassada.etiquetasBrutas) {
        etiquetasBrutasAcumuladas.push(et);
        const pNum = Number(et?.pagina);
        if (Number.isFinite(pNum) && pNum > 0) {
          paginasCobertasSet.add(Math.floor(pNum));
        }
      }
    } catch (err) {
      console.warn("[conferencia-pdf-triagem] Segunda passada para páginas faltantes falhou:", err);
    }
  }

  // Fallback determinístico para qualquer página com código de barras ainda não coberta
  const aindaFaltantes = paginasValidas.filter((p) => !paginasCobertasSet.has(p.pagina));
  for (const pag of aindaFaltantes) {
    const fallback = extrairFallbackDeterministicoPagina(pag.pagina, pag.texto);
    if (fallback) {
      etiquetasBrutasAcumuladas.push(fallback);
      paginasCobertasSet.add(pag.pagina);
    }
  }

  // Completa nome do paciente via texto da página de origem para qualquer etiqueta que a IA retornou sem paciente
  const textoPorPagina = new Map<number, string>();
  for (const p of paginasValidas) {
    textoPorPagina.set(p.pagina, p.texto);
  }
  for (const et of etiquetasBrutasAcumuladas) {
    if (!sanitizarNomePaciente(et?.paciente) && et?.pagina) {
      const txtPag = textoPorPagina.get(Math.floor(Number(et.pagina)));
      if (txtPag) {
        const nomeRecuperado = extrairNomePacienteDeterministicoTexto(txtPag);
        if (nomeRecuperado) {
          et.paciente = nomeRecuperado;
        }
      }
    }
  }

  const etiquetas = aplicarHerancaUnidadeEDeduplicacao(etiquetasBrutasAcumuladas);

  return {
    data_referencia: dataRef,
    etiquetas,
    paginas_recebidas: paginasValidas.length,
    paginas_cobertas: paginasCobertasSet.size,
    total_bruto_lote: etiquetasBrutasAcumuladas.length,
  };
}

// =============================================================================
// Persistência e Notificações de Alertas de Etiquetas Pendentes por Unidade
// =============================================================================

const alertaPrefixMatriz = (matrizSlug: string) =>
  `triagem_pdf_alerta:${normalizarTextoSimples(matrizSlug || "default")}:`;

const alertaKey = (matrizSlug: string, unidadeSlug: string, id: string) =>
  `${alertaPrefixMatriz(matrizSlug)}${normalizarTextoSimples(unidadeSlug || "semunidade")}:${id}`;

const normalizarSlugUnidadeComparacao = (valor?: unknown): string =>
  normalizarTextoSimples(
    String(valor || "")
      .replace(/^unidade[\s_-]*/i, "")
      .replace(/^posto[\s_-]*/i, "")
      .replace(/^filial[\s_-]*/i, "")
  );

const SIGLAS_PARA_TERMOS: Record<string, string[]> = {
  BRE: ["bre", "brejinho"],
  CON: ["con", "condado"],
  DET: ["det", "detran"],
  CAC: ["cac", "cba", "cacimba", "cacimbadeareia"],
  JTB: ["jtb", "jat", "jatoba"],
  VIS: ["vis", "vs", "vistaserrana"],
  SNE: ["sne", "sn", "serranegra"],
  PST: ["pst", "st", "santaterezinha"],
  PSJ: ["psj", "sjespinharas", "saojosedeespinharas"],
  SBG: ["sbg", "sjsabugi", "saojosedosabugi"],
  SJE: ["sje", "saojosedoegito"],
  STG: ["stg", "santagertrudes", "gertrudes"],
  CAT: ["cat", "catingueira"],
  PTE: ["pte", "teix", "teixeira"],
  TUP: ["tup", "tupa", "tap", "tuparetama"],
  MTZ: ["mtz", "matriz"],
};

export const usuarioPertenceAUnidadeAlvo = (
  usuario: any,
  unidadeAlvo: { slug?: string; nome?: string; sigla?: string }
): boolean => {
  const userSlugRaw = String(usuario?.unidadeSlug || usuario?.unidade_slug || "").trim();
  if (!userSlugRaw) return false;

  const userNorm = normalizarSlugUnidadeComparacao(userSlugRaw);
  const userFullNorm = normalizarTextoSimples(userSlugRaw);
  if (!userNorm && !userFullNorm) return false;

  const candidatos = new Set<string>();
  if (unidadeAlvo.slug) {
    candidatos.add(normalizarTextoSimples(unidadeAlvo.slug));
    candidatos.add(normalizarSlugUnidadeComparacao(unidadeAlvo.slug));
  }
  if (unidadeAlvo.nome) {
    candidatos.add(normalizarTextoSimples(unidadeAlvo.nome));
    candidatos.add(normalizarSlugUnidadeComparacao(unidadeAlvo.nome));
  }
  if (unidadeAlvo.sigla) {
    const siglaUpper = unidadeAlvo.sigla.trim().toUpperCase();
    candidatos.add(normalizarTextoSimples(siglaUpper));
    const termos = SIGLAS_PARA_TERMOS[siglaUpper] || [];
    for (const t of termos) candidatos.add(normalizarTextoSimples(t));
  }

  candidatos.delete("");
  if (candidatos.size === 0) return false;

  for (const cand of candidatos) {
    if (userNorm === cand || userFullNorm === cand) return true;
    if (cand.length >= 4 && (userNorm.includes(cand) || cand.includes(userNorm))) {
      return true;
    }
  }
  return false;
};

export async function salvarENotificarAlertaUnidade(
  hubKv: KvStore,
  params: {
    matrizSlug: string;
    dataReferencia: string;
    unidadeSigla: string;
    unidadeNome: string;
    unidadeSlug: string;
    etiquetasPendentes: EtiquetaWorklabExtraida[];
    observacao?: string;
    criadoPorNome: string;
    criadoPorEmail: string;
  }
): Promise<{
  alerta: AlertaEtiquetasPendentesUnidade;
  usuariosNotificados: number;
  pushEnviados: number;
}> {
  const id = crypto.randomUUID();
  const totalTubos = params.etiquetasPendentes.reduce(
    (acc, e) => acc + (Number(e.quantidade_tubos) || 1),
    0
  );

  const alerta: AlertaEtiquetasPendentesUnidade = {
    id,
    matriz_slug: params.matrizSlug || "default",
    data_referencia: params.dataReferencia,
    unidade_sigla: String(params.unidadeSigla || "").trim().toUpperCase(),
    unidade_nome: String(params.unidadeNome || params.unidadeSigla || "").trim(),
    unidade_slug: String(params.unidadeSlug || params.unidadeSigla || "").trim().toLowerCase(),
    total_pendentes: params.etiquetasPendentes.length,
    total_tubos_pendentes: totalTubos,
    etiquetas_pendentes: params.etiquetasPendentes,
    observacao: params.observacao ? String(params.observacao).trim() : undefined,
    criado_por_nome: params.criadoPorNome || "Triagem",
    criado_por_email: params.criadoPorEmail || "",
    criado_em: new Date().toISOString(),
    status: "pendente",
    usuarios_notificados: 0,
  };

  // Localiza usuários da unidade responsável no KV para disparar notificação direcionada
  const todosUsuarios = await carregarUsuariosKv(hubKv);
  const usuariosDaUnidade = todosUsuarios.filter((u) =>
    usuarioPertenceAUnidadeAlvo(u, {
      slug: alerta.unidade_slug,
      nome: alerta.unidade_nome,
      sigla: alerta.unidade_sigla,
    })
  );

  const formatarDataRefBr = (raw: string): string => {
    const s = String(raw || "").trim();
    const intervalo = s.match(/^(\d{4}-\d{2}-\d{2})\s+a\s+(\d{4}-\d{2}-\d{2})$/);
    if (intervalo) {
      return `${formatarDataRefBr(intervalo[1])} a ${formatarDataRefBr(intervalo[2])}`;
    }
    const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return iso ? `${iso[3]}/${iso[2]}/${iso[1]}` : s;
  };
  const dataBr = formatarDataRefBr(alerta.data_referencia);

  const nomesPacientesResumo = Array.from(
    new Set(
      alerta.etiquetas_pendentes
        .map((e) => e.paciente)
        .filter(Boolean)
    )
  )
    .slice(0, 3)
    .join(", ");

  const tituloNotif = `⚠️ ${alerta.total_pendentes} etiqueta(s) pendente(s) na Triagem (${alerta.unidade_nome})`;
  const mensagemNotif = `Conferência WorkLab de ${dataBr}: ${alerta.total_pendentes} etiqueta(s) impressa(s) não foram cadastradas em Amostras.${
    nomesPacientesResumo ? ` Pacientes: ${nomesPacientesResumo}${alerta.total_pendentes > 3 ? " e outros" : ""}.` : ""
  }`;

  let usuariosNotificados = 0;
  let pushEnviados = 0;
  const emailsJaNotificados = new Set<string>();

  for (const u of usuariosDaUnidade) {
    const destinatarioId = String(u?.email || u?.id || "").trim().toLowerCase();
    if (!destinatarioId || emailsJaNotificados.has(destinatarioId)) continue;
    emailsJaNotificados.add(destinatarioId);

    try {
      const resNotif = await enviarNotificacaoCentralizada(
        {
          tipo_evento: "divergencia_triagem",
          titulo: tituloNotif,
          mensagem: mensagemNotif,
          url_destino: "/app/amostras",
          userId: destinatarioId,
          matrizSlug: params.matrizSlug,
        },
        hubKv
      );
      if (resNotif?.ok) {
        usuariosNotificados += 1;
        pushEnviados += Number(resNotif.pushEnviadosCount || 0);
      }
    } catch (err) {
      console.warn("[conferencia-pdf-triagem] Erro ao notificar usuário da unidade:", destinatarioId, err);
    }
  }

  alerta.usuarios_notificados = usuariosNotificados;

  // Persiste o alerta completo para exibição em destaque ao abrir o sistema
  const key = alertaKey(alerta.matriz_slug, alerta.unidade_slug, alerta.id);
  await hubKv.set(key, alerta);

  return {
    alerta,
    usuariosNotificados,
    pushEnviados,
  };
}

export async function listarAlertasPorMatriz(
  hubKv: KvStore,
  matrizSlug: string
): Promise<AlertaEtiquetasPendentesUnidade[]> {
  const prefix = alertaPrefixMatriz(matrizSlug || "default");
  const rawList = await hubKv.getByPrefix(prefix);
  const alertas = (rawList || [])
    .map((item) => {
      if (!item) return null;
      if (typeof item === "string") {
        try {
          return JSON.parse(item) as AlertaEtiquetasPendentesUnidade;
        } catch {
          return null;
        }
      }
      return item as AlertaEtiquetasPendentesUnidade;
    })
    .filter((a): a is AlertaEtiquetasPendentesUnidade => Boolean(a && a.id));

  alertas.sort((a, b) => String(b.criado_em || "").localeCompare(String(a.criado_em || "")));
  return alertas;
}

export async function listarAlertasPendentesParaUnidadeUsuario(
  hubKv: KvStore,
  matrizSlug: string,
  unidadeSlugUsuario: string
): Promise<AlertaEtiquetasPendentesUnidade[]> {
  if (!unidadeSlugUsuario) return [];
  const todos = await listarAlertasPorMatriz(hubKv, matrizSlug);
  const usuarioFake = { unidadeSlug: unidadeSlugUsuario };

  return todos.filter(
    (a) =>
      a.status === "pendente" &&
      usuarioPertenceAUnidadeAlvo(usuarioFake, {
        slug: a.unidade_slug,
        nome: a.unidade_nome,
        sigla: a.unidade_sigla,
      })
  );
}

export async function marcarAlertaComoCiente(
  hubKv: KvStore,
  matrizSlug: string,
  alertaId: string,
  ator: { nome?: string; email?: string }
): Promise<AlertaEtiquetasPendentesUnidade | null> {
  const todos = await listarAlertasPorMatriz(hubKv, matrizSlug);
  const alvo = todos.find((a) => a.id === alertaId);
  if (!alvo) return null;

  const atualizado: AlertaEtiquetasPendentesUnidade = {
    ...alvo,
    status: "ciente",
    ciente_por_nome: ator.nome || ator.email || "Usuário da Unidade",
    ciente_por_email: ator.email || "",
    ciente_em: new Date().toISOString(),
  };

  const key = alertaKey(atualizado.matriz_slug, atualizado.unidade_slug, atualizado.id);
  await hubKv.set(key, atualizado);
  return atualizado;
}
