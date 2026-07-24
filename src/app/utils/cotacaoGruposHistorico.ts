import type { CotacaoFinalPdfItem, CotacaoPdfBibliotecaItem } from '../types/cotacao';

export type CotacaoGrupoHistoricoRegistro = {
  id: string;
  nome: string;
  fornecedorNome: string;
  cotacaoPdfId: string;
  cotacaoPdfNome: string;
  createdAt: string;
  valorTotal: string;
  status: string;
  itensSelecionados: number;
  itens: CotacaoGrupoHistoricoRegistroItem[];
};

export type CotacaoGrupoHistoricoRegistroItem = {
  id: string;
  nomeProduto: string;
  quantidade: string;
  unidade: string;
  valorUnitario: string;
  valorPorUnidade: string;
  valorTotal: string;
};

export type CotacaoGrupoHistoricoItem = {
  grupoId: string;
  grupoNome: string;
  subgrupoId: string;
  subgrupoNome: string;
  cotacoes: CotacaoGrupoHistoricoRegistro[];
};

const parseNumeroBrasileiro = (value: string) => {
  const normalized = String(value || '')
    .replace(/\s+/g, '')
    .replace(/\./g, '')
    .replace(',', '.');
  const parsed = Number.parseFloat(normalized);
  return Number.isFinite(parsed) ? parsed : 0;
};

const formatarMoedaBrasileira = (value: number) =>
  value.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const formatarValorUnitarioBrasileiro = (value: number) =>
  value.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  });

export const listarCotacoesFinaisPorGrupo = (
  preVisualizacoes: CotacaoPdfBibliotecaItem[],
  cotacoesFinais: CotacaoFinalPdfItem[],
): CotacaoGrupoHistoricoItem[] => {
  const previewPorId = new Map(preVisualizacoes.map((preview) => [preview.id, preview]));
  const grupos = new Map<string, CotacaoGrupoHistoricoItem>();
  const registrarCotacaoNoGrupo = (
    grupoId: string,
    grupoNome: string,
    preview: CotacaoPdfBibliotecaItem,
    cotacao: CotacaoFinalPdfItem,
    itensDoGrupo: CotacaoFinalPdfItem['itensSelecionados'],
  ) => {
    if (itensDoGrupo.length === 0) return;

    const valorTotalGrupo = formatarMoedaBrasileira(
      itensDoGrupo.reduce((acc, item) => {
        const valorTotal = parseNumeroBrasileiro(item.valorTotal);
        if (valorTotal > 0) return acc + valorTotal;

        const valorUnitario = parseNumeroBrasileiro(item.valorUnitario);
        const quantidade = parseNumeroBrasileiro(item.quantidade);
        return valorUnitario > 0 && quantidade > 0 ? acc + valorUnitario * quantidade : acc;
      }, 0),
    );
    const itens = itensDoGrupo.map((item) => {
      const valorUnitarioNumero = parseNumeroBrasileiro(item.valorUnitario);
      const unidadeConteudoNumero = parseNumeroBrasileiro(item.unidadeConteudo || '');

      return {
        id: item.id,
        nomeProduto: item.nomeProduto,
        quantidade: item.quantidade,
        unidade: item.unidade,
        valorUnitario: item.valorUnitario,
        valorPorUnidade:
          valorUnitarioNumero > 0 && unidadeConteudoNumero > 0
            ? formatarValorUnitarioBrasileiro(valorUnitarioNumero / unidadeConteudoNumero)
            : '-',
        valorTotal: item.valorTotal,
      } satisfies CotacaoGrupoHistoricoRegistroItem;
    });
    const existente = grupos.get(grupoId);
    const registro: CotacaoGrupoHistoricoRegistro = {
      id: cotacao.id,
      nome: cotacao.nome,
      fornecedorNome: cotacao.fornecedorNome,
      cotacaoPdfId: cotacao.cotacaoPdfId,
      cotacaoPdfNome: cotacao.cotacaoPdfNome,
      createdAt: cotacao.createdAt,
      valorTotal: valorTotalGrupo,
      status: cotacao.status,
      itensSelecionados: itensDoGrupo.length,
      itens,
    };

    if (!existente) {
      grupos.set(grupoId, {
        grupoId,
        grupoNome,
        subgrupoId: preview.subgrupo.id,
        subgrupoNome: preview.subgrupo.nome,
        cotacoes: [registro],
      });
      return;
    }

    existente.cotacoes.push(registro);
  };

  for (const cotacao of cotacoesFinais) {
    const preview = previewPorId.get(cotacao.cotacaoPdfId);
    if (!preview) continue;

    const gruposDaBase = new Set(
      preview.subgrupo.grupos.map((grupo) => String(grupo.nome || '').trim()).filter(Boolean),
    );

    for (const grupo of preview.subgrupo.grupos) {
      const itensDoGrupo = cotacao.itensSelecionados.filter(
        (item) => String(item.grupo || '').trim() === String(grupo.nome || '').trim(),
      );
      registrarCotacaoNoGrupo(grupo.id, grupo.nome, preview, cotacao, itensDoGrupo);
    }

    const itensSemGrupo = cotacao.itensSelecionados.filter((item) => {
      const grupoAtual = String(item.grupo || '').trim();
      return !grupoAtual || !gruposDaBase.has(grupoAtual);
    });

    registrarCotacaoNoGrupo(
      `sem-grupo-${preview.subgrupo.id}`,
      'Sem grupo vinculado',
      preview,
      cotacao,
      itensSemGrupo,
    );
  }

  return Array.from(grupos.values())
    .map((grupo) => ({
      ...grupo,
      cotacoes: grupo.cotacoes.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    }))
    .sort((a, b) => a.grupoNome.localeCompare(b.grupoNome, 'pt-BR'));
};
