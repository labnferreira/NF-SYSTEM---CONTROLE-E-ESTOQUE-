import { GoogleGenerativeAI } from '@google/generative-ai';
import type { CotacaoFinalItemPreco } from '../../types/cotacao';

const AI_PROMPT = `Você é um especialista em extração de dados de cotações e orçamentos farmacêuticos e hospitalares.
Extraia ESTRITAMENTE os itens/produtos da cotação do texto fornecido abaixo (originado de um PDF). 
Ignore cabeçalhos da empresa, totalizadores finais da nota, e informações de rodapé. Foque apenas na tabela de produtos.

Devolva a resposta EXCLUSIVAMENTE como um array JSON válido de objetos, sem formatação markdown (como \`\`\`json) e sem explicações.

Para cada produto encontrado, crie um objeto com exatamente estas chaves:
- "codigo": string (código do produto no fornecedor, se houver, senão "")
- "nomeProduto": string (nome do produto e sua apresentação/miligramagem)
- "fabricante": string (nome da marca ou laboratório, ex: MEDQUIM, EMS, DESCARPACK. Use "" se não encontrar)
- "quantidade": string (apenas os números da quantidade, ex: "100" ou "50")
- "unidade": string (a sigla da unidade de medida, ex: "UN", "CX", "AMP", "FR")
- "valorUnitario": string (apenas o valor numérico em reais, ex: "1.250,50" ou "5,00")
- "valorTotal": string (apenas o valor numérico em reais, ex: "500,00")
- "lote": string (se houver lote indicado na linha, senão "")
- "validade": string (se houver data de validade, senão "")

Dicas de extração:
- Às vezes o PDF é tabular e os espaços se perdem. O fabricante costuma ser a palavra imediatamente anterior às colunas de quantidade e preço.
- Não confunda "UN", "CX", etc. com o fabricante.
- Retorne apenas o array JSON. Exemplo: [{"codigo":"123","nomeProduto":"DIPIRONA 500MG","fabricante":"MEDLEY","quantidade":"100","unidade":"CX","valorUnitario":"5,50","valorTotal":"550,00","lote":"","validade":""}]

Texto do PDF:
`;

export type AiExtractionResult = {
  sucesso: boolean;
  itens: Partial<CotacaoFinalItemPreco>[];
  mensagem: string;
};

export const extrairItensComIA = async (textoBruto: string): Promise<AiExtractionResult> => {
  const apiKey = import.meta.env.VITE_GEMINI_API_KEY;
  
  if (!apiKey) {
    return {
      sucesso: false,
      itens: [],
      mensagem: "Aviso: A Chave da API do Gemini (VITE_GEMINI_API_KEY) não está configurada. Configure no arquivo .env.local para usar a IA.",
    };
  }

  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });

    const promptText = `${AI_PROMPT}\n\n${textoBruto.substring(0, 30000)}`; // limite conservador

    const result = await model.generateContent(promptText);
    const response = await result.response;
    let text = response.text();
    
    // Limpa possível formatação de código markdown
    if (text.startsWith('\`\`\`json')) {
      text = text.replace(/^\`\`\`json/, '').replace(/\`\`\`$/, '').trim();
    } else if (text.startsWith('\`\`\`')) {
      text = text.replace(/^\`\`\`/, '').replace(/\`\`\`$/, '').trim();
    }

    const jsonParsed = JSON.parse(text);
    
    if (!Array.isArray(jsonParsed)) {
      throw new Error("A resposta da IA não é um array válido.");
    }

    return {
      sucesso: true,
      itens: jsonParsed,
      mensagem: `IA extraiu ${jsonParsed.length} itens com sucesso.`,
    };
  } catch (error) {
    console.error("Erro na extração via IA:", error);
    return {
      sucesso: false,
      itens: [],
      mensagem: `Falha na IA: ${error instanceof Error ? error.message : "Erro desconhecido"}`,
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
  const apiKey = import.meta.env.VITE_GEMINI_API_KEY;

  if (!apiKey) {
    return {
      sucesso: false,
      itens: [],
      mensagem: "Aviso: A Chave da API do Gemini (VITE_GEMINI_API_KEY) não está configurada. Continuando sem o apoio da IA.",
    };
  }

  if (!produtos || produtos.length === 0) {
    return {
      sucesso: true,
      itens: [],
      mensagem: "Nenhum produto enviado para enriquecimento da IA.",
    };
  }

  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });

    const produtosSimplificados = produtos.map(p => ({
      nomeProdutoOriginal: p.nomeProduto,
      codigo: p.codigo || ""
    }));

    const promptText = `Você é um especialista em conciliação de dados farmacêuticos e hospitalares.
Abaixo, você tem um texto bruto extraído de um PDF de cotação/orçamento de fornecedor.
Você também receberá uma lista de produtos (em JSON) que foram detectados pelo nosso sistema nesse PDF.

Sua tarefa única é analisar o texto do PDF e retornar, para cada produto da lista, os seguintes campos:
1. "fabricante": O nome da marca, fabricante ou laboratório (ex: EMS, MEDLEY, CRISTALIA, EUROFARMA, BIOLAB, DESCARPACK, etc.). Retorne string vazia "" se não encontrar.
2. "unidadeConteudo": A quantidade por embalagem/unidade comercial (ex: "c/100", "c/50", "10 testes", "100ml", "10 amp", "CX C/100", etc.). Retorne string vazia "" se não encontrar.

Regras importantes:
- Não tente criar novos produtos ou mudar os dados dos produtos existentes.
- A resposta deve ser estritamente um array JSON válido de objetos, contendo exatamente as chaves:
  - "nomeProdutoOriginal": O exato nome do produto que passamos na lista.
  - "fabricante": O fabricante correspondente encontrado no texto do PDF.
  - "unidadeConteudo": A quantidade unitária (qtd por unit) correspondente encontrada no texto do PDF.
- Retorne APENAS o array JSON válido, sem qualquer tipo de formatação de bloco de código markdown (NÃO use \`\`\`json ou \`\`\`) e sem explicações.

Lista de produtos:
${JSON.stringify(produtosSimplificados, null, 2)}

Texto do PDF:
${textoBruto.substring(0, 30000)}
`;

    const result = await model.generateContent(promptText);
    const response = await result.response;
    let text = response.text();

    if (text.startsWith('\`\`\`json')) {
      text = text.replace(/^\`\`\`json/, '').replace(/\`\`\`$/, '').trim();
    } else if (text.startsWith('\`\`\`')) {
      text = text.replace(/^\`\`\`/, '').replace(/\`\`\`$/, '').trim();
    }

    const jsonParsed = JSON.parse(text);

    if (!Array.isArray(jsonParsed)) {
      throw new Error("A resposta da IA de apoio não é um array válido.");
    }

    return {
      sucesso: true,
      itens: jsonParsed,
      mensagem: `IA de apoio identificou fabricante/embalagem para ${jsonParsed.length} produtos.`,
    };
  } catch (error) {
    console.error("Erro na extração de apoio via IA:", error);
    return {
      sucesso: false,
      itens: [],
      mensagem: `IA de apoio indisponível ou falhou: ${error instanceof Error ? error.message : "Erro desconhecido"}`,
    };
  }
};

