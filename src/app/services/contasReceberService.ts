import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import {
  ContaReceberItem,
  ContaReceberStatus,
  ContaReceberArquivo,
} from '../types/contasReceber';
import { getSession } from '../utils/session';

const LOCAL_STORAGE_KEY = 'financeiro_contas_receber_lista';
const BUCKET_NAME = 'financeiro-documentos';
const SUPABASE_REST_URL = `https://${projectId}.supabase.co/rest/v1/kv_store_6f68749b`;
const SUPABASE_STORAGE_URL = `https://${projectId}.supabase.co/storage/v1/object/${BUCKET_NAME}`;

/**
 * Escopo do tenant para multi-matriz
 */
export const obterEscopoMatrizTenant = (): string => {
  const session = getSession();
  return String(session?.matrizSlug || session?.matrizCodigo || 'matriz-padrao').trim();
};

/**
 * Converte arquivo para data URL
 */
export const arquivoParaDataUrl = (file: File | Blob): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = (err) => reject(err);
    reader.readAsDataURL(file);
  });
};

/**
 * Upload seguro de anexo
 */
export const uploadArquivoRecebimento = async (
  caminhoRelativo: string,
  arquivo: File | Blob
): Promise<{ url: string; tamanhoBytes: number }> => {
  const tamanhoBytes = arquivo.size;
  const pathLimpo = caminhoRelativo.replace(/^\/+|\/+$/g, '');

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 3500);

    const res = await fetch(`${SUPABASE_STORAGE_URL}/${encodeURIComponent(pathLimpo)}`, {
      method: 'POST',
      headers: {
        apikey: publicAnonKey,
        Authorization: `Bearer ${publicAnonKey}`,
        'Content-Type': arquivo.type || 'application/octet-stream',
        'x-upsert': 'true',
      },
      body: arquivo,
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    if (res.ok) {
      const publicUrl = `https://${projectId}.supabase.co/storage/v1/object/public/${BUCKET_NAME}/${encodeURIComponent(
        pathLimpo
      )}`;
      return { url: publicUrl, tamanhoBytes };
    }
  } catch (storageError) {
    console.warn('Storage indisponível, recorrendo à persistência local em DataURL:', storageError);
    try {
      const dataUrl = await arquivoParaDataUrl(arquivo);
      return { url: dataUrl, tamanhoBytes };
    } catch {}
  }

  try {
    if (typeof window !== 'undefined' && window.URL && window.URL.createObjectURL) {
      const blobUrl = URL.createObjectURL(arquivo);
      return { url: blobUrl, tamanhoBytes };
    }
  } catch {}

  return { url: '#', tamanhoBytes };
};

/**
 * Calcula o status com base na Data da Emissão:
 * - Se a Data da Emissão ainda não passou (hoje ou futura): PENDENTE (🟡 Amarelo)
 * - Se a Data da Emissão já passou (passada): ATRASADO (🔴 Vermelho)
 */
export function calcularStatusPorDataEmissao(dataEmissaoStr?: string): ContaReceberStatus {
  if (!dataEmissaoStr) return 'PENDENTE';

  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);

  const [ano, mes, dia] = dataEmissaoStr.slice(0, 10).split('-').map(Number);
  const dataEmissao = new Date(ano, (mes || 1) - 1, dia || 1);
  dataEmissao.setHours(0, 0, 0, 0);

  // Se a data de emissão for anterior a hoje, já passou -> ATRASADO
  if (dataEmissao.getTime() < hoje.getTime()) {
    return 'ATRASADO';
  }

  // Se a data de emissão ainda não passou (hoje ou futura) -> PENDENTE
  return 'PENDENTE';
}

/**
 * Avalia o status da conta a receber conforme as regras definidas:
 * - CADASTRADO (🟢 Verde): conta marcada como cadastrada pois já foi colocada em Contas a Pagar
 * - PENDENTE (🟡 Amarelo): conta ainda não marcada como cadastrada e a Data da Emissão ainda não passou (hoje ou futura)
 * - ATRASADO (🔴 Vermelho): Data da Emissão já passou portanto está atrasada
 */
export function avaliarStatusContaReceber(
  conta: Pick<ContaReceberItem, 'status' | 'dataEmissao'>
): ContaReceberStatus {
  // 1. Cadastrado: conta marcada como cadastrada pois já foi colocada em Contas a Pagar
  if (conta.status === 'CADASTRADO') {
    return 'CADASTRADO';
  }

  // 2 e 3. Conta ainda não marcada como cadastrada:
  // Avalia se a Data da Emissão já passou ou ainda não passou
  return calcularStatusPorDataEmissao(conta.dataEmissao);
}

/**
 * Retorna o peso/prioridade de ordenação de uma conta a receber:
 * 1º lugar: ATRASADO (para cima)
 * 2º lugar: PENDENTE (seguido pelos pendentes)
 * 3º lugar: CADASTRADO / REGISTRADO (irem para o final da tabela)
 */
export function obterPrioridadeStatusContaReceber(status: ContaReceberStatus): number {
  switch (status) {
    case 'ATRASADO':
      return 1;
    case 'PENDENTE':
      return 2;
    case 'CADASTRADO':
      return 3;
    default:
      return 4;
  }
}

/**
 * Ordena a lista de contas a receber conforme a regra de exibição da tabela:
 * - Atrasados para cima (1º)
 * - Seguidos pelos pendentes (2º)
 * - Registrados / Cadastrados vão para o final da tabela (3º)
 * - Em ordem de data dentro de cada grupo
 */
export function ordenarContasReceber(contas: ContaReceberItem[]): ContaReceberItem[] {
  return [...contas].sort((a, b) => {
    const statusA = avaliarStatusContaReceber(a);
    const statusB = avaliarStatusContaReceber(b);

    const prioA = obterPrioridadeStatusContaReceber(statusA);
    const prioB = obterPrioridadeStatusContaReceber(statusB);

    if (prioA !== prioB) {
      return prioA - prioB;
    }

    // Mesma categoria de status: ordenar por data da emissão (ordem de data)
    const dataA = a.dataEmissao || a.createdAt || '';
    const dataB = b.dataEmissao || b.createdAt || '';
    const cmpData = dataA.localeCompare(dataB);
    if (cmpData !== 0) {
      return cmpData;
    }

    // Desempate estável por descrição
    const descA = a.descricao || a.clienteDevedor || '';
    const descB = b.descricao || b.clienteDevedor || '';
    return descA.localeCompare(descB, 'pt-BR');
  });
}

/**
 * Nomes oficiais dos meses em português
 */
export const MESES_NOMES: Record<string, string> = {
  '01': 'Janeiro',
  '02': 'Fevereiro',
  '03': 'Março',
  '04': 'Abril',
  '05': 'Maio',
  '06': 'Junho',
  '07': 'Julho',
  '08': 'Agosto',
  '09': 'Setembro',
  '10': 'Outubro',
  '11': 'Novembro',
  '12': 'Dezembro',
};

/**
 * Quantidade de meses futuros gerados automaticamente na recorrência mensal
 */
export const QUANTIDADE_MESES_RECORRENCIA = 24;

/**
 * Calcula a data deslocando N meses para frente mantendo o mesmo dia do mês.
 * Se o mês de destino possuir menos dias que o mês original (ex: dia 31 em fevereiro ou abril),
 * ajusta automaticamente para o último dia válido do mês de destino.
 */
export function calcularDataMesSubsequente(dataBaseStr: string, mesesAFrente: number): string {
  if (!dataBaseStr) return '';
  const [anoStr, mesStr, diaStr] = dataBaseStr.slice(0, 10).split('-');
  const anoNum = parseInt(anoStr, 10) || new Date().getFullYear();
  const mesNum = parseInt(mesStr, 10) || 1;
  const diaNum = parseInt(diaStr, 10) || 1;

  const totalMeses = (mesNum - 1) + mesesAFrente;
  const novoAno = anoNum + Math.floor(totalMeses / 12);
  const novoMes = (totalMeses % 12) + 1;

  const ultimoDiaDoMes = new Date(novoAno, novoMes, 0).getDate();
  const diaAjustado = Math.min(diaNum, ultimoDiaDoMes);

  const mesFormatado = String(novoMes).padStart(2, '0');
  const diaFormatado = String(diaAjustado).padStart(2, '0');

  return `${novoAno}-${mesFormatado}-${diaFormatado}`;
}

/**
 * Calcula a competência de referência para uma data de emissão
 */
export function calcularMesAnoReferencia(dataStr?: string): {
  mes: string;
  ano: string;
  rotulo: string;
  nomeMes: string;
} {
  const dataBase = dataStr || new Date().toISOString().slice(0, 10);
  const [ano, mes] = dataBase.slice(0, 7).split('-');
  const mesLimpo = mes || '01';
  const anoLimpo = ano || String(new Date().getFullYear());
  return {
    mes: mesLimpo,
    ano: anoLimpo,
    rotulo: `${mesLimpo}/${anoLimpo}`,
    nomeMes: MESES_NOMES[mesLimpo] || mesLimpo,
  };
}

/**
 * Obtém a competência de uma conta a receber a partir da sua respectiva data de emissão
 */
export function obterCompetenciaReferencia(
  conta: Pick<ContaReceberItem, 'mesCompetencia' | 'anoCompetencia' | 'dataEmissao' | 'createdAt'>
): { mes: string; ano: string; rotulo: string; nomeMes: string } {
  if (conta.mesCompetencia && conta.anoCompetencia) {
    const mesFormatado = String(conta.mesCompetencia).padStart(2, '0');
    return {
      mes: mesFormatado,
      ano: String(conta.anoCompetencia),
      rotulo: `${mesFormatado}/${conta.anoCompetencia}`,
      nomeMes: MESES_NOMES[mesFormatado] || mesFormatado,
    };
  }

  const dataRef = conta.dataEmissao || conta.createdAt || '';
  if (dataRef && dataRef.length >= 7) {
    const [ano, mes] = dataRef.slice(0, 7).split('-');
    const mesFormatado = String(mes || '01').padStart(2, '0');
    const anoFormatado = String(ano || new Date().getFullYear());
    return {
      mes: mesFormatado,
      ano: anoFormatado,
      rotulo: `${mesFormatado}/${anoFormatado}`,
      nomeMes: MESES_NOMES[mesFormatado] || mesFormatado,
    };
  }

  const hoje = new Date();
  const mesFormatado = String(hoje.getMonth() + 1).padStart(2, '0');
  const anoFormatado = String(hoje.getFullYear());
  return {
    mes: mesFormatado,
    ano: anoFormatado,
    rotulo: `${mesFormatado}/${anoFormatado}`,
    nomeMes: MESES_NOMES[mesFormatado] || mesFormatado,
  };
}

/**
 * Dados semente iniciais para apresentação imediata com as 3 dependências
 */
function gerarDadosIniciais(): ContaReceberItem[] {
  const hoje = new Date();

  // Data de Emissão futura / hoje (ainda não passou) para Pendente
  const dataPendente = new Date(hoje);
  dataPendente.setDate(dataPendente.getDate() + 3);
  const dataPendenteStr = dataPendente.toISOString().slice(0, 10);

  // Data de Emissão passada (já passou) para Atrasado
  const dataAtrasado = new Date(hoje);
  dataAtrasado.setDate(dataAtrasado.getDate() - 10);
  const dataAtrasadoStr = dataAtrasado.toISOString().slice(0, 10);

  // Data de Emissão de hoje para Cadastrado (marcada como cadastrada em contas a pagar)
  const dataCadastradoStr = hoje.toISOString().slice(0, 10);

  // Competências calculadas automaticamente (mês de emissão + 1)
  const ref1 = calcularMesAnoReferencia(dataCadastradoStr);
  const ref2 = calcularMesAnoReferencia(dataPendenteStr);
  const ref3 = calcularMesAnoReferencia(dataAtrasadoStr);

  return [
    {
      id: 'cr-rec-001',
      matrizId: 'matriz-padrao',
      unidadeId: 'uni-matriz',
      unidadeNome: 'Matriz Central Lab',
      descricao: 'Unimed Regional Saúde',
      clienteDevedor: 'Unimed Regional Saúde',
      origem: 'Convênio',
      numeroDocumento: 'FAT-TISS-2026-904',
      mesCompetencia: ref1.mes,
      anoCompetencia: ref1.ano,
      dataEmissao: dataCadastradoStr,
      dataVencimentoPrevista: dataCadastradoStr,
      dataRecebimentoEfetivo: dataCadastradoStr,
      valorPrevisto: 42850.0,
      valorRecebido: 42850.0,
      formaRecebimento: 'TRANSFERÊNCIA',
      status: 'CADASTRADO', // 🟢 VERDE (marcada como cadastrada em contas a pagar)
      arquivoFatura: {
        nome: 'Fatura_Unimed_Competencia_02.pdf',
        url: '#',
        tamanhoBytes: 312000,
      },
      observacoes: 'Recebimento de lote de exames ambulatoriais e imagem faturados.',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    {
      id: 'cr-rec-002',
      matrizId: 'matriz-padrao',
      unidadeId: 'uni-filial-1',
      unidadeNome: 'Unidade Centro',
      descricao: 'Bradesco Saúde Seguros',
      clienteDevedor: 'Bradesco Saúde Seguros',
      origem: 'Convênio',
      numeroDocumento: 'NF-e 44102',
      mesCompetencia: ref2.mes,
      anoCompetencia: ref2.ano,
      dataEmissao: dataPendenteStr,
      dataVencimentoPrevista: dataPendenteStr,
      valorPrevisto: 28400.0,
      formaRecebimento: 'BOLETO',
      linhaDigitavel: '23793.38128 60000.123456 7 89010000050000',
      status: 'PENDENTE', // 🟡 AMARELO (data ainda não passou)
      arquivoFatura: {
        nome: 'NFe_Bradesco_Saude_44102.pdf',
        url: '#',
        tamanhoBytes: 198000,
      },
      observacoes: 'Lote de faturamento enviado e validado, aguardando conferência do crédito.',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    {
      id: 'cr-rec-003',
      matrizId: 'matriz-padrao',
      unidadeId: 'uni-filial-2',
      unidadeNome: 'Unidade Sul',
      descricao: 'Prefeitura Municipal - Fundo de Saúde',
      clienteDevedor: 'Prefeitura Municipal - Fundo de Saúde',
      origem: 'Prefeitura / SUS',
      numeroDocumento: 'CONTRATO-SMS-089',
      mesCompetencia: ref3.mes,
      anoCompetencia: ref3.ano,
      dataEmissao: dataAtrasadoStr,
      dataVencimentoPrevista: dataAtrasadoStr,
      valorPrevisto: 17320.0,
      status: 'ATRASADO', // 🔴 VERMELHO (data já passou)
      arquivoFatura: {
        nome: 'Liquidacao_SMS_Contrato_089.pdf',
        url: '#',
        tamanhoBytes: 245000,
      },
      observacoes: 'Emitido há mais de 30 dias sem confirmação de liquidação. Em cobrança pelo setor de convênios.',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  ];
}

/**
 * Lê do cache local (fallback)
 */
export function listarContasReceberLocal(): ContaReceberItem[] {
  try {
    if (typeof window === 'undefined') return [];
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    // Atualiza status dinamicamente
    return parsed.map((item) => ({
      ...item,
      status: avaliarStatusContaReceber(item),
    }));
  } catch {
    return [];
  }
}

/**
 * Salva no cache local (espelho para fallback offline)
 */
export function salvarContasReceberLocal(itens: ContaReceberItem[]): void {
  try {
    if (typeof window !== 'undefined') {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(itens));
    }
  } catch (err) {
    console.error('Erro ao salvar contas a receber no cache local:', err);
  }
}

/**
 * Carrega a lista completa diretamente do Banco de Dados Supabase
 */
export async function carregarContasReceber(): Promise<ContaReceberItem[]> {
  const session = getSession();
  const tenantAtual = obterEscopoMatrizTenant();
  const escoposParaConsultar = Array.from(
    new Set(
      [
        session?.matrizSlug,
        session?.matrizCodigo,
        tenantAtual,
        'matriz-padrao',
        '8188',
        'laboratorio-teste',
      ].filter(Boolean) as string[]
    )
  );

  const contasDoBanco = new Map<string, ContaReceberItem>();
  let consultaBancoSucesso = false;

  for (const tenant of escoposParaConsultar) {
    const prefix = `tenant:${tenant}:financeiro:contas_receber:`;
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3500);

      const url = `${SUPABASE_REST_URL}?key=ilike.${encodeURIComponent(prefix)}%25&select=value&order=key.asc`;
      const res = await fetch(url, {
        headers: {
          apikey: publicAnonKey,
          Authorization: `Bearer ${publicAnonKey}`,
        },
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (res.ok) {
        consultaBancoSucesso = true;
        const data = await res.json();
        if (Array.isArray(data)) {
          data.forEach((item: any) => {
            const val = item?.value;
            if (val && val.id) {
              contasDoBanco.set(val.id, {
                ...val,
                status: avaliarStatusContaReceber(val),
              });
            }
          });
        }
      }
    } catch (err) {
      console.warn(`Erro ao consultar contas a receber para o escopo ${tenant} no Supabase:`, err);
    }
  }

  // Se a consulta ao banco de dados foi executada com sucesso
  if (consultaBancoSucesso) {
    const listaBanco = Array.from(contasDoBanco.values());

    if (listaBanco.length > 0) {
      salvarContasReceberLocal(listaBanco);
      return listaBanco;
    }

    // Se o banco estiver vazio mas houver contas salvas no cache local anterior, migra para o Supabase
    const itensLocais = listarContasReceberLocal();
    if (itensLocais.length > 0) {
      await Promise.allSettled(
        itensLocais.map((it) => {
          const chaveSupabase = `tenant:${tenantAtual}:financeiro:contas_receber:${it.id}`;
          return fetch(SUPABASE_REST_URL, {
            method: 'POST',
            headers: {
              apikey: publicAnonKey,
              Authorization: `Bearer ${publicAnonKey}`,
              'Content-Type': 'application/json',
              Prefer: 'resolution=merge-duplicates',
            },
            body: JSON.stringify({
              key: chaveSupabase,
              value: it,
            }),
          });
        })
      );
      return itensLocais;
    }

    salvarContasReceberLocal([]);
    return [];
  }

  // Fallback para caso de ausência de conexão com o banco
  return listarContasReceberLocal();
}

/**
 * Gera a conta no mês de lançamento e as cópias para todos os meses subsequentes.
 * Regra: a conta é adicionada no mês e uma cópia vai para os meses seguintes no mesmo dia (sempre para frente, nunca para trás).
 * Exemplo: cadastrada no mês 08 (ex: 15/08/2026):
 * - Conta adicionada no mês: 15/08/2026 (Mês 08)
 * - Cópias nos meses subsequentes:
 *   - Mês 09 (15/09/2026)
 *   - Mês 10 (15/10/2026)
 *   - Mês 11 (15/11/2026)
 *   - Mês 12 (15/12/2026)
 *   - Mês 01/2027 (15/01/2027)...
 */
export function gerarContasRecorrentesSubsequentes(
  contaBase: ContaReceberItem,
  quantidadeMeses: number = QUANTIDADE_MESES_RECORRENCIA
): ContaReceberItem[] {
  const serieId =
    contaBase.serieId ||
    contaBase.id ||
    `serie_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const dataOriginal =
    contaBase.dataEmissaoOriginal ||
    contaBase.dataEmissao ||
    new Date().toISOString().slice(0, 10);
  const itens: ContaReceberItem[] = [];

  // i = 0: adicionada no próprio mês
  // i = 1..quantidadeMeses: cópias nos meses seguintes
  for (let i = 0; i <= quantidadeMeses; i++) {
    const dataSubsequente = calcularDataMesSubsequente(dataOriginal, i);
    const [ano, mes] = dataSubsequente.split('-');
    const statusOcorrencia =
      i === 0
        ? (contaBase.status || calcularStatusPorDataEmissao(dataSubsequente))
        : calcularStatusPorDataEmissao(dataSubsequente);

    const idItem =
      i === 0 && contaBase.id && !contaBase.id.startsWith('serie_')
        ? contaBase.id
        : `${serieId}_${ano}-${mes}`;

    itens.push({
      ...contaBase,
      id: idItem,
      serieId,
      dataEmissaoOriginal: dataOriginal,
      dataEmissao: dataSubsequente,
      mesCompetencia: mes,
      anoCompetencia: ano,
      status: statusOcorrencia,
      createdAt: contaBase.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  }

  return itens;
}

/**
 * Salva ou atualiza uma Conta a Receber no Banco de Dados Supabase.
 * Para novos cadastros, gera a sequência recorrente automática para os meses subsequentes.
 */
export async function salvarContaReceber(
  conta: ContaReceberItem,
  arquivoFaturaReal?: File | Blob
): Promise<ContaReceberItem> {
  const tenant = obterEscopoMatrizTenant();
  const desc = (conta.descricao || conta.clienteDevedor || '').trim();

  // Verifica se é uma edição de ocorrência já existente
  const listaLocal = listarContasReceberLocal();
  const jaExiste = listaLocal.find((c) => c.id === conta.id);

  if (jaExiste) {
    // Atualização de registro existente
    const contaAtualizada: ContaReceberItem = {
      ...jaExiste,
      ...conta,
      descricao: desc,
      clienteDevedor: desc,
      origem: (conta.origem || 'Geral').trim(),
      updatedAt: new Date().toISOString(),
    };

    if (arquivoFaturaReal) {
      const nomeArquivo = contaAtualizada.arquivoFatura?.nome || 'fatura.pdf';
      const pastaComp = contaAtualizada.mesCompetencia || 'geral';
      const { url, tamanhoBytes } = await uploadArquivoRecebimento(
        `contas_receber/${pastaComp}/${Date.now()}_${nomeArquivo}`,
        arquivoFaturaReal
      );
      if (url && url !== '#') {
        contaAtualizada.arquivoFatura = {
          nome: nomeArquivo,
          url,
          tamanhoBytes,
        };
      }
    }

    // 1. Persiste no Banco de Dados Supabase
    try {
      const chaveSupabase = `tenant:${tenant}:financeiro:contas_receber:${contaAtualizada.id}`;
      await fetch(SUPABASE_REST_URL, {
        method: 'POST',
        headers: {
          apikey: publicAnonKey,
          Authorization: `Bearer ${publicAnonKey}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates',
        },
        body: JSON.stringify({
          key: chaveSupabase,
          value: contaAtualizada,
        }),
      });
    } catch (err) {
      console.error('Falha ao atualizar conta no Banco de Dados Supabase:', err);
    }

    // 2. Atualiza o cache local
    const lista = listarContasReceberLocal();
    const idx = lista.findIndex((c) => c.id === contaAtualizada.id);
    if (idx !== -1) {
      lista[idx] = contaAtualizada;
    }

    // Se houve alteração na descrição ou unidade e pertence a uma série, sincroniza as instâncias futuras
    if (contaAtualizada.serieId && conta.descricao && conta.descricao !== jaExiste.descricao) {
      const corteAnoMes = contaAtualizada.dataEmissao?.slice(0, 7) || '';
      for (let i = 0; i < lista.length; i++) {
        const itemSerie = lista[i];
        if (
          itemSerie.serieId === contaAtualizada.serieId &&
          (itemSerie.dataEmissao?.slice(0, 7) || '') > corteAnoMes
        ) {
          lista[i] = {
            ...itemSerie,
            descricao: desc,
            clienteDevedor: desc,
            unidadeId: contaAtualizada.unidadeId,
            unidadeNome: contaAtualizada.unidadeNome,
            origem: contaAtualizada.origem,
            updatedAt: new Date().toISOString(),
          };
          const chaveFutura = `tenant:${tenant}:financeiro:contas_receber:${lista[i].id}`;
          fetch(SUPABASE_REST_URL, {
            method: 'POST',
            headers: {
              apikey: publicAnonKey,
              Authorization: `Bearer ${publicAnonKey}`,
              'Content-Type': 'application/json',
              Prefer: 'resolution=merge-duplicates',
            },
            body: JSON.stringify({
              key: chaveFutura,
              value: lista[i],
            }),
          }).catch(() => {});
        }
      }
    }

    salvarContasReceberLocal(lista);
    return contaAtualizada;
  }

  // NOVO CADASTRO: Aplica a regra de recorrência nos meses subsequentes:
  // "cadastro conta de energisa matriz no mes 08 ele vai para o 09 10 11 12 01 02 03 (01,02,03 sendo do ano seguinte).... e assim vai, mas nunca para tras sempre para frente."
  const serieId = conta.serieId || `serie_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const dataBaseOriginal =
    conta.dataEmissaoOriginal ||
    conta.dataEmissao ||
    new Date().toISOString().slice(0, 10);

  const contaBasePreparada: ContaReceberItem = {
    ...conta,
    serieId,
    dataEmissaoOriginal: dataBaseOriginal,
    descricao: desc,
    clienteDevedor: desc,
    origem: (conta.origem || 'Geral').trim(),
  };

  if (arquivoFaturaReal) {
    const nomeArquivo = contaBasePreparada.arquivoFatura?.nome || 'fatura.pdf';
    const { url, tamanhoBytes } = await uploadArquivoRecebimento(
      `contas_receber/originais/${Date.now()}_${nomeArquivo}`,
      arquivoFaturaReal
    );
    if (url && url !== '#') {
      contaBasePreparada.arquivoFatura = {
        nome: nomeArquivo,
        url,
        tamanhoBytes,
      };
    }
  }

  // Gera todas as ocorrências recorrentes subsequentes para os próximos meses
  const ocorrenciasGeradas = gerarContasRecorrentesSubsequentes(
    contaBasePreparada,
    QUANTIDADE_MESES_RECORRENCIA
  );

  // 1. Persiste todas as ocorrências no Banco de Dados Supabase
  try {
    await Promise.allSettled(
      ocorrenciasGeradas.map((item) => {
        const chaveSupabase = `tenant:${tenant}:financeiro:contas_receber:${item.id}`;
        return fetch(SUPABASE_REST_URL, {
          method: 'POST',
          headers: {
            apikey: publicAnonKey,
            Authorization: `Bearer ${publicAnonKey}`,
            'Content-Type': 'application/json',
            Prefer: 'resolution=merge-duplicates',
          },
          body: JSON.stringify({
            key: chaveSupabase,
            value: item,
          }),
        });
      })
    );
  } catch (err) {
    console.error('Falha ao persistir ocorrências recorrentes no Supabase:', err);
  }

  // 2. Atualiza o cache local adicionando as novas ocorrências
  const listaAtual = listarContasReceberLocal();
  const novaLista = [...ocorrenciasGeradas, ...listaAtual];
  salvarContasReceberLocal(novaLista);

  return ocorrenciasGeradas[0];
}

/**
 * Confirma recebimento (Liquidação / Baixa)
 */
export async function liquidarContaReceber(
  id: string,
  dados: {
    valorRecebido: number;
    dataRecebimento: string;
    formaRecebimento?: string;
    observacoes?: string;
    comprovanteArquivo?: File | Blob;
    comprovanteNome?: string;
  }
): Promise<ContaReceberItem | null> {
  const lista = listarContasReceberLocal();
  const conta = lista.find((c) => c.id === id);
  if (!conta) return null;

  let anexoComprovante: ContaReceberArquivo | undefined = conta.arquivoComprovante || undefined;

  if (dados.comprovanteArquivo) {
    const nome = dados.comprovanteNome || 'comprovante_recebimento.pdf';
    const { url, tamanhoBytes } = await uploadArquivoRecebimento(
      `contas_receber/comprovantes/${conta.mesCompetencia}/${Date.now()}_${nome}`,
      dados.comprovanteArquivo
    );
    if (url && url !== '#') {
      anexoComprovante = {
        nome,
        url,
        tamanhoBytes,
      };
    }
  }

  const contaLiquidada: ContaReceberItem = {
    ...conta,
    valorRecebido: dados.valorRecebido,
    dataRecebimentoEfetivo: dados.dataRecebimento,
    formaRecebimento: dados.formaRecebimento || conta.formaRecebimento || 'PIX',
    observacoes: dados.observacoes !== undefined ? dados.observacoes : conta.observacoes,
    arquivoComprovante: anexoComprovante,
    status: 'CADASTRADO', // 🟢 VERDE (Quitado e regularizado)
    updatedAt: new Date().toISOString(),
  };

  return salvarContaReceber(contaLiquidada);
}

/**
 * Exclui uma conta a receber aplicando a regra de série:
 * "E se for deletado do mês 11 os meses seguintes vai apagar também, mas os anteriores não"
 */
export async function excluirContaReceber(id: string): Promise<boolean> {
  const tenant = obterEscopoMatrizTenant();
  const escopos = Array.from(new Set([tenant, 'matriz-padrao', 'laboratorio-teste', '8188']));
  const lista = listarContasReceberLocal();
  const contaAlvo = lista.find((c) => c.id === id);

  // Se a conta faz parte de uma série recorrente e possui data de emissão:
  if (contaAlvo && contaAlvo.serieId && contaAlvo.dataEmissao) {
    const anoMesCorte = contaAlvo.dataEmissao.slice(0, 7); // Ex: '2026-11'

    // Contas a excluir: a do mês selecionado e todas as subsequentes (>= anoMesCorte)
    const contasParaExcluir = lista.filter(
      (c) => c.serieId === contaAlvo.serieId && (c.dataEmissao?.slice(0, 7) || '') >= anoMesCorte
    );

    // Contas preservadas: as anteriores ao corte (< anoMesCorte) e as de outras séries
    const contasRestantes = lista.filter(
      (c) => !(c.serieId === contaAlvo.serieId && (c.dataEmissao?.slice(0, 7) || '') >= anoMesCorte)
    );

    // 1. Envia DELETE no Banco de Dados Supabase para todas as contas a excluir
    try {
      await Promise.allSettled(
        contasParaExcluir.flatMap((item) =>
          escopos.map((esc) => {
            const chaveSupabase = `tenant:${esc}:financeiro:contas_receber:${item.id}`;
            return fetch(`${SUPABASE_REST_URL}?key=eq.${encodeURIComponent(chaveSupabase)}`, {
              method: 'DELETE',
              headers: {
                apikey: publicAnonKey,
                Authorization: `Bearer ${publicAnonKey}`,
              },
            });
          })
        )
      );
    } catch (err) {
      console.warn('Falha ao excluir sequência no Banco de Dados Supabase:', err);
    }

    // 2. Atualiza o cache local preservando os meses anteriores
    salvarContasReceberLocal(contasRestantes);
    return true;
  }

  // Exclusão avulsa (conta sem série)
  try {
    await Promise.allSettled(
      escopos.map((esc) => {
        const chaveSupabase = `tenant:${esc}:financeiro:contas_receber:${id}`;
        return fetch(`${SUPABASE_REST_URL}?key=eq.${encodeURIComponent(chaveSupabase)}`, {
          method: 'DELETE',
          headers: {
            apikey: publicAnonKey,
            Authorization: `Bearer ${publicAnonKey}`,
          },
        });
      })
    );
  } catch (err) {
    console.warn('Falha ao excluir no Banco de Dados Supabase:', err);
  }

  const contasRestantes = lista.filter((c) => c.id !== id);
  salvarContasReceberLocal(contasRestantes);
  return true;
}

/**
 * Calcula os totais e métricas para os Cards de KPI
 */
export function calcularMetricasContasReceber(itens: ContaReceberItem[]) {
  let totalPrevisto = 0;
  let totalCadastrado = 0;
  let qtdCadastrado = 0;
  let totalPendente = 0;
  let qtdPendente = 0;
  let totalAtrasado = 0;
  let qtdAtrasado = 0;

  for (const item of itens) {
    const valor = Number(item.valorPrevisto) || 0;
    totalPrevisto += valor;

    const statusAtual = avaliarStatusContaReceber(item);
    if (statusAtual === 'CADASTRADO') {
      totalCadastrado += valor;
      qtdCadastrado++;
    } else if (statusAtual === 'PENDENTE') {
      totalPendente += valor;
      qtdPendente++;
    } else if (statusAtual === 'ATRASADO') {
      totalAtrasado += valor;
      qtdAtrasado++;
    }
  }

  return {
    totalPrevisto,
    totalCadastrado,
    qtdCadastrado,
    totalPendente,
    qtdPendente,
    totalAtrasado,
    qtdAtrasado,
    totalQtd: itens.length,
  };
}
