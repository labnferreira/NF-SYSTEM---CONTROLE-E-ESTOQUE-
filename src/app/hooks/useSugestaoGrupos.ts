// =============================================================================
//  Hook useSugestaoGrupos — Gestão do Vínculo de Grupos com IA
// =============================================================================

import { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import {
  sugerirGruposParaItens,
  enviarFeedbackGrupos,
  SugestaoGrupoItem,
  FeedbackGrupoItem,
} from '../services/iaGruposService';
import type { EstoqueGrupo } from '../utils/estoqueConfiguracoesApi';

export type ProdutoLeituraItem = {
  codigo?: string;
  cProd?: string;
  cEAN?: string;
  nome?: string;
  xProd?: string;
  NCM?: string;
  uCom?: string;
  cnpjFornecedor?: string;
  grupoId?: string;
  [key: string]: any;
};

export function useSugestaoGrupos({
  produtos,
  grupos,
  ativo,
  onAtualizarGrupoProduto,
  onAtualizarVariosGruposProdutos,
}: {
  produtos: ProdutoLeituraItem[];
  grupos: EstoqueGrupo[];
  ativo: boolean;
  onAtualizarGrupoProduto: (index: number, grupoId: string) => void;
  onAtualizarVariosGruposProdutos?: (mapa: Record<number, string>) => void;
}) {
  const [carregando, setCarregando] = useState(false);
  const [sugestoes, setSugestoes] = useState<Record<number, SugestaoGrupoItem>>({});
  const [itensAceitos, setItensAceitos] = useState<Record<number, boolean>>({});
  const [ultimaChaveProcessada, setUltimaChaveProcessada] = useState<string>('');

  // Refs estáveis para callbacks e lista atual para não re-disparar efeitos em cascata
  const onAtualizarGrupoRef = useRef(onAtualizarGrupoProduto);
  onAtualizarGrupoRef.current = onAtualizarGrupoProduto;

  const onAtualizarVariosRef = useRef(onAtualizarVariosGruposProdutos);
  onAtualizarVariosRef.current = onAtualizarVariosGruposProdutos;

  const produtosRef = useRef(produtos);
  produtosRef.current = produtos;

  // Identificador da lista de produtos atual para não refazer chamadas idênticas
  const assinaturaProdutos = produtos
    .map((p) => `${p.cProd || p.codigo || ''}:${p.xProd || p.nome || ''}`)
    .join('|');

  useEffect(() => {
    if (!ativo || produtos.length === 0) return;
    if (assinaturaProdutos === ultimaChaveProcessada) return;

    let cancelado = false;
    // Debounce de 350ms para evitar chamadas contínuas de IA enquanto o usuário digita nos produtos
    const timer = setTimeout(() => {
      setCarregando(true);

      const itensParaConsultar = produtos.map((p, idx) => ({
        idx,
        cProd: p.cProd || p.codigo,
        cEAN: p.cEAN,
        xProd: p.xProd || p.nome || '',
        NCM: p.NCM,
        uCom: p.uCom || p.unidade,
        cnpjEmitente: p.cnpjFornecedor,
      }));

      Promise.resolve(sugerirGruposParaItens(itensParaConsultar, grupos))
        .then((resposta) => {
          if (cancelado) return;
          setUltimaChaveProcessada(assinaturaProdutos);

          const mapaSugestoes: Record<number, SugestaoGrupoItem> = {};
          const mapaAutoPreencher: Record<number, string> = {};

          for (const sug of resposta.itens) {
            mapaSugestoes[sug.idx] = sug;

            // Se o produto ainda não possui grupo selecionado e a sugestão for verde (auto),
            // agrupa para auto-atribuição em lote único sem re-renderizar em loop
            const prodAtual = produtosRef.current[sug.idx];
            if (!prodAtual?.grupoId && sug.grupoId && sug.faixa === 'auto') {
              mapaAutoPreencher[sug.idx] = sug.grupoId;
            }
          }

          setSugestoes(mapaSugestoes);

          if (Object.keys(mapaAutoPreencher).length > 0) {
            if (onAtualizarVariosRef.current) {
              onAtualizarVariosRef.current(mapaAutoPreencher);
            } else {
              for (const [idxStr, gId] of Object.entries(mapaAutoPreencher)) {
                onAtualizarGrupoRef.current(Number(idxStr), gId);
              }
            }
          }
        })
        .catch((err) => {
          console.error('[useSugestaoGrupos] Erro ao carregar sugestões:', err);
        })
        .finally(() => {
          if (!cancelado) setCarregando(false);
        });
    }, 350);

    return () => {
      cancelado = true;
      clearTimeout(timer);
    };
  }, [ativo, assinaturaProdutos, grupos, ultimaChaveProcessada]);

  // Contadores memoizados para o painel de status
  const itensVerdes = useMemo(() => {
    return Object.entries(sugestoes).filter(
      ([, sug]) => sug.faixa === 'auto' && sug.grupoId
    );
  }, [sugestoes]);

  const qtdItensVerdes = itensVerdes.length;

  const qtdItensAmarelos = useMemo(() => {
    return Object.values(sugestoes).filter(
      (sug) => sug.faixa === 'sugestao' && sug.grupoId
    ).length;
  }, [sugestoes]);

  const qtdItensRevisao = useMemo(() => {
    return Object.values(sugestoes).filter(
      (sug) => sug.faixa === 'revisao' || !sug.grupoId
    ).length;
  }, [sugestoes]);

  /**
   * Executa a Decisão 1 e 7: Aceita todas as sugestões verdes (alta confiança) em lote único
   */
  const aceitarTodasVerdes = useCallback(() => {
    const novosAceitos = { ...itensAceitos };
    const mapaAtualizar: Record<number, string> = {};

    for (const [idxStr, sug] of itensVerdes) {
      const idx = Number(idxStr);
      if (sug.grupoId) {
        mapaAtualizar[idx] = sug.grupoId;
        novosAceitos[idx] = true;
      }
    }

    if (Object.keys(mapaAtualizar).length > 0) {
      if (onAtualizarVariosRef.current) {
        onAtualizarVariosRef.current(mapaAtualizar);
      } else {
        for (const [idxStr, gId] of Object.entries(mapaAtualizar)) {
          onAtualizarGrupoRef.current(Number(idxStr), gId);
        }
      }
    }

    setItensAceitos(novosAceitos);
  }, [itensVerdes, itensAceitos]);

  /**
   * Confirma uma sugestão individual
   */
  const confirmarItem = useCallback((idx: number, grupoId: string) => {
    if (onAtualizarGrupoRef.current) {
      onAtualizarGrupoRef.current(idx, grupoId);
    }
    setItensAceitos((prev) => ({ ...prev, [idx]: true }));
  }, []);

  /**
   * Dispara o envio de feedbacks acumulados para aprendizado contínuo da IA
   */
  const despacharFeedbacksFinais = useCallback(async () => {
    const feedbacks: FeedbackGrupoItem[] = [];
    const prods = produtosRef.current;

    prods.forEach((p, idx) => {
      const sug = sugestoes[idx];
      const grupoFinal = p.grupoId;
      if (grupoFinal && (p.xProd || p.nome)) {
        feedbacks.push({
          cProd: p.cProd || p.codigo,
          cEAN: p.cEAN,
          cnpjEmitente: p.cnpjFornecedor,
          xProd: p.xProd || p.nome || '',
          grupoIdEscolhido: grupoFinal,
          grupoIdSugerido: sug?.grupoId,
        });
      }
    });

    if (feedbacks.length > 0) {
      await enviarFeedbackGrupos(feedbacks);
    }
  }, [sugestoes]);

  return {
    carregando,
    sugestoes,
    itensAceitos,
    qtdItensVerdes,
    qtdItensAmarelos,
    qtdItensRevisao,
    aceitarTodasVerdes,
    confirmarItem,
    despacharFeedbacksFinais,
  };
}
