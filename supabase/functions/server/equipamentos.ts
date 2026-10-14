// =============================================================================
//  Equipamentos / Patrimônio — lógica pura (sem I/O) usada pelas rotas do server
// =============================================================================

export type StatusEquipamento =
  | 'em_uso'
  | 'estoque'
  | 'manutencao'
  | 'inoperante'
  | 'baixado'
  | 'descartado'
  | 'emprestado'
  | 'extraviado';

export const STATUS_EQUIPAMENTO: StatusEquipamento[] = [
  'em_uso',
  'estoque',
  'manutencao',
  'inoperante',
  'baixado',
  'descartado',
  'emprestado',
  'extraviado',
];

export type CategoriaEquipamentoDef = {
  id: string;
  nome: string;
  /** Rótulos dos campos técnicos específicos desta categoria (ex.: "Processador"). */
  campos: string[];
  padrao?: boolean;
};

/** Categorias padrão. O usuário pode criar outras em Configurações. */
export const CATEGORIAS_PADRAO: CategoriaEquipamentoDef[] = [
  { id: 'computador', nome: 'Computador', campos: ['Processador', 'Memória RAM', 'Armazenamento', 'Sistema operacional', 'Hostname'], padrao: true },
  { id: 'notebook', nome: 'Notebook', campos: ['Processador', 'Memória RAM', 'Armazenamento', 'Sistema operacional', 'Hostname'], padrao: true },
  { id: 'monitor', nome: 'Monitor / Tela', campos: ['Polegadas', 'Resolução', 'Entradas'], padrao: true },
  { id: 'projetor', nome: 'Projetor', campos: ['Lúmens', 'Resolução', 'Entradas'], padrao: true },
  { id: 'impressora', nome: 'Impressora', campos: ['Tipo (laser/jato/térmica)', 'Endereço IP', 'Contador de páginas'], padrao: true },
  { id: 'tablet', nome: 'Tablet', campos: ['IMEI', 'Armazenamento', 'Sistema operacional'], padrao: true },
  { id: 'celular', nome: 'Celular', campos: ['IMEI', 'Linha / operadora', 'Armazenamento'], padrao: true },
  { id: 'nobreak', nome: 'Nobreak', campos: ['Potência (VA)', 'Autonomia'], padrao: true },
  { id: 'rede', nome: 'Rede (roteador/switch)', campos: ['Endereço IP', 'Portas'], padrao: true },
  { id: 'outro', nome: 'Outro', campos: [], padrao: true },
];

export type EquipamentosConfig = {
  prefixo: string;
  digitos: number;
  logoDataUrl?: string;
  nomeEmpresa?: string;
  urlBasePublica?: string;
  tamanhoEtiqueta: '50x25' | '60x30' | '70x30';
  estiloEtiqueta: 'barcode' | 'qrcode';
  categoriasPersonalizadas: CategoriaEquipamentoDef[];
  vidaUtilAnos: number;
};

export const CONFIG_PADRAO: EquipamentosConfig = {
  prefixo: '',
  digitos: 6,
  urlBasePublica: '',
  tamanhoEtiqueta: '50x25',
  estiloEtiqueta: 'qrcode',
  categoriasPersonalizadas: [],
  vidaUtilAnos: 5,
};

export type DadosBaixaEquipamento = {
  motivo: string;
  motivoCategoria?: string;
  dataBaixa: string;
  responsavel: string;
  laudoTecnico: string;
  equipamentoAvaliadoEmManutencao?: boolean;
};

export type DadosDescarteEquipamento = {
  destinatario: string;
  dataDescarte: string;
  responsavel: string;
  certificadoDestinacao?: string;
  checklistConformidade: string[];
  observacoes?: string;
};

export type Equipamento = {
  id: string;
  patrimonio: string;
  sequencial: number;
  categoria: string;
  descricao: string;
  marca?: string;
  modelo?: string;
  numeroSerie?: string;
  especificacoes: Record<string, string>;
  localTipo: 'matriz' | 'unidade';
  unidadeSlug?: string;
  unidadeNome?: string;
  setor?: string;
  responsavelNome?: string;
  status: StatusEquipamento;
  dataAquisicao?: string;
  valorAquisicao?: number;
  notaFiscal?: string;
  fornecedor?: string;
  garantiaAte?: string;
  observacoes?: string;
  etiquetaImpressaEm?: string;
  dadosBaixa?: DadosBaixaEquipamento;
  dadosDescarte?: DadosDescarteEquipamento;
  fichaTecnicaPdfPath?: string;
  urlDownloadPdf?: string;
  downloadToken?: string;
  qrCodeDownloadUrl?: string;
  criadoEm: string;
  atualizadoEm: string;
  criadoPor?: string;
};

export type TipoEventoEquipamento =
  | 'cadastro'
  | 'edicao'
  | 'transferencia'
  | 'manutencao'
  | 'status'
  | 'baixa'
  | 'descarte'
  | 'etiqueta';

export type EventoEquipamento = {
  id: string;
  equipamentoId: string;
  tipo: TipoEventoEquipamento;
  descricao: string;
  de?: string;
  para?: string;
  custo?: number;
  usuario?: string;
  detalhes?: Record<string, any>;
  criadoEm: string;
};

// ── Chaves KV ────────────────────────────────────────────────────────────────
const slug = (v: string) =>
  String(v || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'default';

export const equipamentoItemPrefix = (matriz: string) => `equipamentos:${slug(matriz)}:item:`;
export const equipamentoItemKey = (matriz: string, id: string) => `${equipamentoItemPrefix(matriz)}${id}`;
export const equipamentoSeqKey = (matriz: string) => `equipamentos:${slug(matriz)}:seq`;
export const equipamentoConfigKey = (matriz: string) => `equipamentos:${slug(matriz)}:config`;
export const equipamentoEventoPrefix = (matriz: string, id: string) => `equipamentos:${slug(matriz)}:eventos:${id}:`;
export const equipamentoEventoKey = (matriz: string, id: string, ts: string, eventoId: string) =>
  `${equipamentoEventoPrefix(matriz, id)}${ts}:${eventoId}`;

// ── Utilidades ───────────────────────────────────────────────────────────────
const texto = (v: unknown, max = 300) => String(v ?? '').trim().slice(0, max);
const opcional = (v: unknown, max = 300) => {
  const t = texto(v, max);
  return t || undefined;
};
const dataIso = (v: unknown) => {
  const t = texto(v, 40);
  return /^\d{4}-\d{2}-\d{2}/.test(t) ? t.slice(0, 10) : undefined;
};
const numeroPositivo = (v: unknown) => {
  if (v === null || v === undefined || v === '') return undefined;
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : undefined;
};

export const slugCategoria = (nome: string) =>
  String(nome || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

// ── Código de patrimônio ─────────────────────────────────────────────────────
export const formatarPatrimonio = (sequencial: number, prefixo = '', digitos = 6) => {
  const d = Math.min(10, Math.max(3, Math.floor(Number(digitos) || 6)));
  const numero = String(Math.max(1, Math.floor(sequencial))).padStart(d, '0');
  const p = texto(prefixo, 12).toUpperCase().replace(/[^A-Z0-9-]/g, '');
  return p ? `${p}${p.endsWith('-') ? '' : '-'}${numero}` : numero;
};

/** Próximo sequencial considerando o contador salvo e os itens existentes (proteção contra contador perdido). */
export const proximoSequencial = (contadorAtual: unknown, existentes: Array<Pick<Equipamento, 'sequencial'>>) => {
  const contador = Math.max(0, Math.floor(Number(contadorAtual) || 0));
  const maiorExistente = existentes.reduce((max, e) => Math.max(max, Number(e?.sequencial) || 0), 0);
  return Math.max(contador, maiorExistente) + 1;
};

// ── Config / categorias ──────────────────────────────────────────────────────
export const normalizarCategoria = (raw: any): CategoriaEquipamentoDef | null => {
  const nome = texto(raw?.nome, 60);
  if (!nome) return null;
  const id = slugCategoria(texto(raw?.id, 60) || nome);
  if (!id) return null;
  const campos = Array.isArray(raw?.campos)
    ? Array.from(new Set(raw.campos.map((c: unknown) => texto(c, 60)).filter(Boolean))).slice(0, 20) as string[]
    : [];
  return { id, nome, campos };
};

export const normalizarConfig = (raw: any): EquipamentosConfig => {
  const ids = new Set(CATEGORIAS_PADRAO.map((c) => c.id));
  const personalizadas: CategoriaEquipamentoDef[] = [];
  for (const item of Array.isArray(raw?.categoriasPersonalizadas) ? raw.categoriasPersonalizadas : []) {
    const cat = normalizarCategoria(item);
    if (!cat || ids.has(cat.id)) continue;
    ids.add(cat.id);
    personalizadas.push(cat);
  }
  const tamanho = ['50x25', '60x30', '70x30'].includes(raw?.tamanhoEtiqueta) ? raw.tamanhoEtiqueta : CONFIG_PADRAO.tamanhoEtiqueta;
  const estilo = raw?.estiloEtiqueta === 'qrcode' ? 'qrcode' : 'barcode';
  const logo = typeof raw?.logoDataUrl === 'string' && raw.logoDataUrl.startsWith('data:image/') && raw.logoDataUrl.length < 400_000
    ? raw.logoDataUrl
    : undefined;
  const urlBase = opcional(raw?.urlBasePublica, 120);
  return {
    prefixo: texto(raw?.prefixo, 12).toUpperCase().replace(/[^A-Z0-9-]/g, ''),
    digitos: Math.min(10, Math.max(3, Math.floor(Number(raw?.digitos) || CONFIG_PADRAO.digitos))),
    logoDataUrl: logo,
    nomeEmpresa: opcional(raw?.nomeEmpresa, 40),
    urlBasePublica: urlBase || CONFIG_PADRAO.urlBasePublica,
    tamanhoEtiqueta: tamanho,
    estiloEtiqueta: estilo,
    categoriasPersonalizadas: personalizadas,
    vidaUtilAnos: Math.min(30, Math.max(1, Math.floor(Number(raw?.vidaUtilAnos) || CONFIG_PADRAO.vidaUtilAnos))),
  };
};

export const listarCategorias = (config: EquipamentosConfig) => [
  ...CATEGORIAS_PADRAO,
  ...config.categoriasPersonalizadas,
];

// ── Equipamento ──────────────────────────────────────────────────────────────
export type ResultadoValidacao<T> = { ok: true; valor: T } | { ok: false; erro: string };

export const normalizarDadosEquipamento = (
  raw: any,
  config: EquipamentosConfig,
): ResultadoValidacao<Omit<Equipamento, 'id' | 'patrimonio' | 'sequencial' | 'criadoEm' | 'atualizadoEm' | 'criadoPor' | 'etiquetaImpressaEm'>> => {
  const marca = opcional(raw?.marca, 80);
  const modelo = opcional(raw?.modelo, 80);
  let descricao = texto(raw?.descricao, 160);

  // Auto-preenchimento inteligente da descrição se o usuário não digitou uma específica
  if (!descricao) {
    if (marca || modelo) {
      descricao = [marca, modelo].filter(Boolean).join(' ');
    } else {
      const catNome = texto(raw?.categoria, 60);
      descricao = catNome ? `Equipamento (${catNome})` : 'Equipamento';
    }
  }

  const categoria = slugCategoria(texto(raw?.categoria, 60));
  const categoriasValidas = new Set(listarCategorias(config).map((c) => c.id));
  if (!categoria || !categoriasValidas.has(categoria)) {
    return { ok: false, erro: 'Tipo de equipamento inválido. Cadastre o tipo em Configurações.' };
  }

  const status = STATUS_EQUIPAMENTO.includes(raw?.status) ? raw.status : 'em_uso';
  const localTipo = raw?.localTipo === 'unidade' ? 'unidade' : 'matriz';
  const unidadeSlug = localTipo === 'unidade' ? opcional(raw?.unidadeSlug, 80) : undefined;
  if (localTipo === 'unidade' && !unidadeSlug) return { ok: false, erro: 'Selecione a unidade do equipamento.' };

  const especificacoes: Record<string, string> = {};
  if (raw?.especificacoes && typeof raw.especificacoes === 'object' && !Array.isArray(raw.especificacoes)) {
    for (const [k, v] of Object.entries(raw.especificacoes).slice(0, 30)) {
      const chave = texto(k, 60);
      const valor = texto(v, 200);
      if (chave && valor) especificacoes[chave] = valor;
    }
  }

  return {
    ok: true,
    valor: {
      categoria,
      descricao,
      marca,
      modelo,
      numeroSerie: opcional(raw?.numeroSerie, 80),
      especificacoes,
      localTipo,
      unidadeSlug,
      unidadeNome: localTipo === 'unidade' ? opcional(raw?.unidadeNome, 120) : undefined,
      setor: opcional(raw?.setor, 80),
      responsavelNome: opcional(raw?.responsavelNome, 120),
      status,
      dataAquisicao: dataIso(raw?.dataAquisicao),
      valorAquisicao: numeroPositivo(raw?.valorAquisicao),
      notaFiscal: opcional(raw?.notaFiscal, 60),
      fornecedor: opcional(raw?.fornecedor, 120),
      garantiaAte: dataIso(raw?.garantiaAte),
      observacoes: opcional(raw?.observacoes, 1000),
    },
  };
};

export const descreverLocal = (e: Pick<Equipamento, 'localTipo' | 'unidadeNome' | 'unidadeSlug' | 'setor'>) => {
  const base = e.localTipo === 'unidade' ? e.unidadeNome || e.unidadeSlug || 'Unidade' : 'Matriz';
  return e.setor ? `${base} / ${e.setor}` : base;
};

export const criarEvento = (
  equipamentoId: string,
  tipo: TipoEventoEquipamento,
  descricao: string,
  extra?: Partial<Pick<EventoEquipamento, 'de' | 'para' | 'custo' | 'usuario'>>,
): EventoEquipamento => ({
  id: crypto.randomUUID(),
  equipamentoId,
  tipo,
  descricao: texto(descricao, 500),
  de: extra?.de,
  para: extra?.para,
  custo: numeroPositivo(extra?.custo),
  usuario: extra?.usuario,
  criadoEm: new Date().toISOString(),
});

// ── Métricas do Dashboard ──────────────────────────────────────────────────
export type MetricasEquipamentos = {
  totalEquipamentos: number;
  totalAtivos: number;
  totalBaixados: number;
  valorPatrimonialTotal: number;
  etiquetasPendentes: number;
  porTipo: Record<string, number>;
  porStatus: Record<string, number>;
  porLocal: Record<string, number>;
  garantias: {
    vencendo30Dias: number;
    vencendo60Dias: number;
    vencendo90Dias: number;
    vencidas: number;
  };
};

export const calcularMetricasEquipamentos = (
  equipamentos: Equipamento[],
  dataReferencia: Date = new Date(),
): MetricasEquipamentos => {
  const refTime = dataReferencia.getTime();
  const diaMs = 24 * 60 * 60 * 1000;

  const metricas: MetricasEquipamentos = {
    totalEquipamentos: equipamentos.length,
    totalAtivos: 0,
    totalBaixados: 0,
    valorPatrimonialTotal: 0,
    etiquetasPendentes: 0,
    porTipo: {},
    porStatus: {},
    porLocal: {},
    garantias: {
      vencendo30Dias: 0,
      vencendo60Dias: 0,
      vencendo90Dias: 0,
      vencidas: 0,
    },
  };

  for (const item of equipamentos) {
    const isBaixado = item.status === 'baixado' || item.status === 'descartado';
    if (isBaixado) {
      metricas.totalBaixados += 1;
    } else {
      metricas.totalAtivos += 1;
      if (typeof item.valorAquisicao === 'number' && !isNaN(item.valorAquisicao)) {
        metricas.valorPatrimonialTotal += item.valorAquisicao;
      }
      if (!item.etiquetaImpressaEm) {
        metricas.etiquetasPendentes += 1;
      }
    }

    // Por tipo
    const cat = item.categoria || 'outro';
    metricas.porTipo[cat] = (metricas.porTipo[cat] || 0) + 1;

    // Por status
    const st = item.status || 'em_uso';
    metricas.porStatus[st] = (metricas.porStatus[st] || 0) + 1;

    // Por local
    const local = item.localTipo === 'unidade' ? (item.unidadeNome || item.unidadeSlug || 'Unidade') : 'Matriz';
    metricas.porLocal[local] = (metricas.porLocal[local] || 0) + 1;

    // Garantia
    if (item.garantiaAte && !isBaixado) {
      const gDate = new Date(`${item.garantiaAte}T23:59:59`);
      if (!isNaN(gDate.getTime())) {
        const diffDias = Math.ceil((gDate.getTime() - refTime) / diaMs);
        if (diffDias < 0) {
          metricas.garantias.vencidas += 1;
        } else if (diffDias <= 30) {
          metricas.garantias.vencendo30Dias += 1;
        } else if (diffDias <= 60) {
          metricas.garantias.vencendo60Dias += 1;
        } else if (diffDias <= 90) {
          metricas.garantias.vencendo90Dias += 1;
        }
      }
    }
  }

  metricas.valorPatrimonialTotal = Math.round(metricas.valorPatrimonialTotal * 100) / 100;
  return metricas;
};

// ── Dados Públicos para Leitura de QR Code (Sem Login) ────────────────────
export type EquipamentoPublico = {
  patrimonio: string;
  descricao: string;
  categoria: string;
  marca?: string;
  modelo?: string;
  numeroSerie?: string;
  especificacoes: Record<string, string>;
  local: string;
  status: StatusEquipamento;
  garantiaAte?: string;
  setor?: string;
  responsavelNome?: string;
  dataAquisicao?: string;
  valorAquisicao?: number;
  fornecedor?: string;
  notaFiscal?: string;
  observacoes?: string;
  criadoEm?: string;
  dadosBaixa?: DadosBaixaEquipamento;
  dadosDescarte?: DadosDescarteEquipamento;
  empresaNome?: string;
  logoUrl?: string;
};

export const formatarEquipamentoPublico = (
  eq: Equipamento,
  config?: EquipamentosConfig,
  matrizInfo?: { nome?: string; logoUrl?: string },
): EquipamentoPublico => ({
  patrimonio: eq.patrimonio,
  descricao: eq.descricao,
  categoria: eq.categoria,
  marca: eq.marca,
  modelo: eq.modelo,
  numeroSerie: eq.numeroSerie,
  especificacoes: eq.especificacoes || {},
  local: descreverLocal(eq),
  setor: eq.setor,
  responsavelNome: eq.responsavelNome,
  status: eq.status,
  garantiaAte: eq.garantiaAte,
  dataAquisicao: eq.dataAquisicao,
  valorAquisicao: eq.valorAquisicao,
  fornecedor: eq.fornecedor,
  notaFiscal: eq.notaFiscal,
  observacoes: eq.observacoes,
  criadoEm: eq.criadoEm,
  dadosBaixa: eq.dadosBaixa,
  dadosDescarte: eq.dadosDescarte,
  empresaNome: matrizInfo?.nome || config?.nomeEmpresa || 'Laboratório / Empresa',
  logoUrl: matrizInfo?.logoUrl || config?.logoDataUrl,
  id: eq.id,
  urlDownloadPdf: eq.urlDownloadPdf,
  qrCodeDownloadUrl: eq.qrCodeDownloadUrl,
  fichaTecnicaPdfPath: eq.fichaTecnicaPdfPath,
});

// ── Especificações Técnicas para Descarte Ambientalmente Correto ────────────
export type EtapaDescarteItem = {
  titulo: string;
  descricao: string;
};

export type EspecificacaoDescarte = {
  categoria: string;
  titulo: string;
  classificacaoResiduo: string;
  normasRegulamentadoras: string[];
  normasAplicaveis: string[];
  cuidadosAmbientais: string[];
  cuidadosCriticos: string[];
  passosDescarteCorreto: string[];
  passoAPassoDescarte: EtapaDescarteItem[];
  destinacaoRecomendada: string;
};

const formatarPassosObj = (passos: string[]): EtapaDescarteItem[] => {
  return passos.map((passo, idx) => {
    const limpo = passo.replace(/^\d+[\.\)\-]\s*/, '').trim();
    const partes = limpo.split(/:\s*(.+)/);
    if (partes.length >= 2 && partes[1]) {
      return { titulo: partes[0].trim(), descricao: partes[1].trim() };
    }
    const idxPonto = limpo.indexOf('.');
    if (idxPonto > 4 && idxPonto < 35) {
      return { titulo: limpo.slice(0, idxPonto).trim(), descricao: limpo };
    }
    return { titulo: `Etapa ${idx + 1}`, descricao: limpo };
  });
};

const anexarCamposCompatibilidade = (dados: {
  categoria: string;
  titulo: string;
  classificacaoResiduo: string;
  normasRegulamentadoras: string[];
  cuidadosAmbientais: string[];
  passosDescarteCorreto: string[];
  destinacaoRecomendada: string;
}): EspecificacaoDescarte => ({
  ...dados,
  normasAplicaveis: dados.normasRegulamentadoras,
  cuidadosCriticos: dados.cuidadosAmbientais,
  passoAPassoDescarte: formatarPassosObj(dados.passosDescarteCorreto),
});

export const obterEspecificacoesDescarte = (categoria: string): EspecificacaoDescarte => {
  const cat = String(categoria || '').toLowerCase().trim();

  if (cat === 'computador' || cat === 'notebook') {
    return anexarCamposCompatibilidade({
      categoria,
      titulo: 'Descarte de Computadores e Notebooks (TI Verde & LGPD)',
      classificacaoResiduo: 'Resíduo Eletroeletrônico - REEE (Classe II A - Não Inerte)',
      normasRegulamentadoras: [
        'Lei Federal nº 12.305/2010 (Política Nacional de Resíduos Sólidos - PNRS)',
        'ABNT NBR 16156:2013 (Resíduos de equipamentos eletroeletrônicos - Requisitos para atividade de manufatura reversa)',
        'LGPD (Lei nº 13.709/2018 - Art. 16: Eliminação segura e irrecuperável de dados pessoais)',
      ],
      cuidadosAmbientais: [
        'Sanitização Crítica de Dados: Disco rígido (HD) ou SSD deve passar por desmagnetização (degaussing), perfuração física ou sobrescrita em conformidade com DoD 5220.22-M / NIST SP 800-88.',
        'Remoção de Baterias: Baterias de lítio do notebook e baterias CMOS (CR2032) da placa-mãe devem ser segregadas para evitar vazamento ou risco de incêndio.',
        'Placas de Circuito: Contêm metais pesados (chumbo, cádmio) e metais nobres (ouro, cobre) que devem ser reciclados por mineradores urbanos certificados.',
      ],
      passosDescarteCorreto: [
        '1. Desconectar da rede elétrica e remover baterias/pilhas internas.',
        '2. Retirar unidades de armazenamento (HD/SSD) e aplicar destruição física ou sanitização com laudo.',
        '3. Acondicionar o gabinete ou carcaça em local seco, coberto e protegido de intempéries.',
        '4. Entregar à cooperativa ou empresa de manufatura reversa certificada com emissão de CDF (Certificado de Destinação Final).',
      ],
      destinacaoRecomendada: 'Manufatura reversa e reciclagem especializada de REEE com certificação ambiental ISO 14001.',
    });
  }

  if (cat === 'monitor') {
    return anexarCamposCompatibilidade({
      categoria,
      titulo: 'Descarte de Monitores e Telas (LCD, LED, CRT)',
      classificacaoResiduo: 'Resíduo Perigoso / Especial (Presença de Metais Pesados e Lâmpadas CCFL)',
      normasRegulamentadoras: [
        'Resolução CONAMA nº 401/2008 (Gerenciamento de pilhas e baterias)',
        'ABNT NBR 10004:2004 (Resíduos Sólidos - Classificação de Periculosidade)',
        'Lei nº 12.305/2010 (PNRS - Logística Reversa Obrigatória)',
      ],
      cuidadosAmbientais: [
        'Proteção contra Quebra da Tela: Monitores antigos CCFL contêm vapor de mercúrio tóxico; não quebre o painel sob nenhuma circunstância.',
        'Vidro com Chumbo: O vidro de telas CRT e painéis especiais não pode ser misturado com vidro comum de embalagens.',
        'Descontaminação Óptica: Filtros polarizadores e circuitos integrados devem ser separados mecanicamente.',
      ],
      passosDescarteCorreto: [
        '1. Não empilhar monitores pesados sobre telas para evitar estilhaçamento.',
        '2. Manter cabos de alimentação enrolados junto ao corpo do monitor.',
        '3. Embalar individualmente com plástico bolha ou papelão reforçado.',
        '4. Encaminhar para centros de desmontagem técnica e descarte de componentes perigosos Classe I.',
      ],
      destinacaoRecomendada: 'Empresa especializada em desmontagem de displays eletrônicos e descontaminação de mercúrio.',
    });
  }

  if (cat === 'impressora') {
    return anexarCamposCompatibilidade({
      categoria,
      titulo: 'Descarte de Impressoras e Multifuncionais (Químicos & Mecânicos)',
      classificacaoResiduo: 'Resíduo Eletroeletrônico com Passivo Químico (Pó de Toner e Tintas)',
      normasRegulamentadoras: [
        'ABNT NBR 16156:2013 (Manufatura reversa de eletrônicos)',
        'Programa Setorial de Logística Reversa de Suprimentos de Impressão',
        'Resolução CONAMA nº 358/2005 (Tratamento de resíduos químicos)',
      ],
      cuidadosAmbientais: [
        'Remoção Obrigatória de Toners/Cartuchos: O pó residual de toner contém carbono negro e resinas que podem causar danos pulmonares e contaminação do solo.',
        'Logística Reversa de Suprimentos: Devolva os cartuchos e toners nos canais autorizados do fabricante (HP Planet Partners, Lexmark, Epson, etc.).',
        'Separação de Motores e Plásticos: Carcaça de plástico ABS/poliestireno e eixos metálicos podem ser 95% reciclados.',
      ],
      passosDescarteCorreto: [
        '1. Abrir a tampa frontal e retirar todos os cartuchos de tinta, cilindros e cartuchos de toner.',
        '2. Limpar excessos de pó externo com pano seco (não usar aspirador doméstico comum).',
        '3. Descartar os suprimentos químicos em caixas de coleta de logística reversa de toners.',
        '4. Encaminhar o chassi e componentes mecânicos para reciclagem de sucata eletromecânica.',
      ],
      destinacaoRecomendada: 'Devolução de toners ao fabricante e destinação do chassi à reciclagem de REEE.',
    });
  }

  if (cat === 'celular' || cat === 'tablet') {
    return anexarCamposCompatibilidade({
      categoria,
      titulo: 'Descarte de Celulares e Tablets (Baterias de Lítio & LGPD)',
      classificacaoResiduo: 'Resíduo de Pequeno Porte com Bateria de Íon-Lítio (Risco de Incêndio)',
      normasRegulamentadoras: [
        'Acordo Setorial de Logística Reversa de Eletroeletrônicos (Decreto nº 10.240/2020)',
        'LGPD (Lei nº 13.709/2018 - Sanitização de dados de contas, fotos e credenciais corporativas)',
        'Norma ABNT NBR 16156 (Requisitos de segurança e integridade de acumuladores de lítio)',
      ],
      cuidadosAmbientais: [
        'Risco Térmico de Baterias: Baterias estufadas ou perfuradas podem entrar em ignição espontânea (thermal runaway).',
        'Apagamento Completo: Realizar "Restauração de Fábrica" com criptografia de armazenamento ativa antes de descartar.',
        'Recuperação de Minerais Raros: Celulares possuem alta concentração de cobalto, tântalo, ouro e prata na placa lógica.',
      ],
      passosDescarteCorreto: [
        '1. Remover chip SIM e cartões de memória microSD.',
        '2. Efetuar logout de todas as contas e restaurar as configurações originais de fábrica.',
        '3. Se a bateria estiver inchada, acondicionar em recipiente não condutivo antichamas (com areia ou vermiculita).',
        '4. Depositar em coletores autorizados de logística reversa (Operadoras, Green Eletron, etc.).',
      ],
      destinacaoRecomendada: 'Pontos de entrega voluntária (PEV) de eletroeletrônicos ou operadores de logística reversa Green Eletron.',
    });
  }

  if (cat === 'nobreak') {
    return anexarCamposCompatibilidade({
      categoria,
      titulo: 'Descarte de Nobreaks e Estabilizadores (Baterias de Chumbo-Ácido)',
      classificacaoResiduo: 'Resíduo Perigoso Classe I (Chumbo e Ácido Sulfúrico Corrosivo)',
      normasRegulamentadoras: [
        'Resolução CONAMA nº 401/2008 (Obrigatoriedade de devolução aos fabricantes de acumuladores chumbo-ácido)',
        'IBAMA / Lei nº 9.605/1998 (Crimes Ambientais por descarte irregular de ácido e metais pesados)',
      ],
      cuidadosAmbientais: [
        'Perigo Severo de Contaminação: O ácido sulfúrico contamina lençóis freáticos e o chumbo causa saturnismo (doença neurológica irreversível).',
        'Proibição Absoluta de Aterro: Jamais descarte em aterro sanitário ou sucata informal sem licença do órgão ambiental estadual (CETESB/INEA/etc.).',
        'Reciclagem de Transformadores: Os transformadores internos de cobre/ferro têm valor econômico elevado e devem ser desmontados por empresa licenciada.',
      ],
      passosDescarteCorreto: [
        '1. Desligar a chave traseira e desconectar todos os equipamentos e tomadas.',
        '2. Abrir o compartimento e retirar os terminais da bateria com ferramentas isoladas.',
        '3. Entregar as baterias de chumbo-ácido em revendedores autorizados ou recicladores com MTR/CDF.',
        '4. Enviar a estrutura eletrônica e gabinete para reciclagem de REEE.',
      ],
      destinacaoRecomendada: 'Cadeia de reciclagem homologada pelo IBAMA com foco em baterias chumbo-ácido e cobre.',
    });
  }

  if (cat === 'projetor') {
    return anexarCamposCompatibilidade({
      categoria,
      titulo: 'Descarte de Projetores (Lâmpadas de Vapor de Mercúrio & Lentes)',
      classificacaoResiduo: 'Resíduo com Componente Perigoso (Lâmpada de Alta Pressão)',
      normasRegulamentadoras: [
        'Lei nº 12.305/2010 (PNRS)',
        'Resolução CONAMA nº 401/2008 e NBR 10004 (Controle de mercúrio)',
      ],
      cuidadosAmbientais: [
        'Vapor de Mercúrio: Lâmpadas de alta pressão dos projetores tradicionais não podem ser rompidas.',
        'Acondicionamento Rígido: A lâmpada deve ser removida antes do envio da carcaça para sucata comum.',
      ],
      passosDescarteCorreto: [
        '1. Aguardar o resfriamento completo do bloco óptico.',
        '2. Abrir o compartimento da lâmpada e desencaixar o módulo com cuidado.',
        '3. Guardar a lâmpada em embalagem rígida identificada como "Resíduo Perigoso com Mercúrio".',
        '4. Enviar o restante do corpo do projetor (lentes, placas, coolers) para reciclagem de eletroeletrônicos.',
      ],
      destinacaoRecomendada: 'Descontaminação de lâmpadas de mercúrio por processo térmico e reciclagem da eletrônica.',
    });
  }

  // Categoria padrão / outros / equipamentos laboratoriais
  return anexarCamposCompatibilidade({
    categoria: categoria || 'outro',
    titulo: `Descarte Técnico e Ambiental - ${categoria || 'Equipamento'}`,
    classificacaoResiduo: 'Resíduo Eletroeletrônico ou Patrimonial (PNRS)',
    normasRegulamentadoras: [
      'Lei nº 12.305/2010 (Política Nacional de Resíduos Sólidos)',
      'ABNT NBR 16156:2013 (Manufatura reversa e rastreabilidade)',
      'Normas de Vigilância Sanitária e Descontaminação (quando aplicável a equipamentos laboratoriais)',
    ],
    cuidadosAmbientais: [
      'Descontaminação Prévia: Se o equipamento teve contato com reagentes biológicos ou químicos de laboratório, deve ser emitido um Laudo de Descontaminação.',
      'Segregação de Componentes: Separar plásticos, metais ferrosos e placas de circuito impresso.',
      'Destinação Rastreável: Exigir Certificado de Destinação Final (CDF) ou Manifesto de Transporte de Resíduos (MTR).',
    ],
    passosDescarteCorreto: [
      '1. Desconectar de quaisquer fontes de alimentação, água, gases ou fluidos.',
      '2. Realizar higienização externa e anexar etiqueta de "Equipamento Descontaminado para Descarte".',
      '3. Retirar pilhas, baterias e elementos químicos agregados.',
      '4. Registrar a saída no controle patrimonial e encaminhar ao gestor de resíduos ambientais.',
    ],
    destinacaoRecomendada: 'Empresa licenciada de gestão ambiental e manufatura reversa de resíduos laboratoriais/eletrônicos.',
  });
};

