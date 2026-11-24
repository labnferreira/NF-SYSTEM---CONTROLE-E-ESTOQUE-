import type { AgendamentoColetaDomiciliar, WorklabPrintOcrResult, ExameItemColeta } from '../types/agendaColeta';

/**
 * Converte File ou Blob em string Base64 limpa
 */
export async function blobParaBase64(blob: Blob): Promise<{ data: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result as string;
      const match = result.match(/^data:(image\/[a-zA-Z+]+);base64,(.+)$/);
      if (match) {
        resolve({ mimeType: match[1], data: match[2] });
      } else {
        const parts = result.split(',');
        resolve({ mimeType: blob.type || 'image/jpeg', data: parts[1] || '' });
      }
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

/**
 * Otimiza e redimensiona a imagem para no máximo 1600px para transmissão rápida e leve
 */
export async function prepararImagemParaOcr(arquivoOuBlob: File | Blob): Promise<{ data: string; mimeType: string }> {
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    try {
      return await new Promise((resolve, reject) => {
        const img = new Image();
        const url = URL.createObjectURL(arquivoOuBlob);
        img.onload = () => {
          URL.revokeObjectURL(url);
          let { width, height } = img;
          const maxDim = 1600;
          if (width > maxDim || height > maxDim) {
            if (width > height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, width, height);
            const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
            const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
            if (match) {
              resolve({ mimeType: match[1], data: match[2] });
              return;
            }
          }
          blobParaBase64(arquivoOuBlob).then(resolve).catch(reject);
        };
        img.onerror = () => {
          URL.revokeObjectURL(url);
          blobParaBase64(arquivoOuBlob).then(resolve).catch(reject);
        };
        img.src = url;
      });
    } catch {
      return blobParaBase64(arquivoOuBlob);
    }
  }
  return blobParaBase64(arquivoOuBlob);
}

/**
 * Gera links universais para Waze e Google Maps com base no endereço
 */
export function gerarLinksGps(endereco: {
  logradouro?: string;
  numero?: string;
  bairro?: string;
  cidade?: string;
}): { linkGoogleMaps: string; linkWaze: string } {
  const partes = [
    endereco.logradouro,
    endereco.numero,
    endereco.bairro,
    endereco.cidade || 'Patos',
    'PB',
  ].filter(Boolean);

  const query = partes.join(', ');
  const linkGoogleMaps = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
  const linkWaze = `https://waze.com/ul?q=${encodeURIComponent(query)}&navigate=yes`;

  return { linkGoogleMaps, linkWaze };
}

/**
 * Modelos Gemini Vision modernos com suporte a multimodal
 */
const MODELOS_VISION = [
  'gemini-3.5-flash-lite',
  'gemini-3.6-flash',
  'gemini-3.5-flash',
  'gemini-3.8-flash',
];

/**
 * Extrai os dados do paciente, endereço e exames de um print do Worklab usando Gemini Vision
 */
export async function extrairDadosWorklabPrint(
  arquivoOuBlob: File | Blob
): Promise<WorklabPrintOcrResult> {
  const apiKey = (import.meta as any).env?.VITE_GEMINI_API_KEY;

  if (!apiKey) {
    return {
      sucesso: false,
      mensagem:
        'Chave da API Gemini (VITE_GEMINI_API_KEY) não configurada. Preencha os campos manualmente.',
    };
  }

  try {
    const { data: base64Data, mimeType } = await prepararImagemParaOcr(arquivoOuBlob);

    if (!base64Data) {
      return { sucesso: false, mensagem: 'Imagem inválida ou vazia.' };
    }

    const prompt = `Você é um leitor óptico especialista em prontuários e orçamentos do software laboratorial Worklab.
Analise a captura de tela da tela de Atendimento / Orçamento do Worklab fornecida e extraia todos os dados com máxima fidelidade.

Orientações para os campos:
1. PACIENTE:
   - "Fichário": número do fichário (ex: 20124)
   - "Nome": nome completo do paciente
   - "CPF": CPF formatado (ex: 050.005.404-50)
   - "Data Nasc": data de nascimento no formato YYYY-MM-DD
   - "Sexo": 'M' ou 'F'
   - "Celular": telefone/celular com DDD (ex: 83 9108-4105)
   - "Convênio": nome do convênio (ex: CUPOM DE DESCONTO, PARTICULAR, etc.)
2. ENDEREÇO:
   - "Endereço": logradouro e número (ex: RUA JOSE ARAUJO SOBRINHO 298 - NOVO HOF). Separe em logradouro, número e bairro se possível.
   - "Cidade": cidade (ex: PATOS)
   - "Diagnóstico": no Worklab, o campo Diagnóstico frequentemente contém o PONTO DE REFERÊNCIA de acesso (ex: "na rua por trás do Arizona Hall subindo a esquerda."). Extraia como "pontoReferencia".
3. PREPARO / JEJUM:
   - Verifique o campo "Jejum" (Sim / Não). Se for "Sim", "jejumObrigatorio": true.
4. EXAMES:
   - Extraia a lista de todos os exames listados na tabela com seus códigos (mnemônico, ex: HG, TSHAL, VITAB, COLDM), descrição completa e preço se visível.
   - Verifique se há linha com "COLETA DOMICILIAR" e capture o preço como "taxaDeslocamento".
5. VALORES:
   - Capture o "TOTAL" (R$).

Responda EXCLUSIVAMENTE um JSON estrito, sem markdown ou caracteres adicionais, no seguinte formato:
{
  "fichario": "string",
  "nome": "string",
  "cpf": "string",
  "dataNascimento": "YYYY-MM-DD",
  "sexo": "M" | "F",
  "celular": "string",
  "convenio": "string",
  "logradouro": "string",
  "numero": "string",
  "bairro": "string",
  "cidade": "string",
  "pontoReferencia": "string",
  "jejum": "Sim" | "Não",
  "taxaDeslocamento": 0.00,
  "valorTotal": 0.00,
  "exames": [
    { "codigo": "string", "nome": "string", "preco": 0.00 }
  ]
}`;

    let textoResposta = '';
    let ultimoErro = '';

    // Cascata de modelos modernos com fallback automático
    for (const modelo of MODELOS_VISION) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 18000);

        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent?key=${apiKey}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    { text: prompt },
                    {
                      inline_data: {
                        mime_type: mimeType || 'image/jpeg',
                        data: base64Data,
                      },
                    },
                  ],
                },
              ],
            }),
            signal: controller.signal,
          }
        );

        clearTimeout(timeoutId);

        if (res.status === 200) {
          const jsonResp = await res.json();
          textoResposta = jsonResp.candidates?.[0]?.content?.parts?.[0]?.text || '';
          if (textoResposta) break;
        } else if (res.status === 503 || res.status === 429) {
          ultimoErro = `Modelo ${modelo} ocupado (${res.status}). Tentando alternativa...`;
          // Aguarda 600ms antes da próxima tentativa
          await new Promise((r) => setTimeout(r, 600));
        } else {
          const errData = await res.json().catch(() => ({}));
          ultimoErro = errData.error?.message || `Erro ${res.status}`;
        }
      } catch (err: any) {
        ultimoErro = err?.name === 'AbortError' ? 'Tempo limite esgotado' : err?.message || 'Falha de conexão';
      }
    }

    if (!textoResposta) {
      return {
        sucesso: false,
        mensagem: `Não foi possível processar o print no momento: ${ultimoErro}. Tente novamente ou preencha manualmente.`,
      };
    }

    // Extrai JSON limpo mesmo se a resposta contiver blocos markdown
    const jsonMatch = textoResposta.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return {
        sucesso: false,
        mensagem: 'A IA não retornou um formato JSON válido do print. Tente enviar uma foto mais nítida.',
      };
    }

    const parsed = JSON.parse(jsonMatch[0]);

    // Constrói objeto estruturado
    const examesMapeados: ExameItemColeta[] = Array.isArray(parsed.exames)
      ? parsed.exames.map((ex: any) => {
          if (typeof ex === 'string') {
            return { nome: ex, preco: 0 };
          }
          return {
            codigo: ex.codigo || '',
            nome: ex.nome || '',
            preco: typeof ex.preco === 'number' ? ex.preco : Number(ex.preco) || 0,
          };
        })
      : [];

    const enderecoLimpo = {
      logradouro: parsed.logradouro || '',
      numero: parsed.numero || '',
      bairro: parsed.bairro || '',
      cidade: parsed.cidade || 'Patos',
      pontoReferencia: parsed.pontoReferencia || '',
    };

    const { linkGoogleMaps, linkWaze } = gerarLinksGps(enderecoLimpo);

    const camposIdentificados: string[] = [];
    if (parsed.nome) camposIdentificados.push(`Paciente: ${parsed.nome}`);
    if (parsed.celular) camposIdentificados.push(`Contato: ${parsed.celular}`);
    if (parsed.logradouro) camposIdentificados.push(`Endereço: ${parsed.logradouro}`);
    if (parsed.pontoReferencia) camposIdentificados.push(`Ponto de Ref.`);
    if (examesMapeados.length > 0) camposIdentificados.push(`${examesMapeados.length} exames`);
    if (parsed.valorTotal) camposIdentificados.push(`Total: R$ ${parsed.valorTotal}`);

    const dadosParciais: Partial<AgendamentoColetaDomiciliar> = {
      paciente: {
        nome: parsed.nome || '',
        cpfOuRg: parsed.cpf || '',
        dataNascimento: parsed.dataNascimento || '',
        sexo: parsed.sexo === 'M' || parsed.sexo === 'F' ? parsed.sexo : 'Outro',
        celular: parsed.celular || '',
        fichario: parsed.fichario || '',
        convenio: parsed.convenio || 'Particular',
      },
      endereco: {
        ...enderecoLimpo,
        linkGoogleMaps,
        linkWaze,
      },
      exames: examesMapeados,
      jejumObrigatorio: parsed.jejum === 'Sim',
      instrucoesPreparo:
        parsed.jejum === 'Sim'
          ? 'Jejum obrigatório de 8 a 12 horas. Água permitida com moderação.'
          : 'Jejum não obrigatório.',
      observacoesAcesso: parsed.pontoReferencia || '',
      valorTaxaDeslocamento:
        typeof parsed.taxaDeslocamento === 'number'
          ? parsed.taxaDeslocamento
          : Number(parsed.taxaDeslocamento) || 0,
      valorTotal:
        typeof parsed.valorTotal === 'number'
          ? parsed.valorTotal
          : Number(parsed.valorTotal) || 0,
    };

    return {
      sucesso: true,
      dados: dadosParciais,
      camposIdentificados,
      mensagem: `Dados extraídos com sucesso! ${camposIdentificados.join(' • ')}`,
    };
  } catch (error) {
    console.error('Erro na extração OCR via Gemini Vision:', error);
    return {
      sucesso: false,
      mensagem:
        error instanceof Error
          ? `Falha ao interpretar print: ${error.message}`
          : 'Não foi possível ler a imagem do Worklab.',
    };
  }
}
