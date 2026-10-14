// =============================================================================
//  Camada 3: LLM Reranker com Gemini 2.5 Flash (grupos_ia)
// =============================================================================

import { geminiGenerateContent } from '../gemini_client.ts';
import { GrupoCandidato } from './regras.ts';
import { AtributosProduto } from './normalizador.ts';

export type RespostaReranker = {
  grupoIdEscolhido: string | 'NENHUM';
  confianca: number;
  justificativa: string;
};

/**
 * Executa o desempate e reranking inteligente usando Gemini 2.5 Flash
 */
export const executarLlmReranker = async ({
  descricaoProduto,
  ncm,
  atributos,
  candidatos,
}: {
  descricaoProduto: string;
  ncm?: string;
  atributos?: AtributosProduto;
  candidatos: GrupoCandidato[];
}): Promise<RespostaReranker | null> => {
  if (!descricaoProduto || candidatos.length === 0) return null;

  const candidatosFormatados = candidatos.map((c) => ({
    id: c.id,
    nome: c.nome,
    descricao: c.descricao || '',
    classificacao: c.classificacao || '',
    palavrasChave: c.palavrasChave || [],
  }));

  const prompt = `Você é um classificador especialista em suprimentos farmacêuticos e hospitalares de um laboratório de análises clínicas.
Sua tarefa é analisar a descrição de um produto extraído de uma NF-e e escolher o GRUPO DE ESTOQUE correto entre as opções fornecidas.

REGRAS OBRIGATÓRIAS:
1. Você DEVE escolher ESTRITAMENTE um dos IDs da lista de candidatos abaixo, OU "NENHUM".
2. Se nenhum candidato representar a mesma categoria ou finalidade do produto, retorne "NENHUM".
3. Respeite atributos discriminantes: calibre (23G vs 25G), volume (3ml vs 5ml), tipo de aditivo (EDTA vs Citrato). Se houver discrepância explícita, NÃO escolha o grupo.
4. "confianca" deve ser um valor numérico entre 0.0 e 1.0.

PRODUTO DA NF-E:
- Descrição: "${descricaoProduto}"
${ncm ? `- NCM: ${ncm}` : ''}
${atributos ? `- Atributos detectados: ${JSON.stringify(atributos)}` : ''}

GRUPOS CANDIDATOS:
${JSON.stringify(candidatosFormatados, null, 2)}

Devolva a resposta EXCLUSIVAMENTE em formato JSON com o seguinte schema:
{
  "grupoId": "id-do-grupo ou NENHUM",
  "confianca": 0.95,
  "justificativa": "breve explicação do motivo da escolha em até 20 palavras"
}`;

  try {
    const { parsedJson } = await geminiGenerateContent(prompt, {
      model: 'gemini-2.5-flash',
      responseMimeType: 'application/json',
      temperature: 0.0,
      timeoutMs: 15000,
      maxRetries: 1,
    });

    if (parsedJson && typeof parsedJson === 'object') {
      const res = parsedJson as any;
      const grupoId = String(res.grupoId || '').trim();
      const conf = Math.max(0, Math.min(1, Number(res.confianca) || 0.70));
      const justificativa = String(res.justificativa || 'Seleção assistida por IA generativa.').trim();

      // Validação de segurança: o id precisa constar na lista de candidatos ou ser "NENHUM"
      const idValido = grupoId === 'NENHUM' || candidatos.some((c) => c.id === grupoId);
      if (idValido) {
        return {
          grupoIdEscolhido: grupoId,
          confianca: Math.round(conf * 100) / 100,
          justificativa,
        };
      }
    }
  } catch (err) {
    console.warn(`[grupos_ia/reranker_llm] Falha na execução do LLM reranker: ${err}`);
  }

  return null;
};
