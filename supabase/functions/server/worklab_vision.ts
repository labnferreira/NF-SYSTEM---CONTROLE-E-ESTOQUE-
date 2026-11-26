// supabase/functions/server/worklab_vision.ts
import { geminiGenerateContent } from './gemini_client.ts';

export interface WorklabExtracaoGemini {
  nome_completo: string;
  cpf: string;
  data_nascimento: string;
  sexo: 'M' | 'F' | 'Outro' | string | null;
  fichario: string;
  celular: string;
  convenio: string;
  rua: string;
  numero: string;
  complemento: string;
  bairro: string;
  cidade: string;
  ponto_referencia: string;
  exames: string[];
  jejum_obrigatorio: boolean;
  valor_total: number | null;
}

export const SYSTEM_PROMPT_WORKLAB = `Você é um extrator de dados especializado em prints da tela de atendimento do sistema laboratorial Worklab. Analise a imagem e retorne APENAS um JSON válido com a estrutura abaixo, respeitando rigorosamente a posição visual dos campos:

{
  "nome_completo": "string (apenas o texto DENTRO da caixa do campo 'Nome *'. IGNORE checkboxes abaixo como 'Nome Social', 'Atualizar Idade' ou 'Responsável')",
  "cpf": "string (formato 000.000.000-00, extraído do campo 'CPF')",
  "data_nascimento": "string (formato YYYY-MM-DD, extraído do campo 'Data Nasc')",
  "sexo": "string ('M', 'F' ou 'Outro', extraído do campo 'Sexo')",
  "fichario": "string (apenas números, extraído do campo 'Fichário')",
  "celular": "string (extraído do campo 'Celular' ou 'Telefone'. Mantenha o DDD. NÃO misture com endereço)",
  "convenio": "string (apenas o texto dentro do campo 'Convênio *'. IGNORE o campo 'Médico/Solicitante' à esquerda e o campo 'Código')",
  "rua": "string (apenas o texto dentro do campo 'Endereço'. Se estiver vazio na imagem, retorne '')",
  "numero": "string (apenas se houver número explícito no campo 'Endereço'. NUNCA use o DDD do telefone como número)",
  "complemento": "string (se houver apartamento, bloco ou casa no endereço; caso contrário '')",
  "bairro": "string (se existir campo 'Bairro' preenchido na imagem, extraia; caso contrário retorne '')",
  "cidade": "string (extraído do campo 'Cidade'. Se estiver preenchido na imagem, use ele; não sobrescreva com cidade padrão)",
  "ponto_referencia": "string (se houver referência de localização explícita; caso contrário '')",
  "exames": [
    "string (liste APENAS o texto da coluna 'Descrição do Exame'. IGNORE o cabeçalho da tabela, IGNORE o número do item, IGNORE a sigla da coluna 'Exame', IGNORE ícones coloridos ou botões de 'X' vermelho)"
  ],
  "jejum_obrigatorio": "boolean (true se o campo 'Jejum' estiver como 'Sim', false se estiver como 'Não')",
  "valor_total": "number ou null (se o print exibir o valor total cobrado/faturado, extraia como número decimal; se não constar, retorne null)"
}

Se algum campo estiver em branco na imagem, retorne "" (string vazia). Nunca invente dados ou misture campos vizinhos.`;

export const GEMINI_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    nome_completo: { type: 'STRING' },
    cpf: { type: 'STRING' },
    data_nascimento: { type: 'STRING' },
    sexo: {
      type: 'STRING',
      description: "Sexo do paciente: 'M', 'F' ou 'Outro'. Se não informado na imagem, retorne string vazia ''.",
    },
    fichario: { type: 'STRING' },
    celular: { type: 'STRING' },
    convenio: { type: 'STRING' },
    rua: { type: 'STRING' },
    numero: { type: 'STRING' },
    complemento: { type: 'STRING' },
    bairro: { type: 'STRING' },
    cidade: { type: 'STRING' },
    ponto_referencia: { type: 'STRING' },
    exames: {
      type: 'ARRAY',
      items: { type: 'STRING' },
    },
    jejum_obrigatorio: { type: 'BOOLEAN' },
    valor_total: { type: 'NUMBER' },
  },
  required: [
    'nome_completo',
    'cpf',
    'data_nascimento',
    'sexo',
    'fichario',
    'celular',
    'convenio',
    'rua',
    'numero',
    'complemento',
    'bairro',
    'cidade',
    'ponto_referencia',
    'exames',
    'jejum_obrigatorio',
  ],
};

export async function processarPrintComGemini(
  imageBase64: string,
  mimeType: string = 'image/jpeg'
): Promise<WorklabExtracaoGemini> {
  const cleanBase64 = imageBase64.replace(/^data:[^;]+;base64,/, '').trim();
  if (!cleanBase64) {
    throw new Error('Imagem em formato base64 inválida ou vazia.');
  }

  const { parsedJson, text } = await geminiGenerateContent(
    'Analise cuidadosamente este print da tela de atendimento do sistema Worklab e extraia todos os dados respeitando o schema JSON.',
    {
      model: 'gemini-3-flash-preview',
      systemInstruction: SYSTEM_PROMPT_WORKLAB,
      temperature: 0,
      timeoutMs: 45000,
      responseMimeType: 'application/json',
      responseSchema: GEMINI_RESPONSE_SCHEMA,
      media: {
        mimeType: mimeType || 'image/jpeg',
        dataBase64: cleanBase64,
      },
    }
  );

  const raw: any = parsedJson || JSON.parse(text || '{}');
  return {
    nome_completo: String(raw.nome_completo || '').trim(),
    cpf: String(raw.cpf || '').trim(),
    data_nascimento: String(raw.data_nascimento || '').trim(),
    sexo: raw.sexo === 'M' || raw.sexo === 'F' || raw.sexo === 'Outro' ? raw.sexo : '',
    fichario: String(raw.fichario || '').trim(),
    celular: String(raw.celular || '').trim(),
    convenio: String(raw.convenio || '').trim(),
    rua: String(raw.rua || '').trim(),
    numero: String(raw.numero || '').trim(),
    complemento: String(raw.complemento || '').trim(),
    bairro: String(raw.bairro || '').trim(),
    cidade: String(raw.cidade || '').trim(),
    ponto_referencia: String(raw.ponto_referencia || '').trim(),
    exames: Array.isArray(raw.exames)
      ? raw.exames.map((e: any) => String(e || '').trim()).filter(Boolean)
      : [],
    jejum_obrigatorio: Boolean(raw.jejum_obrigatorio),
    valor_total: typeof raw.valor_total === 'number' && !isNaN(raw.valor_total) ? raw.valor_total : null,
  };
}
