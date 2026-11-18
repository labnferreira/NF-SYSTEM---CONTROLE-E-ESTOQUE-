import { normalizarTexto, obterNomeCanonicoUnidade } from './planilhaFaturamentoParser';

export interface DadosArquivoContaExtraidos {
  dataVencimento?: string; // Formato 'YYYY-MM-DD'
  unidadeNome?: string;
  tipoConta?: string;
  valor?: string; // Formato '350.00'
  detectados: string[]; // Lista dos campos identificados com sucesso
}

/**
 * Analisa o nome do documento anexado (boleto/fatura) e extrai automaticamente
 * Data de Vencimento, Unidade, Tipo de Conta e Valor.
 *
 * Suporta o formato oficial do sistema:
 * "MM.DD - TIPO DE CONTA - UNIDADE - R$ 1.234,56.pdf"
 * e variações comuns como datas completas, sem prefixo "R$", ordem alternativa, etc.
 */
export function extrairDadosDoNomeArquivoConta(
  nomeArquivo: string,
  unidadesDisponiveis: string[] = [],
  tiposContaDisponiveis: string[] = [],
  anoReferencia: number = new Date().getFullYear()
): DadosArquivoContaExtraidos {
  if (!nomeArquivo || typeof nomeArquivo !== 'string') {
    return { detectados: [] };
  }

  // Remove extensão (.pdf, .png, .jpg, .jpeg, etc.) e substitui underscores por espaços
  const nomeSemExt = nomeArquivo
    .replace(/\.[a-zA-Z0-9]+$/, '')
    .replace(/_/g, ' ')
    .trim();

  const detectados: string[] = [];
  const resultado: DadosArquivoContaExtraidos = { detectados };
  const nomeNorm = normalizarTexto(nomeSemExt);

  // 1. EXTRAÇÃO DE DATA DE VENCIMENTO
  // Padrão 1: YYYY-MM-DD ou YYYY.MM.DD
  const matchDataIso = nomeSemExt.match(/(?:^|[\s\-_])(20\d{2})[-./](\d{1,2})[-./](\d{1,2})(?:[\s\-_]|$)/);
  // Padrão 2: DD-MM-YYYY ou DD/MM/YYYY ou DD.MM.YYYY
  const matchDataBrCompleta = nomeSemExt.match(/(?:^|[\s\-_])(\d{1,2})[-./](\d{1,2})[-./](20\d{2})(?:[\s\-_]|$)/);
  // Padrão 3: Formato oficial MM.DD (ex: 10.15 ou 09.28)
  const matchDataMesDia = nomeSemExt.match(/(?:^|[\s\-_])(\d{1,2})[.](\d{1,2})(?:[\s\-_]|$)/);

  if (matchDataIso) {
    const ano = matchDataIso[1];
    const mes = matchDataIso[2].padStart(2, '0');
    const dia = matchDataIso[3].padStart(2, '0');
    resultado.dataVencimento = `${ano}-${mes}-${dia}`;
    detectados.push('Data de Vencimento');
  } else if (matchDataBrCompleta) {
    const dia = matchDataBrCompleta[1].padStart(2, '0');
    const mes = matchDataBrCompleta[2].padStart(2, '0');
    const ano = matchDataBrCompleta[3];
    resultado.dataVencimento = `${ano}-${mes}-${dia}`;
    detectados.push('Data de Vencimento');
  } else if (matchDataMesDia) {
    const n1 = parseInt(matchDataMesDia[1], 10);
    const n2 = parseInt(matchDataMesDia[2], 10);

    let mes = n1;
    let dia = n2;

    // Se n1 for > 12 e n2 <= 12, inverte inteligentemente (dia.mês)
    if (n1 > 12 && n1 <= 31 && n2 <= 12) {
      dia = n1;
      mes = n2;
    }

    if (mes >= 1 && mes <= 12 && dia >= 1 && dia <= 31) {
      const mesStr = String(mes).padStart(2, '0');
      const diaStr = String(dia).padStart(2, '0');
      resultado.dataVencimento = `${anoReferencia}-${mesStr}-${diaStr}`;
      detectados.push('Data de Vencimento');
    }
  }

  // 2. EXTRAÇÃO DO VALOR
  // Padrão 1: Com 'R$' explícito (ex: R$ 1.250,00 ou R$350,00 ou R$ 450)
  const matchValorRs = nomeSemExt.match(/(?:R\$\s*|VALOR\s*:?\s*R?\$\s*)(\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2}|\d+\.\d{2}|\d+)/i);
  // Padrão 2: Separador com hífen seguido de número decimal (ex: "- 350,00" ou "- 1.500,00")
  const matchValorHifen = nomeSemExt.match(/[-–—]\s*(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})/);
  // Padrão 3: Valor no final do nome do arquivo (ex: "350,00")
  const matchValorFim = nomeSemExt.match(/(?:[\s\-_])(\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})\s*$/);

  const matchValorBruto = matchValorRs?.[1] || matchValorHifen?.[1] || matchValorFim?.[1];

  if (matchValorBruto) {
    const valorLimpo = matchValorBruto.replace(/\./g, '').replace(',', '.');
    const num = parseFloat(valorLimpo);
    if (!isNaN(num) && num > 0) {
      resultado.valor = num.toFixed(2);
      detectados.push('Valor');
    }
  }

  // 3. EXTRAÇÃO DA UNIDADE
  let melhorUnidadeMatch: string | null = null;
  let maiorScoreUnidade = 0;

  for (const u of unidadesDisponiveis) {
    if (!u) continue;
    // Unidade Patos não existe: qualquer referência a Patos é Matriz
    if (u.toUpperCase().includes('PATOS')) continue;

    const uNorm = normalizarTexto(u);
    const uSemPrefixo = uNorm.replace(/^unidade\s+/, '').trim();
    const canonicoU = normalizarTexto(obterNomeCanonicoUnidade(u));

    // Pontua com base na correspondência no texto normalizado
    if (uNorm.length > 2 && nomeNorm.includes(uNorm)) {
      if (uNorm.length > maiorScoreUnidade) {
        maiorScoreUnidade = uNorm.length;
        melhorUnidadeMatch = u;
      }
    } else if (uSemPrefixo.length > 2 && nomeNorm.includes(uSemPrefixo)) {
      if (uSemPrefixo.length > maiorScoreUnidade) {
        maiorScoreUnidade = uSemPrefixo.length;
        melhorUnidadeMatch = u;
      }
    } else if (canonicoU.length > 2 && nomeNorm.includes(canonicoU)) {
      if (canonicoU.length > maiorScoreUnidade) {
        maiorScoreUnidade = canonicoU.length;
        melhorUnidadeMatch = u;
      }
    }
  }

  // Se nenhuma outra unidade casou e o texto menciona patos ou matriz, mapeia para Matriz
  if (!melhorUnidadeMatch && (nomeNorm.includes('patos') || nomeNorm.includes('matriz'))) {
    melhorUnidadeMatch = 'Matriz';
  } else if (melhorUnidadeMatch && melhorUnidadeMatch.toUpperCase().includes('PATOS')) {
    melhorUnidadeMatch = 'Matriz';
  }

  if (melhorUnidadeMatch) {
    resultado.unidadeNome = melhorUnidadeMatch;
    detectados.push('Unidade');
  }

  // 4. EXTRAÇÃO DO TIPO DE CONTA
  let melhorTipoMatch: string | null = null;
  let maiorScoreTipo = 0;

  const sinonimosTipos: Record<string, string[]> = {
    'energia': ['energia eletrica', 'energia', 'luz', 'enel', 'energisa', 'celpe', 'neoenergia'],
    'agua': ['agua', 'cagepa', 'compesa', 'saneamento', 'sabesp'],
    'internet': ['internet', 'fibra', 'provedor', 'banda larga', 'wifi'],
    'telefonia': ['telefone', 'telefonia', 'celular', 'claro', 'vivo', 'tim', 'oi'],
    'aluguel': ['aluguel', 'locacao', 'imovel'],
    'contabilidade': ['contabilidade', 'contador', 'contabil', 'assessoria contabil'],
    'juridico': ['juridico', 'advocacia', 'assessoria juridica'],
    'software': ['software', 'sistema', 'licenca', 'ti'],
    'seguranca': ['seguranca', 'vigilancia', 'alarme', 'monitoramento'],
    'limpeza': ['limpeza', 'descartaveis', 'materiais de limpeza'],
  };

  for (const t of tiposContaDisponiveis) {
    if (!t) continue;
    const tNorm = normalizarTexto(t);

    if (tNorm.length > 2 && nomeNorm.includes(tNorm)) {
      if (tNorm.length > maiorScoreTipo) {
        maiorScoreTipo = tNorm.length;
        melhorTipoMatch = t;
      }
    } else {
      for (const [chave, termos] of Object.entries(sinonimosTipos)) {
        if (tNorm.includes(chave) || termos.some((termo) => tNorm.includes(termo))) {
          if (termos.some((termo) => nomeNorm.includes(termo))) {
            if (tNorm.length > maiorScoreTipo) {
              maiorScoreTipo = tNorm.length;
              melhorTipoMatch = t;
            }
          }
        }
      }
    }
  }

  if (melhorTipoMatch) {
    resultado.tipoConta = melhorTipoMatch;
    detectados.push('Tipo de Conta');
  }

  return resultado;
}
