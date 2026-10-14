import { fetchSupabaseJson } from '../../utils/supabaseResilience';
import type { CotacaoFinalItemPreco } from '../../types/cotacao';

export type AiExtractionResult = {
  sucesso: boolean;
  itens: Partial<CotacaoFinalItemPreco>[];
  mensagem: string;
};

export const extrairItensComIA = async (textoBruto: string): Promise<AiExtractionResult> => {
  if (!textoBruto || !textoBruto.trim()) {
    return {
      sucesso: false,
      itens: [],
      mensagem: "Texto bruto não fornecido para extração por IA.",
    };
  }

  try {
    const { data } = await fetchSupabaseJson<{
      sucesso: boolean;
      itens: Partial<CotacaoFinalItemPreco>[];
      mensagem: string;
    }>('/ai/pdf-extract', {
      method: 'POST',
      body: JSON.stringify({
        tipo: 'itens',
        textoBruto,
      }),
    }, { retries: 2, includeJsonContentType: true });

    return {
      sucesso: Boolean(data?.sucesso),
      itens: Array.isArray(data?.itens) ? data.itens : [],
      mensagem: data?.mensagem || "Processamento de IA concluído com sucesso.",
    };
  } catch (error) {
    console.error("Erro na extração via backend de IA:", error);
    return {
      sucesso: false,
      itens: [],
      mensagem: `Falha no serviço de IA: ${error instanceof Error ? error.message : "Erro desconhecido"}`,
    };
  }
};

export type AiApoioItemResult = {
  nomeProdutoOriginal: string;
  fabricante: string;
  unidadeConteudo: string;
};

export type AiApoioResult = {
  sucesso: boolean;
  itens: AiApoioItemResult[];
  mensagem: string;
};

export const extrairFabricanteEQtdUnitComIA = async (
  produtos: { nomeProduto: string; codigo?: string }[],
  textoBruto: string
): Promise<AiApoioResult> => {
  if (!produtos || produtos.length === 0) {
    return {
      sucesso: true,
      itens: [],
      mensagem: "Nenhum produto enviado para enriquecimento da IA.",
    };
  }

  try {
    const { data } = await fetchSupabaseJson<{
      sucesso: boolean;
      itens: AiApoioItemResult[];
      mensagem: string;
    }>('/ai/pdf-extract', {
      method: 'POST',
      body: JSON.stringify({
        tipo: 'apoio',
        textoBruto,
        produtos,
      }),
    }, { retries: 2, includeJsonContentType: true });

    return {
      sucesso: Boolean(data?.sucesso),
      itens: Array.isArray(data?.itens) ? data.itens : [],
      mensagem: data?.mensagem || "Enriquecimento de produtos concluído pela IA.",
    };
  } catch (error) {
    console.error("Erro na extração de apoio via backend de IA:", error);
    return {
      sucesso: false,
      itens: [],
      mensagem: `IA de apoio indisponível: ${error instanceof Error ? error.message : "Erro desconhecido"}`,
    };
  }
};
