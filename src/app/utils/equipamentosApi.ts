import { fetchSupabaseJson } from './supabaseResilience';
import type {
  Equipamento,
  EquipamentosConfig,
  MetricasEquipamentos,
  EventoEquipamento,
  EquipamentoPublico,
} from '../types/equipamentos';
import {
  calcularMetricasEquipamentos,
  formatarPatrimonio,
  proximoSequencial,
  obterEspecificacoesDescarte as obterEspecificacoesDescarteBackend,
  CONFIG_PADRAO,
  type EspecificacaoDescarte,
} from '../../../supabase/functions/server/equipamentos';

const obterEspecificacoesDescarteSegura = (categoria: string): EspecificacaoDescarte => {
  try {
    const res = typeof obterEspecificacoesDescarteBackend === 'function'
      ? obterEspecificacoesDescarteBackend(categoria)
      : null;
    if (res && Array.isArray(res.normasAplicaveis) && Array.isArray(res.passoAPassoDescarte)) {
      return res;
    }
    return {
      categoria: res?.categoria || categoria || 'equipamento',
      titulo: res?.titulo || `Descarte Técnico de ${categoria || 'Equipamento'}`,
      classificacaoResiduo: res?.classificacaoResiduo || 'REEE Classe II A - Resíduo Eletroeletrônico',
      normasRegulamentadoras: res?.normasRegulamentadoras || ['Lei 12.305/2010 (PNRS)', 'ABNT NBR 16156'],
      normasAplicaveis: res?.normasAplicaveis || res?.normasRegulamentadoras || ['Lei 12.305/2010 (PNRS)', 'ABNT NBR 16156'],
      cuidadosAmbientais: res?.cuidadosAmbientais || ['Segregar componentes e baterias.'],
      cuidadosCriticos: res?.cuidadosCriticos || res?.cuidadosAmbientais || ['Segregar componentes e baterias.'],
      passosDescarteCorreto: res?.passosDescarteCorreto || ['1. Desconectar e acondicionar para reciclagem.'],
      passoAPassoDescarte: Array.isArray(res?.passoAPassoDescarte) && res!.passoAPassoDescarte.length > 0
        ? res!.passoAPassoDescarte
        : [
            { titulo: 'Isolamento e Segurança', descricao: 'Desconectar da rede elétrica e separar componentes perigosos.' },
            { titulo: 'Destinação Licenciada', descricao: 'Entregar para operador ambiental homologado com emissão de CDF/MTR.' },
          ],
      destinacaoRecomendada: res?.destinacaoRecomendada || 'Centro de reciclagem homologado.',
    };
  } catch (err) {
    console.error('[equipamentosApi] Erro ao obter especificações de descarte:', err);
    return {
      categoria: categoria || 'outro',
      titulo: `Descarte Técnico e Ambiental - ${categoria || 'Equipamento'}`,
      classificacaoResiduo: 'Resíduo Eletroeletrônico / Patrimonial',
      normasRegulamentadoras: ['Lei nº 12.305/2010 (PNRS)', 'ABNT NBR 16156'],
      normasAplicaveis: ['Lei nº 12.305/2010 (PNRS)', 'ABNT NBR 16156'],
      cuidadosAmbientais: ['Segregar mídias com dados e baterias de lítio antes do descarte.'],
      cuidadosCriticos: ['Segregar mídias com dados e baterias de lítio antes do descarte.'],
      passosDescarteCorreto: ['1. Desconectar energia.', '2. Destinar a operador ambiental.'],
      passoAPassoDescarte: [
        { titulo: 'Isolamento de Segurança', descricao: 'Desconectar da energia e separar baterias/mídias.' },
        { titulo: 'Destinação Licenciada', descricao: 'Encaminhar para operador com CDF/MTR.' },
      ],
      destinacaoRecomendada: 'Manufatura reversa e reciclagem especializada.',
    };
  }
};

export { formatarPatrimonio, CONFIG_PADRAO, obterEspecificacoesDescarteSegura as obterEspecificacoesDescarte, type EspecificacaoDescarte };
import { obterLogoMatrizSalvaLocal } from './matrizConfiguracoesApi';
import { getSession } from './session';

const STORAGE_EQUIPAMENTOS_KEY = 'labstock.equipamentos.lista';
const STORAGE_CONFIG_KEY = 'labstock.equipamentos.config';
const STORAGE_EVENTOS_PREFIX = 'labstock.equipamentos.eventos.';

// ── Helpers de Storage Local (Resiliência) ───────────────────────────────────
const getEquipamentosLocais = (): Equipamento[] => {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_EQUIPAMENTOS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

const setEquipamentosLocais = (itens: Equipamento[]) => {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_EQUIPAMENTOS_KEY, JSON.stringify(itens));
  } catch (err) {
    console.warn('Erro ao salvar equipamentos no cache local:', err);
  }
};

const getConfigLocal = (): EquipamentosConfig => {
  if (typeof window === 'undefined') return CONFIG_PADRAO;
  try {
    const raw = localStorage.getItem(STORAGE_CONFIG_KEY);
    return raw ? JSON.parse(raw) : CONFIG_PADRAO;
  } catch {
    return CONFIG_PADRAO;
  }
};

const setConfigLocal = (cfg: EquipamentosConfig) => {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_CONFIG_KEY, JSON.stringify(cfg));
  } catch (err) {
    console.warn('Erro ao salvar config no cache local:', err);
  }
};

const getEventosLocais = (equipamentoId: string): EventoEquipamento[] => {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(`${STORAGE_EVENTOS_PREFIX}${equipamentoId}`);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

const addEventoLocal = (equipamentoId: string, ev: EventoEquipamento) => {
  if (typeof window === 'undefined') return;
  try {
    const prev = getEventosLocais(equipamentoId);
    localStorage.setItem(`${STORAGE_EVENTOS_PREFIX}${equipamentoId}`, JSON.stringify([ev, ...prev]));
  } catch (err) {
    console.warn('Erro ao salvar evento local:', err);
  }
};

// ── Operações com Fallback Automático ────────────────────────────────────────

export const listarEquipamentos = async (): Promise<Equipamento[]> => {
  try {
    const { data } = await fetchSupabaseJson<{ sucesso: boolean; equipamentos: Equipamento[] }>(
      '/equipamentos',
      { method: 'GET' },
      { retries: 1, retryDelayMs: 250 },
    );
    if (data?.sucesso && Array.isArray(data.equipamentos)) {
      setEquipamentosLocais(data.equipamentos);
      return data.equipamentos;
    }
  } catch (err) {
    console.warn('[equipamentosApi] Backend remoto indisponível, usando cache local:', err);
  }

  return getEquipamentosLocais();
};

export const obterMetricasEquipamentos = async (): Promise<MetricasEquipamentos | null> => {
  try {
    const { data } = await fetchSupabaseJson<{ sucesso: boolean; metricas: MetricasEquipamentos }>(
      '/equipamentos/metricas',
      { method: 'GET' },
      { retries: 1, retryDelayMs: 250 },
    );
    if (data?.sucesso && data.metricas) {
      return data.metricas;
    }
  } catch (err) {
    console.warn('[equipamentosApi] Backend de métricas indisponível, calculando localmente:', err);
  }

  // Fallback: calcula com base nos equipamentos locais
  const locais = getEquipamentosLocais();
  return calcularMetricasEquipamentos(locais);
};

export const obterConfigEquipamentos = async (): Promise<EquipamentosConfig | null> => {
  try {
    const { data } = await fetchSupabaseJson<{ sucesso: boolean; config: EquipamentosConfig }>(
      '/equipamentos/config',
      { method: 'GET' },
      { retries: 1, retryDelayMs: 250 },
    );
    if (data?.sucesso && data.config) {
      setConfigLocal(data.config);
      return data.config;
    }
  } catch (err) {
    console.warn('[equipamentosApi] Config remoto indisponível, usando cache local:', err);
  }

  return getConfigLocal();
};

export type SalvarConfigResultado = EquipamentosConfig & {
  equipamentos?: Equipamento[];
};

export const salvarConfigEquipamentos = async (
  config: Partial<EquipamentosConfig>,
): Promise<SalvarConfigResultado> => {
  const atual = getConfigLocal();
  const mesclado: EquipamentosConfig = {
    ...atual,
    ...config,
  };
  setConfigLocal(mesclado);

  // Recalcula equipamentos locais imediatamente com o novo prefixo/dígitos
  const locais = getEquipamentosLocais();
  const locaisRecalculados = locais.map((item) => {
    if (typeof item.sequencial === 'number' && item.sequencial > 0) {
      return {
        ...item,
        patrimonio: formatarPatrimonio(item.sequencial, mesclado.prefixo, mesclado.digitos),
      };
    }
    return item;
  });
  setEquipamentosLocais(locaisRecalculados);

  try {
    const { data } = await fetchSupabaseJson<{
      sucesso: boolean;
      config: EquipamentosConfig;
      equipamentos?: Equipamento[];
    }>(
      '/equipamentos/config',
      {
        method: 'PUT',
        body: JSON.stringify(mesclado),
      },
      { includeJsonContentType: true, retries: 1 },
    );
    if (data?.sucesso && data.config) {
      setConfigLocal(data.config);
      const listaFinal = Array.isArray(data.equipamentos) && data.equipamentos.length > 0
        ? data.equipamentos
        : locaisRecalculados;
      setEquipamentosLocais(listaFinal);
      return {
        ...data.config,
        equipamentos: listaFinal,
      };
    }
  } catch (err) {
    console.warn('[equipamentosApi] Falha ao sincronizar config no servidor, mantido localmente:', err);
  }

  return {
    ...mesclado,
    equipamentos: locaisRecalculados,
  };
};

export const obterEquipamentoDetalhes = async (
  id: string,
): Promise<{ equipamento: Equipamento; eventos: EventoEquipamento[] }> => {
  try {
    const { data } = await fetchSupabaseJson<{
      sucesso: boolean;
      equipamento: Equipamento;
      eventos: EventoEquipamento[];
    }>(`/equipamentos/${encodeURIComponent(id)}`, { method: 'GET' }, { retries: 1 });
    if (data?.sucesso && data.equipamento) {
      return {
        equipamento: data.equipamento,
        eventos: Array.isArray(data.eventos) ? data.eventos : [],
      };
    }
  } catch (err) {
    console.warn('[equipamentosApi] Falha ao carregar detalhes do servidor:', err);
  }

  const locais = getEquipamentosLocais();
  const eq = locais.find((i) => i.id === id);
  if (!eq) throw new Error('Equipamento não encontrado');
  return {
    equipamento: eq,
    eventos: getEventosLocais(id),
  };
};

export const criarEquipamento = async (
  payload: Partial<Equipamento>,
): Promise<Equipamento> => {
  // 1. Tenta gravar no backend
  try {
    const { data } = await fetchSupabaseJson<{ sucesso: boolean; equipamento: Equipamento }>(
      '/equipamentos',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      { includeJsonContentType: true, retries: 1 },
    );
    if (data?.sucesso && data.equipamento) {
      const atuais = getEquipamentosLocais();
      setEquipamentosLocais([data.equipamento, ...atuais.filter((i) => i.id !== data.equipamento.id)]);
      return data.equipamento;
    }
  } catch (err) {
    console.warn('[equipamentosApi] Backend remoto indisponível para cadastro, criando localmente:', err);
  }

  // 2. Fallback resiliente: cria localmente sem travar o usuário
  const cfg = getConfigLocal();
  const existentes = getEquipamentosLocais();
  const proximoSeq = proximoSequencial(0, existentes);
  const patrimonio = formatarPatrimonio(proximoSeq, cfg.prefixo, cfg.digitos);
  const id = crypto.randomUUID();
  const agora = new Date().toISOString();

  // Auto-completa a descrição se estiver em branco
  const marca = String(payload.marca || '').trim();
  const modelo = String(payload.modelo || '').trim();
  let descricao = String(payload.descricao || '').trim();
  if (!descricao) {
    descricao = marca || modelo ? [marca, modelo].filter(Boolean).join(' ') : 'Equipamento';
  }

  const novo: Equipamento = {
    id,
    patrimonio,
    sequencial: proximoSeq,
    categoria: String(payload.categoria || 'outro').toLowerCase(),
    descricao,
    marca: marca || undefined,
    modelo: modelo || undefined,
    numeroSerie: String(payload.numeroSerie || '').trim() || undefined,
    especificacoes: payload.especificacoes || {},
    localTipo: payload.localTipo === 'unidade' ? 'unidade' : 'matriz',
    unidadeSlug: payload.unidadeSlug,
    unidadeNome: payload.unidadeNome,
    setor: String(payload.setor || '').trim() || undefined,
    responsavelNome: String(payload.responsavelNome || '').trim() || undefined,
    status: payload.status || 'em_uso',
    dataAquisicao: payload.dataAquisicao,
    valorAquisicao: payload.valorAquisicao,
    notaFiscal: payload.notaFiscal,
    fornecedor: payload.fornecedor,
    garantiaAte: payload.garantiaAte,
    observacoes: payload.observacoes,
    criadoEm: agora,
    atualizadoEm: agora,
    criadoPor: 'Usuário Local',
  };

  const novosItens = [novo, ...existentes];
  setEquipamentosLocais(novosItens);

  const eventoCadastro: EventoEquipamento = {
    id: crypto.randomUUID(),
    equipamentoId: id,
    tipo: 'cadastro',
    descricao: `Equipamento cadastrado com patrimônio ${patrimonio}`,
    criadoEm: agora,
  };
  addEventoLocal(id, eventoCadastro);

  return novo;
};

export const atualizarEquipamento = async (
  id: string,
  payload: Partial<Equipamento>,
): Promise<Equipamento> => {
  // Atualiza cache local
  const existentes = getEquipamentosLocais();
  const index = existentes.findIndex((i) => i.id === id);
  let atualizado: Equipamento;

  if (index >= 0) {
    atualizado = {
      ...existentes[index],
      ...payload,
      atualizadoEm: new Date().toISOString(),
    };
    existentes[index] = atualizado;
    setEquipamentosLocais(existentes);
  }

  try {
    const { data } = await fetchSupabaseJson<{ sucesso: boolean; equipamento: Equipamento }>(
      `/equipamentos/${encodeURIComponent(id)}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
      { includeJsonContentType: true, retries: 1 },
    );
    if (data?.sucesso && data.equipamento) {
      return data.equipamento;
    }
  } catch (err) {
    console.warn('[equipamentosApi] Falha ao atualizar no servidor, mantido no cache:', err);
  }

  return atualizado!;
};

export const transferirEquipamento = async (
  id: string,
  payload: {
    localTipo: 'matriz' | 'unidade';
    unidadeSlug?: string;
    unidadeNome?: string;
    setor?: string;
    responsavelNome?: string;
  },
): Promise<Equipamento> => {
  const existentes = getEquipamentosLocais();
  const item = existentes.find((i) => i.id === id);
  if (item) {
    item.localTipo = payload.localTipo;
    item.unidadeSlug = payload.unidadeSlug;
    item.unidadeNome = payload.unidadeNome;
    item.setor = payload.setor;
    item.responsavelNome = payload.responsavelNome;
    item.atualizadoEm = new Date().toISOString();
    setEquipamentosLocais(existentes);

    addEventoLocal(id, {
      id: crypto.randomUUID(),
      equipamentoId: id,
      tipo: 'transferencia',
      descricao: `Transferido para [${payload.localTipo === 'unidade' ? payload.unidadeNome : 'Matriz'}]`,
      criadoEm: item.atualizadoEm,
    });
  }

  try {
    const { data } = await fetchSupabaseJson<{ sucesso: boolean; equipamento: Equipamento }>(
      `/equipamentos/${encodeURIComponent(id)}/transferir`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      { includeJsonContentType: true, retries: 1 },
    );
    if (data?.sucesso && data.equipamento) return data.equipamento;
  } catch (err) {
    console.warn('[equipamentosApi] Falha ao transferir no servidor, mantido localmente:', err);
  }

  return item!;
};

export const registrarManutencaoEquipamento = async (
  id: string,
  payload: {
    descricao: string;
    custo?: number;
    status?: 'em_uso' | 'estoque' | 'manutencao';
  },
): Promise<Equipamento> => {
  const existentes = getEquipamentosLocais();
  const item = existentes.find((i) => i.id === id);
  if (item) {
    if (payload.status) item.status = payload.status;
    item.atualizadoEm = new Date().toISOString();
    setEquipamentosLocais(existentes);

    addEventoLocal(id, {
      id: crypto.randomUUID(),
      equipamentoId: id,
      tipo: 'manutencao',
      descricao: payload.descricao,
      custo: payload.custo,
      criadoEm: item.atualizadoEm,
    });
  }

  try {
    const { data } = await fetchSupabaseJson<{ sucesso: boolean; equipamento: Equipamento }>(
      `/equipamentos/${encodeURIComponent(id)}/manutencao`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      { includeJsonContentType: true, retries: 1 },
    );
    if (data?.sucesso && data.equipamento) return data.equipamento;
  } catch (err) {
    console.warn('[equipamentosApi] Falha ao registrar manutenção no servidor:', err);
  }

  return item!;
};

export type PayloadBaixaEquipamento = {
  motivo: string;
  motivoCategoria?: string;
  dataBaixa: string;
  responsavel: string;
  laudoTecnico: string;
  equipamentoAvaliadoEmManutencao?: boolean;
};

export const darBaixaEquipamento = async (
  id: string,
  payload: PayloadBaixaEquipamento | string,
): Promise<Equipamento> => {
  const dados: PayloadBaixaEquipamento = typeof payload === 'string'
    ? {
        motivo: payload,
        dataBaixa: new Date().toISOString().slice(0, 10),
        responsavel: 'Responsável Patrimonial',
        laudoTecnico: 'Laudo/Parecer registrado junto à solicitação de baixa.',
      }
    : payload;

  const existentes = getEquipamentosLocais();
  const item = existentes.find((i) => i.id === id);
  if (item) {
    item.status = 'baixado';
    item.atualizadoEm = new Date().toISOString();
    item.dadosBaixa = dados;
    setEquipamentosLocais(existentes);

    const catTexto = dados.motivoCategoria ? `[${dados.motivoCategoria}] ` : '';
    addEventoLocal(id, {
      id: crypto.randomUUID(),
      equipamentoId: id,
      tipo: 'baixa',
      descricao: `Baixa patrimonial: ${catTexto}${dados.motivo}. Responsável: ${dados.responsavel}. Laudo: ${dados.laudoTecnico}`,
      usuario: dados.responsavel,
      detalhes: dados,
      criadoEm: item.atualizadoEm,
    });
  }

  try {
    const { data } = await fetchSupabaseJson<{ sucesso: boolean; equipamento: Equipamento }>(
      `/equipamentos/${encodeURIComponent(id)}/baixa`,
      {
        method: 'POST',
        body: JSON.stringify(dados),
      },
      { includeJsonContentType: true, retries: 1 },
    );
    if (data?.sucesso && data.equipamento) return data.equipamento;
  } catch (err) {
    console.warn('[equipamentosApi] Falha ao registrar baixa no servidor:', err);
  }

  return item!;
};

export type PayloadDescarteEquipamento = {
  destinatario: string;
  dataDescarte: string;
  responsavel: string;
  certificadoDestinacao?: string;
  checklistConformidade: string[];
  observacoes?: string;
};

export const descartarEquipamento = async (
  id: string,
  payload: PayloadDescarteEquipamento,
): Promise<Equipamento> => {
  const existentes = getEquipamentosLocais();
  const item = existentes.find((i) => i.id === id);
  if (item) {
    item.status = 'descartado';
    item.atualizadoEm = new Date().toISOString();
    item.dadosDescarte = payload;
    setEquipamentosLocais(existentes);

    const certTexto = payload.certificadoDestinacao ? ` (Certificado CDF/MTR: ${payload.certificadoDestinacao})` : '';
    addEventoLocal(id, {
      id: crypto.randomUUID(),
      equipamentoId: id,
      tipo: 'descarte',
      descricao: `Descarte ambientalmente correto concluído: ${payload.destinatario}${certTexto}. Responsável: ${payload.responsavel}.`,
      usuario: payload.responsavel,
      detalhes: payload,
      criadoEm: item.atualizadoEm,
    });
  }

  try {
    const { data } = await fetchSupabaseJson<{ sucesso: boolean; equipamento: Equipamento }>(
      `/equipamentos/${encodeURIComponent(id)}/descarte`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      { includeJsonContentType: true, retries: 1 },
    );
    if (data?.sucesso && data.equipamento) return data.equipamento;
  } catch (err) {
    console.warn('[equipamentosApi] Falha ao registrar descarte no servidor:', err);
  }

  return item!;
};

export const marcarEtiquetaImpressa = async (id: string): Promise<Equipamento> => {
  const existentes = getEquipamentosLocais();
  const item = existentes.find((i) => i.id === id);
  if (item) {
    const agora = new Date().toISOString();
    item.etiquetaImpressaEm = agora;
    item.atualizadoEm = agora;
    setEquipamentosLocais(existentes);

    addEventoLocal(id, {
      id: crypto.randomUUID(),
      equipamentoId: id,
      tipo: 'etiqueta',
      descricao: 'Etiqueta patrimonial impressa',
      criadoEm: agora,
    });
  }

  try {
    const { data } = await fetchSupabaseJson<{ sucesso: boolean; equipamento: Equipamento }>(
      `/equipamentos/${encodeURIComponent(id)}/marcar-etiqueta`,
      { method: 'POST' },
      { includeJsonContentType: true, retries: 1 },
    );
    if (data?.sucesso && data.equipamento) return data.equipamento;
  } catch (err) {
    console.warn('[equipamentosApi] Falha ao marcar etiqueta no servidor:', err);
  }

  return item!;
};

export const excluirEquipamento = async (id: string): Promise<boolean> => {
  const existentes = getEquipamentosLocais();
  const filtrados = existentes.filter((i) => i.id !== id);
  setEquipamentosLocais(filtrados);

  try {
    const { data } = await fetchSupabaseJson<{ sucesso: boolean }>(
      `/equipamentos/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      { retries: 1 },
    );
    return Boolean(data?.sucesso);
  } catch (err) {
    console.warn('[equipamentosApi] Falha ao excluir no servidor, removido localmente:', err);
    return true;
  }
};

export const consultarEquipamentoPublico = async (
  patrimonio: string,
): Promise<EquipamentoPublico | null> => {
  try {
    const { data } = await fetchSupabaseJson<{ sucesso: boolean; equipamento: EquipamentoPublico }>(
      `/equipamentos/publico/${encodeURIComponent(patrimonio)}`,
      { method: 'GET' },
      { retries: 1, skipAuth: true },
    );
    if (data?.sucesso && data.equipamento) return data.equipamento;
  } catch (err) {
    console.warn('[equipamentosApi] Consulta remota indisponível, buscando no cache:', err);
  }

  const locais = getEquipamentosLocais();
  const achado = locais.find((i) => (i.patrimonio || '').toUpperCase() === patrimonio.toUpperCase());
  if (!achado) return null;

  const session = getSession();
  const logoLocal = obterLogoMatrizSalvaLocal();
  const nomeEmpresa = session?.matrizNome || getConfigLocal().nomeEmpresa || 'Matriz';
  const logoUrl = session?.matrizLogoUrl || logoLocal || getConfigLocal().logoDataUrl;

  return {
    patrimonio: achado.patrimonio,
    descricao: achado.descricao,
    categoria: achado.categoria,
    marca: achado.marca,
    modelo: achado.modelo,
    numeroSerie: achado.numeroSerie,
    especificacoes: achado.especificacoes || {},
    local: achado.localTipo === 'unidade' ? achado.unidadeNome || 'Unidade' : 'Matriz',
    setor: achado.setor,
    responsavelNome: achado.responsavelNome,
    status: achado.status,
    garantiaAte: achado.garantiaAte,
    dataAquisicao: achado.dataAquisicao,
    valorAquisicao: achado.valorAquisicao,
    fornecedor: achado.fornecedor,
    notaFiscal: achado.notaFiscal,
    observacoes: achado.observacoes,
    criadoEm: achado.criadoEm,
    dadosBaixa: achado.dadosBaixa,
    dadosDescarte: achado.dadosDescarte,
    empresaNome: nomeEmpresa,
    logoUrl: logoUrl || undefined,
  };
};
