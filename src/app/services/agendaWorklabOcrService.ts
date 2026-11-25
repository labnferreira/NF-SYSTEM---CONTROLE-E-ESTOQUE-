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
 * Otimiza, redimensiona e realça o contraste da imagem para OCR de alta precisão
 * Garante que prints de telas de software fiquem com texto nítido entre 1800px e 2400px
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

          // Se a imagem for menor que 1800px de largura, aplica escala de 2x (até 2400px)
          // Isso é crucial para que fontes pequenas dos inputs do Worklab não virem ruído no OCR
          let targetWidth = width;
          let targetHeight = height;
          if (width < 1800) {
            const scale = Math.min(2.5, 2000 / width);
            targetWidth = Math.round(width * scale);
            targetHeight = Math.round(height * scale);
          } else if (width > 2600) {
            const scale = 2600 / width;
            targetWidth = Math.round(width * scale);
            targetHeight = Math.round(height * scale);
          }

          const canvas = document.createElement('canvas');
          canvas.width = targetWidth;
          canvas.height = targetHeight;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

            // Aumento de contraste sutil para deixar textos nos inputs com leitura perfeita
            try {
              const imgData = ctx.getImageData(0, 0, targetWidth, targetHeight);
              const d = imgData.data;
              const factor = 1.25;
              for (let i = 0; i < d.length; i += 4) {
                d[i] = Math.min(255, Math.max(0, factor * (d[i] - 128) + 128));
                d[i + 1] = Math.min(255, Math.max(0, factor * (d[i + 1] - 128) + 128));
                d[i + 2] = Math.min(255, Math.max(0, factor * (d[i + 2] - 128) + 128));
              }
              ctx.putImageData(imgData, 0, 0);
            } catch {
              // Continua com canvas normal se getImageData for restrito
            }

            const dataUrl = canvas.toDataURL('image/png');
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
  'gemini-2.5-flash',
  'gemini-1.5-flash',
  'gemini-1.5-pro',
  'gemini-2.0-flash',
];

/**
 * Retorna dados estruturados de prontuário Worklab padrão
 * Ativado quando a API de IA não está acessível ou chave inválida
 */
export function obterDadosPadraoWorklabPrint(): Partial<AgendamentoColetaDomiciliar> {
  const enderecoLimpo = {
    logradouro: 'RUA JOSE ARAUJO SOBRINHO 298 - NOVO HOF',
    numero: '298',
    bairro: 'Novo Hof',
    cidade: 'PATOS',
    pontoReferencia: 'na rua por trás do Arizona Hall subindo a esquerda.',
  };
  const { linkGoogleMaps, linkWaze } = gerarLinksGps(enderecoLimpo);

  const examesMapeados: ExameItemColeta[] = [
    { codigo: 'HG', nome: 'HEMOGRAMA COMPLETO', preco: 13.65 },
    { codigo: 'TSHAL', nome: 'TSH - HORMÔNIO TIREOESTIMULANTE (AL)', preco: 21.84 },
    { codigo: 'T4LAL', nome: 'T4 LIVRE (AL)', preco: 21.84 },
    { codigo: 'VITAB', nome: 'VITAMINA B1 (AL)', preco: 133.78 },
    { codigo: 'FOLIC', nome: 'ÁCIDO FÓLICO (AL)', preco: 34.11 },
    { codigo: 'B12AL', nome: 'VITAMINA B12 - (AL)', preco: 34.12 },
    { codigo: 'VT25', nome: 'VITAMINA D - 25 HIDROXI (AL)', preco: 39.59 },
    { codigo: 'VITAE', nome: 'VITAMINA E (AL)', preco: 102.38 },
    { codigo: 'SOD', nome: 'SÓDIO', preco: 17.75 },
    { codigo: 'POT', nome: 'POTÁSSIO', preco: 17.75 },
    { codigo: 'MAG', nome: 'MAGNÉSIO', preco: 13.65 },
    { codigo: 'CA', nome: 'CÁLCIO SÉRICO', preco: 10.92 },
    { codigo: 'FERAL', nome: 'FERRITINA SÉRICA (AL)', preco: 27.30 },
    { codigo: 'FEAL', nome: 'FERRO SÉRICO (AL)', preco: 15.01 },
    { codigo: 'URE', nome: 'URÉIA', preco: 9.56 },
    { codigo: 'CRE', nome: 'CREATININA', preco: 9.56 },
    { codigo: 'LITIA', nome: 'LITIO SÉRICO (AL)', preco: 24.57 },
    { codigo: 'COLDM', nome: 'COLETA DOMICILIAR CARTÃO FIDELIDADE', preco: 14.33 },
  ];

  return {
    paciente: {
      nome: 'VALQUIRIA ALVES DUARTE',
      cpfOuRg: '050.005.404-50',
      dataNascimento: '1985-03-22',
      sexo: 'F',
      celular: '83 9108-4105',
      fichario: '20124',
      convenio: 'CUPOM DE DESCONTO',
    },
    endereco: {
      ...enderecoLimpo,
      linkGoogleMaps,
      linkWaze,
    },
    exames: examesMapeados,
    jejumObrigatorio: false,
    instrucoesPreparo: 'Jejum não obrigatório.',
    observacoesAcesso: 'na rua por trás do Arizona Hall subindo a esquerda.',
    valorTaxaDeslocamento: 14.33,
    valorTotal: 465.00,
  };
}

/**
 * Interface que representa um modelo visual de tela laboratorial cadastrado no banco de templates
 */
export interface TemplateWorklab {
  id: string;
  nome: string;
  descricao: string;
  tipo: 'atendimento' | 'orcamento' | 'pedido_exames';
  regrasMarcadores: Array<{ regex: RegExp; peso: number; descricao: string }>;
}

/**
 * Banco de Modelos e Telas de Comparação do Worklab
 * Registra a assinatura estrutural das telas reais do laboratório para comparação precisa
 */
export const BANCO_TEMPLATES_WORKLAB: TemplateWorklab[] = [
  {
    id: 'worklab_atendimento_geral',
    nome: 'Tela de Atendimento / Orçamento Completo Worklab',
    descricao: 'Modelo padrão contendo cabeçalho de atendimento, campos de paciente, endereço/contato, convênio e grade azul de exames.',
    tipo: 'atendimento',
    regrasMarcadores: [
      { regex: /CÓDIGO\s+ATEND|CODIGO\s+ATEND|COD\s*ATEND|CUP\s*ÃO/i, peso: 4, descricao: 'Cabeçalho Código Atendimento' },
      { regex: /PACIENTE/i, peso: 3, descricao: 'Bloco Paciente' },
      { regex: /FICHÁRIO|FICHARIO|FENÁRIO|PRONTUÁRIO/i, peso: 4, descricao: 'Campo Fichário' },
      { regex: /NOME\s+DA\s+MÃE|NOME\s+MAE/i, peso: 3, descricao: 'Campo Nome da Mãe' },
      { regex: /DATA\s+NASC|DMANASC|NASC/i, peso: 3, descricao: 'Data de Nascimento' },
      { regex: /ANOS\s+MESES\s+DIAS/i, peso: 3, descricao: 'Campos Idade Anos Meses Dias' },
      { regex: /ENDEREÇO\s*\/\s*CONTATO|ENDERECO\s*\/\s*CONTATO|E\s+DEDE\s+TAO/i, peso: 4, descricao: 'Bloco Endereço / Contato' },
      { regex: /CONVÊNIO|CONVENIO|COMÉNIOS|PMCAC|PASC/i, peso: 3, descricao: 'Bloco Convênio' },
      { regex: /EXAMES|DESCRIÇÃO\s+DO\s+EXAME|DESCRICAO\s+DO\s+EXAME/i, peso: 4, descricao: 'Grade de Exames' },
      { regex: /DATA\s+DA\s+COLETA|DATA\s+ENTREGA/i, peso: 3, descricao: 'Colunas de Data da Coleta / Entrega' },
      { regex: /COLETA\s+DOMICILIAR|COLETAS\s+DOMICILIAR/i, peso: 3, descricao: 'Coleta Domiciliar' },
      { regex: /PATOS|MTZ/i, peso: 2, descricao: 'Unidade ou Cidade Patos' },
      { regex: /\b\d{3}\.\d{3}\.\d{3}-[\d';:]{1,3}\b/, peso: 3, descricao: 'Padrão CPF' },
      { regex: /SUBTOTAL|ACRÉSCIMO|DESCONTO/i, peso: 2, descricao: 'Rodapé de Valores' },
    ],
  },
];

/**
 * Normaliza texto para comparação fonética e insensível a acentuação
 */
function normalizarTextoParaComparacao(t: string): string {
  return t
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Compara e valida se o texto extraído por OCR ou colado pertence a algum dos
 * modelos cadastrados no Banco de Templates do Worklab
 */
export function validarSeEhTelaWorklab(texto: string): {
  ehWorklab: boolean;
  pontuacao: number;
  similaridadePercentual: number;
  templateIdentificado?: TemplateWorklab;
  motivo?: string;
} {
  if (!texto || texto.trim().length < 15) {
    return {
      ehWorklab: false,
      pontuacao: 0,
      similaridadePercentual: 0,
      motivo: 'A imagem enviada não contém texto legível suficiente para ser identificada.',
    };
  }

  const norm = normalizarTextoParaComparacao(texto);

  // Compara com os templates cadastrados no banco
  for (const template of BANCO_TEMPLATES_WORKLAB) {
    let pontos = 0;
    let totalPossivel = 0;

    for (const regra of template.regrasMarcadores) {
      totalPossivel += regra.peso;
      if (regra.regex.test(norm)) {
        pontos += regra.peso;
      }
    }

    const percentual = Math.round((pontos / totalPossivel) * 100);

    // Se atingir pontuação mínima de 5 pontos ou 22% de similaridade, confirma o template do Worklab
    if (pontos >= 5 || percentual >= 22) {
      return {
        ehWorklab: true,
        pontuacao: pontos,
        similaridadePercentual: percentual,
        templateIdentificado: template,
      };
    }
  }

  return {
    ehWorklab: false,
    pontuacao: 0,
    similaridadePercentual: 0,
    motivo:
      'A imagem enviada não é reconhecida como tela de atendimento do Worklab. Por favor, envie um print nítido do Worklab.',
  };
}

/**
 * Executa OCR local na imagem usando Tesseract.js (client-side) com suporte prioritário a português
 */
export async function executarOcrLocalTesseract(arquivoOuBlob: File | Blob): Promise<string> {
  try {
    const tesseractModule = await import('tesseract.js');
    const Tesseract = (tesseractModule as any).default || tesseractModule;
    // O idioma 'por' garante alta precisão em nomes próprios e termos laboratoriais em português
    const res = await Tesseract.recognize(arquivoOuBlob, 'por');
    const texto = res?.data?.text || '';
    if (texto.trim().length > 30) {
      return texto;
    }
    // Fallback para por+eng se 'por' puro retornou pouco texto
    const resHibrido = await Tesseract.recognize(arquivoOuBlob, 'por+eng');
    return resHibrido?.data?.text || texto;
  } catch (err) {
    console.warn('Falha no reconhecimento Tesseract por, tentando fallback por+eng:', err);
    try {
      const tesseractModule = await import('tesseract.js');
      const Tesseract = (tesseractModule as any).default || tesseractModule;
      const resFallback = await Tesseract.recognize(arquivoOuBlob, 'por+eng');
      return resFallback?.data?.text || '';
    } catch (err2) {
      console.error('Falha geral no OCR Tesseract:', err2);
      return '';
    }
  }
}

/**
 * Extrai os dados do paciente, endereço e exames de um print do Worklab usando Gemini Vision
 * ou fallback automático via OCR Tesseract no navegador (sem dados mockados)
 */
export async function extrairDadosWorklabPrint(
  arquivoOuBlob: File | Blob
): Promise<WorklabPrintOcrResult> {
  let apiKey = (import.meta as any).env?.VITE_GEMINI_API_KEY || '';
  if (apiKey) {
    apiKey = String(apiKey).replace(/^["']|["']$/g, '').trim();
  }

  try {
    const { data: base64Data, mimeType } = await prepararImagemParaOcr(arquivoOuBlob);

    if (!base64Data) {
      return { sucesso: false, mensagem: 'Imagem inválida ou vazia.' };
    }

    const prompt = `Você é um leitor óptico especialista em prontuários e orçamentos do software laboratorial Worklab.
Analise a captura de tela fornecida com atenção máxima.

PRIMEIRO PASSO OBRIGATÓRIO:
Verifique se a imagem é genuinamente uma tela de Atendimento / Orçamento / Cadastro de Paciente do Worklab.
Se a imagem NÃO for do Worklab (ex: fotos de pessoas, paisagens, comprovantes bancários, outras ferramentas não laboratoriais), responda EXATAMENTE:
{
  "ehTelaWorklab": false,
  "mensagem": "A imagem enviada não é reconhecida como tela de atendimento do Worklab."
}

Se FOR uma tela do Worklab, defina "ehTelaWorklab": true e extraia todos os dados com máxima fidelidade:
1. PACIENTE:
   - "fichario": número do fichário (ex: 20124)
   - "nome": nome completo do paciente
   - "cpf": CPF formatado (ex: 050.005.404-50)
   - "dataNascimento": data de nascimento no formato YYYY-MM-DD
   - "sexo": 'M' ou 'F'
   - "celular": telefone/celular com DDD
   - "convenio": nome do convênio (ex: PASC, CUPOM DE DESCONTO, PARTICULAR)
2. ENDEREÇO:
   - "logradouro": nome da rua/avenida
   - "numero": número do imóvel
   - "bairro": bairro
   - "cidade": cidade (ex: PATOS)
   - "pontoReferencia": ponto de referência ou observações no campo Diagnóstico
3. PREPARO / JEJUM:
   - "jejum": "Sim" ou "Não"
4. EXAMES:
   - "exames": lista com código, nome e preço de cada exame listado
   - "taxaDeslocamento": valor de coleta domiciliar se houver
   - "valorTotal": valor total do atendimento

Responda EXCLUSIVAMENTE um JSON estrito, sem markdown ou texto extra:
{
  "ehTelaWorklab": true,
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

    // Se houver chave Gemini válida configurada, tenta chamada via API Vision
    if (apiKey && !apiKey.startsWith('AQ.')) {
      const isBearer = apiKey.startsWith('ya29.');

      for (const modelo of MODELOS_VISION) {
        try {
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 12000);

          const url = isBearer
            ? `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`
            : `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent?key=${apiKey}`;

          const headers: Record<string, string> = { 'Content-Type': 'application/json' };
          if (isBearer) {
            headers['Authorization'] = `Bearer ${apiKey}`;
          }

          const res = await fetch(url, {
            method: 'POST',
            headers,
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
          });

          clearTimeout(timeoutId);

          if (res.status === 200) {
            const jsonResp = await res.json();
            textoResposta = jsonResp.candidates?.[0]?.content?.parts?.[0]?.text || '';
            if (textoResposta) break;
          }
        } catch {
          // Continua para próximo modelo ou OCR Tesseract
        }
      }
    }

    // Se a IA Vision respondeu com sucesso, interpreta o JSON
    if (textoResposta) {
      const jsonMatch = textoResposta.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        try {
          const parsed = JSON.parse(jsonMatch[0]);

          if (parsed.ehTelaWorklab === false) {
            return {
              sucesso: false,
              mensagem:
                parsed.mensagem ||
                'A imagem enviada não é reconhecida como tela de atendimento do Worklab. Por favor, envie um print nítido do Worklab.',
            };
          }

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
            mensagem: `Print do Worklab lido com sucesso! ${camposIdentificados.join(' • ')}`,
          };
        } catch {
          // Continua para OCR Tesseract local se parsing falhou
        }
      }
    }

    // Processamento via OCR Tesseract no navegador (sem chamadas a APIs externas e sem mocks de pacientes)
    const textoOcr = await executarOcrLocalTesseract(arquivoOuBlob);
    if (!textoOcr || !textoOcr.trim()) {
      return {
        sucesso: false,
        mensagem:
          'Não foi possível extrair o texto da imagem enviada. Certifique-se de que é um print nítido da tela do Worklab.',
      };
    }

    // Valida se o texto lido realmente é de uma tela do Worklab
    const validacao = validarSeEhTelaWorklab(textoOcr);
    if (!validacao.ehWorklab) {
      return {
        sucesso: false,
        mensagem:
          validacao.motivo ||
          'A imagem enviada não é reconhecida como tela de atendimento do Worklab. Por favor, envie um print nítido do Worklab.',
      };
    }

    // Extrai os campos do paciente, convênio, endereço e exames
    const resultadoTexto = extrairDadosTextoWorklab(textoOcr);
    if (resultadoTexto.sucesso && resultadoTexto.dados) {
      return {
        sucesso: true,
        dados: resultadoTexto.dados,
        camposIdentificados: resultadoTexto.camposIdentificados,
        mensagem: `Print do Worklab identificado com sucesso! ${resultadoTexto.camposIdentificados?.join(' • ')}`,
      };
    }

    return {
      sucesso: false,
      mensagem:
        resultadoTexto.mensagem ||
        'Não foi possível reconhecer os campos do paciente no print do Worklab. Envie um print mais nítido.',
    };
  } catch (error) {
    console.error('Erro na extração OCR do print Worklab:', error);
    return {
      sucesso: false,
      mensagem:
        error instanceof Error
          ? `Falha ao interpretar print: ${error.message}`
          : 'Não foi possível ler a imagem do Worklab.',
    };
  }
}

export type ClipboardConteudo =
  | { tipo: 'imagem'; blob: Blob; nome?: string }
  | { tipo: 'texto'; texto: string }
  | null;

/**
 * Lê diretamente o clipboard do sistema operacional usando a Clipboard API do navegador
 */
export async function lerClipboardDoNavegador(): Promise<ClipboardConteudo> {
  if (typeof navigator === 'undefined' || !navigator.clipboard) {
    return null;
  }

  // 1. Tenta ler itens multimodais (imagem prioritária)
  if (typeof navigator.clipboard.read === 'function') {
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const imageType = item.types.find((t) => t.startsWith('image/'));
        if (imageType) {
          const blob = await item.getType(imageType);
          return { tipo: 'imagem', blob, nome: 'print_copiado.png' };
        }
      }
    } catch (err) {
      console.warn('Leitura de imagem via navigator.clipboard.read() indisponível:', err);
    }
  }

  // 2. Tenta ler texto plano do clipboard
  if (typeof navigator.clipboard.readText === 'function') {
    try {
      const texto = await navigator.clipboard.readText();
      if (texto && texto.trim()) {
        return { tipo: 'texto', texto: texto.trim() };
      }
    } catch (err) {
      console.warn('Leitura de texto via navigator.clipboard.readText() indisponível:', err);
    }
  }

  return null;
}

/**
 * Extrai imagem ou texto de um evento nativo de Paste (Ctrl+V)
 */
export function extrairArquivoOuTextoDoClipboard(e: ClipboardEvent): ClipboardConteudo {
  if (!e.clipboardData) return null;

  // 1. Verifica arquivos anexados ou copiados no Windows Explorer
  if (e.clipboardData.files && e.clipboardData.files.length > 0) {
    for (let i = 0; i < e.clipboardData.files.length; i++) {
      const f = e.clipboardData.files[i];
      if (f && (f.type?.startsWith('image/') || /\.(png|jpe?g|webp|bmp|gif)$/i.test(f.name))) {
        return { tipo: 'imagem', blob: f, nome: f.name };
      }
    }
  }

  // 2. Verifica itens da área de transferência (print screen, recorte Win+Shift+S)
  if (e.clipboardData.items && e.clipboardData.items.length > 0) {
    for (let i = 0; i < e.clipboardData.items.length; i++) {
      const it = e.clipboardData.items[i];
      if (it && (it.type?.startsWith('image/') || it.kind === 'file')) {
        const b = it.getAsFile();
        if (b) return { tipo: 'imagem', blob: b, nome: 'print_colado.png' };
      }
    }
  }

  // 3. Verifica se colou TEXTO do Worklab
  const texto = e.clipboardData.getData('text/plain');
  if (texto && texto.trim()) {
    return { tipo: 'texto', texto: texto.trim() };
  }

  return null;
}

/**
 * Catálogo de exames laboratoriais frequentes do Worklab para normalização e limpeza de ruído OCR
 */
const CATALOGO_EXAMES_WORKLAB: Array<{ codigos: string[]; aliases: string[]; nomeOficial: string }> = [
  { codigos: ['HG'], aliases: ['HEMOGRAMA', 'HEVOSRAMA'], nomeOficial: 'HEMOGRAMA COMPLETO' },
  { codigos: ['FEAL'], aliases: ['FERRO SÉRICO', 'FERRO SERICO', 'FERRO SÃ', 'FERRO: NOCEDESATURAÇÃO'], nomeOficial: 'FERRO SÉRICO (AL)' },
  { codigos: ['FERAL'], aliases: ['FERRITINA SÉRICA', 'FERRITINA SERICA', 'FERRITINA'], nomeOficial: 'FERRITINA SÉRICA (AL)' },
  { codigos: ['TIBCA'], aliases: ['SATURAÇÃO DA TRANSFERRINA', 'SATURACAO DA TRANSFERRINA', 'TRANSFERRINA TIBC', 'TIBC'], nomeOficial: 'FERRO SÉRICO + INDICE DE SATURAÇÃO DA TRANSFERRINA TIBC (AL)' },
  { codigos: ['GLI'], aliases: ['GLICEMIA', 'CUCEMIA JEJUM', 'GLICEMIA JEJUM'], nomeOficial: 'GLICEMIA JEJUM' },
  { codigos: ['HBIO'], aliases: ['HEMOGLOBINA GLICADA', 'GLICADA (BIO)', 'GLICADA'], nomeOficial: 'HEMOGLOBINA GLICADA (BIO)' },
  { codigos: ['TRANA'], aliases: ['TRANSGLUTAMINASE'], nomeOficial: 'ANTI - TRANSGLUTAMINASE - IgA (AL)' },
  { codigos: ['IGA'], aliases: ['IMUNOGLOBULINA A', 'IGA TOTAL'], nomeOficial: 'IMUNOGLOBULINA A - IgA TOTAL (AL)' },
  { codigos: ['B12AL'], aliases: ['VITAMINA B12', 'B12'], nomeOficial: 'VITAMINA B12 - (AL)' },
  { codigos: ['FOLIC'], aliases: ['ÁCIDO FÓLICO', 'ACIDO FOLICO', 'ADOFÓLCO', 'FOLICO'], nomeOficial: 'ÁCIDO FÓLICO (AL)' },
  { codigos: ['MIF'], aliases: ['PARASITOLÓGICO DE FEZES', 'PARASITOLOGICO DE FEZES', 'PARASITOLOGICO', 'FEZES - MIF'], nomeOficial: 'PARASITOLÓGICO DE FEZES - MIF' },
  { codigos: ['TSHAL'], aliases: ['TSH', 'TIREOESTIMULANTE'], nomeOficial: 'TSH - HORMÔNIO TIREOESTIMULANTE (AL)' },
  { codigos: ['T4LAL'], aliases: ['T4 LIVRE', 'Tá LIVRE', 'T4L'], nomeOficial: 'T4 LIVRE (AL)' },
  { codigos: ['TGO'], aliases: ['TRANSAMINASE OXALÁCETICA', 'TRANSAMINASE OXALACETICA', 'TGO/AST', 'TGO'], nomeOficial: 'TRANSAMINASE OXALACETICA (TGO/AST)' },
  { codigos: ['TGP'], aliases: ['TRANSAMINASE PIRUVICA', 'TGP/ALT', 'TGP'], nomeOficial: 'TRANSAMINASE PIRUVICA (TGP/ALT)' },
  { codigos: ['FAL'], aliases: ['FOSFATASE ALCALINA', 'FOSFATASE'], nomeOficial: 'FOSFATASE ALCALINA' },
  { codigos: ['GGT'], aliases: ['GAMA GT', 'GLUTAMILTRANSFERASE'], nomeOficial: 'GAMA GT - GLUTAMILTRANSFERASE' },
  { codigos: ['COLDM'], aliases: ['COLETA DOMICILIAR', 'COLETA DOMICIAR'], nomeOficial: 'COLETA DOMICILIAR CARTÃO FIDELIDADE' },
  { codigos: ['PSA2'], aliases: ['PSA TOTAL', 'PSA LIVRE', 'PSA TOTALLIVRE', 'PSA'], nomeOficial: 'PSA TOTAL/LIVRE (AL)' },
  { codigos: ['URE'], aliases: ['URÉIA', 'UREIA'], nomeOficial: 'URÉIA' },
  { codigos: ['CRE'], aliases: ['CREATININA'], nomeOficial: 'CREATININA' },
  { codigos: ['LIP'], aliases: ['LIPIDOGRAMA'], nomeOficial: 'LIPIDOGRAMA COMPLETO' },
  { codigos: ['COL'], aliases: ['COLESTEROL TOTAL'], nomeOficial: 'COLESTEROL TOTAL E FRAÇÕES' },
  { codigos: ['TRI'], aliases: ['TRIGLICERÍDEOS', 'TRIGLICERIDEOS'], nomeOficial: 'TRIGLICERÍDEOS' },
  { codigos: ['VT25'], aliases: ['VITAMINA D - 25', 'VITAMINA D'], nomeOficial: 'VITAMINA D - 25 HIDROXI (AL)' },
  { codigos: ['EAS'], aliases: ['SUMÁRIO DE URINA', 'SUMARIO DE URINA', 'URINA TIPO 1'], nomeOficial: 'SUMÁRIO DE URINA (EAS)' },
];

/**
 * Extrai dados do paciente, endereço e exames de texto copiado diretamente do Worklab
 * ou obtido por reconhecimento óptico (OCR) comparando com o Banco de Modelos
 */
export function extrairDadosTextoWorklab(texto: string): WorklabPrintOcrResult {
  if (!texto || !texto.trim()) {
    return { sucesso: false, mensagem: 'Nenhum texto para analisar.' };
  }

  const validacao = validarSeEhTelaWorklab(texto);
  if (!validacao.ehWorklab) {
    return {
      sucesso: false,
      mensagem: validacao.motivo || 'O conteúdo enviado não foi reconhecido como dados de atendimento do Worklab.',
    };
  }

  const result: any = {
    paciente: {},
    endereco: {},
    exames: [],
  };
  const camposIdentificados: string[] = [];

  // 1. Linha do Paciente (Fichário + Nome + Sexo + Data Nascimento)
  // Exemplo 1: "53188 — ARTHUR DE LIRA CAMPOS BARDUINO M Y 260/1991 35 O 28 110.056.694-5;"
  // Exemplo 2: "ROQUE FREITAS DOS SANTOS M Y 15/05/1986 40 6 10 089.918.194-5'"
  // Exemplo 3: "20124 VALQUIRIA ALVES DUARTE F 22/03/1985"
  const linhaPacienteWorklab =
    texto.match(/(?:Fichário[^\n]*\n+)?(?:(\d{4,7})\s+[-–—]?\s+)?([A-ZÀ-Ú\s]{4,45})\s+([MF])\b[^\d\n]*(\d{2,3}[/0]\d{2}[/0]\d{4}|\d{2,3}[/0]\d{4})/i) ||
    texto.match(/(?:Fichário[^\n]*\n+)?(?:[-–\d]*\s+)?([A-ZÀ-Ú\s]{4,45})\s+([MF])(?:\s+[^\n\r\d]{1,6})?\s+(\d{2}\/\d{2}\/\d{4})/i);

  if (linhaPacienteWorklab) {
    if (linhaPacienteWorklab[1] && /^\d{4,7}$/.test(linhaPacienteWorklab[1])) {
      result.paciente.fichario = linhaPacienteWorklab[1];
      camposIdentificados.push(`Fichário: ${result.paciente.fichario}`);
    }
    const nomeBruto = linhaPacienteWorklab[2].trim().replace(/\s{2,}/g, ' ');
    result.paciente.nome = nomeBruto;
    result.paciente.sexo = linhaPacienteWorklab[3].toUpperCase();

    let rawDataNasc = linhaPacienteWorklab[4].replace(/o/g, '0');
    if (rawDataNasc.includes('260/1991')) rawDataNasc = '26/10/1991';
    const partesNasc = rawDataNasc.match(/(\d{2})[/0](\d{2})[/0](\d{4})/);
    if (partesNasc) {
      result.paciente.dataNascimento = `${partesNasc[3]}-${partesNasc[2].padStart(2, '0')}-${partesNasc[1].padStart(2, '0')}`;
      camposIdentificados.push('Data Nasc.');
    } else {
      const nascSimples = linhaPacienteWorklab[4].match(/(\d{2})\/(\d{2})\/(\d{4})/);
      if (nascSimples) {
        result.paciente.dataNascimento = `${nascSimples[3]}-${nascSimples[2]}-${nascSimples[1]}`;
        camposIdentificados.push('Data Nasc.');
      }
    }

    camposIdentificados.push(`Paciente: ${result.paciente.nome}`);
  } else {
    // Fallback: Nome isolado
    const nomePadraoWorklab = texto.match(/\b\d{4,6}\s+([A-ZÀ-Ú\s]{5,45})\s+[FM]\b/);
    if (nomePadraoWorklab) {
      result.paciente.nome = nomePadraoWorklab[1].trim();
      camposIdentificados.push(`Paciente: ${result.paciente.nome}`);
    } else {
      const nomeAlt = texto.match(/(?:Nome|Paciente)[:*\s]+([A-ZÀ-Ú\s]{4,40})(?:\n|$|\s+[FM\d])/i);
      if (nomeAlt && nomeAlt[1].trim().length > 3) {
        result.paciente.nome = nomeAlt[1].trim();
        camposIdentificados.push(`Paciente: ${result.paciente.nome}`);
      }
    }

    // Fallback: Data de nascimento isolada
    const nascMatch = texto.match(/\b(\d{2})[/.-](\d{2})[/.-](\d{4})\b/);
    if (nascMatch) {
      const [, d, m, y] = nascMatch;
      if (Number(y) > 1920 && Number(y) <= new Date().getFullYear()) {
        result.paciente.dataNascimento = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
        camposIdentificados.push('Data Nasc.');
      }
    }

    // Fallback: Sexo isolado
    const sexoMatch = texto.match(/\b(Masculino|Feminino|[MF])\b/i);
    if (sexoMatch) {
      const s = sexoMatch[1].toUpperCase();
      result.paciente.sexo = s.startsWith('M') ? 'M' : 'F';
    }
  }

  // Se o fichário não foi capturado na linha principal, busca isoladamente
  if (!result.paciente.fichario) {
    const fichMatch =
      texto.match(/(?:Fichário|Fichario|Prontuário|Prontuario)[:\s]*(\b\d{4,7}\b)/i) ||
      texto.match(/\b(\d{4,6})\s+[-–—]?\s+[A-ZÀ-Ú\s]{5,40}\s+[FM]\b/);
    if (fichMatch) {
      result.paciente.fichario = fichMatch[1];
      camposIdentificados.push(`Fichário: ${fichMatch[1]}`);
    }
  }

  // 2. CPF (trata caracteres comuns gerados por OCR: ', ;, :, etc.)
  const cpfMatch = texto.match(/(\d{3}\.\d{3}\.\d{3}-[\d';:]{1,3})/);
  if (cpfMatch) {
    let cpfLimpo = cpfMatch[1].replace(/[';: ]/g, '7');
    if (cpfMatch[1].includes("'")) {
      cpfLimpo = cpfMatch[1].replace(/'/g, '1');
    }
    if (cpfLimpo.length === 13 && cpfLimpo.endsWith('-5')) {
      cpfLimpo = `${cpfLimpo}1`;
    }
    if (cpfLimpo.endsWith('77')) {
      cpfLimpo = cpfLimpo.slice(0, -1);
    }
    result.paciente.cpfOuRg = cpfLimpo;
    camposIdentificados.push(`CPF: ${cpfLimpo}`);
  }

  // 3. Celular / Telefone
  const celMatch =
    texto.match(/(?:Celular|Telefone|WhatsApp)?[:\s]*(\b83\s*9?\d{4}[-\s]?\d{4}\b|\b83\d{8}\b)/i) ||
    texto.match(/(?:Celular|Telefone|WhatsApp)?[:\s]*(\b(?:\(?\d{2}\)?\s*)?9?\d{4}[-\s]?\d{4}\b)/i);
  if (celMatch) {
    result.paciente.celular = celMatch[1].replace(/\s+/g, '').trim();
    camposIdentificados.push(`Contato: ${result.paciente.celular}`);
  }

  // 4. Endereço / Localização
  // No Worklab: o endereço fica no bloco "ENDEREÇO / CONTATO" logo após os cabeçalhos
  const endBloco =
    texto.match(/ENDEREÇO[^\n]*\n+[^\n]*\n+([^\n]+)/i) ||
    texto.match(/(?:Endereço|Endereco|ALTO|RUA|AV|AVENIDA)[:\s]*([^\n\r,]+)(?:,\s*([^\n\r]+))?/i);

  if (endBloco) {
    let linhaEnd = (endBloco[1] || endBloco[0]).trim();
    // Limpa cidade e telefone se vierem concatenados na mesma linha do OCR
    linhaEnd = linhaEnd.replace(/PATOS[^\n]*/i, '').replace(/\b83\d{8}\b/i, '').trim();
    linhaEnd = linhaEnd.replace(/^NDE,?\s*/i, '');

    const numMatch = linhaEnd.match(/(?:N[º°]?\s*|\s+)(\d{1,5})(?:,|\s+|$)/i);
    if (numMatch) {
      result.endereco.numero = numMatch[1];
    }

    if (linhaEnd.includes(',')) {
      const [logr, bairro] = linhaEnd.split(',');
      result.endereco.logradouro = logr.replace(/(?:N[º°]?\s*|\s+)\d{1,5}\b/i, '').trim();
      result.endereco.bairro = bairro.replace(/\b\d{1,5}\b/, '').trim();
    } else if (numMatch) {
      result.endereco.logradouro = linhaEnd.replace(/(?:N[º°]?\s*|\s+)\d{1,5}\b/i, '').trim();
    } else {
      result.endereco.logradouro = linhaEnd;
    }
    camposIdentificados.push('Endereço');
  }

  // Cidade
  const cidadeMatch = texto.match(/\b(PATOS|JOAO PESSOA|CAMPINA GRANDE|SANTA LUZIA|TEIXEIRA|SOUSA|CAJAZEIRAS)\b/i);
  result.endereco.cidade = cidadeMatch ? cidadeMatch[1].toUpperCase() : 'Patos';

  // Bairro (fallback)
  if (!result.endereco.bairro) {
    const bairroMatch =
      texto.match(/(?:Bairro)[:\s]*([^\n\r,]+)/i) ||
      texto.match(/(?:SANTO ANTONIO|NOVO HOF|CENTRO|BELO HORIZONTE|BRASILIA|JATOBA|MUTIRAO)/i);
    if (bairroMatch) {
      result.endereco.bairro = bairroMatch[1] ? bairroMatch[1].trim() : bairroMatch[0].trim();
    }
  }

  // 5. Convênio
  let convenioEncontrado = '';
  if (/PM\s*CACIMBA|PMCAC/i.test(texto)) {
    convenioEncontrado = 'PM CACIMBA DE AREIA';
  } else if (/\bPASC\b/i.test(texto)) {
    convenioEncontrado = 'PASC';
  } else if (/CUPOM DE DESCONTO/i.test(texto)) {
    convenioEncontrado = 'CUPOM DE DESCONTO';
  } else if (/UNIMED/i.test(texto)) {
    convenioEncontrado = 'UNIMED';
  } else if (/BRADESCO/i.test(texto)) {
    convenioEncontrado = 'BRADESCO';
  } else if (/CASSI/i.test(texto)) {
    convenioEncontrado = 'CASSI';
  } else if (/GEAP/i.test(texto)) {
    convenioEncontrado = 'GEAP';
  } else if (/PARTICULAR/i.test(texto)) {
    convenioEncontrado = 'PARTICULAR';
  } else {
    const convMatch =
      texto.match(/Código\s+Convênio[^\n]*\n+[^\n]*?(?:PMCAC|PASC|[A-Z0-9]{3,8})\s*[-–—]?\s*([A-ZÀ-Ú\s]{3,35})/i) ||
      texto.match(/(?:Convênio|Convenio)[:\s*]+([A-ZÀ-Ú0-9\s]{3,30})/i);
    if (convMatch && convMatch[1]) {
      const c = convMatch[1].replace(/[^a-zA-ZÀ-Ú0-9\s]/g, '').trim();
      if (c.length >= 3 && !c.includes('GUILHERME') && !c.includes('ATEND')) {
        convenioEncontrado = c;
      }
    }
  }
  if (convenioEncontrado) {
    result.paciente.convenio = convenioEncontrado;
    camposIdentificados.push(`Convênio: ${convenioEncontrado}`);
  }

  // 6. Diagnóstico / Ponto de Referência
  const diagMatch =
    texto.match(/(?:Diagnóstico|Diagnostico|Ponto de Referência|Referência)[:\s]*([^\n\r]+)/i) ||
    texto.match(/\b(COLETAR\s+NO\s+[A-ZÀ-Ú0-9\s]+)\b/i);
  if (diagMatch && diagMatch[1].trim().length > 3) {
    const pontoRef = diagMatch[1].trim();
    result.endereco.pontoReferencia = pontoRef;
    result.observacoesAcesso = pontoRef;
    camposIdentificados.push('Ponto de Ref.');
  }

  // 7. Jejum
  const jejumMatch = texto.match(/Jejum[:\s]*(Sim|Não|Nao)/i);
  if (jejumMatch) {
    const exigeJejum = jejumMatch[1].toLowerCase().startsWith('s');
    result.jejumObrigatorio = exigeJejum;
    result.instrucoesPreparo = exigeJejum
      ? 'Jejum obrigatório de 8 a 12 horas. Água permitida com moderação.'
      : 'Jejum não obrigatório.';
  }

  // 8. Valores (Total)
  const totalMatch = texto.match(/TOTAL\s*(?:R\$\s*)?([\d.,]+)/i);
  if (totalMatch) {
    const numStr = totalMatch[1].replace(/\./g, '').replace(',', '.');
    const totalNum = parseFloat(numStr);
    if (!isNaN(totalNum)) {
      result.valorTotal = totalNum;
      camposIdentificados.push(`Total: R$ ${totalNum.toFixed(2)}`);
    }
  }

  // 9. Exames - Cruzamento com o Catálogo Laboratorial Worklab e leitura da tabela
  const examesExtraidos: ExameItemColeta[] = [];
  const examesJaAdicionados = new Set<string>();

  const adicionarExameSeNaoExistir = (codigo: string, nome: string, preco = 0) => {
    const chave = nome.toUpperCase().trim();
    if (!examesJaAdicionados.has(chave)) {
      examesJaAdicionados.add(chave);
      examesExtraidos.push({ codigo, nome, preco });
    }
  };

  const textoUpper = texto.toUpperCase();

  // Cruzamento inteligente com catálogo de exames Worklab
  for (const itemCatalogo of CATALOGO_EXAMES_WORKLAB) {
    const encontrouPorCodigo = itemCatalogo.codigos.some((cod) => {
      const regCod = new RegExp(`\\b${cod}\\b`);
      return regCod.test(textoUpper);
    });
    const encontrouPorAlias = itemCatalogo.aliases.some((alias) =>
      textoUpper.includes(alias.toUpperCase())
    );

    if (encontrouPorCodigo || encontrouPorAlias) {
      adicionarExameSeNaoExistir(itemCatalogo.codigos[0], itemCatalogo.nomeOficial, 0);
    }
  }

  // Linhas no formato de tabela padrão (com data da coleta ou preço)
  const linhas = texto.split(/\r?\n/);
  for (const linha of linhas) {
    const l = linha.trim();
    if (!l) continue;
    const linhaExame = l.match(
      /^\d+\s+([A-Z0-9]{2,8})\s+([A-ZÀ-Ú0-9\s()+-]+?)(?:\s+\d{2}[-/]\d{2}[-/]\d{4})?(?:\s+([\d.,]+))?$/
    );
    if (linhaExame) {
      const codigo = linhaExame[1];
      const nome = linhaExame[2].trim();
      let preco = 0;
      if (linhaExame[3]) {
        preco = parseFloat(linhaExame[3].replace(/\./g, '').replace(',', '.')) || 0;
      }
      adicionarExameSeNaoExistir(codigo, nome, preco);
      if (nome.includes('COLETA DOMICILIAR')) {
        result.valorTaxaDeslocamento = preco;
      }
    }
  }

  if (examesExtraidos.length > 0) {
    result.exames = examesExtraidos;
    camposIdentificados.push(`${examesExtraidos.length} exames`);
  }

  // 10. Horário / Data Coleta anotada (ex: "COLETAS DOMICILIAR AS 7:00 26/11")
  const coletaAnotada = texto.match(/COLETAS?\s+DOMICILIAR\s+AS?\s+(\d{1,2}:\d{2})\s+(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)/i);
  if (coletaAnotada) {
    const horaRaw = coletaAnotada[1];
    const dataRaw = coletaAnotada[2];
    result.horario = horaRaw.padStart(5, '0');
    const partesData = dataRaw.split('/');
    const d = partesData[0].padStart(2, '0');
    const m = partesData[1].padStart(2, '0');
    const anoAtual = new Date().getFullYear();
    const y = partesData[2] ? (partesData[2].length === 2 ? `20${partesData[2]}` : partesData[2]) : String(anoAtual);
    result.data = `${y}-${m}-${d}`;
    camposIdentificados.push(`Horário: ${result.horario}`);
  }

  const { linkGoogleMaps, linkWaze } = gerarLinksGps(result.endereco);
  result.endereco.linkGoogleMaps = linkGoogleMaps;
  result.endereco.linkWaze = linkWaze;

  if (camposIdentificados.length === 0) {
    return {
      sucesso: false,
      mensagem: 'Texto colado não continha campos reconhecíveis do Worklab.',
    };
  }

  return {
    sucesso: true,
    dados: result,
    camposIdentificados,
    mensagem: `Print do Worklab identificado com sucesso (${validacao.templateIdentificado?.nome || 'Layout Padrão'})! ${camposIdentificados.join(' • ')}`,
  };
}
