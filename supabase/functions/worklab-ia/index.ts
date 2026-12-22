// supabase/functions/worklab-ia/index.ts
// Supabase Edge Function autônoma para extração de prints do Worklab com Gemini 2.5 Flash Vision

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-session-token, x-user-email, x-user-role, x-matriz-slug, x-unidade-slug",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const SYSTEM_PROMPT_WORKLAB = `Você é um extrator de dados especializado em prints da tela de atendimento do sistema laboratorial Worklab. Analise a imagem e retorne APENAS um JSON válido com a estrutura abaixo, respeitando rigorosamente a posição visual dos campos:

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

const GEMINI_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    nome_completo: { type: "STRING" },
    cpf: { type: "STRING" },
    data_nascimento: { type: "STRING" },
    sexo: {
      type: "STRING",
      description: "Sexo do paciente: 'M', 'F' ou 'Outro'. Se não informado na imagem, retorne string vazia ''.",
    },
    fichario: { type: "STRING" },
    celular: { type: "STRING" },
    convenio: { type: "STRING" },
    rua: { type: "STRING" },
    numero: { type: "STRING" },
    complemento: { type: "STRING" },
    bairro: { type: "STRING" },
    cidade: { type: "STRING" },
    ponto_referencia: { type: "STRING" },
    exames: {
      type: "ARRAY",
      items: { type: "STRING" },
    },
    jejum_obrigatorio: { type: "BOOLEAN" },
    valor_total: { type: "NUMBER" },
  },
  required: [
    "nome_completo",
    "cpf",
    "data_nascimento",
    "sexo",
    "fichario",
    "celular",
    "convenio",
    "rua",
    "numero",
    "complemento",
    "bairro",
    "cidade",
    "ponto_referencia",
    "exames",
    "jejum_obrigatorio",
  ],
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const apiKey = Deno.env.get("GEMINI_API_KEY");
    if (!apiKey) {
      return new Response(
        JSON.stringify({
          error: "Chave GEMINI_API_KEY não configurada no Supabase. Configure via: supabase secrets set GEMINI_API_KEY=\"sua_chave\"",
        }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const body = await req.json();
    const rawBase64 = String(body?.imageBase64 || body?.image || "").trim();
    const mimeType = String(body?.mimeType || "image/jpeg").trim();

    const cleanBase64 = rawBase64.replace(/^data:[^;]+;base64,/, "").trim();
    if (!cleanBase64) {
      return new Response(
        JSON.stringify({ error: "Imagem não informada ou base64 inválido." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const modelosCandidatos = [
      "gemini-2.5-flash",
      "gemini-3.5-flash-lite",
      "gemini-3-flash-preview",
      "gemini-2.5-flash-lite",
    ];
    let geminiRes: Response | null = null;
    let lastErrText = "";

    const geminiPayload = {
      systemInstruction: {
        parts: [{ text: SYSTEM_PROMPT_WORKLAB }],
      },
      contents: [
        {
          role: "user",
          parts: [
            {
              inlineData: {
                mimeType,
                data: cleanBase64,
              },
            },
            {
              text: "Analise a imagem da tela de atendimento do Worklab e extraia os dados estritamente conforme o schema.",
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0,
        responseMimeType: "application/json",
        responseSchema: GEMINI_RESPONSE_SCHEMA,
      },
    };

    for (const model of modelosCandidatos) {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
      geminiRes = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(geminiPayload),
      });

      if (geminiRes.ok) {
        break;
      }

      lastErrText = await geminiRes.text();
      if (geminiRes.status === 404 || geminiRes.status === 429 || geminiRes.status === 503) {
        console.warn(`[worklab-ia] Modelo ${model} retornou ${geminiRes.status}. Tentando próximo modelo...`);
        continue;
      }
      break;
    }

    if (!geminiRes || !geminiRes.ok) {
      return new Response(
        JSON.stringify({ error: `Erro na API do Gemini (${geminiRes?.status || 502}): ${lastErrText}` }),
        { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const geminiData = await geminiRes.json();
    const textContent = geminiData?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!textContent) {
      return new Response(
        JSON.stringify({ error: "Nenhum dado retornado pela IA para a imagem enviada." }),
        { status: 422, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const parsed = JSON.parse(textContent);
    return new Response(
      JSON.stringify({
        sucesso: true,
        dados: {
          nome_completo: String(parsed.nome_completo || "").trim(),
          cpf: String(parsed.cpf || "").trim(),
          data_nascimento: String(parsed.data_nascimento || "").trim(),
          sexo: parsed.sexo === "M" || parsed.sexo === "F" || parsed.sexo === "Outro" ? parsed.sexo : "",
          fichario: String(parsed.fichario || "").trim(),
          celular: String(parsed.celular || "").trim(),
          convenio: String(parsed.convenio || "").trim(),
          rua: String(parsed.rua || "").trim(),
          numero: String(parsed.numero || "").trim(),
          complemento: String(parsed.complemento || "").trim(),
          bairro: String(parsed.bairro || "").trim(),
          cidade: String(parsed.cidade || "").trim(),
          ponto_referencia: String(parsed.ponto_referencia || "").trim(),
          exames: Array.isArray(parsed.exames) ? parsed.exames.map((e: any) => String(e || "").trim()).filter(Boolean) : [],
          jejum_obrigatorio: Boolean(parsed.jejum_obrigatorio),
          valor_total: typeof parsed.valor_total === "number" && !isNaN(parsed.valor_total) ? parsed.valor_total : null,
        },
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({ error: err.message || "Erro interno ao processar imagem." }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
