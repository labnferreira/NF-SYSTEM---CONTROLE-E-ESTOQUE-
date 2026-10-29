import type { CotacaoFinalPdfItem, CotacaoPdfBibliotecaItem } from '../types/cotacao';

export type CotacaoHistoricoRegistroItem = {
  id: string;
  nomeProduto: string;
  quantidade: string;
  unidade: string;
  fabricante?: string;
  grupo?: string;
  valorUnitario: string;
  valorPorUnidade: string;
  valorTotal: string;
};

export type CotacaoHistoricoItem = {
  id: string;
  cotacaoPdfId: string;
  nome: string;
  numeroCotacao: string;
  subgrupoNome: string;
  fornecedorNome: string;
  responsavelNome: string;
  createdAt: string;
  pedidoRealizadoEm: string;
  valorTotal: string;
  status: string;
  totalItens: number;
  itens: CotacaoHistoricoRegistroItem[];
  pdfDataUrl?: string;
  pdfNomeArquivo?: string;
  justificativasNaoCotados?: Record<string, string>;
  observacoes?: string;
};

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

  // Inclui também cotações da biblioteca que foram marcadas como "pedido_realizado" ou "pedido_recebido"
  for (const preview of preVisualizacoes) {
    if (preview.status !== 'pedido_realizado' && preview.status !== 'pedido_recebido') continue;

    // Evita duplicar se já existir uma cotacaoFinal vinculada a esta pré-visualização
    const jaTemCotacaoFinal = cotacoesFinais.some((c) => c.cotacaoPdfId === preview.id);
    if (jaTemCotacaoFinal) continue;

    for (const grupo of preview.subgrupo.grupos || []) {
      const itensDoGrupo: CotacaoGrupoHistoricoRegistroItem[] = [
        {
          id: `${preview.id}-${grupo.id}`,
          nomeProduto: grupo.nome,
          quantidade: String(grupo.quantidadeSolicitada ?? grupo.totalAtual ?? 1),
          unidade: grupo.unidade || grupo.unidadeConteudo || 'UN',
          valorUnitario: '-',
          valorPorUnidade: '-',
          valorTotal: '-',
        },
      ];

      const registro: CotacaoGrupoHistoricoRegistro = {
        id: `${preview.id}-${grupo.id}`,
        nome: preview.nome,
        fornecedorNome: String(preview.pedidoRealizadoPor || preview.createdByName || 'Pedido Realizado'),
        cotacaoPdfId: preview.id,
        cotacaoPdfNome: preview.nome,
        createdAt: preview.pedidoRealizadoEm || preview.updatedAt || preview.createdAt,
        valorTotal: preview.cotacaoFinalVinculada?.valorTotal || '0,00',
        status: 'pedido_realizado',
        itensSelecionados: 1,
        itens: itensDoGrupo,
      };

      const existente = grupos.get(grupo.id);
      if (!existente) {
        grupos.set(grupo.id, {
          grupoId: grupo.id,
          grupoNome: grupo.nome,
          subgrupoId: preview.subgrupo.id,
          subgrupoNome: preview.subgrupo.nome,
          cotacoes: [registro],
        });
      } else {
        const jaExiste = existente.cotacoes.some((c) => c.id === registro.id || c.cotacaoPdfId === preview.id);
        if (!jaExiste) {
          existente.cotacoes.push(registro);
        }
      }
    }
  }

  return Array.from(grupos.values())
    .map((grupo) => ({
      ...grupo,
      cotacoes: grupo.cotacoes.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    }))
    .sort((a, b) => a.grupoNome.localeCompare(b.grupoNome, 'pt-BR'));
};

export const listarCotacoesHistorico = (
  preVisualizacoes: CotacaoPdfBibliotecaItem[],
  cotacoesFinais: CotacaoFinalPdfItem[],
): CotacaoHistoricoItem[] => {
  const previewPorId = new Map(preVisualizacoes.map((p) => [p.id, p]));
  const cotacoesMap = new Map<string, CotacaoHistoricoItem>();

  // 1. Processa cotações finalizadas
  for (const final of cotacoesFinais) {
    if (final.status !== 'finalizada' && final.status !== 'pedido_realizado') continue;
    const preview = final.cotacaoPdfId ? previewPorId.get(final.cotacaoPdfId) : undefined;
    const itens: CotacaoHistoricoRegistroItem[] = (final.itensSelecionados || []).map((item) => {
      const vlUnit = parseNumeroBrasileiro(item.valorUnitario);
      const conteudo = parseNumeroBrasileiro(item.unidadeConteudo || '');
      return {
        id: item.id,
        nomeProduto: item.nomeProduto,
        quantidade: item.quantidade,
        unidade: item.unidade,
        fabricante: item.fabricante || '',
        grupo: item.grupo || '',
        valorUnitario: item.valorUnitario || '-',
        valorPorUnidade:
          vlUnit > 0 && conteudo > 0
            ? formatarValorUnitarioBrasileiro(vlUnit / conteudo)
            : '-',
        valorTotal: item.valorTotal || '-',
      };
    });

    cotacoesMap.set(final.id, {
      id: final.id,
      cotacaoPdfId: final.cotacaoPdfId || final.id,
      nome: final.nome,
      numeroCotacao: preview?.config?.numeroCotacao || '',
      subgrupoNome: preview?.subgrupo?.nome || final.cotacaoPdfNome || '',
      fornecedorNome: final.fornecedorNome || 'Não informado',
      responsavelNome: final.fornecedorNome || 'Não informado',
      createdAt: final.createdAt,
      pedidoRealizadoEm: final.updatedAt || final.createdAt,
      valorTotal: final.valorTotalSelecionado || '0,00',
      status: final.status,
      totalItens: itens.length,
      itens,
      pdfDataUrl: final.pdfCompiladoDataUrl || final.pdfDataUrl,
      pdfNomeArquivo: final.pdfCompiladoNomeArquivo || final.pdfNomeArquivo,
    });
  }

  // 2. Processa cotações da biblioteca com status 'pedido_realizado' ou 'pedido_recebido'
  for (const preview of preVisualizacoes) {
    if (preview.status !== 'pedido_realizado' && preview.status !== 'pedido_recebido') continue;

    const jaCadastrada = Array.from(cotacoesMap.values()).find(
      (c) => c.cotacaoPdfId === preview.id || c.id === preview.id,
    );
    if (jaCadastrada) {
      if (!jaCadastrada.numeroCotacao && preview.config?.numeroCotacao) {
        jaCadastrada.numeroCotacao = preview.config.numeroCotacao;
      }
      if (preview.pedidoRealizadoPor && !jaCadastrada.responsavelNome) {
        jaCadastrada.responsavelNome = preview.pedidoRealizadoPor;
      }
      continue;
    }

    const itens: CotacaoHistoricoRegistroItem[] = (preview.subgrupo?.grupos || []).map((grupo) => ({
      id: `${preview.id}-${grupo.id}`,
      nomeProduto: grupo.nome,
      quantidade: String(grupo.quantidadeSolicitada ?? grupo.totalAtual ?? 1),
      unidade: grupo.unidade || grupo.unidadeConteudo || 'UN',
      fabricante: '',
      grupo: grupo.descricao || grupo.nome,
      valorUnitario: '-',
      valorPorUnidade: '-',
      valorTotal: '-',
    }));

    cotacoesMap.set(preview.id, {
      id: preview.id,
      cotacaoPdfId: preview.id,
      nome: preview.nome,
      numeroCotacao: preview.config?.numeroCotacao || '',
      subgrupoNome: preview.subgrupo?.nome || '',
      fornecedorNome: preview.pedidoRealizadoPor || 'Pedido Realizado',
      responsavelNome: preview.pedidoRealizadoPor || preview.createdByName || 'Não informado',
      createdAt: preview.createdAt,
      pedidoRealizadoEm: preview.pedidoRealizadoEm || preview.updatedAt || preview.createdAt,
      valorTotal: preview.cotacaoFinalVinculada?.valorTotal || '0,00',
      status: preview.status || 'pedido_realizado',
      totalItens: itens.length,
      itens,
      pdfDataUrl: preview.pdfDataUrl,
      pdfNomeArquivo: preview.pdfNomeArquivo,
      justificativasNaoCotados: preview.justificativasNaoCotados,
      observacoes: preview.config?.observacoes,
    });
  }

  return Array.from(cotacoesMap.values()).sort(
    (a, b) => new Date(b.pedidoRealizadoEm || b.createdAt).getTime() - new Date(a.pedidoRealizadoEm || a.createdAt).getTime(),
  );
};
