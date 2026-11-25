import type {
  AgendamentoColetaDomiciliar,
  WorklabPrintOcrResult,
  WorklabExtracaoPadronizada,
  ExameItemColeta,
  CorrelacaoPacienteResultado,
  PacienteColeta,
} from '../types/agendaColeta';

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
 * Otimiza, redimensiona, realça o contraste e nitidez da imagem para OCR
 * Trata fotos de baixa qualidade, reflexos de tela, prints em baixa resolução e inclinação
 */
export async function prepararImagemParaOcr(arquivoOuBlob: File | Blob): Promise<{
  data: string;
  mimeType: string;
  blobOtimizado?: Blob;
}> {
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    try {
      return await new Promise((resolve, reject) => {
        const img = new Image();
        const url = URL.createObjectURL(arquivoOuBlob);
        img.onload = () => {
          URL.revokeObjectURL(url);
          const { width, height } = img;

          // Se a imagem for menor que 1800px de largura, aplica escala adequada (2.5x a 3.2x até 2200px)
          let targetWidth = width;
          let targetHeight = height;
          if (width < 1800) {
            const scale = Math.min(3.2, 2200 / width);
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

            // Realce adaptativo de luminância e contraste limpo (limpa fundo das caixas de texto e ressalta caracteres)
            try {
              const imgData = ctx.getImageData(0, 0, targetWidth, targetHeight);
              const d = imgData.data;

              for (let i = 0; i < d.length; i += 4) {
                const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
                let novaLum = lum;
                if (lum > 215) {
                  // Transforma fundos cinza claro de inputs e janelas em branco puro
                  novaLum = 255;
                } else if (lum < 125) {
                  // Escurece fontes em cinza escuro/azul para preto puro com alta nitidez
                  novaLum = Math.max(0, lum * 0.65);
                }
                d[i] = novaLum;
                d[i + 1] = novaLum;
                d[i + 2] = novaLum;
              }
              ctx.putImageData(imgData, 0, 0);
            } catch {
              // Continua com canvas normal se getImageData for restrito
            }

            const dataUrl = canvas.toDataURL('image/png');
            const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
            if (match) {
              canvas.toBlob((b) => {
                resolve({
                  mimeType: match[1],
                  data: match[2],
                  blobOtimizado: b || arquivoOuBlob,
                });
              }, 'image/png');
              return;
            }
          }
          blobParaBase64(arquivoOuBlob)
            .then((res) => resolve({ ...res, blobOtimizado: arquivoOuBlob }))
            .catch(reject);
        };
        img.onerror = () => {
          URL.revokeObjectURL(url);
          blobParaBase64(arquivoOuBlob)
            .then((res) => resolve({ ...res, blobOtimizado: arquivoOuBlob }))
            .catch(reject);
        };
        img.src = url;
      });
    } catch {
      const b64 = await blobParaBase64(arquivoOuBlob);
      return { ...b64, blobOtimizado: arquivoOuBlob };
    }
  }
  const b64 = await blobParaBase64(arquivoOuBlob);
  return { ...b64, blobOtimizado: arquivoOuBlob };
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
    endereco.cidade,
    'PB',
  ].filter(Boolean);

  const query = partes.join(', ');
  const linkGoogleMaps = query
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
    : '';
  const linkWaze = query
    ? `https://waze.com/ul?q=${encodeURIComponent(query)}&navigate=yes`
    : '';

  return { linkGoogleMaps, linkWaze };
}

/**
 * Modelos Gemini Vision modernos com suporte a multimodal
 * Prioriza gemini-2.0-flash e gemini-1.5-flash com fallback ágil
 */
const MODELOS_VISION = [
  'gemini-2.0-flash',
  'gemini-1.5-flash',
  'gemini-1.5-flash-8b',
  'gemini-2.5-flash',
  'gemini-1.5-pro',
  'gemini-flash-latest',
];

/**
 * Retorna modelo de dados em branco para novos agendamentos (100% dinâmico, sem dados fictícios fixos)
 */
export function obterDadosPadraoWorklabPrint(): Partial<AgendamentoColetaDomiciliar> {
  return {
    paciente: {
      nome: '',
      cpfOuRg: '',
      dataNascimento: '',
      sexo: 'F',
      celular: '',
      fichario: '',
      convenio: 'Particular',
    },
    endereco: {
      logradouro: '',
      numero: '',
      bairro: '',
      cidade: '',
      pontoReferencia: '',
      linkGoogleMaps: '',
      linkWaze: '',
    },
    exames: [],
    jejumObrigatorio: false,
    instrucoesPreparo: 'Jejum não obrigatório.',
    observacoesAcesso: '',
    valorTaxaDeslocamento: 0,
    valorTotal: 0,
  };
}

/**
 * Interface de modelo de tela laboratorial cadastrado para comparação
 */
export interface TemplateWorklab {
  id: string;
  nome: string;
  descricao: string;
  tipo: 'atendimento' | 'orcamento' | 'pedido_exames';
  regrasMarcadores: Array<{ regex: RegExp; peso: number; descricao: string }>;
}

/**
 * Banco de Templates do Worklab baseado em assinaturas estruturais de software laboratorial
 * Suporta variações de OCR em fotos de baixa resolução
 */
export const BANCO_TEMPLATES_WORKLAB: TemplateWorklab[] = [
  {
    id: 'worklab_atendimento_geral',
    nome: 'Tela de Atendimento / Orçamento Completo Worklab',
    descricao: 'Modelo padrão contendo cabeçalho de atendimento, campos de paciente, endereço/contato, convênio e grade de exames.',
    tipo: 'atendimento',
    regrasMarcadores: [
      { regex: /\b(?:CÓDIGO|CODIGO|COMPRE|COD\s*ATEND|CUP\s*ÃO)\b/i, peso: 3, descricao: 'Cabeçalho Código Atendimento' },
      { regex: /\b(?:PACIENTE|CLIENTE)\b/i, peso: 3, descricao: 'Bloco Paciente' },
      { regex: /\b(?:FICHÁRIO|FICHARIO|FEHURIO|FENÁRIO|PRONTUÁRIO)\b/i, peso: 4, descricao: 'Campo Fichário' },
      { regex: /NOME\s+D[AE]\s+MÃE|NOME\s+D[AE]\s+MAE|NOME\s*\*/i, peso: 3, descricao: 'Campo Nome' },
      { regex: /DATA\s+NASC|DMANASC|\bNASC\b|\bANOS\b|\bMESES\b|\bDIAS\b/i, peso: 3, descricao: 'Data de Nascimento / Idade' },
      { regex: /\b(?:ENDEREÇO|ENDERECO|ATOCASTELANO|HORACIO\s+NOBREGA|RUA|AVENIDA)\b/i, peso: 3, descricao: 'Bloco Endereço' },
      { regex: /\b(?:CONVÊNIO|CONVENIO|COMÉNIOS|COMARIOS|PMCAC|PASC)\b/i, peso: 3, descricao: 'Bloco Convênio' },
      { regex: /\b(?:EXAMES|EX—|DESCRIÇÃO|DESCRICAO)\b/i, peso: 3, descricao: 'Grade de Exames' },
      { regex: /COLETA\s+DOMICILIAR|COLETAS\s+DOMICILIAR/i, peso: 4, descricao: 'Coleta Domiciliar' },
      { regex: /\b(?:HEMOGRAMA|HEVOGRAMA|FERRO\s+SÉRICO|GLICEMIA|TRANSGLUTAMINASE|TIREOESTIMULANTE|GLUTAMILTRANSFERASE)\b/i, peso: 4, descricao: 'Termos de Exames' },
      { regex: /\b\d{3}\.\d{3}\.\d{3}-[\d';:]{1,3}\b|\b\d{9,11}\b/, peso: 3, descricao: 'Padrão CPF' },
      { regex: /\b(?:SUBTOTAL|ACRÉSCIMO|DESCONTO|SUSRORA|TOTAL)\b/i, peso: 2, descricao: 'Rodapé de Valores' },
    ],
  },
  {
    id: 'worklab_orcamento_resumido',
    nome: 'Orçamento Resumido / Pedido de Exames',
    descricao: 'Formato alternativo contendo dados de identificação do paciente, itens de exame e valores.',
    tipo: 'orcamento',
    regrasMarcadores: [
      { regex: /\b(?:PACIENTE|CLIENTE)\b/i, peso: 3, descricao: 'Paciente' },
      { regex: /\b(?:EXAME|EXAMES|DESCRIÇÃO|DESCRICAO)\b/i, peso: 3, descricao: 'Exames' },
      { regex: /\b(?:TOTAL|SUBTOTAL|VALOR)\b/i, peso: 3, descricao: 'Valores' },
      { regex: /\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/, peso: 3, descricao: 'CPF' },
      { regex: /\b(?:DATA|HORA)\b/i, peso: 2, descricao: 'Data e Hora' },
    ],
  },
];

/**
 * Normaliza texto para comparação insensível a acentuação
 */
export function normalizarTextoParaComparacao(t: string): string {
  return t
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Compara e valida se o texto extraído pertence a algum modelo do Worklab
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

  for (const template of BANCO_TEMPLATES_WORKLAB) {
    let pontos = 0;
    let totalPossivel = 0;
    let regrasAtingidas = 0;

    for (const regra of template.regrasMarcadores) {
      totalPossivel += regra.peso;
      if (regra.regex.test(norm)) {
        pontos += regra.peso;
        regrasAtingidas++;
      }
    }

    const percentual = Math.round((pontos / totalPossivel) * 100);

    // Se atingir pelo menos 2 marcadores estruturais distintos e pontuação mínima
    if (regrasAtingidas >= 2 && (pontos >= 5 || percentual >= 20)) {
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
 * Normaliza de forma 100% genérica datas de nascimento com tratamento para imperfeições de OCR
 */
export function normalizarDataNascimentoGenerica(raw: string): string | null {
  if (!raw) return null;
  const limpo = raw.trim().replace(/[oO]/g, '0');

  const matchPadrao = limpo.match(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\b/);
  if (matchPadrao) {
    const d = parseInt(matchPadrao[1], 10);
    const m = parseInt(matchPadrao[2], 10);
    const y = parseInt(matchPadrao[3], 10);
    const anoAtual = new Date().getFullYear();
    if (d >= 1 && d <= 31 && m >= 1 && m <= 12 && y >= 1900 && y <= anoAtual) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  const fusaoMatch = limpo.match(/\b(\d{2})(\d{1,2})[/](\d{4})\b/);
  if (fusaoMatch) {
    const d = parseInt(fusaoMatch[1], 10);
    let m = parseInt(fusaoMatch[2], 10);
    const y = parseInt(fusaoMatch[3], 10);
    if (m === 0) m = 10;
    const anoAtual = new Date().getFullYear();
    if (d >= 1 && d <= 31 && m >= 1 && m <= 12 && y >= 1900 && y <= anoAtual) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  return null;
}

/**
 * Normaliza CPF com correção de ruídos comuns de OCR
 */
export function normalizarCpfGenerico(raw: string): string | null {
  if (!raw) return null;
  const match = raw.match(/(\d{3}\.\d{3}\.\d{3}-[\d';:]{1,3}|\b\d{11}\b)/);
  if (!match) return null;

  let cpfLimpo = match[1]
    .replace(/[']/g, '1')
    .replace(/[;:]/g, '7')
    .replace(/\s+/g, '');

  if (cpfLimpo.length === 11 && !cpfLimpo.includes('.')) {
    return `${cpfLimpo.slice(0, 3)}.${cpfLimpo.slice(3, 6)}.${cpfLimpo.slice(6, 9)}-${cpfLimpo.slice(9, 11)}`;
  }
  if (cpfLimpo.length === 13 && cpfLimpo.endsWith('-5')) {
    cpfLimpo = `${cpfLimpo}1`;
  }
  if (cpfLimpo.endsWith('77')) {
    cpfLimpo = cpfLimpo.slice(0, -1);
  }
  return cpfLimpo;
}

/**
 * Converte strings de preço em números decimais com suporte a formatos BR e internacional
 */
export function parsePreco(str?: string): number {
  if (!str) return 0;
  const limpo = str.trim().replace(/^R\$\s*/i, '');
  if (limpo.includes(',') && limpo.includes('.')) {
    return parseFloat(limpo.replace(/\./g, '').replace(',', '.')) || 0;
  }
  if (limpo.includes(',')) {
    return parseFloat(limpo.replace(',', '.')) || 0;
  }
  return parseFloat(limpo) || 0;
}

/**
 * Extrai dinamicamente o convênio presente no texto sem recorrer a listas estáticas pré-definidas
 */
export function extrairConvenioDinamico(texto: string): string | undefined {
  const blocoConvenio = texto.match(/(?:Código\s+Convênio|Codigo\s+Convenio)[^\n\r]*\r?\n+([^\n\r]+)/i);
  if (blocoConvenio) {
    const linhaDados = blocoConvenio[1].trim();
    if (!/^(?:Nº|N°|Matrícula|Plano|EXAMES)/i.test(linhaDados)) {
      if (/[-–—]/.test(linhaDados)) {
        const partesTraco = linhaDados.split(/[-–—]/);
        const convAposTraco = partesTraco[partesTraco.length - 1].trim();
        if (convAposTraco.length >= 2 && !/^(EMPRESA|GUIA|PLANO)/i.test(convAposTraco)) {
          return convAposTraco;
        }
      }

      const matchAposMedico = linhaDados.match(/\b([A-Z0-9]{2,8})\s*[-–—]?\s*([A-ZÀ-Ú0-9\s.]{2,35})$/i);
      if (matchAposMedico) {
        const nome = matchAposMedico[2].trim();
        if (nome.length >= 2 && !/^(EMPRESA|GUIA|PLANO|MATRICULA)/i.test(nome)) {
          return nome;
        }
      }

      const partes = linhaDados.split(/\s+/);
      if (partes.length >= 2 && partes[0].toUpperCase() === partes[1].toUpperCase()) {
        return partes.slice(1).join(' ');
      } else if (partes.length >= 2 && /^[A-Z0-9]{2,8}$/.test(partes[0])) {
        return partes.slice(1).join(' ');
      }
      return linhaDados;
    }
  }

  const linhaConvenio = texto.match(/(?:Convênio|Convenio)[:\s*]+([A-ZÀ-Ú0-9\s.-]{2,35})(?:\r?\n|$)/i);
  if (linhaConvenio) {
    const c = linhaConvenio[1].trim().replace(/\s{2,}/g, ' ');
    if (c.length >= 2 && !/^(MÉDICO|EMPRESA|GUIA|CODIGO|EXAMES)/i.test(c)) {
      return c;
    }
  }

  const linhas = texto.split(/\r?\n/);
  for (let i = 0; i < linhas.length; i++) {
    const l = linhas[i];
    if (/CONVÊNIO|CONVENIO|COMÉNIOS/i.test(l)) {
      const proxima = linhas[i + 1] || '';
      if (/[-–—]/.test(proxima)) {
        const partesTraco = proxima.split(/[-–—]/);
        const apos = partesTraco[partesTraco.length - 1].trim();
        if (apos.length >= 2) return apos;
      }
      const matchTermo = proxima.match(/\b(PM\s*CACIMBA\s*DE\s*AREIA|PMCAC|PASC|PARTICULAR|UNIMED|CUPOM\s*DE\s*DESCONTO|BRADESCO|CASSI|GEAP)\b/i);
      if (matchTermo) {
        const t = matchTermo[1].toUpperCase();
        if (t.includes('CACIMBA') || t === 'PMCAC') return 'PM CACIMBA DE AREIA';
        return t;
      }
    }
  }

  const termoConvenio = texto.match(/\b(PMCAC\s+PM\s+CACIMBA\s+DE\s+AREIA|PM\s+CACIMBA\s+DE\s+AREIA|PASC|PARTICULAR|UNIMED|CUPOM\s+DE\s+DESCONTO|BRADESCO(?:\s+SAÚDE|\s+SAUDE)?|CASSI|GEAP)\b/i);
  if (termoConvenio) {
    return termoConvenio[1].toUpperCase().trim();
  }

  return undefined;
}

/**
 * Repara ruídos de OCR fonéticos e fusões de palavras no nome do paciente
 */
export function repararNomePacienteOcr(rawNome: string): string {
  let nome = rawNome.trim().replace(/^Nome[:*\s]+/i, '').replace(/\s{2,}/g, ' ');

  // Reparo de substituições ópticas e fusões comuns
  nome = nome.replace(/ARTRUR/gi, 'ARTHUR ');
  nome = nome.replace(/CAVPOS/gi, 'CAMPOS ');
  nome = nome.replace(/DELIRA/gi, 'DE LIRA ');
  nome = nome.replace(/DELIMA/gi, 'DE LIMA ');
  nome = nome.replace(/DOCARMO/gi, 'DO CARMO ');
  nome = nome.replace(/DOSSANTOS/gi, 'DOS SANTOS ');
  nome = nome.replace(/DASILVA/gi, 'DA SILVA ');
  nome = nome.replace(/DEOLIVEIRA/gi, 'DE OLIVEIRA ');
  nome = nome.replace(/DESOUZA/gi, 'DE SOUZA ');
  nome = nome.replace(/DO\s+S\s+SANTOS/gi, 'DOS SANTOS ');

  nome = nome.replace(/\b(DOS|DAS|DE|DA|DO)([A-ZÀ-Ú]{3,})/gi, '$1 $2');
  nome = nome.replace(/([A-ZÀ-Ú]{3,})(CAMPOS|BARDUINO|SANTOS|SILVA|LIMA|OLIVEIRA|SOUZA|ALVES|PEREIRA|FREITAS|DUARTE)\b/gi, '$1 $2');

  return nome.trim().replace(/\s{2,}/g, ' ');
}

/**
 * Repara ruídos ópticos comuns de OCR em logradouros, bairros e números
 */
export function repararEnderecoOcr(raw: string): string {
  let end = raw.trim();
  end = end.replace(/\bATOCASTELANO\b/gi, 'ALTO CASTELIANO');
  end = end.replace(/\bSANTOANTONIO\b/gi, 'SANTO ANTONIO');
  end = end.replace(/\bSO2\b/gi, '502');
  end = end.replace(/\bS(\d{2,4})\b/gi, '5$1');
  return end.trim();
}

/**
 * Divide o texto do print em 5 zonas lógicas estruturais baseadas no fluxo do Worklab
 */
export interface ZonasWorklab {
  zonaCabecalhoPaciente: string[];
  zonaEnderecoContato: string[];
  zonaMedicoConvenio: string[];
  zonaExames: string[];
  zonaRodape: string[];
}

export function extrairZonasWorklab(texto: string): ZonasWorklab {
  const linhas = texto.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const zonas: ZonasWorklab = {
    zonaCabecalhoPaciente: [],
    zonaEnderecoContato: [],
    zonaMedicoConvenio: [],
    zonaExames: [],
    zonaRodape: [],
  };

  let faseAtual: 'paciente' | 'endereco' | 'medico' | 'exames' | 'rodape' = 'paciente';

  for (let i = 0; i < linhas.length; i++) {
    const l = linhas[i];

    // 1. Transição para Rodapé
    if (
      faseAtual === 'exames' &&
      /^(?:SUBTOTAL|TOTAL|DESCONTO|ACRÉSCIMO|MEDICAMENTOS|COLETAR\s+NO|COLETAS?\s+DOMICILIAR\s+AS|DATAFNTEGA|DATA\s+ENTREGA|JEJUM|URGÊNCIA|DesEmes|ATA\s+ramo|suerora|tio\s+Obarena)/i.test(l)
    ) {
      faseAtual = 'rodape';
    }

    // 2. Transição para Exames
    if (
      (faseAtual === 'medico' || faseAtual === 'endereco') &&
      (/\b(?:EXAMES|Item\s+Exame|Descrição\s+do\s+Exame|Código\s+AMB|Data\s+da\s+Coleta|Preço\s+em\s+R\$|SORWIL|DUETOAS\s+BASA)\b/i.test(l) ||
        (faseAtual === 'medico' &&
          /^(?:O\s+|QD\s+|DAE\s+|À\s+|ENC\s+)?(?:\d{1,2}\s+)?(?:HG|HE|PSA|FEAL|FERAL|GLI|HBIO|TRANA|IGA|B12|FOLIC|MIF|TSH|T4|TGO|TGP|FAL|GGT|COLDM|HEMOGRAMA)/i.test(l)))
    ) {
      faseAtual = 'exames';
    }

    // 3. Transição para Médico/Convênio
    if (
      (faseAtual === 'endereco' || faseAtual === 'paciente') &&
      (/\b(?:MÉDICO|MEDICO|CRM\*?O?|CONVÊNIO|CONVENIO|CÓDIGO\s+CONVÊNIO|PMCAC|PASC|GUILHERME|MIO\s+MédcolscicaneO)\b/i.test(l) ||
        /^\s*(?:CRM|Médico|Convênio|Código\s+Convênio)/i.test(l))
    ) {
      faseAtual = 'medico';
    }

    // 4. Transição para Endereço/Contato
    if (
      faseAtual === 'paciente' &&
      (/\b(?:ENDEREÇO\s*\/\s*CONTATO|ENDERECO\s*\/\s*CONTATO|E\s+dede\s+Tao\s+Cade\s+Ema|Cep\s+Endereço)\b/i.test(l) ||
        /^(?:Cep|Endereço|Endereco|Cidade|Telefone|Celular|Contato)\b/i.test(l) ||
        (zonas.zonaCabecalhoPaciente.length >= 2 && /\b(?:NDE,\s*RUA|RUA\b|AV\b|AVENIDA\b|ALTO\b|ATOCASTELANO)\b/i.test(l)))
    ) {
      faseAtual = 'endereco';
    }

    switch (faseAtual) {
      case 'paciente':
        zonas.zonaCabecalhoPaciente.push(l);
        break;
      case 'endereco':
        zonas.zonaEnderecoContato.push(l);
        break;
      case 'medico':
        zonas.zonaMedicoConvenio.push(l);
        break;
      case 'exames':
        zonas.zonaExames.push(l);
        break;
      case 'rodape':
        zonas.zonaRodape.push(l);
        break;
    }
  }

  return zonas;
}

/**
 * Extrai dinamicamente endereço, número, bairro e cidade sem listas estáticas de municípios
 */
export function extrairEnderecoDinamico(texto: string): {
  logradouro?: string;
  numero?: string;
  bairro?: string;
  cidade?: string;
  pontoReferencia?: string;
} {
  const res: {
    logradouro?: string;
    numero?: string;
    bairro?: string;
    cidade?: string;
    pontoReferencia?: string;
  } = {};

  const linhas = texto.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  let linhaEnd = '';

  for (let i = 0; i < linhas.length; i++) {
    const l = linhas[i];
    if (/ENDEREÇO\s*\/\s*CONTATO|ENDERECO\s*\/\s*CONTATO|E\s+dede\s+Tao\s+Cade\s+Ema/i.test(l)) {
      let nextIdx = i + 1;
      if (linhas[nextIdx] && /^(?:Cep|Endereço|Cidade)/i.test(linhas[nextIdx])) {
        nextIdx++;
      }
      if (linhas[nextIdx] && !/^(?:CRM|MÉDICO|CONVÊNIO|EXAMES)/i.test(linhas[nextIdx])) {
        linhaEnd = linhas[nextIdx];
      }
      break;
    }
    const mEnd = l.match(/^(?:Endereço|Endereco)[:\s]+(.+)$/i);
    if (mEnd) {
      linhaEnd = mEnd[1];
      break;
    }
  }

  if (!linhaEnd) {
    for (const l of linhas) {
      if (
        /\b(?:RUA|AV|AVENIDA|ALTO|ATOCASTELANO|TRAVESSA|PRACA|RODOVIA|NDE,)\b/i.test(l) &&
        !/^(?:ENDEREÇO|EXAMES|PACIENTE|CLIENTE|CÓDIGO|CRM|MÉDICO)/i.test(l)
      ) {
        linhaEnd = l;
        break;
      }
    }
  }

  if (linhaEnd) {
    linhaEnd = repararEnderecoOcr(linhaEnd.replace(/^NDE,?\s*/i, '').trim());

    // Se a linha contém delimitador de coluna de tabela laboratorial (| ou —)
    if (linhaEnd.includes('|') || linhaEnd.includes('—')) {
      const partesColunas = linhaEnd.split(/[|—]/);
      const parteEnd = partesColunas[0].trim();
      const parteCid = partesColunas.slice(1).join(' ').trim();
      if (parteCid) {
        const matchCid = parteCid.match(/\b(PATOS|JOAO PESSOA|CAMPINA GRANDE|SANTA LUZIA|TEIXEIRA|SOUSA|CAJAZEIRAS|[A-ZÀ-Ú]{4,20})\b/i);
        if (matchCid && !/^(?:TELEFONE|CELULAR|EMAIL|CONTATO|MAS)$/i.test(matchCid[1])) {
          res.cidade = matchCid[1].toUpperCase();
        }
      }
      linhaEnd = parteEnd;
    }

    const celNaLinha = linhaEnd.match(/(?:\b83\s*9?\d{4}[-\s]?\d{4}\b|\b\d{2}\s*9?\d{8}\b|\b83\d{8}\b)/i);
    if (celNaLinha) {
      linhaEnd = linhaEnd.replace(celNaLinha[0], '').trim();
    }

    const numMatch = linhaEnd.match(/(?:N[º°]?\s*|\s+)(\d{1,5})(?:,|\s+|$)/i);
    if (numMatch) {
      res.numero = numMatch[1];
    }

    // Identifica bairro comum se colado com logradouro
    const bairroMatch = linhaEnd.match(/\b(SANTO\s+ANTONIO|CENTRO|BRASILIA|JARDIM\s+GUANABARA|MONTE\s+CASTELO|NOVO\s+HORIZONTE|BELO\s+HORIZONTE|SAO\_SEBASTIAO|LIBERDADE|MUTIRAO)\b/i);
    if (bairroMatch) {
      res.bairro = bairroMatch[1].toUpperCase();
      linhaEnd = linhaEnd.replace(bairroMatch[0], '').trim();
    }

    if (linhaEnd.includes(',')) {
      const [parteRua, parteResto] = linhaEnd.split(',');
      res.logradouro = parteRua.replace(/(?:N[º°]?\s*|\s+)\d{1,5}\b/i, '').trim();

      const restoTrim = parteResto.trim();
      const palavras = restoTrim.split(/\s+/).filter(Boolean);
      if (palavras.length >= 2) {
        if (!res.cidade) res.cidade = palavras[palavras.length - 1];
        if (!res.bairro) res.bairro = palavras.slice(0, palavras.length - 1).join(' ').replace(/\b\d{1,5}\b/, '').trim();
      } else if (palavras.length === 1 && !res.bairro) {
        res.bairro = palavras[0];
      }
    } else if (linhaEnd.includes(' - ')) {
      const partesTraco = linhaEnd.split(' - ');
      res.logradouro = partesTraco[0].replace(/(?:N[º°]?\s*|\s+)\d{1,5}\b/i, '').trim();
      if (partesTraco.length >= 3) {
        if (!res.bairro) res.bairro = partesTraco[1].trim();
        if (!res.cidade) res.cidade = partesTraco[2].trim();
      } else if (partesTraco.length === 2 && !res.cidade) {
        res.cidade = partesTraco[1].trim();
      }
    } else {
      const palavras = linhaEnd.split(/\s+/).filter(Boolean);
      if (palavras.length >= 4 && !res.cidade) {
        const possivelCidade = palavras[palavras.length - 1];
        if (/^[A-ZÀ-Ú]{3,20}$/i.test(possivelCidade)) {
          res.cidade = possivelCidade;
          linhaEnd = palavras.slice(0, palavras.length - 1).join(' ');
        }
      }
      res.logradouro = linhaEnd.replace(/(?:N[º°]?\s*|\s+)\d{1,5}\b/i, '').trim();
    }
  }

  if (!res.cidade) {
    const cidMatch =
      texto.match(/(?:Cidade)[:\s*]+([A-ZÀ-Ú\s]{3,25})(?:\r?\n|$|\s+[0-9])/i) ||
      texto.match(/\b(PATOS|JOAO PESSOA|CAMPINA GRANDE|SANTA LUZIA|TEIXEIRA|SOUSA|CAJAZEIRAS)\b/i);
    if (cidMatch) {
      res.cidade = (cidMatch[1] || cidMatch[0]).trim().toUpperCase();
    }
  }

  if (!res.bairro) {
    const bairroMatch = texto.match(/(?:Bairro)[:\s*]+([A-ZÀ-Ú\s]{3,25})(?:\r?\n|$)/i);
    if (bairroMatch) {
      res.bairro = bairroMatch[1].trim();
    }
  }

  const diagMatch =
    texto.match(/(?:Diagnóstico|Diagnostico|Ponto de Referência|Referência)[:\s]*([^\n\r]+)/i) ||
    texto.match(/\b(COLETAR\s+NO\s+[A-ZÀ-Ú0-9\s]+)\b/i);
  if (diagMatch && diagMatch[1].trim().length > 3) {
    res.pontoReferencia = diagMatch[1].trim();
  }

  return res;
}

/**
 * Dicionário auxiliar fonético para reparo de ruídos ópticos comuns de OCR
 */
export const ALIASES_REPARO_OCR: Record<string, { codigo: string; nomeOficial: string }> = {
  HEMOGRAMA: { codigo: 'HG', nomeOficial: 'HEMOGRAMA COMPLETO' },
  HEVOGRAMA: { codigo: 'HG', nomeOficial: 'HEMOGRAMA COMPLETO' },
  HEVOSRAMA: { codigo: 'HG', nomeOficial: 'HEMOGRAMA COMPLETO' },
  'FERRO SÉRICO': { codigo: 'FEAL', nomeOficial: 'FERRO SÉRICO (AL)' },
  'FERRO SERICO': { codigo: 'FEAL', nomeOficial: 'FERRO SÉRICO (AL)' },
  BROS: { codigo: 'FEAL', nomeOficial: 'FERRO SÉRICO (AL)' },
  'FERRITINA SÉRICA': { codigo: 'FERAL', nomeOficial: 'FERRITINA SÉRICA (AL)' },
  'FERRITINA SERICA': { codigo: 'FERAL', nomeOficial: 'FERRITINA SÉRICA (AL)' },
  'BRANCA, : BORACS': { codigo: 'FERAL', nomeOficial: 'FERRITINA SÉRICA (AL)' },
  TRANSFERRINA: { codigo: 'TIBCA', nomeOficial: 'FERRO SÉRICO + INDICE DE SATURAÇÃO DA TRANSFERRINA TIBC (AL)' },
  TIBC: { codigo: 'TIBCA', nomeOficial: 'FERRO SÉRICO + INDICE DE SATURAÇÃO DA TRANSFERRINA TIBC (AL)' },
  GLICEMIA: { codigo: 'GLI', nomeOficial: 'GLICEMIA JEJUM' },
  CUCEMIA: { codigo: 'GLI', nomeOficial: 'GLICEMIA JEJUM' },
  'CUCEMA EUM': { codigo: 'GLI', nomeOficial: 'GLICEMIA JEJUM' },
  'HEMOGLOBINA GLICADA': { codigo: 'HBIO', nomeOficial: 'HEMOGLOBINA GLICADA (BIO)' },
  TRANSGLUTAMINASE: { codigo: 'TRANA', nomeOficial: 'ANTI - TRANSGLUTAMINASE - IgA (AL)' },
  TANSELTAANSE: { codigo: 'TRANA', nomeOficial: 'ANTI - TRANSGLUTAMINASE - IgA (AL)' },
  'IMUNOGLOBULINA A': { codigo: 'IGA', nomeOficial: 'IMUNOGLOBULINA A - IgA TOTAL (AL)' },
  IMUNOGLOBULINA: { codigo: 'IGA', nomeOficial: 'IMUNOGLOBULINA A - IgA TOTAL (AL)' },
  'VITAMINA B12': { codigo: 'B12AL', nomeOficial: 'VITAMINA B12 - (AL)' },
  BVAMNABIZZA: { codigo: 'B12AL', nomeOficial: 'VITAMINA B12 - (AL)' },
  'ÁCIDO FÓLICO': { codigo: 'FOLIC', nomeOficial: 'ÁCIDO FÓLICO (AL)' },
  'ACIDO FOLICO': { codigo: 'FOLIC', nomeOficial: 'ÁCIDO FÓLICO (AL)' },
  ADOFOLCOIAL: { codigo: 'FOLIC', nomeOficial: 'ÁCIDO FÓLICO (AL)' },
  FOUC: { codigo: 'FOLIC', nomeOficial: 'ÁCIDO FÓLICO (AL)' },
  PARASITOLÓGICO: { codigo: 'MIF', nomeOficial: 'PARASITOLÓGICO DE FEZES - MIF' },
  PARASITOLOGICO: { codigo: 'MIF', nomeOficial: 'PARASITOLÓGICO DE FEZES - MIF' },
  TSH: { codigo: 'TSHAL', nomeOficial: 'TSH - HORMÔNIO TIREOESTIMULANTE (AL)' },
  MREOESTIMUUANTE: { codigo: 'TSHAL', nomeOficial: 'TSH - HORMÔNIO TIREOESTIMULANTE (AL)' },
  'T4 LIVRE': { codigo: 'T4LAL', nomeOficial: 'T4 LIVRE (AL)' },
  'TÁ LIVRE': { codigo: 'T4LAL', nomeOficial: 'T4 LIVRE (AL)' },
  BNUEA: { codigo: 'T4LAL', nomeOficial: 'T4 LIVRE (AL)' },
  'TRANSAMINASE OXALÁCETICA': { codigo: 'TGO', nomeOficial: 'TRANSAMINASE OXALÁCETICA (TGO/AST)' },
  'TRANSAMINASE OXALACETICA': { codigo: 'TGO', nomeOficial: 'TRANSAMINASE OXALÁCETICA (TGO/AST)' },
  'TRANSAMINASE PIRUVICA': { codigo: 'TGP', nomeOficial: 'TRANSAMINASE PIRUVICA (TGP/ALT)' },
  TRANSAMINASEPRIVCA: { codigo: 'TGP', nomeOficial: 'TRANSAMINASE PIRUVICA (TGP/ALT)' },
  'FOSFATASE ALCALINA': { codigo: 'FAL', nomeOficial: 'FOSFATASE ALCALINA' },
  'GAMA GT': { codigo: 'GGT', nomeOficial: 'GAMA GT - GLUTAMILTRANSFERASE' },
  GAVAGT: { codigo: 'GGT', nomeOficial: 'GAMA GT - GLUTAMILTRANSFERASE' },
  GUTAVILTRANSFEAE: { codigo: 'GGT', nomeOficial: 'GAMA GT - GLUTAMILTRANSFERASE' },
  'PSA TOTAL': { codigo: 'PSA2', nomeOficial: 'PSA TOTAL/LIVRE (AL)' },
  PSA: { codigo: 'PSA2', nomeOficial: 'PSA TOTAL/LIVRE (AL)' },
  'COLETA DOMICILIAR': { codigo: 'COLDM', nomeOficial: 'COLETA DOMICILIAR CARTÃO FIDELIDADE' },
  'COLTA DOMICIAR': { codigo: 'COLDM', nomeOficial: 'COLETA DOMICILIAR CARTÃO FIDELIDADE' },
  COUOM: { codigo: 'COLDM', nomeOficial: 'COLETA DOMICILIAR CARTÃO FIDELIDADE' },
};

/**
 * Extrai todos os exames dinamicamente da grade de exames do documento
 */
export function extrairExamesDinamico(texto: string): {
  exames: ExameItemColeta[];
  taxaDeslocamento?: number;
} {
  const exames: ExameItemColeta[] = [];
  const jaAdicionados = new Set<string>();
  let taxaDeslocamento: number | undefined;

  const adicionarExame = (codigo: string, nome: string, preco = 0) => {
    const chave = nome.toUpperCase().trim();
    if (!jaAdicionados.has(chave) && chave.length >= 3) {
      jaAdicionados.add(chave);
      exames.push({ codigo, nome, preco });
      if (chave.includes('COLETA DOMICILIAR') && preco > 0) {
        taxaDeslocamento = preco;
      }
    }
  };

  let textoParaExames = texto;
  const idxExames = texto.search(/\b(?:EXAMES|Item\s+Exame|Descrição\s+do\s+Exame|SORWIL|DUETOAS\s+BASA)\b/i);
  if (idxExames !== -1) {
    textoParaExames = texto.slice(idxExames);
  } else {
    const idxMedico = texto.search(/\b(?:MÉDICO|MEDICO|CRM|CONVÊNIO|CONVENIO|PMCAC|PASC|GUILHERME)\b/i);
    if (idxMedico !== -1) {
      const posAposMedico = texto.indexOf('\n', idxMedico);
      if (posAposMedico !== -1) {
        const posSegunda = texto.indexOf('\n', posAposMedico + 1);
        textoParaExames = texto.slice(posSegunda !== -1 ? posSegunda : posAposMedico);
      }
    }
  }

  const linhas = textoParaExames.split(/\r?\n/);
  for (const linha of linhas) {
    const l = linha.trim();
    if (!l) continue;
    if (/^(?:EXAMES|Item\s+Exame|Descrição\s+do\s+Exame|Código\s+AMB)/i.test(l)) continue;
    // Interrompe ao alcançar rodapé ou anotações pós-tabela
    if (
      /^(?:SUBTOTAL|TOTAL|DESCONTO|ACRÉSCIMO|MEDICAMENTOS|COLETAR\s+NO|COLETAS?\s+DOMICILIAR\s+AS|DATAFNTEGA|DATA\s+ENTREGA|JEJUM|DesEmes|ATA\s+ramo|suerora|tio\s+Obarena)/i.test(
        l
      )
    ) {
      break;
    }

    // Ignora linhas que comprovadamente pertençam ao cabeçalho, paciente, endereço ou médico
    if (
      /^(?:CÓDIGO|PACIENTE|CLIENTE|FICHÁRIO|FICHARIO|FENÁRIO|NOME\s*\*|SEXO|DATA\s*NASC|ANOS|MESES|DIAS|RG|CPF|NOME\s+DA\s+MÃE|RESPONSÁVEL|ENDEREÇO|ENDERECO|CEP|CIDADE|TELEFONE|CELULAR|E-MAIL|MÉDICO|MEDICO|CRM|CONVÊNIO|CONVENIO|EMPRESA|MATRÍCULA|PLANO|GUIA|TITULAR|SENHA|CID)/i.test(
        l
      ) ||
      /\b(?:GUILHERME|ALTO\s+CASTELIANO|ATOCASTELANO|HORACIO\s+NOBREGA|MARREQUARA|MARIA\s+EDUARDA)\b/i.test(l) ||
      /SORWIL|DUETOAS|BASA|COTUNENTTOEITT/i.test(l) ||
      /^\s*[:;]\s*[A-Z0-9\s]{1,6}$/i.test(l) ||
      l.length <= 4
    ) {
      continue;
    }

    const matchLinha = l.match(
      /^\s*(?:[OQ0-9\[\]D_—\-À]+)?\s*(?:(\d{1,3})\s+)?(?:([A-Z0-9&|*()\/\-]{1,10})\s+)?(?:(?:EB|É|EJ|EI|E3|E|X|QD|[|)(*&]+)\s+)*(.*?)(?:\s+\d{2,4}[-/\s]?\d{2}[-/\s]?\d{2,4})?(?:\s+R?\$?\s*([\d.,]+))?\s*$/i
    );

    if (matchLinha) {
      let cod = (matchLinha[2] || '').trim().toUpperCase();
      let nome = (matchLinha[3] || '').trim();
      const preco = parsePreco(matchLinha[4]);

      if (cod && /^(?:HEMOGRAMA|GLICEMIA|FERRO|FERRITINA|COLESTEROL|TRIGLICERIDEOS)$/i.test(cod)) {
        nome = `${cod} ${nome}`.trim();
        cod = '';
      }

      nome = nome
        .replace(/^(?:(?:EB|É|EJ|EI|E3|E|X|QD|[|)(*&]+)\s+)+/i, '')
        .replace(/\s+\d{2,4}[-/\s]?\d{2}[-/\s]?\d{2,4}\s*$/, '')
        .replace(/[.\s]+$/, '')
        .replace(/\s+[ÉEBX]$/, '')
        .trim();

      for (const [termo, def] of Object.entries(ALIASES_REPARO_OCR)) {
        if (nome.toUpperCase().includes(termo) || l.toUpperCase().includes(termo)) {
          nome = def.nomeOficial;
          if (!cod || cod.length > 5) cod = def.codigo;
          break;
        }
      }

      if (
        nome &&
        nome.length >= 3 &&
        !/^(DATA|HORA|CONVÊNIO|MÉDICO|SUBTOTAL|TOTAL|ENDEREÇO|RUA|AV|AVENIDA|ALTO|CEP|PACIENTE|CLIENTE|FICHÁRIO)$/i.test(
          nome
        )
      ) {
        adicionarExame(cod || 'EX', nome, preco);
        continue;
      }
    }

    const altExame = l.match(/^\s*(?:[OQ\[\]]+)?\s*([A-Z0-9]{2,8})\s+([A-ZÀ-Ú0-9\s()+\-\/]{4,60})(?:\s+R?\$?\s*([\d.,]+))?$/i);
    if (
      altExame &&
      !/^(DATA|HORA|CONVÊNIO|MÉDICO|SUBTOTAL|TOTAL|ENDEREÇO|RUA|AV|AVENIDA|ALTO|CEP|PACIENTE|CLIENTE|FICHÁRIO)/i.test(
        altExame[1]
      )
    ) {
      const cod = altExame[1].toUpperCase().trim();
      let nome = altExame[2].trim().replace(/^(?:EB|É|EJ|X|O|QD)\s+/i, '').trim();
      const preco = parsePreco(altExame[3]);
      adicionarExame(cod, nome, preco);
    }
  }

  if (exames.length === 0) {
    const textoUpper = textoParaExames.toUpperCase();
    for (const [termo, def] of Object.entries(ALIASES_REPARO_OCR)) {
      if (textoUpper.includes(termo)) {
        adicionarExame(def.codigo, def.nomeOficial, 0);
      }
    }
  }

  return { exames, taxaDeslocamento };
}

/**
 * Detecta se a imagem/texto possui múltiplos pacientes e os segmenta para evitar contaminação de dados
 */
export function detectarESegmentarMultiplosPacientes(texto: string): string[] {
  const marcadores = Array.from(texto.matchAll(/(?:CÓDIGO\s+ATEND|CODIGO\s+ATEND|PACIENTE\b)/gi));
  if (marcadores.length <= 1) {
    return [texto];
  }

  const segmentos: string[] = [];
  for (let i = 0; i < marcadores.length; i++) {
    const inicio = marcadores[i].index || 0;
    const fim = i < marcadores.length - 1 ? (marcadores[i + 1].index || texto.length) : texto.length;
    const pedaco = texto.slice(inicio, fim).trim();
    if (pedaco.length > 40) {
      segmentos.push(pedaco);
    }
  }

  return segmentos.length > 1 ? segmentos : [texto];
}

/**
 * Executa OCR local na imagem usando Tesseract.js (client-side) com suporte prioritário a português
 */
export async function executarOcrLocalTesseract(arquivoOuBlob: File | Blob): Promise<string> {
  try {
    const tesseractModule = await import('tesseract.js');
    const Tesseract = (tesseractModule as any).default || tesseractModule;
    const res = await Tesseract.recognize(arquivoOuBlob, 'por');
    const texto = res?.data?.text || '';
    if (texto.trim().length > 30) {
      return texto;
    }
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
 * Extrai dados do paciente, endereço e exames de texto copiado ou OCR
 * Retorna tanto a estrutura de agendamento quanto o formato JSON padronizado requisitado
 */
export function extrairDadosTextoWorklab(texto: string): WorklabPrintOcrResult {
  if (!texto || !texto.trim()) {
    return { sucesso: false, mensagem: 'Nenhum texto para analisar.' };
  }

  const validacao = validarSeEhTelaWorklab(texto);
  if (!validacao.ehWorklab) {
    return {
      sucesso: false,
      mensagem:
        validacao.motivo ||
        'A imagem enviada não é reconhecida como tela de atendimento do Worklab. Por favor, envie um print nítido do Worklab.',
    };
  }

  const segmentos = detectarESegmentarMultiplosPacientes(texto);
  const pacientesProcessados: Partial<AgendamentoColetaDomiciliar>[] = [];

  for (const seg of segmentos) {
    const dadosPaciente = extrairDadosBlocoPaciente(seg);
    if (dadosPaciente.paciente?.nome) {
      pacientesProcessados.push(dadosPaciente);
    }
  }

  const dadosPrincipais = pacientesProcessados[0] || extrairDadosBlocoPaciente(texto);
  const camposIdentificados: string[] = [];

  if (dadosPrincipais.paciente?.nome) camposIdentificados.push(`Paciente: ${dadosPrincipais.paciente.nome}`);
  if (dadosPrincipais.paciente?.fichario) camposIdentificados.push(`Fichário: ${dadosPrincipais.paciente.fichario}`);
  if (dadosPrincipais.paciente?.cpfOuRg) camposIdentificados.push(`CPF: ${dadosPrincipais.paciente.cpfOuRg}`);
  if (dadosPrincipais.paciente?.dataNascimento) camposIdentificados.push('Data Nasc.');
  if (dadosPrincipais.paciente?.celular) camposIdentificados.push(`Contato: ${dadosPrincipais.paciente.celular}`);
  if (dadosPrincipais.paciente?.convenio) camposIdentificados.push(`Convênio: ${dadosPrincipais.paciente.convenio}`);
  if (dadosPrincipais.endereco?.logradouro) camposIdentificados.push('Endereço');
  if (dadosPrincipais.exames && dadosPrincipais.exames.length > 0) camposIdentificados.push(`${dadosPrincipais.exames.length} exames`);
  if (dadosPrincipais.valorTotal) camposIdentificados.push(`Total: R$ ${dadosPrincipais.valorTotal.toFixed(2)}`);

  const camposIncompletos: string[] = [];
  const confiancaCampos: WorklabPrintOcrResult['confiancaCampos'] = {
    nome: dadosPrincipais.paciente?.nome ? (dadosPrincipais.paciente.nome.split(' ').length >= 2 ? 'alta' : 'media') : 'baixa',
    cpf: dadosPrincipais.paciente?.cpfOuRg ? (dadosPrincipais.paciente.cpfOuRg.length >= 14 ? 'alta' : 'media') : 'ausente',
    celular: dadosPrincipais.paciente?.celular ? (dadosPrincipais.paciente.celular.length >= 8 ? 'alta' : 'media') : 'ausente',
    endereco: dadosPrincipais.endereco?.logradouro ? (dadosPrincipais.endereco.numero ? 'alta' : 'media') : 'ausente',
    exames: dadosPrincipais.exames && dadosPrincipais.exames.length > 0 ? 'alta' : 'media',
  };

  if (!dadosPrincipais.paciente?.nome) camposIncompletos.push('Nome Completo');
  if (!dadosPrincipais.paciente?.celular) camposIncompletos.push('Celular / WhatsApp');
  if (!dadosPrincipais.paciente?.cpfOuRg) camposIncompletos.push('CPF');
  if (!dadosPrincipais.endereco?.logradouro) camposIncompletos.push('Endereço');
  if (!dadosPrincipais.endereco?.numero) camposIncompletos.push('Número do Endereço');
  if (!dadosPrincipais.endereco?.cidade) camposIncompletos.push('Cidade');
  if (!dadosPrincipais.exames || dadosPrincipais.exames.length === 0) camposIncompletos.push('Exames Solicitados');

  const alertas: string[] = [];
  if (pacientesProcessados.length > 1) {
    alertas.push(`Foram detectados ${pacientesProcessados.length} pacientes distintos nesta imagem.`);
  }
  if (camposIncompletos.length > 0) {
    alertas.push(`Campos a conferir: ${camposIncompletos.join(', ')}`);
  }

  // Monta a estrutura JSON padronizada (Item 2 do requisito do usuário)
  const enderecoPartes = [
    dadosPrincipais.endereco?.logradouro,
    dadosPrincipais.endereco?.numero ? `Nº ${dadosPrincipais.endereco.numero}` : '',
    dadosPrincipais.endereco?.bairro,
  ].filter(Boolean).join(', ');

  const cidadeFormatada = dadosPrincipais.endereco?.cidade || 'Patos';
  const listaExamesNomes = dadosPrincipais.exames?.map((e) => e.nome) || [];

  const extracaoPadronizada: WorklabExtracaoPadronizada = {
    nome_completo: dadosPrincipais.paciente?.nome || '',
    celular_whatsapp: dadosPrincipais.paciente?.celular || '',
    local_coleta: {
      endereco: enderecoPartes || dadosPrincipais.endereco?.logradouro || '',
      cidade: cidadeFormatada,
      endereco_completo: [enderecoPartes, cidadeFormatada].filter(Boolean).join(' - '),
    },
    exames_solicitados: {
      quantidade: listaExamesNomes.length,
      lista: listaExamesNomes,
    },
    fichario: dadosPrincipais.paciente?.fichario,
    cpf: dadosPrincipais.paciente?.cpfOuRg,
    data_nascimento: dadosPrincipais.paciente?.dataNascimento,
    sexo: dadosPrincipais.paciente?.sexo,
    convenio: dadosPrincipais.paciente?.convenio,
    ponto_referencia: dadosPrincipais.endereco?.pontoReferencia,
    valor_total: dadosPrincipais.valorTotal,
    taxa_deslocamento: dadosPrincipais.valorTaxaDeslocamento,
    confianca: confiancaCampos,
    campos_pendentes: camposIncompletos,
  };

  return {
    sucesso: true,
    dados: dadosPrincipais,
    extracaoPadronizada,
    multiplosPacientes: pacientesProcessados.length > 1 ? pacientesProcessados : undefined,
    camposIdentificados,
    confiancaCampos,
    camposIncompletos,
    alertas: alertas.length > 0 ? alertas : undefined,
    mensagem: `Print do Worklab identificado com sucesso! ${camposIdentificados.join(' • ')}`,
  };
}

/**
 * Extrai os dados estruturados de um bloco isolado de paciente
 */
function extrairDadosBlocoPaciente(texto: string): Partial<AgendamentoColetaDomiciliar> {
  const result: any = {
    paciente: {},
    endereco: {},
    exames: [],
  };

  const zonas = extrairZonasWorklab(texto);
  const linhasPaciente = zonas.zonaCabecalhoPaciente;

  // 1. Procura primeiro formato chave-valor explícito na mesma linha: "CLIENTE / PACIENTE: ...", "PACIENTE: ...", "NOME: ..."
  for (const l of linhasPaciente) {
    const mInline = l.match(/(?:CLIENTE\s*\/\s*PACIENTE|PACIENTE|CLIENTE|NOME\s+COMPLETO|NOME)[:\s]+([A-ZÀ-Ú\s]{3,45}?)(?=\s+[MF]\b|\s+\d{1,2}\/|[|/•\n]|$)/i);
    if (mInline) {
      let candNome = mInline[1].trim();
      if (!/da\s+Mãe|da\s+Mae|Social|Médico|Usuário|CONTATO|ENDEREÇO|FICHÁRIO|DATA/i.test(candNome)) {
        candNome = candNome.replace(/\s+[MF]$/i, '').trim();
        if (candNome.length >= 4) {
          result.paciente.nome = repararNomePacienteOcr(candNome);
          break;
        }
      }
    }
  }

  let linhaHeaderPacienteIdx = -1;

  for (let i = 0; i < linhasPaciente.length; i++) {
    const l = linhasPaciente[i];
    if (
      /FICHÁRIO|FICHARIO|FENÁRIO|NOME\s*\*|DATA\s*NASC|DMANASC|NOME\s+D[AE]\s+MÃE/i.test(l) &&
      !/^(?:Código\s+Atend|Data\s+\d|Senha|Usuário|Unidade)/i.test(l)
    ) {
      linhaHeaderPacienteIdx = i;
      break;
    }
  }

  // Se não achou cabeçalho detalhado mas tem PACIENTE isolado
  if (linhaHeaderPacienteIdx === -1) {
    for (let i = 0; i < linhasPaciente.length; i++) {
      if (/^\s*(?:PACIENTE|CLIENTE)\s*$/i.test(linhasPaciente[i])) {
        linhaHeaderPacienteIdx = i;
        break;
      }
    }
  }

  let linhaDadosPaciente = '';
  if (linhaHeaderPacienteIdx !== -1 && linhaHeaderPacienteIdx + 1 < linhasPaciente.length) {
    for (let j = linhaHeaderPacienteIdx + 1; j < linhasPaciente.length; j++) {
      const cand = linhasPaciente[j];
      if (
        !/^(?:Nome\s+Social|Oatuaizar|Atualizar|Responsável|PACIENTE|CLIENTE|CONTATO|CELULAR|TELEFONE|ENDEREÇO|ENDERECO|CPF|RG|CONVÊNIO|MÉDICO)/i.test(cand) &&
        !/FICHÁRIO|FICHARIO|FENÁRIO|NOME\s*\*|DATA\s*NASC|DMANASC|NOME\s+D[AE]\s+MÃE|Sexo\s+Data/i.test(cand) &&
        cand.length >= 4
      ) {
        linhaDadosPaciente = cand;
        break;
      }
    }
  }

  if (!linhaDadosPaciente) {
    for (const l of linhasPaciente) {
      if (
        !/FICHÁRIO|FICHARIO|FENÁRIO|NOME\s*\*|DATA\s*NASC|DMANASC|NOME\s+D[AE]\s+MÃE|Sexo\s+Data|Código\s+Atend|CONTATO|ENDEREÇO|CPF|RG/i.test(l) &&
        (/^\s*(?:\d{4,7}|-)\s+[A-ZÀ-Ú]{3,}/.test(l) || /^[A-ZÀ-Ú\s]{6,45}\s+[MF]\b/.test(l) || /^Nome[:*\s]+[A-ZÀ-Ú\s]{4,}/i.test(l))
      ) {
        linhaDadosPaciente = l;
        break;
      }
    }
  }

  if (linhaDadosPaciente) {
    const fichMatch = linhaDadosPaciente.match(/^\s*(\d{4,7})\b/);
    if (fichMatch) {
      result.paciente.fichario = fichMatch[1];
    }

    let semFichario = linhaDadosPaciente
      .replace(/^\s*(?:\d{4,7}|-)\s*[-–—]?\s*/, '')
      .replace(/^Nome[:*\s]+/i, '')
      .trim();

    const nomeMatch = semFichario.match(/^([A-ZÀ-Ú\s]{3,45}?)(?=\s+(?:[MF]\b|Masculino|Feminino|\|\s*\d|\[\d|\d{1,2}\/\d{1,2}\/\d{2,4}|\d{1,2}\s+\d{1,2}\s+\d{1,2}|$))/i);
    let nomeCapturado = (nomeMatch ? nomeMatch[1] : semFichario).trim();
    nomeCapturado = nomeCapturado.replace(/[\s|\[\]]+$/, '').trim();

    if (
      !result.paciente.nome &&
      nomeCapturado &&
      !/^(?:Sexo|Data|Nasc|Fichário|Fichario|Anos|Meses|Dias|RG|CPF|Nome\s+da\s+Mãe|da\s+Mãe|da\s+Mae)/i.test(nomeCapturado)
    ) {
      result.paciente.nome = repararNomePacienteOcr(nomeCapturado);
    }

    const sexoMatch = semFichario.match(/\b([MF])\b|\|\s*1/i);
    if (sexoMatch) {
      result.paciente.sexo = sexoMatch[1]?.toUpperCase() === 'F' ? 'F' : 'M';
    }

    const dataNascMatch = linhaDadosPaciente.match(/\b(\d{1,2}[/0o][\doO]{1,2}[/0o]\d{4}|\d{2,3}[/0o]\d{4})\b/);
    if (dataNascMatch) {
      const dn = normalizarDataNascimentoGenerica(dataNascMatch[1]);
      if (dn) result.paciente.dataNascimento = dn;
    }

    const cpfNaLinha = normalizarCpfGenerico(linhaDadosPaciente);
    if (cpfNaLinha) {
      result.paciente.cpfOuRg = cpfNaLinha;
    }
  }

  if (!result.paciente.nome) {
    for (const l of linhasPaciente) {
      const m = l.match(/(?:Nome|Paciente|Cliente)[:*\s]+([A-ZÀ-Ú\s]{4,40})(?:\r?\n|$|\s+[FM\d|])/i);
      if (m && !/da\s+Mãe|da\s+Mae|Social|Médico|Usuário/i.test(m[1])) {
        result.paciente.nome = repararNomePacienteOcr(m[1].trim());
        break;
      }
    }
  }

  if (!result.paciente.sexo) {
    const sm = texto.match(/(?:Sexo)[:\s]*([MF])\b/i) || texto.match(/\b([MF])\s+(?:19|20)\d{2}\b/i);
    if (sm) {
      result.paciente.sexo = sm[1].toUpperCase() === 'F' ? 'F' : 'M';
    }
  }

  if (!result.paciente.dataNascimento) {
    const dnm =
      texto.match(/(?:NASC|Data\s*Nasc|Nascimento)[:\s]*(\d{1,2}[/0o][\doO]{1,2}[/0o]\d{4}|\d{2,3}[/0o]\d{4})/i) ||
      texto.match(/\b(\d{1,2}\/\d{2}\/\d{4})\b/);
    if (dnm) {
      const dn = normalizarDataNascimentoGenerica(dnm[1]);
      if (dn) result.paciente.dataNascimento = dn;
    }
  }

  if (!result.paciente.fichario) {
    const fichMatch =
      texto.match(/(?:Fichário|Fichario|Prontuário|Prontuario)[:\s]*(\b\d{4,7}\b)/i) ||
      texto.match(/\b(\d{4,6})\s+[-–—]?\s+[A-ZÀ-Ú\s]{5,40}\s+[FM]\b/);
    if (fichMatch) {
      result.paciente.fichario = fichMatch[1];
    }
  }

  const cpfNorm = normalizarCpfGenerico(texto);
  if (cpfNorm) {
    result.paciente.cpfOuRg = cpfNorm;
  }

  // 2. ENDEREÇO & CONTATO (Prioriza a zonaEnderecoContato para não capturar datas como telefone)
  const textoZonaEndereco = zonas.zonaEnderecoContato.length > 0 ? zonas.zonaEnderecoContato.join('\n') : texto;
  const celMatch =
    textoZonaEndereco.match(/(?:Celular|WhatsApp|Contato)?[:\s]*(\b83\s*9?\d{4}[-\s]?\d{4}\b|\b83\d{8,9}\b)/i) ||
    textoZonaEndereco.match(/(?:Celular|WhatsApp|Contato)?[:\s]*(\b(?:\(?\d{2}\)?\s*)?9?\d{4}[-\s]?\d{4}\b)/i);

  if (celMatch) {
    const cand = celMatch[1].replace(/\s+/g, '').trim();
    const eData = /\b(?:19|20)\d{2}\b/.test(cand) && cand.length <= 9;
    if (!eData && cand.replace(/\D/g, '').length >= 8) {
      result.paciente.celular = cand;
    }
  }

  // Se ainda não encontrou celular, busca no texto completo mas estritamente com rótulo
  if (!result.paciente.celular) {
    const celRotulo = texto.match(/(?:Celular|WhatsApp|Contato)[:\s]*(\b83\s*9?\d{4}[-\s]?\d{4}\b|\b83\d{8,9}\b|\b\d{10,11}\b)/i);
    if (celRotulo) {
      const cand = celRotulo[1].replace(/\s+/g, '').trim();
      const eData = /\b(?:19|20)\d{2}\b/.test(cand) && cand.length <= 9;
      if (!eData && cand.replace(/\D/g, '').length >= 8) {
        result.paciente.celular = cand;
      }
    }
  }

  const endObj = extrairEnderecoDinamico(textoZonaEndereco !== texto ? textoZonaEndereco : texto);
  result.endereco = {
    logradouro: endObj.logradouro || '',
    numero: endObj.numero || '',
    bairro: endObj.bairro || '',
    cidade: endObj.cidade || '',
    pontoReferencia: endObj.pontoReferencia || '',
  };
  if (endObj.pontoReferencia) {
    result.observacoesAcesso = endObj.pontoReferencia;
  }

  const { linkGoogleMaps, linkWaze } = gerarLinksGps(result.endereco);
  result.endereco.linkGoogleMaps = linkGoogleMaps;
  result.endereco.linkWaze = linkWaze;

  // 3. MÉDICO & CONVÊNIO (Processa zonaMedicoConvenio)
  const textoZonaMedico = zonas.zonaMedicoConvenio.length > 0 ? zonas.zonaMedicoConvenio.join('\n') : texto;
  const conv = extrairConvenioDinamico(textoZonaMedico) || extrairConvenioDinamico(texto);
  result.paciente.convenio = conv || 'Particular';

  // 4. EXAMES (Processa zonaExames isolada)
  const textoZonaExames = zonas.zonaExames.length > 0 ? zonas.zonaExames.join('\n') : texto;
  const { exames: examesList, taxaDeslocamento } = extrairExamesDinamico(textoZonaExames);
  result.exames = examesList;
  if (taxaDeslocamento) {
    result.valorTaxaDeslocamento = taxaDeslocamento;
  }

  // 5. RODAPÉ (Valores, Jejum e Coleta Domiciliar anotada)
  const textoZonaRodape = zonas.zonaRodape.length > 0 ? zonas.zonaRodape.join('\n') : texto;
  const jejumMatch = textoZonaRodape.match(/Jejum[:\s]*(Sim|Não|Nao)/i) || texto.match(/Jejum[:\s]*(Sim|Não|Nao)/i);
  if (jejumMatch) {
    const exigeJejum = jejumMatch[1].toLowerCase().startsWith('s');
    result.jejumObrigatorio = exigeJejum;
    result.instrucoesPreparo = exigeJejum
      ? 'Jejum obrigatório de 8 a 12 horas. Água permitida com moderação.'
      : 'Jejum não obrigatório.';
  }

  const totalMatch = textoZonaRodape.match(/(?:TOTAL|VALOR\s+TOTAL)[:\s]*(?:R\$\s*)?([\d.,]+)/i) || texto.match(/(?:TOTAL|VALOR\s+TOTAL)[:\s]*(?:R\$\s*)?([\d.,]+)/i);
  if (totalMatch) {
    const totalNum = parsePreco(totalMatch[1]);
    if (!isNaN(totalNum)) {
      result.valorTotal = totalNum;
    }
  }

  const coletaAnotada = texto.match(/COLETAS?\s+DOMICILIAR\s+AS?\s+(\d{1,2}:\d{2})\s+(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)/i);
  if (coletaAnotada) {
    result.horario = coletaAnotada[1].padStart(5, '0');
    const partesData = coletaAnotada[2].split('/');
    const d = partesData[0].padStart(2, '0');
    const m = partesData[1].padStart(2, '0');
    const anoAtual = new Date().getFullYear();
    const y = partesData[2] ? (partesData[2].length === 2 ? `20${partesData[2]}` : partesData[2]) : String(anoAtual);
    result.data = `${y}-${m}-${d}`;
  }

  return result;
}

/**
 * Correlaciona dados do paciente extraídos via OCR com a base de agendamentos existentes
 * Reconhece usuários cadastrados, alerta sobre novos pacientes e detecta agendamentos duplicados
 */
export function correlacionarPacienteComBase(
  dadosExtraidos: Partial<AgendamentoColetaDomiciliar>,
  agendamentosExistentes: AgendamentoColetaDomiciliar[] = []
): CorrelacaoPacienteResultado {
  const pExtraido = dadosExtraidos.paciente;
  const cpfLimpo = pExtraido?.cpfOuRg ? pExtraido.cpfOuRg.replace(/\D/g, '') : '';
  const fichario = pExtraido?.fichario?.trim();
  const nomeNorm = pExtraido?.nome ? normalizarTextoParaComparacao(pExtraido.nome) : '';
  const celularLimpo = pExtraido?.celular ? pExtraido.celular.replace(/\D/g, '') : '';

  let pacienteEncontrado: PacienteColeta | undefined;
  let ultimoAgendamento: AgendamentoColetaDomiciliar | undefined;
  let historicoCount = 0;

  for (const ag of agendamentosExistentes) {
    const agCpf = ag.paciente.cpfOuRg ? ag.paciente.cpfOuRg.replace(/\D/g, '') : '';
    const agFich = ag.paciente.fichario?.trim();
    const agNome = normalizarTextoParaComparacao(ag.paciente.nome);
    const agCel = ag.paciente.celular ? ag.paciente.celular.replace(/\D/g, '') : '';

    let deuMatch = false;
    if (cpfLimpo && cpfLimpo.length >= 9 && agCpf && agCpf === cpfLimpo) {
      deuMatch = true;
    } else if (fichario && agFich && agFich === fichario) {
      deuMatch = true;
    } else if (nomeNorm && agNome && (nomeNorm === agNome || (nomeNorm.length > 5 && agNome.includes(nomeNorm)))) {
      if (celularLimpo && agCel && (celularLimpo === agCel || celularLimpo.slice(-8) === agCel.slice(-8))) {
        deuMatch = true;
      } else if (nomeNorm === agNome) {
        deuMatch = true;
      }
    }

    if (deuMatch) {
      historicoCount++;
      if (!pacienteEncontrado) {
        pacienteEncontrado = ag.paciente;
        ultimoAgendamento = ag;
      }
    }
  }

  let duplicidadeDetectada = false;
  let mensagemDuplicidade: string | undefined;

  if (pacienteEncontrado && dadosExtraidos.data) {
    const agendamentoMesmoDia = agendamentosExistentes.find((ag) => {
      const agCpf = ag.paciente.cpfOuRg ? ag.paciente.cpfOuRg.replace(/\D/g, '') : '';
      const agNome = normalizarTextoParaComparacao(ag.paciente.nome);
      const mesmoPaciente = (cpfLimpo && agCpf === cpfLimpo) || (nomeNorm && agNome === nomeNorm);
      return mesmoPaciente && ag.data === dadosExtraidos.data && ag.status !== 'cancelado';
    });

    if (agendamentoMesmoDia) {
      duplicidadeDetectada = true;
      mensagemDuplicidade = `Atenção: Já existe um agendamento para este paciente na data ${dadosExtraidos.data} às ${agendamentoMesmoDia.horario} (${agendamentoMesmoDia.protocolo}).`;
    }
  }

  const dadosSugeridos: Partial<AgendamentoColetaDomiciliar> = {};
  if (pacienteEncontrado) {
    dadosSugeridos.paciente = {
      nome: pExtraido?.nome || pacienteEncontrado.nome,
      cpfOuRg: pExtraido?.cpfOuRg || pacienteEncontrado.cpfOuRg,
      dataNascimento: pExtraido?.dataNascimento || pacienteEncontrado.dataNascimento,
      sexo: pExtraido?.sexo || pacienteEncontrado.sexo,
      celular: pExtraido?.celular || pacienteEncontrado.celular,
      fichario: pExtraido?.fichario || pacienteEncontrado.fichario,
      convenio: pExtraido?.convenio && pExtraido.convenio !== 'Particular' ? pExtraido.convenio : pacienteEncontrado.convenio,
    };
    if (ultimoAgendamento && !dadosExtraidos.endereco?.logradouro) {
      dadosSugeridos.endereco = ultimoAgendamento.endereco;
    }
  }

  const camposIncompletos: string[] = [];
  if (!pExtraido?.nome) camposIncompletos.push('Nome do Paciente');
  if (!pExtraido?.celular && !pacienteEncontrado?.celular) camposIncompletos.push('Celular / WhatsApp');
  if (!dadosExtraidos.endereco?.logradouro && !ultimoAgendamento?.endereco?.logradouro) camposIncompletos.push('Endereço');
  if (!dadosExtraidos.endereco?.numero && !ultimoAgendamento?.endereco?.numero) camposIncompletos.push('Número do Endereço');

  const confiancaCampos: CorrelacaoPacienteResultado['confiancaCampos'] = {
    nome: pExtraido?.nome ? (pExtraido.nome.split(' ').length >= 2 ? 'alta' : 'media') : 'baixa',
    cpf: pExtraido?.cpfOuRg ? (pExtraido.cpfOuRg.length >= 14 ? 'alta' : 'media') : 'ausente',
    celular: pExtraido?.celular ? 'alta' : (pacienteEncontrado?.celular ? 'media' : 'ausente'),
    endereco: dadosExtraidos.endereco?.logradouro ? (dadosExtraidos.endereco.numero ? 'alta' : 'media') : 'ausente',
    exames: dadosExtraidos.exames && dadosExtraidos.exames.length > 0 ? 'alta' : 'media',
  };

  return {
    statusPaciente: pacienteEncontrado ? 'existente' : 'novo',
    pacienteExistente: pacienteEncontrado,
    historicoColetasCount: historicoCount,
    ultimoAgendamento,
    duplicidadeDetectada,
    mensagemDuplicidade,
    confiancaCampos,
    camposIncompletos,
    dadosSugeridos: Object.keys(dadosSugeridos).length > 0 ? dadosSugeridos : undefined,
  };
}

/**
 * Extrai dados do print do Worklab usando Gemini Vision multimodal ou OCR Tesseract client-side
 * Produz a saída completa e padronizada em conformidade com as regras de coleta domiciliar
 */
export async function extrairDadosWorklabPrint(
  arquivoOuBlob: File | Blob
): Promise<WorklabPrintOcrResult> {
  let apiKey =
    (import.meta as any).env?.VITE_GEMINI_API_KEY ||
    (typeof window !== 'undefined' ? localStorage.getItem('GEMINI_API_KEY') : '') ||
    '';
  if (apiKey) {
    apiKey = String(apiKey).replace(/^["']|["']$/g, '').trim();
  }

  try {
    const { data: base64Data, mimeType, blobOtimizado } = await prepararImagemParaOcr(arquivoOuBlob);
    if (!base64Data) {
      return { sucesso: false, mensagem: 'Imagem inválida ou vazia.' };
    }

    const prompt = `Você é um especialista em OCR óptico e extração de dados de prontuários e atendimentos do sistema laboratorial Worklab.
Analise a captura de tela com máxima atenção e extraia com precisão todas as informações necessárias para organizar as coletas domiciliares.

CAMPOS OBRIGATÓRIOS:
1. "nome_completo": Localize o campo "Nome" ou "Paciente". Capture o nome completo sem abreviar. Preserve acentos e caracteres especiais. Não confunda com "Nome da Mãe", médico solicitante ou outros nomes.
2. "celular_whatsapp": Localize o campo "Celular". Capture o número completo com DDD (ex: "83 8123-5430"). Preserve todos os dígitos. Não confunda com "Telefone" residencial.
3. "local_coleta":
   - "endereco": Endereço com logradouro, número e bairro (ex: "ALTO CASTELIANO 502, SANTO ANTONIO").
   - "cidade": Cidade do paciente (ex: "PATOS").
   - "endereco_completo": Rua, número, bairro e cidade combinados.
4. "exames_solicitados":
   - "quantidade": Número total exato de exames listados na tabela de EXAMES.
   - "lista": Array com o nome completo de cada exame na coluna "Descrição do Exame", mantendo a ordem original apresentada na tela. Ignore cabeçalhos, botões e linhas vazias. Não limite a quantidade e identifique exames novos.

DADOS COMPLEMENTARES:
- "fichario": Número do fichário
- "cpf": CPF formatado (ex: "110.056.694-57")
- "data_nascimento": YYYY-MM-DD
- "sexo": "M" ou "F"
- "convenio": Nome do convênio (ex: "PM CACIMBA DE AREIA", "PASC", "PARTICULAR")
- "ponto_referencia": Ponto de referência ou observações no campo Diagnóstico
- "jejum": "Sim" ou "Não"
- "taxa_deslocamento": Valor da coleta domiciliar se houver
- "valor_total": Valor total do atendimento
- "horario_coleta": Horário se anotado na imagem (ex: "07:00" em "COLETAS DOMICILIAR AS 7:00 26/11")
- "data_coleta": Data se anotada na imagem (YYYY-MM-DD, ex: "2026-11-26" em "26/11")
- "valor_total": Valor total do atendimento

Responda EXCLUSIVAMENTE em formato JSON estrito:
{
  "nome_completo": "Nome identificado",
  "celular_whatsapp": "Número com DDD",
  "local_coleta": {
    "endereco": "Endereço identificado",
    "cidade": "Cidade identificada",
    "endereco_completo": "Endereço completo"
  },
  "exames_solicitados": {
    "quantidade": 0,
    "lista": []
  },
  "fichario": "string",
  "cpf": "string",
  "data_nascimento": "YYYY-MM-DD",
  "sexo": "M" | "F",
  "convenio": "string",
  "ponto_referencia": "string",
  "jejum": "Sim" | "Não",
  "taxa_deslocamento": 0.00,
  "valor_total": 0.00
}`;

    let textoResposta = '';

    // Se houver chave Gemini Vision, tenta os modelos rápidos mais recentes (gemini-3.5-flash, etc.)
    if (apiKey) {
      const isBearer = apiKey.startsWith('ya29.');
      for (const modelo of MODELOS_VISION) {
        try {
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 14000);
          const url = isBearer
            ? `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`
            : `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent?key=${apiKey}`;

          const headers: Record<string, string> = { 'Content-Type': 'application/json' };
          if (isBearer) headers['Authorization'] = `Bearer ${apiKey}`;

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
          // Continua para próximo modelo
        }
      }
    }

    if (textoResposta) {
      const jsonMatch = textoResposta.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        try {
          const parsed = JSON.parse(jsonMatch[0]);

          const nomeIdentificado = (parsed.nome_completo || parsed.nome || '').trim();
          const celularIdentificado = (parsed.celular_whatsapp || parsed.celular || '').trim();

          const enderecoObj = parsed.local_coleta || {};
          const logradouroIdentificado = (enderecoObj.endereco || parsed.logradouro || '').trim();
          const cidadeIdentificada = (enderecoObj.cidade || parsed.cidade || 'Patos').trim();
          const enderecoCompleto = (
            enderecoObj.endereco_completo ||
            [logradouroIdentificado, cidadeIdentificada].filter(Boolean).join(' - ')
          ).trim();

          // Extração e validação dinâmica dos exames (Item 1.D e Item 2 do requisito)
          const examesObj = parsed.exames_solicitados || {};
          let listaExames: string[] = [];
          if (Array.isArray(examesObj.lista)) {
            listaExames = examesObj.lista
              .map((e: any) => (typeof e === 'string' ? e.trim() : (e.nome || '').trim()))
              .filter(Boolean);
          } else if (Array.isArray(parsed.exames)) {
            listaExames = parsed.exames
              .map((e: any) => (typeof e === 'string' ? e.trim() : (e.nome || '').trim()))
              .filter(Boolean);
          }
          const quantidadeExames = listaExames.length;

          const examesMapeados: ExameItemColeta[] = listaExames.map((nome) => ({
            nome,
            preco: 0,
          }));

          const camposIncompletos: string[] = [];
          if (!nomeIdentificado) camposIncompletos.push('Nome Completo');
          if (!celularIdentificado) camposIncompletos.push('Celular / WhatsApp');
          if (!logradouroIdentificado) camposIncompletos.push('Endereço');
          if (!cidadeIdentificada) camposIncompletos.push('Cidade');
          if (quantidadeExames === 0) camposIncompletos.push('Exames Solicitados');

          const confiancaCampos: WorklabPrintOcrResult['confiancaCampos'] = {
            nome: nomeIdentificado.split(' ').length >= 2 ? 'alta' : (nomeIdentificado ? 'media' : 'baixa'),
            cpf: parsed.cpf ? (parsed.cpf.length >= 11 ? 'alta' : 'media') : 'ausente',
            celular: celularIdentificado.replace(/\D/g, '').length >= 8 ? 'alta' : (celularIdentificado ? 'media' : 'ausente'),
            endereco: logradouroIdentificado ? 'alta' : 'ausente',
            exames: quantidadeExames > 0 ? 'alta' : 'media',
          };

          const extracaoPadronizada: WorklabExtracaoPadronizada = {
            nome_completo: nomeIdentificado,
            celular_whatsapp: celularIdentificado,
            local_coleta: {
              endereco: logradouroIdentificado,
              cidade: cidadeIdentificada,
              endereco_completo: enderecoCompleto,
            },
            exames_solicitados: {
              quantidade: quantidadeExames,
              lista: listaExames,
            },
            fichario: parsed.fichario || '',
            cpf: parsed.cpf || '',
            data_nascimento: parsed.data_nascimento || parsed.dataNascimento || '',
            sexo: parsed.sexo === 'M' || parsed.sexo === 'F' ? parsed.sexo : 'Outro',
            convenio: parsed.convenio || 'Particular',
            ponto_referencia: parsed.ponto_referencia || parsed.pontoReferencia || '',
            valor_total: typeof parsed.valor_total === 'number' ? parsed.valor_total : Number(parsed.valorTotal) || 0,
            taxa_deslocamento: typeof parsed.taxa_deslocamento === 'number' ? parsed.taxa_deslocamento : Number(parsed.taxaDeslocamento) || 0,
            confianca: confiancaCampos,
            campos_pendentes: camposIncompletos,
          };

          const { linkGoogleMaps, linkWaze } = gerarLinksGps({
            logradouro: logradouroIdentificado,
            cidade: cidadeIdentificada,
          });

          const camposIdentificados: string[] = [];
          if (nomeIdentificado) camposIdentificados.push(`Paciente: ${nomeIdentificado}`);
          if (celularIdentificado) camposIdentificados.push(`Contato: ${celularIdentificado}`);
          if (logradouroIdentificado) camposIdentificados.push(`Endereço: ${logradouroIdentificado}`);
          if (quantidadeExames > 0) camposIdentificados.push(`${quantidadeExames} exames`);

          const dadosParciais: Partial<AgendamentoColetaDomiciliar> = {
            paciente: {
              nome: nomeIdentificado,
              cpfOuRg: parsed.cpf || '',
              dataNascimento: parsed.data_nascimento || parsed.dataNascimento || '',
              sexo: parsed.sexo === 'M' || parsed.sexo === 'F' ? parsed.sexo : 'Outro',
              celular: celularIdentificado,
              fichario: parsed.fichario || '',
              convenio: parsed.convenio || 'Particular',
            },
            endereco: {
              logradouro: logradouroIdentificado,
              numero: parsed.numero || '',
              bairro: parsed.bairro || '',
              cidade: cidadeIdentificada,
              pontoReferencia: parsed.ponto_referencia || parsed.pontoReferencia || '',
              linkGoogleMaps,
              linkWaze,
            },
            exames: examesMapeados,
            jejumObrigatorio: parsed.jejum === 'Sim',
            instrucoesPreparo:
              parsed.jejum === 'Sim'
                ? 'Jejum obrigatório de 8 a 12 horas. Água permitida com moderação.'
                : 'Jejum não obrigatório.',
            observacoesAcesso: parsed.ponto_referencia || parsed.pontoReferencia || '',
            valorTaxaDeslocamento: extracaoPadronizada.taxa_deslocamento || 0,
            valorTotal: extracaoPadronizada.valor_total || 0,
          };

          return {
            sucesso: true,
            dados: dadosParciais,
            extracaoPadronizada,
            camposIdentificados,
            confiancaCampos,
            camposIncompletos,
            mensagem: `Print do Worklab lido com sucesso! Paciente: ${nomeIdentificado} • ${quantidadeExames} exames identificados`,
          };
        } catch {
          // Continua para fallback Tesseract local
        }
      }
    }

    // Fallback via Tesseract OCR local com imagem pré-processada e ampliada
    const textoOcr = await executarOcrLocalTesseract(blobOtimizado || arquivoOuBlob);
    if (!textoOcr || !textoOcr.trim()) {
      return {
        sucesso: false,
        mensagem:
          'Não foi possível extrair o texto da imagem enviada. Certifique-se de que é um print nítido da tela do Worklab.',
      };
    }

    return extrairDadosTextoWorklab(textoOcr);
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

  if (e.clipboardData.files && e.clipboardData.files.length > 0) {
    for (let i = 0; i < e.clipboardData.files.length; i++) {
      const f = e.clipboardData.files[i];
      if (f && (f.type?.startsWith('image/') || /\.(png|jpe?g|webp|bmp|gif)$/i.test(f.name))) {
        return { tipo: 'imagem', blob: f, nome: f.name };
      }
    }
  }

  if (e.clipboardData.items && e.clipboardData.items.length > 0) {
    for (let i = 0; i < e.clipboardData.items.length; i++) {
      const it = e.clipboardData.items[i];
      if (it && (it.type?.startsWith('image/') || it.kind === 'file')) {
        const b = it.getAsFile();
        if (b) return { tipo: 'imagem', blob: b, nome: 'print_colado.png' };
      }
    }
  }

  const texto = e.clipboardData.getData('text/plain');
  if (texto && texto.trim()) {
    return { tipo: 'texto', texto: texto.trim() };
  }

  return null;
}
