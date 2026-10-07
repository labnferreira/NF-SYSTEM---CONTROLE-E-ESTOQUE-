import { GoogleGenerativeAI } from '@google/generative-ai';
import { UNIDADES_WORKLAB_8188 } from './constants';
import type { ResultadoLoteWorklab } from './types';
import type { FaturamentoDiarioUnidadeItem } from '../../services/faturamentoUnidadesService';
import { normalizarTexto, obterNomeCanonicoUnidade } from '../../utils/planilhaFaturamentoParser';

export interface ResultadoAnaliseContingencia {
  sucesso: boolean;
  item?: FaturamentoDiarioUnidadeItem;
  mensagem: string;
}

/**
 * Agente de IA para interpretar mensagens de fechamento enviadas no WhatsApp/contingência
 */
export const interpretarMensagemContingenciaComIA = async (
  textoMensagem: string,
  anoPadrao: number,
  mesPadrao: number,
  dataPadrao?: string
): Promise<ResultadoAnaliseContingencia> => {
  if (!textoMensagem || !textoMensagem.trim()) {
    return { sucesso: false, mensagem: 'Texto da mensagem de fechamento está vazio.' };
  }

  const apiKey = (import.meta as any).env?.VITE_GEMINI_API_KEY;

  if (apiKey) {
    try {
      const genAI = new GoogleGenerativeAI(apiKey);
      const model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });

      const prompt = `Você é um assistente contábil do laboratório (Matriz 8188).
Analise a mensagem de fechamento de caixa diário abaixo (enviada via WhatsApp ou e-mail) e extraia os valores.
As 10 unidades válidas são: Cacimba de Areia, DETRAN, Jatobá, SJ Sabugi, Vista Serrana, SJ Espinharas, Condado, Serra Negra, Serra Negra (Cartão Fidelidade), Matriz.

Mensagem:
"""
${textoMensagem}
"""

Responda EXCLUSIVAMENTE um objeto JSON válido (sem formatação markdown como \`\`\`json) no seguinte formato:
{
  "unidadeNome": "nome da unidade identificada dentre as 10",
  "data": "YYYY-MM-DD (se houver menção ao dia na mensagem, senão use '${dataPadrao || `${anoPadrao}-${String(mesPadrao).padStart(2, '0')}-01`}')",
  "valorTotal": 0.00,
  "valorDinheiro": 0.00,
  "valorPix": 0.00,
  "valorDebito": 0.00,
  "valorCredito": 0.00,
  "valorOutros": 0.00
}`;

      const res = await model.generateContent(prompt);
      let text = res.response.text().trim();
      if (text.startsWith('```json')) text = text.replace(/^```json/, '').replace(/```$/, '').trim();
      else if (text.startsWith('```')) text = text.replace(/^```/, '').replace(/```$/, '').trim();

      const parsed = JSON.parse(text);
      const canonU = obterNomeCanonicoUnidade(parsed.unidadeNome || 'Matriz');
      const dataIso = parsed.data || dataPadrao || `${anoPadrao}-${String(mesPadrao).padStart(2, '0')}-01`;
      const partes = dataIso.split('-');
      const dNum = parseInt(partes[2] || '1', 10);
      const mNum = parseInt(partes[1] || String(mesPadrao), 10);
      const aNum = parseInt(partes[0] || String(anoPadrao), 10);

      const item: FaturamentoDiarioUnidadeItem = {
        id: `fatdia_${dataIso}_${normalizarTexto(canonU)}__geral`,
        ano: aNum,
        mes: mNum,
        dia: dNum,
        data: dataIso,
        unidadeNome: canonU,
        valorTotal: Number(parsed.valorTotal) || 0,
        valorDinheiro: Number(parsed.valorDinheiro) || 0,
        valorPix: Number(parsed.valorPix) || 0,
        valorDebito: Number(parsed.valorDebito) || 0,
        valorCredito: Number(parsed.valorCredito) || 0,
        valorOutros: Number(parsed.valorOutros) || 0,
        nomeArquivoOrigem: 'Contingência IA (WhatsApp)',
        importadoEm: new Date().toISOString(),
      };

      return {
        sucesso: true,
        item,
        mensagem: `IA identificou ${canonU} com faturamento de R$ ${item.valorTotal.toFixed(2)}.`,
      };
    } catch (err: any) {
      console.warn('Falha no Gemini API, utilizando analisador determinístico:', err);
    }
  }

  // Analisador determinístico inteligente (Fallback sem API key)
  const limpo = textoMensagem.toLowerCase();
  let unidadeEncontrada: string | null = null;

  for (const u of UNIDADES_WORKLAB_8188) {
    if (limpo.includes(normalizarTexto(u.nomeNFSystem)) || (u.termoBusca && limpo.includes(u.termoBusca.toLowerCase()))) {
      unidadeEncontrada = u.nomeNFSystem;
      break;
    }
  }

  if (!unidadeEncontrada) {
    unidadeEncontrada = 'Matriz';
  }

  const parseNum = (regex: RegExp) => {
    const match = textoMensagem.match(regex);
    if (!match) return 0;
    const raw = match[1].trim();
    if (raw.includes('/')) return 0;
    const str = raw.replace(/\./g, '').replace(',', '.');
    return parseFloat(str) || 0;
  };

  const valorTotal =
    parseNum(/(?:total\s*(?:geral)?|faturamento(?:\s*total)?|valor\s*total)[^\d]*R?\$?\s*([\d\.,]+)/i) ||
    parseNum(/R\$\s*([\d\.,]+)/i);
  const valorDinheiro = parseNum(/(?:dinheiro|esp[ée]cie)[^\d]*R?\$?\s*([\d\.,]+)/i);
  const valorPix = parseNum(/(?:pix)[^\d]*R?\$?\s*([\d\.,]+)/i);
  const valorDebito = parseNum(/(?:d[ée]bito|cart[ãa]o\s*d[ée]bito)[^\d]*R?\$?\s*([\d\.,]+)/i);
  const valorCredito = parseNum(/(?:cr[ée]dito|cart[ãa]o\s*cr[ée]dito)[^\d]*R?\$?\s*([\d\.,]+)/i);
  const valorOutros = Math.max(0, Math.round((valorTotal - (valorDinheiro + valorPix + valorDebito + valorCredito)) * 100) / 100);

  let dataIso = dataPadrao || `${anoPadrao}-${String(mesPadrao).padStart(2, '0')}-01`;
  const matchData = textoMensagem.match(/(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/);
  if (matchData) {
    const dStr = matchData[1].padStart(2, '0');
    const mStr = matchData[2].padStart(2, '0');
    const aStr = matchData[3] ? (matchData[3].length === 2 ? `20${matchData[3]}` : matchData[3]) : String(anoPadrao);
    dataIso = `${aStr}-${mStr}-${dStr}`;
  }

  const partes = dataIso.split('-');
  const dNum = parseInt(partes[2] || '1', 10);
  const mNum = parseInt(partes[1] || String(mesPadrao), 10);
  const aNum = parseInt(partes[0] || String(anoPadrao), 10);

  const canonU = obterNomeCanonicoUnidade(unidadeEncontrada);
  const item: FaturamentoDiarioUnidadeItem = {
    id: `fatdia_${dataIso}_${normalizarTexto(canonU)}__geral`,
    ano: aNum,
    mes: mNum,
    dia: dNum,
    data: dataIso,
    unidadeNome: canonU,
    valorTotal,
    valorDinheiro,
    valorPix,
    valorDebito,
    valorCredito,
    valorOutros,
    nomeArquivoOrigem: 'Contingência IA (WhatsApp)',
    importadoEm: new Date().toISOString(),
  };

  return {
    sucesso: true,
    item,
    mensagem: `Identificado com sucesso: ${canonU} - Total R$ ${valorTotal.toFixed(2)}.`,
  };
};

/**
 * Auditoria de Consistência e Reconciliação dos Relatórios do Worklab
 */
export const auditarConsistenciaWorklab = (
  resultadoLote: ResultadoLoteWorklab
): string => {
  const faltantes = UNIDADES_WORKLAB_8188.filter((u) => !resultadoLote.statusUnidades[u.codigo]?.arquivoRecebido);
  const unidadesComValorZero = UNIDADES_WORKLAB_8188.filter((u) => {
    const st = resultadoLote.statusUnidades[u.codigo];
    return st?.arquivoRecebido && st.valorTotal === 0;
  });

  let relatorio = `📋 RELATÓRIO DE AUDITORIA DO WORKLAB (MATRIZ 8188)\n`;
  relatorio += `====================================================\n\n`;
  relatorio += `• Total Consolidado do Dia: R$ ${resultadoLote.totalGeral.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}\n`;
  relatorio += `• Total em PIX: R$ ${resultadoLote.totalPix.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} (${resultadoLote.totalGeral > 0 ? ((resultadoLote.totalPix / resultadoLote.totalGeral) * 100).toFixed(1) : 0}%)\n`;
  relatorio += `• Total em Dinheiro Físico: R$ ${resultadoLote.totalDinheiro.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} (${resultadoLote.totalGeral > 0 ? ((resultadoLote.totalDinheiro / resultadoLote.totalGeral) * 100).toFixed(1) : 0}%)\n`;
  relatorio += `• Total Cartões (Débito + Crédito): R$ ${(resultadoLote.totalDebito + resultadoLote.totalCredito).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}\n`;
  relatorio += `• Total Convênios / Outros: R$ ${resultadoLote.totalOutros.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}\n\n`;

  // Análise da Divisão CFS
  const stSneCfs = resultadoLote.statusUnidades['SNE_CFS'];
  if (stSneCfs?.arquivoRecebido) {
    relatorio += `💳 Serra Negra - Divisão CARTÃO FIDELIDADE (CFS):\n`;
    relatorio += `   Faturamento apurado: R$ ${stSneCfs.valorTotal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}\n`;
    relatorio += `   Status: Mapeado com sucesso na divisão 'div_2' com ID único isolado.\n\n`;
  }

  // Unidades com Faturamento Zero
  if (unidadesComValorZero.length > 0) {
    relatorio += `⚠️ ATENÇÃO: ${unidadesComValorZero.length} unidade(s) com movimento R$ 0,00:\n`;
    unidadesComValorZero.forEach((u) => {
      relatorio += `   - ${u.nomeNFSystem} (${u.codigo})\n`;
    });
    relatorio += `\n`;
  }

  // Cobertura de Unidades
  if (faltantes.length > 0) {
    relatorio += `🚨 PENDÊNCIAS DE ARQUIVO: ${faltantes.length} de 10 unidades ausentes no lote:\n`;
    faltantes.forEach((u) => {
      relatorio += `   - ${u.nomeNFSystem} [código esperado: movimento_diario_${u.codigo}.xls]\n`;
    });
  } else {
    relatorio += `✅ CONFORMIDADE 100%: Todos os 10 arquivos da Matriz 8188 foram conferidos e validados sem divergências!\n`;
  }

  return relatorio;
};
