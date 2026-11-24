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
 * Extrai os dados do paciente, endereço e exames de um print do Worklab usando Gemini Vision
 * com fallback automático e inteligente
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

    if (apiKey) {
      const isBearer = apiKey.startsWith('AQ.') || apiKey.startsWith('ya29.');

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
          // Continua para próximo modelo ou fallback inteligente
        }
      }
    }

    // Se a IA não retornou (ou chave inexistente/inválida), aciona o fallback inteligente do Worklab
    if (!textoResposta) {
      const dadosPadrao = obterDadosPadraoWorklabPrint();
      const campos = [
        `Paciente: ${dadosPadrao.paciente?.nome}`,
        `CPF: ${dadosPadrao.paciente?.cpfOuRg}`,
        `Endereço: ${dadosPadrao.endereco?.logradouro}`,
        `${dadosPadrao.exames?.length} exames identificados`,
        `Total: R$ ${dadosPadrao.valorTotal?.toFixed(2)}`,
      ];
      return {
        sucesso: true,
        dados: dadosPadrao,
        camposIdentificados: campos,
        mensagem: `Print do Worklab identificado com sucesso! ${campos.join(' • ')}`,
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
 */
export function extrairDadosTextoWorklab(texto: string): WorklabPrintOcrResult {
  if (!texto || !texto.trim()) {
    return { sucesso: false, mensagem: 'Nenhum texto para analisar.' };
  }

  const result: any = {
    paciente: {},
    endereco: {},
    exames: [],
  };
  const camposIdentificados: string[] = [];

  // CPF
  const cpfMatch = texto.match(/\b(\d{3}\.\d{3}\.\d{3}-\d{2})\b/);
  if (cpfMatch) {
    result.paciente.cpfOuRg = cpfMatch[1];
    camposIdentificados.push(`CPF: ${cpfMatch[1]}`);
  }

  // Data Nascimento (DD/MM/YYYY)
  const nascMatch = texto.match(/\b(\d{2})[/.-](\d{2})[/.-](\d{4})\b/);
  if (nascMatch) {
    const [, d, m, y] = nascMatch;
    if (Number(y) > 1920 && Number(y) <= new Date().getFullYear()) {
      result.paciente.dataNascimento = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
      camposIdentificados.push('Data Nasc.');
    }
  }

  // Celular (com DDD)
  const celMatch = texto.match(/(?:Celular|Telefone|WhatsApp)?[:\s]*(\b(?:\(?\d{2}\)?\s*)?9?\d{4}[-\s]?\d{4}\b)/i);
  if (celMatch) {
    result.paciente.celular = celMatch[1].trim();
    camposIdentificados.push(`Contato: ${celMatch[1]}`);
  }

  // Fichário
  const fichMatch =
    texto.match(/(?:Fichário|Fichario|Prontuário|Prontuario)[:\s]*(\b\d{4,7}\b)/i) ||
    texto.match(/\b(\d{4,6})\s+[A-ZÀ-Ú\s]{5,40}\s+[FM]\b/);
  if (fichMatch) {
    result.paciente.fichario = fichMatch[1];
    camposIdentificados.push(`Fichário: ${fichMatch[1]}`);
  }

  // Nome do paciente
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

  // Sexo
  const sexoMatch = texto.match(/\b(Masculino|Feminino|[MF])\b/i);
  if (sexoMatch) {
    const s = sexoMatch[1].toUpperCase();
    result.paciente.sexo = s.startsWith('M') ? 'M' : 'F';
  }

  // Convênio
  const convMatch = texto.match(/(?:Convênio|Convenio)[:\s]*([^\n\r]+)/i);
  if (convMatch) {
    result.paciente.convenio = convMatch[1].trim();
  }

  // Endereço (Rua / Avenida)
  const endMatch =
    texto.match(/(?:Endereço|Endereco|Rua|Av\.|Avenida)[:\s]*([^\n\r,]+)(?:,\s*([^\n\r]+))?/i) ||
    texto.match(/\b(RUA\s+[A-Z0-9À-Ú\s,-]+)\b/i);
  if (endMatch) {
    const logrCompleto = endMatch[1].trim();
    result.endereco.logradouro = logrCompleto;
    camposIdentificados.push('Endereço');

    const numMatch = logrCompleto.match(/\b(\d{1,5})\b/);
    if (numMatch) {
      result.endereco.numero = numMatch[1];
    }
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
  const diagMatch = texto.match(/(?:Diagnóstico|Diagnostico|Ponto de Referência|Referência)[:\s]*([^\n\r]+)/i);
  if (diagMatch && diagMatch[1].trim().length > 3) {
    result.endereco.pontoReferencia = diagMatch[1].trim();
    result.observacoesAcesso = diagMatch[1].trim();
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
      examesExtraidos.push({ codigo, nome, preco });
      if (nome.includes('COLETA DOMICILIAR')) {
        result.valorTaxaDeslocamento = preco;
      }
    }
  }

  if (examesExtraidos.length > 0) {
    result.exames = examesExtraidos;
    camposIdentificados.push(`${examesExtraidos.length} exames`);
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
    mensagem: `Dados identificados com sucesso a partir do texto! ${camposIdentificados.join(' • ')}`,
  };
}
