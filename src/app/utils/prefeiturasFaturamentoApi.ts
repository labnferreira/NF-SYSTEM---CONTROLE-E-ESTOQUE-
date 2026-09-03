import initialData from '../data/prefeiturasFaturamentoData.json';

export type StatusPagamentoPrefeitura = 'PAGO' | 'PENDENTE' | 'VENCIDO' | 'A_VENCER' | 'PARCIAL';

export interface FaturamentoPrefeituraItem {
  id: string;
  prefeitura: string;
  periodoInicial: string;
  periodoFinal: string;
  numeroNotaFiscal: string;
  dataEmissao: string;
  valorFaturamento: number;
  acrescimosOuParcelas: number;
  valorTotal: number;
  valorPago: number;
  valorPendente: number;
  vencimento: string;
  dataPagamento: string;
  status: StatusPagamentoPrefeitura | string;
  formaPagamento: string;
  fonteFinanceira: string;
  observacoes?: string;
  createdAt?: string;
  updatedAt?: string;
}

const STORAGE_KEY_FATURAMENTOS = 'labstock_faturamento_prefeituras_items';
const STORAGE_KEY_PREFEITURAS = 'labstock_faturamento_prefeituras_lista';

export const obterPrefeiturasCadastradas = (): string[] => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PREFEITURAS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // fallback
  }
  return initialData.prefeituras || [];
};

export const salvarPrefeiturasCadastradas = (lista: string[]) => {
  try {
    const limpa = Array.from(new Set(lista.map((p) => p.trim()))).filter(Boolean).sort((a, b) => a.localeCompare(b));
    localStorage.setItem(STORAGE_KEY_PREFEITURAS, JSON.stringify(limpa));
    return limpa;
  } catch {
    return lista;
  }
};

export const adicionarPrefeitura = (nome: string): string[] => {
  const lista = obterPrefeiturasCadastradas();
  const nomeTrim = nome.trim();
  if (!nomeTrim) return lista;
  if (!lista.some((p) => p.toLowerCase() === nomeTrim.toLowerCase())) {
    const novaLista = [...lista, nomeTrim];
    return salvarPrefeiturasCadastradas(novaLista);
  }
  return lista;
};

export const listarFaturamentosPrefeituras = async (): Promise<FaturamentoPrefeituraItem[]> => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_FATURAMENTOS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // fallback
  }

  // Se não houver nada no storage, carrega o dataset padrão extraído da planilha
  const itemsIniciais = (initialData.faturamentos || []) as FaturamentoPrefeituraItem[];
  try {
    localStorage.setItem(STORAGE_KEY_FATURAMENTOS, JSON.stringify(itemsIniciais));
  } catch {
    // ignora
  }
  return itemsIniciais;
};

export const salvarTodosFaturamentosPrefeituras = async (items: FaturamentoPrefeituraItem[]) => {
  localStorage.setItem(STORAGE_KEY_FATURAMENTOS, JSON.stringify(items));
};

export const criarFaturamentoPrefeitura = async (
  item: Omit<FaturamentoPrefeituraItem, 'id' | 'createdAt' | 'updatedAt'>
): Promise<FaturamentoPrefeituraItem> => {
  const lista = await listarFaturamentosPrefeituras();
  const novo: FaturamentoPrefeituraItem = {
    ...item,
    id: `pref-fat-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  const atualizado = [novo, ...lista];
  await salvarTodosFaturamentosPrefeituras(atualizado);

  // Adiciona a prefeitura à lista cadastrada se for nova
  adicionarPrefeitura(item.prefeitura);

  return novo;
};

export const atualizarFaturamentoPrefeitura = async (
  id: string,
  dados: Partial<FaturamentoPrefeituraItem>
): Promise<FaturamentoPrefeituraItem> => {
  const lista = await listarFaturamentosPrefeituras();
  const index = lista.findIndex((x) => x.id === id);
  if (index === -1) {
    throw new Error('Lançamento de faturamento não encontrado.');
  }

  const atualizadoItem: FaturamentoPrefeituraItem = {
    ...lista[index],
    ...dados,
    updatedAt: new Date().toISOString(),
  };

  // Recalcula valor total e valor pendente se valores foram modificados
  const valFat = Number(atualizadoItem.valorFaturamento) || 0;
  const acresc = Number(atualizadoItem.acrescimosOuParcelas) || 0;
  atualizadoItem.valorTotal = Math.round((valFat + acresc) * 100) / 100;

  const valPago = Number(atualizadoItem.valorPago) || 0;
  atualizadoItem.valorPendente = Math.max(0, Math.round((atualizadoItem.valorTotal - valPago) * 100) / 100);

  // Atualiza status dinamicamente se necessário
  if (valPago >= atualizadoItem.valorTotal && atualizadoItem.valorTotal > 0) {
    atualizadoItem.status = 'PAGO';
  } else if (atualizadoItem.vencimento) {
    const hojeStr = new Date().toISOString().split('T')[0];
    if (atualizadoItem.vencimento < hojeStr) {
      atualizadoItem.status = 'VENCIDO';
    } else {
      atualizadoItem.status = 'PENDENTE';
    }
  }

  lista[index] = atualizadoItem;
  await salvarTodosFaturamentosPrefeituras(lista);
  if (atualizadoItem.prefeitura) {
    adicionarPrefeitura(atualizadoItem.prefeitura);
  }
  return atualizadoItem;
};

export const excluirFaturamentoPrefeitura = async (id: string): Promise<boolean> => {
  const lista = await listarFaturamentosPrefeituras();
  const filtrada = lista.filter((x) => x.id !== id);
  await salvarTodosFaturamentosPrefeituras(filtrada);
  return true;
};
