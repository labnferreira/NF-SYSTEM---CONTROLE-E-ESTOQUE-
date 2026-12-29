import type { FormatoFormulaPersonalizada } from '../types/financeiroDashboard';

export interface DefinicaoVariavelFormula {
  chave: string;
  rotulo: string;
  grupo: 'Receitas' | 'Custos e Despesas' | 'Resultados' | 'Caixa e Patrimônio';
  descricao: string;
  dinamicaMensal: boolean;
}

export const VARIAVEIS_SISTEMA_FORMULA: DefinicaoVariavelFormula[] = [
  // Receitas
  { chave: 'faturamento', rotulo: 'Faturamento Bruto', grupo: 'Receitas', descricao: 'Soma de todas as receitas brutas do período', dinamicaMensal: true },
  { chave: 'receita_liquida', rotulo: 'Receita Líquida', grupo: 'Receitas', descricao: 'Faturamento menos impostos e deduções', dinamicaMensal: true },
  { chave: 'receita_liquida_mensal', rotulo: 'Receita Líquida Mensal', grupo: 'Receitas', descricao: 'Receita líquida dividida pelos meses com movimentação de receita no período', dinamicaMensal: true },
  { chave: 'receita_caixas', rotulo: 'Receita Caixas Diários', grupo: 'Receitas', descricao: 'Entradas dos caixas diários das unidades', dinamicaMensal: true },
  { chave: 'receita_prefeituras', rotulo: 'Receita Prefeituras', grupo: 'Receitas', descricao: 'Faturamento do canal Prefeituras', dinamicaMensal: true },
  { chave: 'receita_planos', rotulo: 'Receita Planos de Saúde', grupo: 'Receitas', descricao: 'Faturamento do canal Planos de Saúde', dinamicaMensal: true },
  { chave: 'receita_ongs', rotulo: 'Receita ONGs e Hospitais', grupo: 'Receitas', descricao: 'Faturamento do canal ONGs e Hospitais', dinamicaMensal: true },
  { chave: 'tpv', rotulo: 'TPV Eletrônico', grupo: 'Receitas', descricao: 'Pix + Débito + Crédito + Outros eletrônicos', dinamicaMensal: true },
  { chave: 'tpv_pix', rotulo: 'Pix (Caixas)', grupo: 'Receitas', descricao: 'Total recebido via Pix nos caixas', dinamicaMensal: true },
  { chave: 'tpv_debito', rotulo: 'Cartão Débito (Caixas)', grupo: 'Receitas', descricao: 'Total recebido no débito nos caixas', dinamicaMensal: true },
  { chave: 'tpv_credito', rotulo: 'Cartão Crédito (Caixas)', grupo: 'Receitas', descricao: 'Total recebido no crédito nos caixas', dinamicaMensal: true },
  { chave: 'dinheiro_caixas', rotulo: 'Dinheiro Líquido (Caixas)', grupo: 'Receitas', descricao: 'Recebido em espécie descontadas saídas de balcão', dinamicaMensal: true },
  { chave: 'ticket_medio', rotulo: 'Ticket Médio', grupo: 'Receitas', descricao: 'Faturamento dividido pelos pacientes atendidos do período (quando cadastrados nos Parâmetros) ou pelos lançamentos', dinamicaMensal: true },
  { chave: 'qtd_pacientes', rotulo: 'Qtd. Pacientes Atendidos', grupo: 'Receitas', descricao: 'Quantidade de pacientes informada por ano nos Parâmetros Patrimoniais, proporcional ao período filtrado', dinamicaMensal: true },
  { chave: 'qtd_vendas', rotulo: 'Qtd. Lançamentos', grupo: 'Receitas', descricao: 'Quantidade de vendas/faturas consideradas', dinamicaMensal: true },

  // Custos e Despesas
  { chave: 'custos_fixos', rotulo: 'Custos Fixos', grupo: 'Custos e Despesas', descricao: 'Despesas classificadas como Fixas', dinamicaMensal: true },
  { chave: 'custos_variaveis', rotulo: 'Custos Variáveis', grupo: 'Custos e Despesas', descricao: 'Despesas classificadas como Variáveis', dinamicaMensal: true },
  { chave: 'despesas_totais', rotulo: 'Despesas Totais', grupo: 'Custos e Despesas', descricao: 'Soma de todos os custos, despesas, impostos e juros', dinamicaMensal: true },
  { chave: 'impostos', rotulo: 'Impostos e Deduções', grupo: 'Custos e Despesas', descricao: 'Tributos lançados ou alíquota padrão aplicada', dinamicaMensal: true },
  { chave: 'juros', rotulo: 'Juros e Encargos', grupo: 'Custos e Despesas', descricao: 'Juros e encargos financeiros lançados', dinamicaMensal: true },
  { chave: 'depreciacao', rotulo: 'Depreciação e Amort.', grupo: 'Custos e Despesas', descricao: 'Depreciação/amortização do período', dinamicaMensal: true },
  { chave: 'investimentos_capex', rotulo: 'Investimentos / CapEx', grupo: 'Custos e Despesas', descricao: 'Saídas patrimoniais de investimento no período', dinamicaMensal: true },

  // Resultados
  { chave: 'lucro_bruto', rotulo: 'Lucro Bruto', grupo: 'Resultados', descricao: 'Faturamento menos custos variáveis', dinamicaMensal: true },
  { chave: 'margem_contribuicao', rotulo: 'Margem de Contribuição (%)', grupo: 'Resultados', descricao: '(Lucro Bruto / Faturamento) × 100', dinamicaMensal: true },
  { chave: 'ebitda', rotulo: 'EBITDA', grupo: 'Resultados', descricao: 'Geração de caixa operacional antes de juros e D&A', dinamicaMensal: true },
  { chave: 'margem_ebitda', rotulo: 'Margem EBITDA (%)', grupo: 'Resultados', descricao: '(EBITDA / Faturamento) × 100', dinamicaMensal: true },
  { chave: 'lucro_operacional', rotulo: 'Lucro Operacional (LAJIR)', grupo: 'Resultados', descricao: 'EBITDA menos depreciação e amortização', dinamicaMensal: true },
  { chave: 'lucro_liquido', rotulo: 'Lucro Líquido', grupo: 'Resultados', descricao: 'Resultado final após todas as despesas e juros', dinamicaMensal: true },
  { chave: 'margem_lucro', rotulo: 'Margem Líquida (%)', grupo: 'Resultados', descricao: '(Lucro Líquido / Faturamento) × 100', dinamicaMensal: true },
  { chave: 'ponto_equilibrio', rotulo: 'Ponto de Equilíbrio', grupo: 'Resultados', descricao: 'Faturamento mínimo para empatar custos fixos e variáveis', dinamicaMensal: true },

  // Caixa e Patrimônio
  { chave: 'saldo_caixa_bancos', rotulo: 'Saldo Caixa / Bancos', grupo: 'Caixa e Patrimônio', descricao: 'Saldo informado nos Parâmetros Patrimoniais', dinamicaMensal: false },
  { chave: 'ativo_circulante', rotulo: 'Ativo Circulante', grupo: 'Caixa e Patrimônio', descricao: 'Caixa + recebíveis pendentes + estoque + outros ativos CP', dinamicaMensal: false },
  { chave: 'passivo_circulante', rotulo: 'Passivo Circulante', grupo: 'Caixa e Patrimônio', descricao: 'Contas a pagar + despesas previstas + outros passivos CP', dinamicaMensal: false },
  { chave: 'capital_giro', rotulo: 'Capital de Giro Líquido', grupo: 'Caixa e Patrimônio', descricao: 'Ativo Circulante menos Passivo Circulante', dinamicaMensal: false },
  { chave: 'liquidez_corrente', rotulo: 'Liquidez Corrente', grupo: 'Caixa e Patrimônio', descricao: 'Ativo Circulante dividido pelo Passivo Circulante', dinamicaMensal: false },
  { chave: 'recebiveis_pendentes', rotulo: 'Recebíveis Pendentes', grupo: 'Caixa e Patrimônio', descricao: 'Total a receber em aberto (caixas e convênios)', dinamicaMensal: false },
  { chave: 'recebiveis_atrasados', rotulo: 'Recebíveis em Atraso', grupo: 'Caixa e Patrimônio', descricao: 'Faturas vencidas e ainda não recebidas', dinamicaMensal: false },
  { chave: 'obrigacoes_pendentes', rotulo: 'Obrigações a Pagar', grupo: 'Caixa e Patrimônio', descricao: 'Contas a pagar e despesas previstas em aberto', dinamicaMensal: false },
  { chave: 'valor_estoque', rotulo: 'Valor em Estoque', grupo: 'Caixa e Patrimônio', descricao: 'Valor total do estoque valorado', dinamicaMensal: false },
  { chave: 'cmv_periodo', rotulo: 'CMV / Consumo Estoque', grupo: 'Caixa e Patrimônio', descricao: 'Consumo valorado de insumos ou custos variáveis', dinamicaMensal: false },
  { chave: 'giro_estoque', rotulo: 'Giro de Estoque', grupo: 'Caixa e Patrimônio', descricao: 'CMV / Valor atual em estoque', dinamicaMensal: false },
  { chave: 'investimento_total', rotulo: 'Investimento Total', grupo: 'Caixa e Patrimônio', descricao: 'Investimento total informado nos Parâmetros Patrimoniais', dinamicaMensal: false },
  { chave: 'patrimonio_liquido', rotulo: 'Patrimônio Líquido', grupo: 'Caixa e Patrimônio', descricao: 'Patrimônio Líquido informado nos Parâmetros Patrimoniais', dinamicaMensal: false },
  { chave: 'roe', rotulo: 'ROE (%)', grupo: 'Caixa e Patrimônio', descricao: '(Lucro Líquido / Patrimônio Líquido) × 100', dinamicaMensal: false },
  { chave: 'rentabilidade', rotulo: 'Rentabilidade (%)', grupo: 'Caixa e Patrimônio', descricao: '(Lucro Líquido / Investimento Total) × 100', dinamicaMensal: false },
  { chave: 'roi_projetos', rotulo: 'ROI Projetos (%)', grupo: 'Caixa e Patrimônio', descricao: 'Retorno consolidado dos projetos cadastrados', dinamicaMensal: false },
];

export const normChaveFormula = (txt?: string | null): string =>
  String(txt || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

const CHAVES_CONHECIDAS = new Set(VARIAVEIS_SISTEMA_FORMULA.map((v) => v.chave));

export interface ContextoAvaliacaoFormula {
  variaveis: Record<string, number>;
  despesasPorTipo?: Record<string, number>;
  fontesEntrada?: Record<string, number>;
  fontesSaida?: Record<string, number>;
}

export interface ResultadoAvaliacaoFormula {
  ok: boolean;
  valor: number | null;
  erro?: string;
  divisaoPorZero?: boolean;
}

type Token =
  | { kind: 'number'; value: number }
  | { kind: 'ident'; name: string }
  | { kind: 'lookup'; prefix: 'despesa' | 'fonteentrada' | 'fontesaida'; key: string }
  | { kind: 'op'; op: string }
  | { kind: 'lparen' }
  | { kind: 'rparen' }
  | { kind: 'sep' };

const FUNCOES_SUPORTADAS = new Set(['ABS', 'MIN', 'MAX', 'MEDIA', 'AVG', 'SOMA', 'SUM', 'ROUND', 'SE', 'IF']);

const PRECEDENCIA: Record<string, number> = {
  '=': 1,
  '==': 1,
  '!=': 1,
  '<>': 1,
  '<': 1,
  '<=': 1,
  '>': 1,
  '>=': 1,
  '+': 2,
  '-': 2,
  '*': 3,
  '/': 3,
  'NEG': 4,
};

const tokenizarFormula = (expressaoRaw: string): { ok: true; tokens: Token[] } | { ok: false; erro: string } => {
  const s = String(expressaoRaw || '').trim().replace(/^=/, '');
  if (!s) return { ok: false, erro: 'Informe uma expressão matemática.' };

  const tokens: Token[] = [];
  let i = 0;

  while (i < s.length) {
    const ch = s[i];

    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }

    // Números (aceita ponto ou vírgula decimal, e sufixo %)
    if (/\d/.test(ch) || (ch === '.' && /\d/.test(s[i + 1] || ''))) {
      let numStr = '';
      let temSeparador = false;
      while (i < s.length && (/\d/.test(s[i]) || ((s[i] === '.' || s[i] === ',') && !temSeparador))) {
        if (s[i] === '.' || s[i] === ',') {
          temSeparador = true;
          numStr += '.';
        } else {
          numStr += s[i];
        }
        i += 1;
      }
      let num = Number(numStr);
      if (s[i] === '%') {
        num = num / 100;
        i += 1;
      }
      if (!Number.isFinite(num)) {
        return { ok: false, erro: `Número inválido próximo a "${numStr}".` };
      }
      tokens.push({ kind: 'number', value: num });
      continue;
    }

    // Lookup dinâmico: Despesa["Folha de pagamento"], FonteEntrada["Sicredi"], FonteSaida["Sicredi"]
    if (/[a-zA-Z_]/.test(ch)) {
      let ident = '';
      while (i < s.length && /[a-zA-Z0-9_]/.test(s[i])) {
        ident += s[i];
        i += 1;
      }

      const identLower = ident.toLowerCase();
      if (
        (identLower === 'despesa' || identLower === 'fonteentrada' || identLower === 'fontesaida') &&
        s[i] === '['
      ) {
        i += 1; // pula '['
        while (i < s.length && /\s/.test(s[i])) i += 1;
        const quote = s[i] === '"' || s[i] === "'" ? s[i] : '';
        if (quote) i += 1;
        let inner = '';
        while (i < s.length && (quote ? s[i] !== quote : s[i] !== ']')) {
          inner += s[i];
          i += 1;
        }
        if (quote) {
          if (s[i] !== quote) return { ok: false, erro: `Aspas não fechadas em ${ident}[...].` };
          i += 1;
        }
        while (i < s.length && /\s/.test(s[i])) i += 1;
        if (s[i] !== ']') return { ok: false, erro: `Colchete "]" esperado em ${ident}[...].` };
        i += 1;
        const cleanInner = inner.trim();
        if (!cleanInner) return { ok: false, erro: `Informe o nome dentro de ${ident}[""].` };
        tokens.push({ kind: 'lookup', prefix: identLower, key: cleanInner });
        continue;
      }

      tokens.push({ kind: 'ident', name: ident });
      continue;
    }

    if (ch === '(') {
      tokens.push({ kind: 'lparen' });
      i += 1;
      continue;
    }
    if (ch === ')') {
      tokens.push({ kind: 'rparen' });
      i += 1;
      continue;
    }
    if (ch === ';') {
      tokens.push({ kind: 'sep' });
      i += 1;
      continue;
    }

    const two = s.slice(i, i + 2);
    if (two === '<=' || two === '>=' || two === '==' || two === '!=' || two === '<>') {
      tokens.push({ kind: 'op', op: two });
      i += 2;
      continue;
    }
    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '<' || ch === '>' || ch === '=') {
      tokens.push({ kind: 'op', op: ch });
      i += 1;
      continue;
    }

    return { ok: false, erro: `Caractere não suportado na fórmula: "${ch}".` };
  }

  return { ok: true, tokens };
};

export const extrairReferenciasFormula = (
  expressao: string,
): { variaveis: string[]; despesas: string[]; fontes: string[] } => {
  const res = tokenizarFormula(expressao);
  if (!res.ok) return { variaveis: [], despesas: [], fontes: [] };
  const variaveis = new Set<string>();
  const despesas = new Set<string>();
  const fontes = new Set<string>();

  for (const t of res.tokens) {
    if (t.kind === 'ident') {
      const upper = t.name.toUpperCase();
      if (!FUNCOES_SUPORTADAS.has(upper)) {
        variaveis.add(t.name.toLowerCase());
      }
    } else if (t.kind === 'lookup') {
      if (t.prefix === 'despesa') despesas.add(t.key);
      else fontes.add(t.key);
    }
  }
  return {
    variaveis: Array.from(variaveis),
    despesas: Array.from(despesas),
    fontes: Array.from(fontes),
  };
};

export const formulaUsaVariavelPatrimonial = (expressao: string): boolean => {
  const { variaveis } = extrairReferenciasFormula(expressao);
  const mapaDinamica = new Map(VARIAVEIS_SISTEMA_FORMULA.map((v) => [v.chave, v.dinamicaMensal]));
  return variaveis.some((v) => mapaDinamica.get(v) === false);
};

// Avaliador recursivo descendente seguro (suporta funções n-árias, precedência, comparações e zero eval)
export const avaliarFormulaPersonalizada = (
  expressao: string,
  ctx: ContextoAvaliacaoFormula,
): ResultadoAvaliacaoFormula => {
  const tokRes = tokenizarFormula(expressao);
  if (!tokRes.ok) return { ok: false, valor: null, erro: tokRes.erro };

  const tokens = tokRes.tokens;
  let pos = 0;

  const peek = (): Token | undefined => tokens[pos];
  const consume = (): Token | undefined => {
    const t = tokens[pos];
    pos += 1;
    return t;
  };

  const resolverLookup = (prefix: 'despesa' | 'fonteentrada' | 'fontesaida', key: string): number => {
    const alvo = normChaveFormula(key);
    const mapa =
      prefix === 'despesa'
        ? ctx.despesasPorTipo
        : prefix === 'fonteentrada'
          ? ctx.fontesEntrada
          : ctx.fontesSaida;
    if (!mapa) return 0;
    for (const [k, v] of Object.entries(mapa)) {
      if (normChaveFormula(k) === alvo) return Number(v) || 0;
    }
    return 0;
  };

  const parseComparison = (): number => {
    let left = parseAddSub();
    while (true) {
      const t = peek();
      if (
        t?.kind === 'op' &&
        (t.op === '=' || t.op === '==' || t.op === '!=' || t.op === '<>' || t.op === '<' || t.op === '<=' || t.op === '>' || t.op === '>=')
      ) {
        consume();
        const right = parseAddSub();
        if (t.op === '=' || t.op === '==') left = left === right ? 1 : 0;
        else if (t.op === '!=' || t.op === '<>') left = left !== right ? 1 : 0;
        else if (t.op === '<') left = left < right ? 1 : 0;
        else if (t.op === '<=') left = left <= right ? 1 : 0;
        else if (t.op === '>') left = left > right ? 1 : 0;
        else if (t.op === '>=') left = left >= right ? 1 : 0;
      } else {
        break;
      }
    }
    return left;
  };

  const parseAddSub = (): number => {
    let left = parseMulDiv();
    while (true) {
      const t = peek();
      if (t?.kind === 'op' && (t.op === '+' || t.op === '-')) {
        consume();
        const right = parseMulDiv();
        left = t.op === '+' ? left + right : left - right;
      } else {
        break;
      }
    }
    return left;
  };

  const parseMulDiv = (): number => {
    let left = parseUnary();
    while (true) {
      const t = peek();
      if (t?.kind === 'op' && (t.op === '*' || t.op === '/')) {
        consume();
        const right = parseUnary();
        if (t.op === '/') {
          if (right === 0) {
            throw new Error('DIV_ZERO');
          }
          left = left / right;
        } else {
          left = left * right;
        }
      } else {
        break;
      }
    }
    return left;
  };

  const parseUnary = (): number => {
    const t = peek();
    if (t?.kind === 'op' && (t.op === '+' || t.op === '-')) {
      consume();
      const val = parseUnary();
      return t.op === '-' ? -val : val;
    }
    return parsePrimary();
  };

  const parsePrimary = (): number => {
    const t = consume();
    if (!t) throw new Error('Expressão incompleta.');

    if (t.kind === 'number') return t.value;

    if (t.kind === 'lookup') {
      return resolverLookup(t.prefix, t.key);
    }

    if (t.kind === 'ident') {
      const upper = t.name.toUpperCase();
      if (peek()?.kind === 'lparen') {
        if (!FUNCOES_SUPORTADAS.has(upper)) {
          throw new Error(`Função desconhecida: "${t.name}".`);
        }
        consume(); // '('
        const args: number[] = [];
        if (peek()?.kind !== 'rparen') {
          args.push(parseComparison());
          while (peek()?.kind === 'sep') {
            consume();
            args.push(parseComparison());
          }
        }
        const close = consume();
        if (close?.kind !== 'rparen') {
          throw new Error(`Parêntese ")" esperado após argumentos de ${upper}.`);
        }
        if (upper === 'ABS') {
          if (args.length !== 1) throw new Error('ABS exige 1 argumento.');
          return Math.abs(args[0]);
        }
        if (upper === 'MIN') {
          if (args.length === 0) throw new Error('MIN exige ao menos 1 valor.');
          return Math.min(...args);
        }
        if (upper === 'MAX') {
          if (args.length === 0) throw new Error('MAX exige ao menos 1 valor.');
          return Math.max(...args);
        }
        if (upper === 'SOMA' || upper === 'SUM') {
          return args.reduce((a, b) => a + b, 0);
        }
        if (upper === 'MEDIA' || upper === 'AVG') {
          if (args.length === 0) throw new Error(`${upper} exige ao menos 1 valor.`);
          return args.reduce((a, b) => a + b, 0) / args.length;
        }
        if (upper === 'ROUND') {
          if (args.length < 1 || args.length > 2) throw new Error('ROUND exige 1 ou 2 argumentos (valor; casas).');
          const casas = Math.max(0, Math.min(6, Math.round(args[1] ?? 2)));
          const fator = 10 ** casas;
          return Math.round(args[0] * fator) / fator;
        }
        if (upper === 'SE' || upper === 'IF') {
          if (args.length !== 3) throw new Error(`${upper} exige 3 argumentos: ${upper}(condição; valor_se_verdadeiro; valor_se_falso).`);
          return args[0] !== 0 ? args[1] : args[2];
        }
      }

      const chave = t.name.toLowerCase();
      if (!CHAVES_CONHECIDAS.has(chave)) {
        throw new Error(`Métrica desconhecida: "${t.name}".`);
      }
      return Number(ctx.variaveis[chave] ?? 0);
    }

    if (t.kind === 'lparen') {
      const val = parseComparison();
      const close = consume();
      if (close?.kind !== 'rparen') {
        throw new Error('Parêntese ")" não fechado.');
      }
      return val;
    }

    throw new Error('Token inesperado na expressão.');
  };

  try {
    const val = parseComparison();
    if (pos < tokens.length) {
      return { ok: false, valor: null, erro: 'Sobra de operadores ou termos inválidos na expressão.' };
    }
    if (!Number.isFinite(val)) {
      return { ok: false, valor: null, erro: 'Resultado numérico inválido.' };
    }
    return { ok: true, valor: val };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Erro na fórmula.';
    if (msg === 'DIV_ZERO') {
      return { ok: false, valor: null, divisaoPorZero: true, erro: 'Divisão por zero no período selecionado.' };
    }
    return { ok: false, valor: null, erro: msg };
  }
};

export const formatarValorFormula = (valor: number | null, formato: FormatoFormulaPersonalizada): string => {
  if (valor == null || !Number.isFinite(valor)) return '—';
  switch (formato) {
    case 'moeda':
      return Number(valor).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    case 'percentual':
      return `${Number(valor).toFixed(1).replace('.', ',')}%`;
    case 'indice':
      return Number(valor).toFixed(2).replace('.', ',');
    case 'numero':
      return Number(valor).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  }
};

// Evita warning de variável não utilizada
void PRECEDENCIA;
