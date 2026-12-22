import { EstoqueGrupo, normalizarPalavrasChave } from './estoqueConfiguracoesApi';

export type ItemSolicitacaoComGrupo = {
  id: string;
  produto: string;
  codigo?: string;
  unidade?: string;
  quantidade: number;
  grupoOriginalNome?: string;
  grupoOriginalCodigo?: string;
};

export type ProdutoReferenciaGrupo = {
  nome?: string;
  grupoId?: string;
  grupo?: string;
};

const normalizarTextoComparacao = (valor?: string | null): string =>
  String(valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const extrairGrupoIdDoCodigo = (codigo?: string | null): string => {
  const raw = String(codigo || '').trim();
  if (raw.toLowerCase().startsWith('grupo:')) {
    return raw.slice(6).trim();
  }
  return '';
};

/**
 * Identifica se um item de solicitação refere-se a um grupo antigo que foi unificado
 * em outro grupo ativo, retornando o grupo de destino correspondente.
 */
export function identificarGrupoDestinoUnificado(
  item: Pick<ItemSolicitacaoComGrupo, 'produto' | 'codigo'>,
  grupos: EstoqueGrupo[],
  produtosCentral: ProdutoReferenciaGrupo[] = [],
): { grupoDestino: EstoqueGrupo | null; foiUnificado: boolean } {
  if (!Array.isArray(grupos) || grupos.length === 0) {
    return { grupoDestino: null, foiUnificado: false };
  }

  const grupoIdAntigo = extrairGrupoIdDoCodigo(item.codigo);
  const nomeAntigoNorm = normalizarTextoComparacao(item.produto);

  // 1. Se o grupo já existe normalmente pelo ID, não houve unificação
  if (grupoIdAntigo) {
    const ativoPorId = grupos.find((g) => String(g.id || '').trim() === grupoIdAntigo);
    if (ativoPorId) {
      return { grupoDestino: ativoPorId, foiUnificado: false };
    }
  }

  // 2. Procura registro explícito de unificação (gruposUnificadosOrigem) pelo ID ou nome antigo
  for (const g of grupos) {
    const origens = Array.isArray(g.gruposUnificadosOrigem) ? g.gruposUnificadosOrigem : [];
    const bateuOrigem = origens.some((orig) => {
      const origId = String(orig?.id || '').trim();
      const origNomeNorm = normalizarTextoComparacao(orig?.nome);
      return (
        (Boolean(grupoIdAntigo) && origId === grupoIdAntigo) ||
        (Boolean(nomeAntigoNorm) && origNomeNorm === nomeAntigoNorm)
      );
    });
    if (bateuOrigem) {
      return { grupoDestino: g, foiUnificado: true };
    }
  }

  // Se não havia prefixo "grupo:", verifica se já corresponde exatamente a um grupo ativo pelo nome
  if (!grupoIdAntigo && nomeAntigoNorm) {
    const ativoPorNome = grupos.find(
      (g) => normalizarTextoComparacao(g.nome) === nomeAntigoNorm,
    );
    if (ativoPorNome) {
      return { grupoDestino: ativoPorNome, foiUnificado: false };
    }
  }

  // 3. Fallback para unificações já feitas anteriormente:
  // o grupo antigo não existe mais, mas seu nome foi mesclado nas palavras-chave do grupo destino
  if (nomeAntigoNorm) {
    const porPalavraChaveExata = grupos.find((g) => {
      const palavras = normalizarPalavrasChave(g.palavrasChave);
      return palavras.some((p) => normalizarTextoComparacao(p) === nomeAntigoNorm);
    });
    if (porPalavraChaveExata) {
      return { grupoDestino: porPalavraChaveExata, foiUnificado: true };
    }

    // 4. Fallback por produtos do estoque central que carregam o nome antigo e agora pertencem a um grupo ativo
    if (Array.isArray(produtosCentral) && produtosCentral.length > 0) {
      const gruposPorId = new Map(grupos.map((g) => [String(g.id || '').trim(), g]));
      const contagemPorGrupo = new Map<string, number>();

      for (const prod of produtosCentral) {
        const pGrupoId = String(prod?.grupoId || '').trim();
        if (!pGrupoId || !gruposPorId.has(pGrupoId)) continue;
        const pNomeNorm = normalizarTextoComparacao(prod?.nome);
        if (
          pNomeNorm &&
          (pNomeNorm === nomeAntigoNorm ||
            pNomeNorm.includes(nomeAntigoNorm) ||
            nomeAntigoNorm.includes(pNomeNorm))
        ) {
          contagemPorGrupo.set(pGrupoId, (contagemPorGrupo.get(pGrupoId) || 0) + 1);
        }
      }

      if (contagemPorGrupo.size === 1) {
        const [unicoGrupoId] = Array.from(contagemPorGrupo.keys());
        const destino = gruposPorId.get(unicoGrupoId) || null;
        if (destino) {
          return { grupoDestino: destino, foiUnificado: true };
        }
      }
    }
  }

  return { grupoDestino: null, foiUnificado: false };
}

/**
 * Ajusta automaticamente uma lista de itens de solicitação quando algum grupo antigo
 * foi unificado em outro grupo ativo.
 */
export function resolverItensSolicitacaoComGrupos<T extends ItemSolicitacaoComGrupo>(
  itens: T[],
  grupos: EstoqueGrupo[],
  produtosCentral: ProdutoReferenciaGrupo[] = [],
): T[] {
  if (!Array.isArray(itens) || itens.length === 0 || !Array.isArray(grupos) || grupos.length === 0) {
    return itens;
  }

  return itens.map((item) => {
    const { grupoDestino, foiUnificado } = identificarGrupoDestinoUnificado(
      item,
      grupos,
      produtosCentral,
    );
    if (!foiUnificado || !grupoDestino) {
      return item;
    }

    const nomeOriginal = item.grupoOriginalNome || item.produto;
    const codigoOriginal = item.grupoOriginalCodigo || item.codigo;

    return {
      ...item,
      produto: grupoDestino.nome,
      codigo: `grupo:${grupoDestino.id}`,
      unidade: grupoDestino.unidade || item.unidade,
      grupoOriginalNome:
        normalizarTextoComparacao(nomeOriginal) !== normalizarTextoComparacao(grupoDestino.nome)
          ? nomeOriginal
          : item.grupoOriginalNome,
      grupoOriginalCodigo: codigoOriginal,
    };
  });
}
