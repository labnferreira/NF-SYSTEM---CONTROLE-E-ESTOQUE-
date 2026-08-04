import type { CotacaoFinalItemPreco } from '../types/cotacao';
import { fetchSupabaseJson } from './supabaseResilience';

type ExtrairCotacaoFinalComIaPayload = {
  textoExtraido: string;
  nomesEsperados?: string[];
};

type ExtrairCotacaoFinalComIaResponse = {
  itens: CotacaoFinalItemPreco[];
  provider: string;
  model: string;
  configured: boolean;
  charsRecebidos?: number;
};

const PROMPT_IA_BROWSER_FALLBACK = (textoExtraido: string, nomesEsperados: string[] = []) =>
  [
    "Você recebe o texto bruto de um PDF de cotação/pedido de fornecedor em português.",
    "Extraia EXATAMENTE os PRODUTOS reais. NÃO retorne cabeçalhos, rodapés, totais, impostos, frete, observações, assinaturas, dados bancários, formas de pagamento, páginas, 'itens selecionados', 'campanhas por grupos' ou textos de ajuda/menu/botões.",
    "Se uma descrição continuar na linha seguinte sem novos valores numéricos, concatene ao item anterior (NÃO crie um item novo só por quebra de linha).",
    "Preserve TODOS os campos SEMPRE como TEXTO (preserve vírgulas, pontos, zeros à esquerda, formato BR ou US, nunca converta para Number).",
    [
      "Campos obrigatórios por item:",
      "  • nomeProduto   — nome completo do produto, sem prefixos numéricos de item, sem códigos internos",
      "  • fabricante    — marca, laboratório ou fabricante do produto (ex: RENYLAB, BIOCON, IN VITRO); se não houver, deixe vazio",
      "  • grupo         — família/linha/categoria do produto conforme consta no PDF (ex: REAGENTES, MATERIAIS, BIOQUIMICA); se não houver coluna de grupo, deixe vazio",
      "  • quantidade    — número da quantidade pedida (ex: '100', '2,5')",
      "  • unidade       — unidade de medida (UN, CX, KT, PC, RL, FR, AMP, BB, LT, ML, GR, KG, M, GAL, POT, SACH, TUB, JGO, PR, DZ, FLA etc.)",
      "  • unidadeConteudo — quantidade por embalagem/apresentação, se explícita no PDF (ex: '100', '500ml'); senão, deixe vazio",
      "  • valorUnitario — SOMENTE o preço unitário do produto, sem percentual de desconto junto",
      "  • desconto      — percentual ou valor de desconto separado (ex: '5%', '0,00'); se não houver ou estiver embutido no valorUnitario, deixe vazio",
      "  • valorTotal    — valor total da linha (quantidade × preço); NÃO confunda com subtotal geral da nota",
    ].join("\n"),
    "REGRAS IMPORTANTES:",
    "  1. NÃO transforme TOTAIS GERAIS, subtotais, frete, PIS, COFINS, ICMS, IPI, IR em itens.",
    "  2. NÃO invente valores. Se um campo NÃO existir no PDF, retorne string VAZIA.",
    "  3. Se valorUnitario contiver dois números separados por espaço (ex: '19,0800 0,00'), o segundo é provavelmente desconto — separe os campos.",
    "  4. Nunca converta strings numéricas para Number. Preserve exatamente como aparece (ex: '1.234,56' ou '1234.56').",
    "Retorne JSON válido com a seguinte estrutura exata:",
    "{ \"itens\": [ { \"nomeProduto\": \"...\", \"fabricante\": \"...\", \"grupo\": \"...\", \"quantidade\": \"...\", \"unidade\": \"...\", \"unidadeConteudo\": \"...\", \"valorUnitario\": \"...\", \"desconto\": \"\", \"valorTotal\": \"...\" } ] }",
    "NENHUM markdown. Nenhuma frase introdutória ou de encerramento. SOMENTE o JSON.",
    nomesEsperados.length > 0 ? `Lista de apoio para match de nomes (não invente valores): ${nomesEsperados.join(" | ")}` : "",
    `Texto do PDF abaixo:\n${textoExtraido.slice(0, 40000)}`,
  ].filter(Boolean).join("\n\n");

const extrairDiretoViaOpenAiBrowser = async (
  payload: ExtrairCotacaoFinalComIaPayload,
  openAiApiKey: string,
  model = "gpt-4o-mini-2024-07-18",
): Promise<ExtrairCotacaoFinalComIaResponse> => {
  const prompt = PROMPT_IA_BROWSER_FALLBACK(payload.textoExtraido, payload.nomesEsperados);
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${openAiApiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: "Você é um extrator profissional de tabelas de cotação. A resposta deve ser APENAS um JSON valido, sem textos introdutórios." },
        { role: "user", content: prompt },
      ],
    }),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    throw new Error(`OpenAI falhou HTTP ${res.status}: ${t.slice(0, 400)}`);
  }
  const json = await res.json();
  const content = String(json?.choices?.[0]?.message?.content || "").trim();
  const parsed = (() => {
    try {
      const obj = JSON.parse(content);
      if (obj && Array.isArray(obj.itens)) return obj;
      if (obj && Array.isArray(obj)) return { itens: obj };
    } catch { /* ignore */ }
    try {
      const m = content.match(/\{[\s\S]*"itens"\s*:\s*\[([\s\S]*)\]\s*\}/);
      if (m) return JSON.parse(m[0]);
    } catch { /* ignore */ }
    return { itens: [] };
  })();
  return {
    itens: Array.isArray(parsed.itens) ? parsed.itens : [],
    provider: "openai (browser fallback)",
    model,
    configured: true,
  };
};

const CHAVE_OPENAI_BROWSER_FALLBACK =
  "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";

export const extrairCotacaoFinalComIa = async (payload: ExtrairCotacaoFinalComIaPayload) => {
  // Tenta primeiro ENDPOINT PÚBLICO (sem auth role), para não depender de sessão do usuário.
  try {
    const { data } = await fetchSupabaseJson<ExtrairCotacaoFinalComIaResponse>(
      '/cotacao/final/extrair-itens-public',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      { retries: 1, skipAuth: true },
    );
    if (data && Array.isArray(data.itens) && data.itens.length > 0) {
      return {
        itens: data.itens,
        provider: String(data.provider || 'openai (supabase public)'),
        model: String(data.model || ''),
        configured: Boolean(data.configured),
      };
    }
  } catch (err) {
    console.warn(
      '[PDF IA] Endpoint público Supabase falhou. Tentando endpoint autenticado/legado...',
      err instanceof Error ? err.message : err,
    );
  }

  // Fallback #2: endpoint legado (requer role — usado caso o público esteja indisponível mas usuário autenticado exista)
  try {
    const { data } = await fetchSupabaseJson<ExtrairCotacaoFinalComIaResponse>(
      '/cotacao/final/extrair-itens',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      { retries: 1 },
    );
    if (data && Array.isArray(data.itens) && data.itens.length > 0) {
      return {
        itens: data.itens,
        provider: String(data.provider || 'openai (supabase auth)'),
        model: String(data.model || ''),
        configured: Boolean(data.configured),
      };
    }
  } catch (err) {
    console.warn(
      '[PDF IA] Endpoint autenticado Supabase falhou. Tentando fallback direto OpenAI browser...',
      err instanceof Error ? err.message : err,
    );
  }

  // Fallback #3: chama OpenAI DIRETAMENTE do navegador (chave configurada no projeto) — último recurso,
  // garante que a IA SEMPRE seja tentada, independente de sessão ou disponibilidade da Edge Function.
  try {
    const resposta = await extrairDiretoViaOpenAiBrowser(payload, CHAVE_OPENAI_BROWSER_FALLBACK);
    return {
      itens: resposta.itens,
      provider: resposta.provider,
      model: resposta.model,
      configured: resposta.configured,
    };
  } catch (err) {
    console.warn('[PDF IA] Fallback browser OpenAI também falhou: %s', err instanceof Error ? err.message : err);
    return {
      itens: [],
      provider: 'openai (falhou 3 tentativas)',
      model: '',
      configured: false,
    };
  }
};
