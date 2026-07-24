export interface Unidade {
  id: string;
  slug: string;
  nome: string;
  email: string;
  cidade: string;
  estado?: string;
  createdAt?: string;
}

export const UNIDADES: Unidade[] = [];

export function getUnidadeBySlug(slug: string): Unidade | undefined {
  return UNIDADES.find(u => u.slug === slug);
}

export function getUnidadeByEmail(email: string): Unidade | undefined {
  return UNIDADES.find(u => u.email === email);
}
