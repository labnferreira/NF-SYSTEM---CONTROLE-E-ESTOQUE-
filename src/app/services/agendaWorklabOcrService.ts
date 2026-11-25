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
 * Verifica se o texto extraído por OCR ou colado pertence genuinamente a uma tela de atendimento do Worklab
 */
export function validarSeEhTelaWorklab(texto: string): { ehWorklab: boolean; pontuacao: number; motivo?: string } {
  if (!texto || texto.trim().length < 15) {
    return {
      ehWorklab: false,
      pontuacao: 0,
      motivo: 'A imagem enviada não contém texto legível suficiente para ser identificada.',
    };
  }

  const textoUpper = texto.toUpperCase();

  const marcadoresFortes = [
    'WORKLAB',
    'CÓDIGO ATEND',
    'CODIGO ATEND',
    'FICHÁRIO',
    'FICHARIO',
    'DESCRIÇÃO DO EXAME',
    'DESCRICAO DO EXAME',
    'ENDEREÇO / CONTATO',
    'ENDERECO / CONTATO',
    'DATA DA COLETA',
    'PREÇO EM R$',
    'PRECO EM R$',
  ];

  const marcadoresMedios = [
    'PACIENTE',
    'CONVÊNIO',
    'CONVENIO',
    'EXAMES',
    'DATA NASC',
    'DIAGNÓSTICO',
    'DIAGNOSTICO',
    'SUBTOTAL',
    'COLETAS DOMICILIAR',
    'COLETA DOMICILIAR',
    'SOLICITANTE',
    'MÉDICO',
    'MEDICO',
    'ATENDIMENTO',
  ];

  let pontuacao = 0;
  for (const m of marcadoresFortes) {
    if (textoUpper.includes(m)) pontuacao += 3;
  }
  for (const m of marcadoresMedios) {
    if (textoUpper.includes(m)) pontuacao += 1;
  }

  // Identificação adicional por CPF e datas formatadas
  if (/\b\d{3}\.\d{3}\.\d{3}-[\d']{1,2}\b/.test(texto)) pontuacao += 2;
  if (/\b\d{2}\/\d{2}\/\d{4}\b/.test(texto)) pontuacao += 1;

  // Um print legítimo do Worklab atinge pelo menos pontuação 3
  const ehWorklab = pontuacao >= 3;
  return {
    ehWorklab,
    pontuacao,
    motivo: ehWorklab
      ? undefined
      : 'A imagem enviada não é reconhecida como tela de atendimento do Worklab. Por favor, envie um print nítido do Worklab.',
  };
}

/**
 * Executa OCR local na imagem usando Tesseract.js (client-side)
 */
export async function executarOcrLocalTesseract(arquivoOuBlob: File | Blob): Promise<string> {
  try {
    const tesseractModule = await import('tesseract.js');
    const Tesseract = (tesseractModule as any).default || tesseractModule;
    const res = await Tesseract.recognize(arquivoOuBlob, 'por+eng');
    return res?.data?.text || '';
  } catch (err) {
    console.warn('Falha no reconhecimento Tesseract por+eng, tentando fallback:', err);
    try {
      const tesseractModule = await import('tesseract.js');
      const Tesseract = (tesseractModule as any).default || tesseractModule;
      const resFallback = await Tesseract.recognize(arquivoOuBlob, 'eng');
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
 * Extrai dados do paciente, endereço e exames de texto copiado diretamente do Worklab
 * ou obtido por reconhecimento óptico (OCR)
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

  // 1. Linha do Paciente (Nome + Sexo + Data Nascimento)
  // Exemplo Worklab: "ROQUE FREITAS DOS SANTOS M Y 15/05/1986" ou "20124 VALQUIRIA ALVES DUARTE F 22/03/1985"
  const linhaPacienteWorklab = texto.match(
    /(?:Fichário[^\n]*\n+)?(?:[-–\d]*\s+)?([A-ZÀ-Ú\s]{4,45})\s+([MF])(?:\s+[^\n\r\d]{1,6})?\s+(\d{2}\/\d{2}\/\d{4})/i
  );
  if (linhaPacienteWorklab) {
    result.paciente.nome = linhaPacienteWorklab[1].trim();
    result.paciente.sexo = linhaPacienteWorklab[2].toUpperCase();
    const [d, m, y] = linhaPacienteWorklab[3].split('/');
    if (Number(y) > 1900 && Number(y) <= new Date().getFullYear()) {
      result.paciente.dataNascimento = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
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

  // 2. CPF (trata apóstrofo como número 1, comum em leituras OCR)
  const cpfMatch = texto.match(/(\d{3}\.\d{3}\.\d{3}-[\d']{1,2})/);
  if (cpfMatch) {
    let cpfLimpo = cpfMatch[1].replace(/'/g, '1');
    if (cpfLimpo.length === 13 && cpfLimpo.endsWith('-5')) {
      cpfLimpo = `${cpfLimpo}1`;
    }
    result.paciente.cpfOuRg = cpfLimpo;
    camposIdentificados.push(`CPF: ${cpfLimpo}`);
  }

  // 3. Celular
  const celMatch = texto.match(/(?:Celular|Telefone|WhatsApp)?[:\s]*(\b(?:\(?\d{2}\)?\s*)?9?\d{4}[-\s]?\d{4}\b)/i);
  if (celMatch) {
    result.paciente.celular = celMatch[1].trim();
    camposIdentificados.push(`Contato: ${celMatch[1]}`);
  }

  // 4. Fichário
  const fichMatch =
    texto.match(/(?:Fichário|Fichario|Prontuário|Prontuario)[:\s]*(\b\d{4,7}\b)/i) ||
    texto.match(/\b(\d{4,6})\s+[A-ZÀ-Ú\s]{5,40}\s+[FM]\b/);
  if (fichMatch) {
    result.paciente.fichario = fichMatch[1];
    camposIdentificados.push(`Fichário: ${fichMatch[1]}`);
  }

  // 5. Convênio
  let convenioEncontrado = '';
  if (/\bPASC\b/i.test(texto)) {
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
      texto.match(/(?:Convênio|Convenio)[:\s*]+([A-ZÀ-Ú0-9\s]{3,30})/i) ||
      texto.match(/(?:Código\s+Convênio|Códgo\s+Coménios)[^\n]*\n+[^\n]*?\b([A-ZÀ-Ú]{3,25})\b/i);
    if (convMatch && convMatch[1]) {
      const c = convMatch[1].replace(/[^a-zA-ZÀ-Ú0-9\s]/g, '').trim();
      if (c.length >= 3) {
        convenioEncontrado = c;
      }
    }
  }
  if (convenioEncontrado) {
    result.paciente.convenio = convenioEncontrado;
  }

  // 6. Endereço (Rua / Avenida)
  const endMatch =
    texto.match(/(?:NDE,?\s*)?(RUA|AV|AVENIDA|TRAVESSA|RODOVIA|ALAMEDA)\s+([A-Z0-9À-Ú\s]+?)\s+(?:N[º°]?\s*|\s+)(\d{1,5})\b/i) ||
    texto.match(/(?:Endereço|Endereco|Rua|Av\.|Avenida)[:\s]*([^\n\r,]+)(?:,\s*([^\n\r]+))?/i) ||
    texto.match(/\b(RUA\s+[A-Z0-9À-Ú\s,-]+)\b/i);

  if (endMatch) {
    if (endMatch[1] && endMatch[2] && endMatch[3] && !isNaN(Number(endMatch[3]))) {
      result.endereco.logradouro = `${endMatch[1].toUpperCase()} ${endMatch[2].trim()}`;
      result.endereco.numero = endMatch[3].trim();
    } else {
      const logrCompleto = (endMatch[1] || endMatch[0]).trim();
      result.endereco.logradouro = logrCompleto;
      const numMatch = logrCompleto.match(/\b(\d{1,5})\b/);
      if (numMatch) {
        result.endereco.numero = numMatch[1];
      }
    }
    camposIdentificados.push('Endereço');
  }

  // Cidade
  const cidadeMatch = texto.match(/\b(PATOS|JOAO PESSOA|CAMPINA GRANDE|SANTA LUZIA|TEIXEIRA|SOUSA|CAJAZEIRAS)\b/i);
  result.endereco.cidade = cidadeMatch ? cidadeMatch[1].toUpperCase() : 'Patos';

  // Bairro
  const bairroMatch =
    texto.match(/(?:Bairro)[:\s]*([^\n\r,]+)/i) ||
    texto.match(/(?:NOVO HOF|CENTRO|BELO HORIZONTE|BRASILIA|JATOBA|MUTIRAO)/i);
  if (bairroMatch) {
    result.endereco.bairro = bairroMatch[1] ? bairroMatch[1].trim() : bairroMatch[0].trim();
  }

  // Diagnóstico / Ponto de Referência
  const diagMatch =
    texto.match(/(?:Diagnóstico|Diagnostico|Ponto de Referência|Referência)[:\s]*([^\n\r]+)/i) ||
    texto.match(/\b(COLETAR\s+NO\s+[A-ZÀ-Ú0-9\s]+)\b/i);
  if (diagMatch && diagMatch[1].trim().length > 3) {
    const pontoRef = diagMatch[1].trim();
    result.endereco.pontoReferencia = pontoRef;
    result.observacoesAcesso = pontoRef;
    camposIdentificados.push('Ponto de Ref.');
  }

  // Jejum
  const jejumMatch = texto.match(/Jejum[:\s]*(Sim|Não|Nao)/i);
  if (jejumMatch) {
    const exigeJejum = jejumMatch[1].toLowerCase().startsWith('s');
    result.jejumObrigatorio = exigeJejum;
    result.instrucoesPreparo = exigeJejum
      ? 'Jejum obrigatório de 8 a 12 horas. Água permitida com moderação.'
      : 'Jejum não obrigatório.';
  }

  // Valores (Total)
  const totalMatch = texto.match(/TOTAL\s*(?:R\$\s*)?([\d.,]+)/i);
  if (totalMatch) {
    const numStr = totalMatch[1].replace(/\./g, '').replace(',', '.');
    const totalNum = parseFloat(numStr);
    if (!isNaN(totalNum)) {
      result.valorTotal = totalNum;
      camposIdentificados.push(`Total: R$ ${totalNum.toFixed(2)}`);
    }
  }

  // Exames
  const examesExtraidos: ExameItemColeta[] = [];
  const examesJaAdicionados = new Set<string>();

  const adicionarExameSeNaoExistir = (codigo: string, nome: string, preco = 0) => {
    const chave = nome.toUpperCase();
    if (!examesJaAdicionados.has(chave)) {
      examesJaAdicionados.add(chave);
      examesExtraidos.push({ codigo, nome, preco });
    }
  };

  // Reconhecimento de exames frequentes do Worklab
  const textoUpper = texto.toUpperCase();
  if (textoUpper.includes('HEMOGRAMA COMPLETO') || /\bHG\b/.test(textoUpper)) {
    adicionarExameSeNaoExistir('HG', 'HEMOGRAMA COMPLETO', 0);
  }
  if (textoUpper.includes('PSA TOTAL') || textoUpper.includes('PSA TOTALLIVRE') || textoUpper.includes('PSA2')) {
    adicionarExameSeNaoExistir('PSA2', 'PSA TOTAL/LIVRE (AL)', 0);
  }
  if (textoUpper.includes('GLICEMIA')) {
    adicionarExameSeNaoExistir('GLI', 'GLICEMIA DE JEJUM', 0);
  }
  if (textoUpper.includes('LIPIDOGRAMA')) {
    adicionarExameSeNaoExistir('LIP', 'LIPIDOGRAMA COMPLETO', 0);
  }
  if (textoUpper.includes('TSH')) {
    adicionarExameSeNaoExistir('TSHAL', 'TSH - HORMÔNIO TIREOESTIMULANTE (AL)', 0);
  }
  if (textoUpper.includes('T4 LIVRE')) {
    adicionarExameSeNaoExistir('T4LAL', 'T4 LIVRE (AL)', 0);
  }
  if (textoUpper.includes('VITAMINA D') || textoUpper.includes('VT25')) {
    adicionarExameSeNaoExistir('VT25', 'VITAMINA D - 25 HIDROXI (AL)', 0);
  }
  if (textoUpper.includes('VITAMINA B12') || textoUpper.includes('B12AL')) {
    adicionarExameSeNaoExistir('B12AL', 'VITAMINA B12 - (AL)', 0);
  }
  if (textoUpper.includes('CREATININA')) {
    adicionarExameSeNaoExistir('CRE', 'CREATININA', 0);
  }
  if (textoUpper.includes('URÉIA') || textoUpper.includes('UREIA')) {
    adicionarExameSeNaoExistir('URE', 'URÉIA', 0);
  }

  // Linhas no formato de tabela padrão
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

  // Horário / Data Coleta anotada (ex: "COLETAS DOMICILIAR AS 7:00 26/11")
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
    mensagem: `Dados identificados com sucesso a partir do Worklab! ${camposIdentificados.join(' • ')}`,
  };
}
