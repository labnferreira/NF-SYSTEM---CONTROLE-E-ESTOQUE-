import {
  ColetaAtendimento,
  ColetaAmostraItem,
  FiltrosColeta,
  NovoAtendimentoColetaInput,
  StatusColeta,
} from '../types/coleta';

const STORAGE_KEY = 'labstock.coletas.v2';

export const recalcularStatusColeta = (amostras: ColetaAmostraItem[]): {
  status: StatusColeta;
  totalAmostras: number;
  amostrasConfirmadas: number;
} => {
  const total = amostras.length;
  const confirmadas = amostras.filter((a) => a.bipadoConfirmacao).length;
  const temFaltante = amostras.some((a) => a.statusItem === 'faltante');

  if (temFaltante) {
    return {
      status: 'faltante',
      totalAmostras: total,
      amostrasConfirmadas: confirmadas,
    };
  }

  if (total > 0 && confirmadas === total) {
    return {
      status: 'confirmado',
      totalAmostras: total,
      amostrasConfirmadas: confirmadas,
    };
  }

  return {
    status: 'pendente',
    totalAmostras: total,
    amostrasConfirmadas: confirmadas,
  };
};

export const obterColetas = (): ColetaAtendimento[] => {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

export const salvarColetas = (lista: ColetaAtendimento[]): void => {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(lista));
    window.dispatchEvent(new CustomEvent('labstock:coletas-atualizadas', { detail: lista }));
  } catch (err) {
    console.error('Erro ao salvar coletas no localStorage:', err);
  }
};

export const limparTodasColetas = (): ColetaAtendimento[] => {
  salvarColetas([]);
  return [];
};

export const obterColetaPorId = (id: string): ColetaAtendimento | undefined => {
  const todas = obterColetas();
  return todas.find((c) => c.id === id);
};

export const obterColetaPorCodigo = (codigo: string): ColetaAtendimento | undefined => {
  const todas = obterColetas();
  const cNorm = String(codigo || '').trim().toLowerCase();
  return todas.find((c) => c.codigo.toLowerCase() === cNorm);
};

export const obterColetaPorCodigoBarras = (codigoBarras: string): {
  coleta?: ColetaAtendimento;
  amostra?: ColetaAmostraItem;
} => {
  const todas = obterColetas();
  const barcodeNorm = String(codigoBarras || '').trim().toLowerCase();
  for (const c of todas) {
    const am = c.amostras.find((a) => a.codigoBarrasEtiqueta.trim().toLowerCase() === barcodeNorm);
    if (am) {
      return { coleta: c, amostra: am };
    }
  }
  return {};
};

export const salvarNovoAtendimento = (input: NovoAtendimentoColetaInput): ColetaAtendimento => {
  const todas = obterColetas();
  const agoraIso = new Date().toISOString();
  const novoId = `col-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

  // Normalizar lista de códigos de barras (eliminar duplicados e vazios)
  const codigos = Array.from(
    new Set(
      input.codigosBarras
        .map((c) => c.trim())
        .filter(Boolean)
    )
  );

  const amostrasItems: ColetaAmostraItem[] = codigos.map((cod, idx) => ({
    id: `am-${Date.now()}-${idx}`,
    coletaId: novoId,
    codigoBarrasEtiqueta: cod,
    bipadoRegistro: true,
    dataHoraRegistro: agoraIso,
    bipadoConfirmacao: false,
    statusItem: 'pendente',
  }));

  const { status, totalAmostras, amostrasConfirmadas } = recalcularStatusColeta(amostrasItems);

  const novoAtendimento: ColetaAtendimento = {
    id: novoId,
    codigo: input.codigo.trim(),
    data: input.data.trim(),
    pacienteNome: `Comanda #${input.codigo.trim()}`,
    unidade: (input.unidade || 'MTZ').trim().toUpperCase(),
    coletadora: input.coletadora.trim() || 'Não informado',
    conferente: undefined,
    status,
    amostras: amostrasItems,
    totalAmostras,
    amostrasConfirmadas,
    criadoEm: agoraIso,
    atualizadoEm: agoraIso,
  };

  const novaLista = [novoAtendimento, ...todas];
  salvarColetas(novaLista);
  return novoAtendimento;
};

export const confirmarBipagemAmostra = (
  codigoBarras: string,
  conferenteNome: string
): { sucesso: boolean; mensagem: string; coleta?: ColetaAtendimento; amostra?: ColetaAmostraItem } => {
  const todas = obterColetas();
  const barcodeNorm = String(codigoBarras || '').trim().toLowerCase();
  if (!barcodeNorm) {
    return { sucesso: false, mensagem: 'Código de barras vazio.' };
  }

  let encontradaColetaIdx = -1;
  let encontradaAmostraIdx = -1;

  for (let i = 0; i < todas.length; i++) {
    const amIdx = todas[i].amostras.findIndex(
      (a) => a.codigoBarrasEtiqueta.trim().toLowerCase() === barcodeNorm
    );
    if (amIdx !== -1) {
      encontradaColetaIdx = i;
      encontradaAmostraIdx = amIdx;
      break;
    }
  }

  if (encontradaColetaIdx === -1 || encontradaAmostraIdx === -1) {
    return {
      sucesso: false,
      mensagem: `Etiqueta "${codigoBarras}" não encontrada em nenhuma comanda.`,
    };
  }

  const coleta = todas[encontradaColetaIdx];
  const amostra = coleta.amostras[encontradaAmostraIdx];
  const agoraIso = new Date().toISOString();

  // Se já estava confirmada
  const jaConfirmada = amostra.bipadoConfirmacao;

  // Atualizar a amostra conferida
  const amostrasAtualizadas = [...coleta.amostras];
  amostrasAtualizadas[encontradaAmostraIdx] = {
    ...amostra,
    bipadoConfirmacao: true,
    dataHoraConfirmacao: agoraIso,
    conferenteNome: conferenteNome || 'Conferente',
    statusItem: 'coletado',
  };

  const { status, totalAmostras, amostrasConfirmadas } = recalcularStatusColeta(amostrasAtualizadas);

  const coletaAtualizada: ColetaAtendimento = {
    ...coleta,
    conferente: conferenteNome || coleta.conferente || 'Conferente',
    amostras: amostrasAtualizadas,
    status,
    totalAmostras,
    amostrasConfirmadas,
    atualizadoEm: agoraIso,
  };

  todas[encontradaColetaIdx] = coletaAtualizada;
  salvarColetas(todas);

  return {
    sucesso: true,
    mensagem: jaConfirmada
      ? `Etiqueta "${amostra.codigoBarrasEtiqueta}" já havia sido confirmada anteriormente (${amostrasConfirmadas}/${totalAmostras}).`
      : `Etiqueta "${amostra.codigoBarrasEtiqueta}" da comanda ${coleta.codigo} confirmada com sucesso! (${amostrasConfirmadas}/${totalAmostras} amostras recebidas)`,
    coleta: coletaAtualizada,
    amostra: amostrasAtualizadas[encontradaAmostraIdx],
  };
};

export const marcarAmostraFaltante = (
  coletaId: string,
  amostraId: string,
  motivo: string,
  conferenteNome: string
): { sucesso: boolean; mensagem: string; coleta?: ColetaAtendimento } => {
  const todas = obterColetas();
  const cIdx = todas.findIndex((c) => c.id === coletaId);
  if (cIdx === -1) {
    return { sucesso: false, mensagem: 'Atendimento de coleta não encontrado.' };
  }

  const coleta = todas[cIdx];
  const amIdx = coleta.amostras.findIndex((a) => a.id === amostraId);
  if (amIdx === -1) {
    return { sucesso: false, mensagem: 'Amostra não encontrada na comanda.' };
  }

  const agoraIso = new Date().toISOString();
  const amostrasAtualizadas = [...coleta.amostras];
  amostrasAtualizadas[amIdx] = {
    ...amostrasAtualizadas[amIdx],
    bipadoConfirmacao: false,
    statusItem: 'faltante',
    motivoFalta: motivo || 'Amostra não recebida / não coletada',
    conferenteNome: conferenteNome || coleta.conferente,
  };

  const { status, totalAmostras, amostrasConfirmadas } = recalcularStatusColeta(amostrasAtualizadas);

  const coletaAtualizada: ColetaAtendimento = {
    ...coleta,
    status,
    totalAmostras,
    amostrasConfirmadas,
    conferente: conferenteNome || coleta.conferente,
    atualizadoEm: agoraIso,
  };

  todas[cIdx] = coletaAtualizada;
  salvarColetas(todas);

  return {
    sucesso: true,
    mensagem: `Etiqueta "${amostrasAtualizadas[amIdx].codigoBarrasEtiqueta}" da comanda ${coleta.codigo} marcada como FALTANTE.`,
    coleta: coletaAtualizada,
  };
};

export const reverterParaPendente = (
  coletaId: string,
  amostraId: string
): { sucesso: boolean; mensagem: string; coleta?: ColetaAtendimento } => {
  const todas = obterColetas();
  const cIdx = todas.findIndex((c) => c.id === coletaId);
  if (cIdx === -1) {
    return { sucesso: false, mensagem: 'Atendimento de coleta não encontrado.' };
  }

  const coleta = todas[cIdx];
  const amIdx = coleta.amostras.findIndex((a) => a.id === amostraId);
  if (amIdx === -1) {
    return { sucesso: false, mensagem: 'Amostra não encontrada.' };
  }

  const agoraIso = new Date().toISOString();
  const amostrasAtualizadas = [...coleta.amostras];
  amostrasAtualizadas[amIdx] = {
    ...amostrasAtualizadas[amIdx],
    bipadoConfirmacao: false,
    statusItem: 'pendente',
    motivoFalta: undefined,
  };

  const { status, totalAmostras, amostrasConfirmadas } = recalcularStatusColeta(amostrasAtualizadas);

  const coletaAtualizada: ColetaAtendimento = {
    ...coleta,
    status,
    totalAmostras,
    amostrasConfirmadas,
    atualizadoEm: agoraIso,
  };

  todas[cIdx] = coletaAtualizada;
  salvarColetas(todas);

  return {
    sucesso: true,
    mensagem: 'Status da etiqueta retornado para pendente.',
    coleta: coletaAtualizada,
  };
};

export const filtrarColetas = (
  lista: ColetaAtendimento[],
  filtros: FiltrosColeta
): ColetaAtendimento[] => {
  const cNorm = (v: string) => String(v || '').trim().toLowerCase();

  const fCodigo = cNorm(filtros.codigo);
  const fData = cNorm(filtros.data);
  const fEtiquetas = cNorm(filtros.etiquetas);
  const fUnidade = cNorm(filtros.unidade);
  const fStatus = cNorm(filtros.status);
  const fColetadora = cNorm(filtros.coletadora);

  return lista.filter((item) => {
    if (fCodigo && !cNorm(item.codigo).includes(fCodigo)) return false;
    if (fData && !cNorm(item.data).includes(fData)) return false;
    if (fEtiquetas) {
      const resumoContagem = `${item.amostrasConfirmadas}/${item.totalAmostras}`;
      const matchContagem = resumoContagem.includes(fEtiquetas);
      const matchBarcode = item.amostras.some((a) =>
        cNorm(a.codigoBarrasEtiqueta).includes(fEtiquetas)
      );
      if (!matchContagem && !matchBarcode) return false;
    }
    if (fUnidade && !cNorm(item.unidade).includes(fUnidade)) return false;
    if (fStatus && !cNorm(item.status).includes(fStatus)) return false;
    if (fColetadora) {
      const matchColetadora = cNorm(item.coletadora).includes(fColetadora);
      const matchConferente = cNorm(item.conferente || '').includes(fColetadora);
      if (!matchColetadora && !matchConferente) return false;
    }
    return true;
  });
};

const normalizarSemAcento = (valor: string) =>
  String(valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();

export const isCargoResponsavelColeta = (organizationalLevel?: string | null): boolean => {
  const nivel = normalizarSemAcento(organizationalLevel || '');
  if (!nivel) return false;

  // Técnico de Unidade não entra na seleção de responsável pela coleta
  if (nivel.includes('tecnico de unidade')) return false;

  return (
    nivel.includes('tecnico de lab') ||
    nivel.includes('tecnico de analises clinicas') ||
    nivel.includes('aux. laboratorio') ||
    nivel.includes('aux. de laboratorio') ||
    nivel.includes('auxiliar de laboratorio') ||
    nivel.includes('coordenador do setor tecnico') ||
    nivel.includes('analista de nivel superior')
  );
};

export interface UsuarioResponsavelColeta {
  nome: string;
  email?: string;
  organizationalLevel?: string;
  unidadeSlug?: string;
}

export const filtrarUsuariosResponsaveisColeta = <T extends UsuarioResponsavelColeta>(
  usuarios: T[]
): T[] => {
  if (!Array.isArray(usuarios)) return [];
  return usuarios.filter(
    (u) => Boolean(String(u?.nome || '').trim()) && isCargoResponsavelColeta(u.organizationalLevel)
  );
};

