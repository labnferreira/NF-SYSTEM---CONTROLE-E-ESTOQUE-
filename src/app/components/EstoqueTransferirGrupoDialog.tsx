import { useMemo, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import type {
  EstoqueConfiguracaoItem,
  EstoqueGrupo,
} from '../utils/estoqueConfiguracoesApi';
import { normalizarPalavrasChave } from '../utils/estoqueConfiguracoesApi';
import type { Produto } from '../types/nfe';

type ProdutoBase = Pick<Produto, 'id' | 'nome' | 'codigo' | 'classificacao'> & {
  grupoId?: string;
  nfeDetails?: {
    grupoId?: string;
    classificacao?: string;
  };
};

export type EstoqueTransferirGrupoDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  grupoOrigem: EstoqueGrupo | null;
  grupos: EstoqueGrupo[];
  itensCatalogo: EstoqueConfiguracaoItem[];
  produtosBase?: ProdutoBase[];
  canManageStock?: boolean;
  onConfirmarTransferencia: (params: {
    grupoOrigemId: string;
    grupoDestinoId: string;
    mesclarPalavrasChave: boolean;
  }) => Promise<void>;
  loading?: boolean;
  error?: string | null;
};

const inputBaseClassName =
  'w-full px-3.5 py-2.5 border border-[#E5E8F0] rounded-xl bg-white text-sm text-[#1D2939] focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:text-gray-500';

export default function EstoqueTransferirGrupoDialog({
  open,
  onOpenChange,
  grupoOrigem,
  grupos,
  itensCatalogo,
  produtosBase = [],
  canManageStock = true,
  onConfirmarTransferencia,
  loading = false,
  error = null,
}: EstoqueTransferirGrupoDialogProps) {
  const [grupoDestinoId, setGrupoDestinoId] = useState('');
  const [mesclarPalavrasChave, setMesclarPalavrasChave] = useState(true);
  const [erroLocal, setErroLocal] = useState<string | null>(null);

  // Lista de grupos disponíveis para destino (exclui o grupo de origem)
  const gruposDestinoDisponiveis = useMemo(() => {
    if (!grupoOrigem) return [];
    return grupos
      .filter((g) => g.id !== grupoOrigem.id)
      .sort((a, b) => String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR'));
  }, [grupos, grupoOrigem]);

  // Grupo de destino selecionado atualmente
  const grupoDestinoSelecionado = useMemo(() => {
    return gruposDestinoDisponiveis.find((g) => g.id === grupoDestinoId) || null;
  }, [gruposDestinoDisponiveis, grupoDestinoId]);

  // Contagem de itens do catálogo vinculados ao grupo de origem
  const itensCatalogoVinculados = useMemo(() => {
    if (!grupoOrigem) return [];
    const origemId = String(grupoOrigem.id || '').trim();
    return (itensCatalogo || []).filter((item) => String(item.grupoId || '').trim() === origemId);
  }, [itensCatalogo, grupoOrigem]);

  // Contagem de produtos em estoque vinculados ao grupo de origem
  const produtosEstoqueVinculados = useMemo(() => {
    if (!grupoOrigem) return [];
    const origemId = String(grupoOrigem.id || '').trim();
    const origemNome = String(grupoOrigem.nome || '').trim().toLowerCase();
    return (produtosBase || []).filter((prod) => {
      const pGid = String(prod.grupoId || prod.nfeDetails?.grupoId || '').trim();
      if (pGid && pGid === origemId) return true;
      if (!pGid && prod.nome && prod.nome.trim().toLowerCase() === origemNome) return true;
      return false;
    });
  }, [produtosBase, grupoOrigem]);

  const totalItensCatalogo = itensCatalogoVinculados.length;
  const totalProdutosEstoque = produtosEstoqueVinculados.length;
  const totalGeral = totalItensCatalogo + totalProdutosEstoque;

  const palavrasOrigem = useMemo(() => {
    return normalizarPalavrasChave(grupoOrigem?.palavrasChave);
  }, [grupoOrigem?.palavrasChave]);

  const handleConfirmar = async () => {
    if (!grupoOrigem) return;
    if (!grupoDestinoId) {
      setErroLocal('Selecione o grupo de destino para onde os itens irão.');
      return;
    }

    try {
      setErroLocal(null);
      await onConfirmarTransferencia({
        grupoOrigemId: grupoOrigem.id,
        grupoDestinoId,
        mesclarPalavrasChave,
      });
      onOpenChange(false);
      setGrupoDestinoId('');
    } catch (err) {
      setErroLocal(err instanceof Error ? err.message : 'Falha ao unificar grupos.');
    }
  };

  if (!grupoOrigem) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600 font-bold text-sm">
              ⇄
            </span>
            <DialogTitle>Unificar grupo</DialogTitle>
          </div>
          <DialogDescription>
            Torne todos os itens deste grupo parte de outro grupo existente. O grupo antigo será excluído automaticamente após a unificação.
          </DialogDescription>
        </DialogHeader>

        {error || erroLocal ? (
          <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
            {error || erroLocal}
          </div>
        ) : null}

        <div className="space-y-4">
          {/* 1. Grupo Antigo (Que será excluído) */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
              Grupo atual (será excluído)
            </label>
            <div className="rounded-xl border border-red-100 bg-red-50/50 p-3.5 flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-sm font-bold text-[#1D2939] flex items-center gap-1.5">
                  <span className="text-red-500 text-xs font-semibold">✕</span>
                  {grupoOrigem.nome}
                </span>
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#EEF2FF] text-[#4338CA] border border-[#C7D2FE]">
                  {totalGeral} {totalGeral === 1 ? 'item vinculado' : 'itens vinculados'}
                </span>
              </div>
              <div className="flex items-center gap-3 text-xs text-gray-500 flex-wrap">
                <span>Classificação: <strong className="text-gray-700">{grupoOrigem.classificacao || 'Geral'}</strong></span>
                {palavrasOrigem.length > 0 && (
                  <span className="inline-flex items-center gap-1 text-[11px] bg-white text-blue-700 px-2 py-0.5 rounded border border-blue-200">
                    🏷️ {palavrasOrigem.join(', ')}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* 2. Seleção do Grupo de Destino */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-gray-700 uppercase tracking-wider">
              Grupo destino (que receberá os itens):
            </label>
            <select
              value={grupoDestinoId}
              onChange={(e) => {
                setGrupoDestinoId(e.target.value);
                setErroLocal(null);
              }}
              disabled={!canManageStock || loading}
              className={inputBaseClassName}
              autoFocus
            >
              <option value="">— Selecione o grupo que receberá os itens —</option>
              {gruposDestinoDisponiveis.map((g) => {
                const kw = normalizarPalavrasChave(g.palavrasChave);
                const kwLabel = kw.length > 0 ? ` (🏷️ ${kw.join(', ')})` : '';
                const classifLabel = g.classificacao ? ` [${g.classificacao}]` : '';
                return (
                  <option key={g.id} value={g.id}>
                    {g.nome}{classifLabel}{kwLabel}
                  </option>
                );
              })}
            </select>
            {gruposDestinoDisponiveis.length === 0 ? (
              <p className="text-xs text-amber-600">
                Não há outros grupos cadastrados para receber os itens. Crie outro grupo antes de unificar.
              </p>
            ) : null}
          </div>

          {/* 3. Opção de incorporar palavras-chave */}
          {palavrasOrigem.length > 0 && (
            <div className="rounded-xl border border-[#EAECF0] bg-white p-3.5 space-y-2">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={mesclarPalavrasChave}
                  onChange={(e) => setMesclarPalavrasChave(e.target.checked)}
                  disabled={!canManageStock || loading}
                  className="mt-0.5 h-4 w-4 rounded border-gray-300 text-[#4169E1] focus:ring-[#4169E1]"
                />
                <div className="text-xs">
                  <span className="font-semibold text-gray-800">
                    Incorporar palavras-chave ao grupo destino
                  </span>
                  <p className="text-gray-500 mt-0.5">
                    As palavras-chave ({palavrasOrigem.map((p) => `"${p}"`).join(', ')}) serão adicionadas ao grupo de destino, garantindo que buscas e correspondências continuem funcionando.
                  </p>
                </div>
              </label>
            </div>
          )}

          {/* 4. Quadro Informativo de Ação em Tempo Real */}
          {grupoDestinoSelecionado ? (
            <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3.5 text-xs text-blue-950 space-y-1.5">
              <p className="font-semibold flex items-center gap-1.5 text-blue-900">
                <span>ℹ️</span> Como funcionará a unificação:
              </p>
              <ul className="list-disc pl-4 space-y-1 text-blue-900 leading-relaxed">
                <li>
                  {totalGeral > 0 ? (
                    <>
                      Todos os <strong>{totalGeral} item(ns)/lote(s)</strong> vinculados a{' '}
                      <strong>"{grupoOrigem.nome}"</strong> passarão a fazer parte do grupo{' '}
                      <strong>"{grupoDestinoSelecionado.nome}"</strong>.
                    </>
                  ) : (
                    <>
                      Os cadastros futuros vinculados serão redirecionados para{' '}
                      <strong>"{grupoDestinoSelecionado.nome}"</strong>.
                    </>
                  )}
                </li>
                <li>
                  O grupo antigo <strong>"{grupoOrigem.nome}"</strong> será <strong>excluído permanentemente</strong> do catálogo.
                </li>
                {mesclarPalavrasChave && palavrasOrigem.length > 0 && (
                  <li>
                    As palavras-chave do grupo antigo serão incorporadas a <strong>"{grupoDestinoSelecionado.nome}"</strong>.
                  </li>
                )}
              </ul>
            </div>
          ) : (
            <div className="rounded-xl border border-gray-200 bg-gray-50 p-3 text-xs text-gray-600">
              Selecione acima o grupo existente que absorverá todos os itens e produtos de <strong>"{grupoOrigem.nome}"</strong>.
            </div>
          )}
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            disabled={loading}
            className="px-4 py-2.5 rounded-xl border border-[#E5E8F0] bg-white text-sm font-medium text-gray-700 hover:bg-[#F8FAFC] transition cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleConfirmar}
            disabled={!canManageStock || !grupoDestinoId || loading}
            className="px-4 py-2.5 rounded-xl bg-[#4169E1] text-sm font-medium text-white hover:bg-[#3558C8] disabled:opacity-60 transition cursor-pointer inline-flex items-center gap-2"
          >
            {loading ? (
              <>
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                Unificando grupos...
              </>
            ) : (
              'Confirmar unificação'
            )}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
