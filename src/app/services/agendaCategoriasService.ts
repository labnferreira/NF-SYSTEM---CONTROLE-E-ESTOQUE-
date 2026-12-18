export interface CategoriaAgendaCustomizada {
  id: string;
  nome: string;
  emoji: string;
  prefixo: string;
}

const STORAGE_KEY = 'nf_agenda_categorias_customizadas';

export function listarCategoriasAgendaCustomizadas(): CategoriaAgendaCustomizada[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function salvarCategoriaAgendaCustomizada(
  nome: string,
  emoji = '📅'
): CategoriaAgendaCustomizada {
  const atuais = listarCategoriasAgendaCustomizadas();
  const slug = nome
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  const id = `custom_${slug || Date.now()}`;
  const prefixo = (slug.slice(0, 3) || 'AG').toUpperCase();
  const nova: CategoriaAgendaCustomizada = {
    id,
    nome: nome.trim(),
    emoji: emoji || '📅',
    prefixo,
  };
  const atualizadas = [...atuais.filter((c) => c.id !== id), nova];
  localStorage.setItem(STORAGE_KEY, JSON.stringify(atualizadas));
  return nova;
}

export function removerCategoriaAgendaCustomizada(id: string): void {
  const atuais = listarCategoriasAgendaCustomizadas().filter((c) => c.id !== id);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(atuais));
}
