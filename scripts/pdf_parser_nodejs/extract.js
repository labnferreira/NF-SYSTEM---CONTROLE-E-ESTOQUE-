/*
  Extrator Node.js de tabelas de COTAÇÃO / NOTAS FISCAIS de fornecedores
  (PDF no formato CDH / "Código | Nome do Produto | Referência | Fabricante | Qtd UN Vl.Unit Vl.Tot")

  Funcionamento:
  1. Lê o PDF com pdf-parse (texto plano) e separa por linhas.
  2. Regex "de trás pra frente" captura os 4 últimos campos (numéricos/UN)
     e isola o início da linha para Nome do Produto + Fabricante (tamanhos variáveis).
  3. Valida campos (Qtd, UN, Vl.Unit, Vl.Tot) -> tudo como STRING.
     Vl.Unit e Vl.Tot aceitam BR ("1.250,00") e US ("1250.00") indistintamente.
  4. Loga detalhadamente cada produto extraído (simulando a "tabela da interface").
  5. Gera um DOCX com a tabela (cabeçalho em negrito, bordas simples) pronto para conferência.

  Como usar:
    cd scripts/pdf_parser_nodejs
    npm install
    node extract.js ../../caminho/para/o/arquivo.pdf
    # => gera ./saida.json e ./saida.docx
*/

const fs = require('fs');
const path = require('path');
const pdfParse = require('pdf-parse');
const {
  Document,
  Packer,
  Paragraph,
  Table,
  TableRow,
  TableCell,
  TextRun,
  WidthType,
  TableBorders,
  AlignmentType,
} = require('docx');

// ---------- utilitários ----------
const normalizarEspacos = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

// ---------- pipeline de PRÉ-PROCESSAMENTO: texto do PDF → "linhas lógicas" ----------
/*
  O pdf-parse desse tipo de PDF (pré-venda CDH, Lab Bio, etc.) devolve um
  "blobão" com pouquíssimas quebras de linha porque o leitor confunde o
  espaçamento da tabela com soft-wraps. Nesse pré-processamento nós:

  1. Detectamos o HEADER DA TABELA (uma linha contendo "Nome do Produto" +
     "Qtd" + "Vl. Unit" + "Vl. Total" — ou variantes típicas:
     Código / Referência / Fabricante / (%) Desc. / UN etc.).
  2. A partir daí, consideramos que as colunas "Qtd UN Vl.Unit (%)Desc. Vl.Total"
     são SEMPRE os 5 últimos tokens + "%" + o Vl.Total em cada "linha lógica".
  3. Para recuperar as linhas lógicas corretamente, usamos uma RE de blocos:
     procuramos no texto TODO por ocorrências onde apareça o padrão:
       QTD  UN  Vl.Unit  "OPCIONAL(%)Desc."  Vl.Total
     e delimitamos onde CADA PRODUTO COMEÇA e TERMINA.
  4. Cada produto vira 1 "linha lógica" (com Nome do Produto, Fabricante, etc.
     colapsados em espaços normais), e só aí rodamos a captura dos campos finais.
*/
const normalizarTextoPdf = (textoOriginal) => {
  let t = String(textoOriginal || '');
  t = t.replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
  return t;
};

// Unidade de medida da tabela CDH/Lab Bio: sempre uma palavra 2-6 letras isolada,
// SEM vírgula/pontos ANTES ou DEPOIS. Evita pegar "CRAL5", "CRAL" etc.
const RX_UNIDADE = /\b(?:UN|PCT|CX|RL|FR|KG|G|MG|L|ML|KT|PC|PT|CX[\/\s]\d+|KIT|FA|FD|JD|DUZIA|PAR)\b/gi;

const RX_VALOR =
  /\d{1,3}(?:\.\d{3})*(?:,\d{1,6})?|\d+(?:\.\d{1,6})?|\d+(?:,\d{1,6})?/;

// RX_FIM_PRODUTO — versão rigorosa: (valor unit) + (% desc opcional) + (valor total),
// mas com a UNIDADE necessariamente precedida de um espaço e um número (Qtd)
// e SEM letras grudadas (evita "CRAL50 UN").
const RX_FIM_PRODUTO = new RegExp(
  [
    '(?<qtd>\\d{1,3}(?:\\.\\d{3})*(?:,\\d{1,6})?|\\d+(?:\\.\\d{1,6})?|\\d+(?:,\\d{1,6})?)\\s+',
    '(?<un>UN|PCT|CX|RL|FR|KG|MG|ML|KT|PT|KIT|FA|FD|JD)\\s+',
    '(?<vlUnit>\\d{1,3}(?:\\.\\d{3})*(?:,\\d{1,6})?|\\d+(?:\\.\\d{1,6})?|\\d+(?:,\\d{1,6})?)\\s+',
    '(?:(?:\\d+(?:[.,]\\d+)?)?\\s*%\\s*)?',
    '(?<vlTot>\\d{1,3}(?:\\.\\d{3})*(?:,\\d{1,6})?|\\d+(?:\\.\\d{1,6})?|\\d+(?:,\\d{1,6})?)',
  ].join(''),
  'gi'
);

const detectarInicioHeaderTabela = (textoNormalizado) => {
  // Variantes do header que aparecem colados (sem espaço) no pdf-parse:
  //  "CódigoNome do ProdutoReferênciaFabricanteQtdUNVl. Unit(%) Desc.Vl. Total"
  //  "CódigoNome do ProdutoReferênciaFabricanteQtdeUNVl. Unit% DescVl. Total"
  //  "Codigo Nome Produto Fabricante Qtd UN Vl Unit Vl Total" (com espaços)
  const rxHeader =
    /C[oó]digo(?:Nome\s*do\s*Produto)?(?:Refer[êe]ncia)?(?:Fabricante)?Q?td(?:e)?(?:UN)?Vl/i;
  const m = textoNormalizado.search(rxHeader);
  if (m >= 0) {
    // Final do header: fim do primeiro "Vl. Total" / "Vl.Total" / "Vl Total"
    const tail = textoNormalizado.slice(m);
    const reFinal = /Vl\.?\s*Tot(?:al)?[\s)]*/i;
    const matchFinal = reFinal.exec(tail);
    if (matchFinal) {
      const corte = m + matchFinal.index + matchFinal[0].length;
      return corte;
    }
    return m;
  }
  return 0;
};

const extrairBlocosProdutoDeTexto = (textoNormalizado) => {
  const inicio = detectarInicioHeaderTabela(textoNormalizado);
  let corpo = textoNormalizado.slice(inicio);

  // PRÉ-FILTRO CRÍTICO (vários passos):
  //
  // Caso Z (ANTES de tudo): quando o PDF está SEM % de desconto (0,00%), o
  // pdf-parse coloca o Vl.Unit GRUDADO no (%)Desc 0,00 sem espaço:
  //   "1,46000,00"  =  Vl.Unit=1,4600  +  (%)Desc=0,00   (GRUDADOS)
  //   "5,04000,00"  =  Vl.Unit=5,0400  +  (%)Desc=0,00   (GRUDADOS)
  // A regex abaixo insere o espaço perdido. Regex só bate quando tem 4-5
  // decimais depois de vírgula (unidade de 4 casas) GRUDADO em "X,YY" (0,00).
  corpo = corpo.replace(
    /(\d+(?:[.,]\d{3})?)([.,])(\d{4})(\d[.,]\d{2})/g,
    (m, inteiro, sep1, dec4, resto) => `${inteiro}${sep1}${dec4} ${resto}`
  );

  // Caso A: "CRAL50 UN 1,46" (fabricante+qtd grudados) -> "CRAL 50 UN 1,46"
  corpo = corpo.replace(
    /([A-Za-zÀ-ÖØ-öø-ÿ])(\d{1,6})\s+(UN|PCT|CX|RL|FR|KG|MG|ML|KT|PT|KIT|FA|FD|JD)\b/gi,
    (m, letra, numero, unidade) => `${letra} ${numero} ${unidade}`
  );
  // Caso B: "SILAB1UN 105,71..." ou "NEWPROV24 FR 6,51..." (fabricante+qtd+UN todos grudados)
  corpo = corpo.replace(
    /([A-Za-zÀ-ÖØ-öø-ÿ])\s*(\d{1,6})\s*(UN|PCT|CX|RL|FR|KG|MG|ML|KT|PT|KIT|FA|FD|JD)\b/gi,
    (m, letra, numero, unidade) => `${letra} ${numero} ${unidade}`
  );
  // Caso C: "... 1 UN 105,7100 0,00 %105,71 ..." (UN/FR/KT etc. grudado ENTRE os valores qtd/vlUnit)
  corpo = corpo.replace(
    /(\d)\s*(UN|PCT|CX|RL|FR|KG|MG|ML|KT|PT|KIT|FA|FD|JD)\s*(\d)/gi,
    (m, numeroAntes, unidade, numeroDepois) => `${numeroAntes} ${unidade} ${numeroDepois}`
  );
  // Caso D: "CRAL1CX 40,1200 ..." — o 1 é Qtd, mas CX foi colado depois.
  corpo = corpo.replace(
    /([A-Za-zÀ-ÖØ-öø-ÿ])\s*(\d{1,6})\s*(UN|PCT|CX|RL|FR|KG|MG|ML|KT|PT|KIT|FA|FD|JD)[\s,;]/gi,
    (m, letra, numero, unidade) => `${letra} ${numero} ${unidade} `
  );

  const blocos = [];
  let match;
  let lastEnd = 0;
  RX_FIM_PRODUTO.lastIndex = 0;
  while ((match = RX_FIM_PRODUTO.exec(corpo)) !== null) {
    const antes = corpo.slice(lastEnd, match.index).trim();
    const { qtd, un, vlUnit, vlTot } = match.groups;
    blocos.push({
      trechoEsquerdo: antes,
      qtd, un, vlUnit, vlTot,
    });
    lastEnd = match.index + match[0].length;
    if (lastEnd >= corpo.length) break;
  }
  return blocos;
};

// ---------- REGEX FINAL (mantido por compatibilidade, mas não usado no pipeline novo) ----------
/*
  Captura no FINAL da linha (da direita para a esquerda):
    $1 -> vlTot  (ex: 7.483,77 | 1250.00 | 5,00 | 0,00)
    $2 -> vlUnit (ex: 2.494,59 | 1250.00 | 5.00)
    $3 -> un     (letras de 2-6 dígitos, sigla de unidade: UN PCT CX KIT FR KG ML etc.)
    $4 -> qtd    (inteiro ou decimal com . ou , : ex 1 | 2,00 | 10.000)
  OBS: os quantitativos às vezes aparecem "2" antes de "UN" ou "2,00" antes de "UN".
  Usamos \b para delimitar (evita pegar partes do fabricante).
*/
// REGEX "de trás para frente": captura os 4 últimos campos (Qtd UN Vl.Unit Vl.Tot).
// Construída em new RegExp para ficar legível sem a flag /x inexistente no JS.
const RX_FINAL_REAL = new RegExp(
  [
    '\\s+',
    '(?<vlTot>\\d{1,3}(?:\\.\\d{3})*(?:,\\d{1,6})?|\\d+(?:\\.\\d{1,6})?|\\d+(?:,\\d{1,6})?)',
    '\\s+',
    '(?<vlUnit>\\d{1,3}(?:\\.\\d{3})*(?:,\\d{1,6})?|\\d+(?:\\.\\d{1,6})?|\\d+(?:,\\d{1,6})?)',
    '\\s+',
    '(?<un>[A-Za-z]{2,6})',
    '\\s+',
    '(?<qtd>\\d{1,3}(?:\\.\\d{3})*(?:,\\d{1,6})?|\\d+(?:\\.\\d{1,6})?|\\d+(?:,\\d{1,6})?)',
    '\\s*$',
  ].join('')
);

// ---------- heurísticas ----------

// Linhas que NÃO são produtos (para descartar antes do regex caro)
const CABECALHOS_E_RUINOS = new Set([
  'codigo',
  'código',
  'nome do produto',
  'referência',
  'referencia',
  'fabricante',
  'qtd',
  'un',
  'vl.unit',
  'vl.unit.',
  'vl. unit',
  'vl. unit.',
  'vl tot',
  'vl.tot',
  'vl. tot',
  'vl. tot.',
  'total',
  'itens',
  'itens:',
  'itens :',
  'total dos produtos',
  'total dos produtos:',
  'desconto',
  'outras despesas',
  'outros valores',
  'outros custos',
  'outros acrescimos',
  'outros descontos',
  'frete',
  'seguro',
  'icms',
  'ipi',
  'pis',
  'cofins',
  'icms st',
  'ir',
  'csll',
  'base de calculo',
  'base de cálculo',
  'aliquota',
  'alíquota',
  'observações',
  'observacoes',
  'informacoes complementares',
  'informações complementares',
  'dados do emitente',
  'dados do destinatario',
  'dados do destinatário',
  'emitente',
  'destinatario',
  'destinatário',
  'remetente',
  'transportadora',
  'chave de acesso',
  'chave nfe',
  'chave nfce',
  'natureza da operação',
  'natureza da operacao',
  'finalidade da emissão',
  'finalidade da emissao',
  'presença do comprador',
  'presenca do comprador',
  'modalidade do frete',
  'forma de pagamento',
  'formas de pagamento',
  'condicao de pagamento',
  'condição de pagamento',
  'meio de pagamento',
  'meios de pagamento',
  'pix',
  'boleto',
  'ted',
  'doc',
  'numero do pedido',
  'número do pedido',
  'pedido n',
  'pedido nº',
  'entrega',
  'retirada',
  'tipo de entrega',
  'tipo de retirada',
  'retirada no local',
  'retirada no balcão',
  'campanha por grupos',
  'campanhas por grupos',
  'compre "valor por unidade"',
  'vincule grupos iguais',
  'atenciosamente',
  'obrigado',
  'obrigada',
  'agradecimento',
  'certifique-se de',
  'certifique se de',
  'por favor',
  'voltar',
  'cancelar',
  'confirmar',
  'confirmar pedido',
  'salvar',
  'enviar',
  'baixar pedido',
  'imprimir',
  'exportar',
  'solicitante',
  'autorizado por',
  'assinatura',
  'assinaturas',
  'assinatura digital',
  'conferente',
  'garantia',
  'politica de',
  'política de',
  'termos de',
  'horario de atendimento',
  'horário de atendimento',
  'horario de funcionamento',
  'horário de funcionamento',
  'email',
  'e-mail',
  'site',
  'facebook',
  'instagram',
  'whatsapp',
  'whats app',
  'telefone',
  'celular',
  'contato',
  'endereço',
  'endereco',
  'bairro',
  'cidade',
  'uf',
  'cep',
  'cnpj',
  'cpf',
  'razao social',
  'razão social',
  'inscricao estadual',
  'inscrição estadual',
  'inscricao municipal',
  'inscrição municipal',
  'dados bancarios',
  'dados bancários',
  'agencia',
  'agência',
  'conta corrente',
  'vendedor',
  'comprador',
  'página',
  'pagina',
  'itens selecionados',
  'itens incluidos',
  'itens incluídos',
]);

const pareseCabecalhoOuRodape = (linha) => {
  const lower = linha.toLowerCase();
  if (!lower) return true;
  // Muitos tokens de cabeçalho na mesma linha?
  let hits = 0;
  for (const token of CABECALHOS_E_RUINOS) {
    if (lower.includes(token)) hits += 1;
  }
  if (hits >= 2) return true;

  // Linhas muito curtas (menos de 8 caracteres úteis)
  if (lower.replace(/[^a-z0-9]/g, '').length < 8) return true;
  if (lower.length < 10) return true;

  // Linhas de total/desconto/frete soltas
  if (/^\s*(total( geral| bruto| liquido| líquido| da nota| da nf| do pedido)?|desconto|outras despesas|frete|seguro|base de cálculo|base de calculo|icms|pis|cofins|valor total|ipi|st|icms st|ir|csll|aliquota|alíquota|despesas? adicionais|despesas? acessórias|acrescimos?)\s*[:=]/i.test(lower)) return true;
  if (/^\s*página\s*\d+(\s*de\s*\d+)?/i.test(lower)) return true;
  if (/^\s*itens\s*:\s*\d+/i.test(lower)) return true;
  if (/^\s*itens\s+selecionados\s*:?\s*\d+/i.test(lower)) return true;
  if (/^\s*número\s+do\s+pedido|^\s*numero\s+do\s+pedido/i.test(lower)) return true;
  if (/^\s*(atenciosamente|obrigado|obrigada|agradecimento|atenciosamente[,;]?)\s*$/i.test(lower)) return true;
  if (/^\s*(voltar|cancelar( pedido)?|confirmar( pedido)?|salvar|enviar|baixar|imprimir|exportar)\s*$/i.test(lower)) return true;
  return false;
};

// "10010008 DILUENTE HMG86 20L Lote(s): HMG060726 • 6/7/2028 (1)"
// Removemos Lote(s): / Data / (N) / prefixos telefone etc. para o texto ficar limpo.
const limparLoteValidadeDoNome = (texto) => {
  let s = normalizarEspacos(texto);
  // Prefixo "(DDD) XXXX-" ou "(DDD) XXXX-XXXX" (telefone contaminação do header).
  s = s.replace(/^\(\d{2,3}\)\s*\d{3,6}[\- ]+/, '').trim();
  // "Lote(s): XYZ", "Lote (s): XYZ"
  s = s.replace(/Lote\s*\(?\s*s\s*\)?\s*[:.]?\s*[^\s•\(\[\-]*/gi, '').trim();
  // "Ref.: XYZ" / "Referência: XYZ"
  s = s.replace(/(?:Ref\.?|Refer[êe]ncia)\s*[:.]?\s*[^\s•\(\[]*/gi, '').trim();
  // datas (br ou iso): 1/1/2028  /  05-10-2025  /  11/10/2029  /  7306/26  /  31-8-2027
  s = s.replace(/\b\d{1,4}[\/\-]\d{1,4}[\/\-]\d{2,4}\b/g, '').trim();
  // "(N)" em qualquer lugar (quantidade inline de referência). Remove APENAS o parênteses + dígitos.
  s = s.replace(/\(\s*\d{1,4}\s*\)/g, '').trim();
  // Códigos de lote alfanuméricos isolados (ex: "260510 -", "055 -", "1042025- E -")
  s = s.replace(/(?:^|[\s\-])[A-Z]?\d{4,8}[\-]?[A-Z]?(?:\s*[\-•])+/gi, ' ').trim();
  // separadores residuais • - | ; _ repetidos, inclusive sequências como "--" " -  -"
  s = s.replace(/[\s•|;_]+/g, ' ').replace(/\s*[\-]\s*[\-]+\s*/g, ' - ').trim();
  // hífens solitários no início/fim
  s = s.replace(/^[\s\-•|;_]+|[\s\-•|;_]+$/g, '').trim();
  return s;
};

/*
  Separar "Nome do Produto + Fabricante" vindo do bloco esquerdo.

  Padrões típicos do pdf-parse de PDFs do tipo CDH/Lab Bio:
  (a) CÓDIGO Produto NAME ... - FABR CÓDIGO+FABR  → ex: "30001 ESPECULO... - CRALPLAST ... 30001CRAL"
      → heurística: se repete CÓDIGO no fim, o fabricante fica no último token GRANDE
  (b) "CÓDIGO Produto - Fabricante (N) CÓDIGO+FABR" onde fabricante aparece escrito por extenso antes.
  (c) "... IN VITRO DIAGNOSTICA LTDA" / "... NEVOA" / "... NEWPROV" / "... REVISA" / "... CRALPLAST"
      → token no final que parece razão social / nome fantasia.
*/
const separarNomeEFabricante = (trechoEsquerdoOriginal, linhaInteira) => {
  const trecho = limparLoteValidadeDoNome(trechoEsquerdoOriginal);
  if (!trecho) return { nomeProduto: trechoEsquerdoOriginal, fabricante: '-' };

  // Heurística A1: encontrar o último hífen " - " que separa duas partes; última parte = fabricante,
  // primeira parte = nome do produto (tirando código inicial se tiver).
  const idxUltimoHifen = trecho.lastIndexOf(' - ');
  if (idxUltimoHifen > 10) {
    let nome = limparLoteValidadeDoNome(trecho.slice(0, idxUltimoHifen));
    let fabr = limparLoteValidadeDoNome(trecho.slice(idxUltimoHifen + 3));
    // Se a parte "fabricante" ainda contem o código produto colado (ex "30001CRAL",
    // "10014IN VITRO DIAGNOSTICA LTDA", "PA172NEWPROV"), tira o prefixo numérico/alfa-num curto
    // e deixa só o nome da empresa.
    fabr = fabr.replace(/^[A-Z]{0,5}\d{3,8}[A-Z]{0,5}\s*/, '').trim();
    fabr = fabr.replace(/^\d{3,8}[A-Z]{0,5}\s*/, '').trim();
    // Se fabr ficar vazio após limpeza, cai p/ fallback.
    if (nome.length >= 5 && fabr.length >= 2) {
      // Remover código do produto no começo do nome (ex "30001 ESPECULO...").
      nome = nome.replace(/^\d{3,8}(?:[A-Z\-]{1,10})?\s+/, '').trim();
      nome = nome.replace(/^[A-Z]{1,5}\d{2,8}(?:[\-][A-Z0-9]+)?\s+/, '').trim();
      nome = limparLoteValidadeDoNome(nome);
      if (nome.length >= 3) return { nomeProduto: nome, fabricante: fabr };
    }
  }

  // Tentativa (a) original: repetição de código no início e meio.
  const m = trecho.match(/^(\d{3,20})[\s\-:]+(.+?)\1[\s\-:]+([\s\S]+)$/);
  if (m && m[2] && m[3]) {
    const nome = limparLoteValidadeDoNome(m[2]).replace(/^\d{3,8}\s+/, '');
    const fabr = normalizarEspacos(m[3]).replace(/^[A-Z0-9]{5,20}\s*/, '');
    if (nome && fabr) return { nomeProduto: nome, fabricante: fabr };
  }

  // Tentativa (b): existem códigos ao longo da linha.
  const codigosNoTrecho = [...trecho.matchAll(/\b(\d{3,20}(?:[A-Za-z]{1,5}[-–][0-9A-Z]{1,10})?)\b/g)].map(x => x[1]);
  if (codigosNoTrecho.length >= 2) {
    const segundoCodigo = codigosNoTrecho[1];
    const idxSegundo = trecho.indexOf(segundoCodigo);
    if (idxSegundo > 8) {
      const nome = limparLoteValidadeDoNome(trecho.slice(0, idxSegundo));
      const resto = trecho.slice(idxSegundo + String(segundoCodigo).length);
      const fabr = normalizarEspacos(resto).replace(/^[A-Za-z]?\d{3,8}[A-Za-z]{0,8}\s*/, '');
      if (nome && fabr && fabr.length >= 2) {
        return { nomeProduto: nome.replace(/^\d{3,8}\s+/, '').trim(), fabricante: fabr };
      }
    }
  }

  // Tentativa (c): "último token grande > 3 letras" como fabricante.
  const tokens = trecho.split(/\s+/).filter(Boolean);
  if (tokens.length >= 3) {
    const candidatosFabr = [];
    for (let i = tokens.length - 1; i >= Math.max(2, Math.floor(tokens.length / 2)); i--) {
      const t = tokens[i];
      // fabricante-like: letras apenas (sem dígitos), length >= 4, ou "LTDA", "SA", "DIAGNOSTICA" etc.
      if (/^[A-ZÀ-Ý]{4,}$/.test(t) || /(LTDA|S\.?A\.?|DIAGNOST|PRODUTOS|LABORATOR|FARMA|INDUST|COMER)/i.test(t)) {
        candidatosFabr.unshift(t);
        // olha tokens anteriores adjacentes para nomes compostos: "IN VITRO DIAGNOSTICA LTDA"
        let j = i - 1;
        while (j >= 0 && /^[A-ZÀ-Ý]{2,}$/.test(tokens[j]) && !/^(DE|DO|DA|EM|COM|SEM|POR|PARA|E|OU)$/.test(tokens[j])) {
          candidatosFabr.unshift(tokens[j]);
          j--;
        }
        if (candidatosFabr.length) break;
      }
    }
    if (candidatosFabr.length >= 1) {
      const fabr = candidatosFabr.join(' ');
      const idxFabr = trecho.indexOf(fabr);
      let nome = (idxFabr > 0 ? trecho.slice(0, idxFabr) : trecho);
      nome = limparLoteValidadeDoNome(nome).replace(/^\d{3,8}(?:[A-Z\-]{1,10})?\s+/, '').trim();
      nome = nome.replace(/^[A-Z]{1,5}\d{2,8}(?:[\-][A-Z0-9]+)?\s+/, '').trim();
      if (nome.length >= 3) return { nomeProduto: nome, fabricante: fabr };
    }
  }

  // Fallback (d): split razoável.
  const meio = Math.floor(trecho.length * 0.55);
  const left = limparLoteValidadeDoNome(trecho.slice(0, meio))
    .replace(/^\d{3,8}(?:[A-Z\-]{1,10})?\s+/, '').trim();
  const right = normalizarEspacos(trecho.slice(meio))
    .replace(/^[A-Z]{0,5}\d{3,8}[A-Z]{0,5}\s*/, '').trim();
  if (!right) return { nomeProduto: left || trecho, fabricante: '-' };
  return { nomeProduto: left || trecho, fabricante: right };
};

// ---------- extração por produto ----------
const extrairDeBloco = (bloco, indiceBloco) => {
  // bloco: { trechoEsquerdo, qtd, un, vlUnit, vlTot }
  const esquerdoLimpo = limparLoteValidadeDoNome(normalizarEspacos(bloco.trechoEsquerdo));
  if (!esquerdoLimpo || esquerdoLimpo.length < 5) return null;
  // pós limpeza do trecho esquerdo, elimina blocos que são apenas header repetido
  const lowerEsq = esquerdoLimpo.toLowerCase();
  let hits = 0;
  for (const token of CABECALHOS_E_RUINOS) {
    if (lowerEsq.includes(token)) hits += 1;
  }
  if (hits >= 2) return null;
  if (/^\s*itens\s*listados\s*:?\s*\d+/i.test(esquerdoLimpo)) return null;

  const { nomeProduto, fabricante } = separarNomeEFabricante(esquerdoLimpo, '');
  const item = {
    nomeProduto,
    fabricante,
    qtd: String(bloco.qtd),
    un: String(bloco.un).toUpperCase(),
    vlUnit: String(bloco.vlUnit),
    vlTot: String(bloco.vlTot),
  };
  // Validação final
  if (!item.nomeProduto || item.nomeProduto.length < 3) return null;
  if (!item.un || item.un.length < 2) return null;
  if (!/^\d/.test(item.qtd)) return null;
  if (!/^\d/.test(item.vlUnit)) return null;
  if (!/^\d/.test(item.vlTot)) return null;
  console.log(
    `[ITEM ${String(indiceBloco + 1).padStart(3, '0')}] OK => Produto="${item.nomeProduto}" | Fabricante="${item.fabricante}" | Qtd="${item.qtd}" ${item.un} | Vl.Unit="${item.vlUnit}" | Vl.Tot="${item.vlTot}"`
  );
  return item;
};

// ---------- orquestração ----------
const extrairTextoDoPdf = async (bufferPdf) => {
  const info = await pdfParse(bufferPdf, {
    pagerender: undefined,
    max: 0,
  });
  return info.text || '';
};

const processarPdf = async (caminhoPdf) => {
  console.log(`\n▶ Lendo PDF: ${caminhoPdf}\n`);
  if (!fs.existsSync(caminhoPdf)) {
    throw new Error(`Arquivo não encontrado: ${caminhoPdf}`);
  }
  const buffer = fs.readFileSync(caminhoPdf);
  const textoOriginal = await extrairTextoDoPdf(buffer);
  const textoUnificado = normalizarTextoPdf(textoOriginal);

  // Tenta o pipeline NOVO (por blocos lógicos) primeiro — funciona no layout CDH Lab Bio.
  const blocos = extrairBlocosProdutoDeTexto(textoUnificado);
  if (blocos.length > 0) {
    console.log(`Detectado(s) ${blocos.length} bloco(s) de produtos via método "unificado + blocos".\n`);
    const produtos = [];
    blocos.forEach((b, i) => {
      const extraido = extrairDeBloco(b, i);
      if (extraido) produtos.push(extraido);
    });
    if (produtos.length > 0) {
      console.log(`\n✅ Extraídos ${produtos.length} produto(s) válidos do PDF (pipeline por blocos).`);
      return produtos;
    }
  }

  // Fallback: pipeline antigo por quebras de linha física (para PDFs onde pdf-parse devolve linhas decentes).
  console.log('⚠️  Pipeline por blocos não encontrou produtos. Fallback para quebra por \\n ...');
  const linhas = textoOriginal.split(/\r?\n/);
  console.log(`Total de linhas lidas do PDF: ${linhas.length}\n`);
  const produtos = [];
  linhas.forEach((linha, i) => {
    const extraido = extrairDeLinha(linha, i + 1);
    if (extraido) produtos.push(extraido);
  });

  console.log(`\n✅ Extraídos ${produtos.length} produto(s) válidos do PDF (fallback por linhas físicas).`);
  return produtos;
};

// ---------- gerar DOCX ----------
const BORDAS_PADRAO = {
  top: { style: 'single', size: 1, color: '888888' },
  bottom: { style: 'single', size: 1, color: '888888' },
  left: { style: 'single', size: 1, color: '888888' },
  right: { style: 'single', size: 1, color: '888888' },
  insideHorizontal: { style: 'single', size: 1, color: 'BBBBBB' },
  insideVertical: { style: 'single', size: 1, color: 'BBBBBB' },
};

const CELL_HEADER_OPTS = {
  width: { size: 16.6, type: WidthType.PERCENTAGE },
  shading: { fill: 'EFEFEF' },
  borders: BORDAS_PADRAO,
};
const CELL_BODY_OPTS = {
  width: { size: 16.6, type: WidthType.PERCENTAGE },
  borders: BORDAS_PADRAO,
};

const cellHeader = (texto) => new TableCell({
  ...CELL_HEADER_OPTS,
  children: [new Paragraph({
    alignment: AlignmentType.CENTER,
    children: [new TextRun({ text: texto, bold: true, font: 'Arial', size: 20 })],
  })],
});

const cellBody = (texto, centralizar = false) => new TableCell({
  ...CELL_BODY_OPTS,
  children: [new Paragraph({
    alignment: centralizar ? AlignmentType.CENTER : AlignmentType.LEFT,
    children: [new TextRun({ text: String(texto ?? ''), font: 'Arial', size: 20 })],
  })],
});

const gerarDocx = async (produtos, caminhoSaida) => {
  const headerRow = new TableRow({
    children: [
      cellHeader('Nome do Produto'),
      cellHeader('Fabricante'),
      cellHeader('Qtd'),
      cellHeader('UN'),
      cellHeader('Vl. Unit'),
      cellHeader('Vl. Tot'),
    ],
  });

  const bodyRows = produtos.map((p) => new TableRow({
    children: [
      cellBody(p.nomeProduto, false),
      cellBody(p.fabricante, false),
      cellBody(p.qtd, true),
      cellBody(p.un, true),
      cellBody(p.vlUnit, true),
      cellBody(p.vlTot, true),
    ],
  }));

  const tabela = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [headerRow, ...bodyRows],
  });

  const doc = new Document({
    sections: [{
      properties: {},
      children: [
        new Paragraph({
          spacing: { after: 200 },
          children: [new TextRun({
            text: 'Relatório de Extração de Itens da Cotação',
            bold: true,
            size: 32,
            font: 'Arial',
          })],
        }),
        new Paragraph({
          spacing: { after: 300 },
          children: [new TextRun({
            text: `Itens extraídos: ${produtos.length}`,
            italics: true,
            size: 22,
            font: 'Arial',
          })],
        }),
        tabela,
      ],
    }],
  });

  const buffer = await Packer.toBuffer(doc);
  fs.writeFileSync(caminhoSaida, buffer);
  console.log(`📄 DOCX gerado: ${caminhoSaida}`);
};

// ---------- CLI ----------
const main = async () => {
  const args = process.argv.slice(2);
  if (args.length < 1) {
    console.error('Uso: node extract.js <caminho-para-o-pdf> [saida.json] [saida.docx]');
    console.error('Exemplo: node extract.js ../../Lab\\ Bio\\ analiseTESTE.pdf');
    process.exit(1);
  }
  const entrada = path.resolve(process.cwd(), args[0]);
  const saidaJson = args[1] ? path.resolve(process.cwd(), args[1]) : path.resolve(__dirname, 'saida.json');
  const saidaDocx = args[2] ? path.resolve(process.cwd(), args[2]) : path.resolve(__dirname, 'saida.docx');

  const produtos = await processarPdf(entrada);

  fs.writeFileSync(saidaJson, JSON.stringify(produtos, null, 2), 'utf8');
  console.log(`🧾 JSON salvo em: ${saidaJson}`);

  await gerarDocx(produtos, saidaDocx);
};

if (require.main === module) {
  main().catch((err) => {
    console.error('\n❌ Falha no processamento:');
    console.error(err);
    process.exit(1);
  });
}

module.exports = { processarPdf, gerarDocx };
