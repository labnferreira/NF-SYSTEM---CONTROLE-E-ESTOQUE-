import { useEffect, useRef, useState } from 'react';
import { Trash2, AlertTriangle, Loader2 } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import {
  type EstoqueGrupo,
} from '../utils/estoqueConfiguracoesApi';
import EstoqueGrupoPalavrasChaveInput from './EstoqueGrupoPalavrasChaveInput';
import UnidadeMedidaInput from './UnidadeMedidaInput';

type EstoqueGrupoDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  draft: EstoqueGrupo;
  onDraftChange: (draft: EstoqueGrupo) => void;
  classificacoes: string[];
  canManageStock: boolean;
  onConfirm: () => void;
  title?: string;
  description?: string;
  confirmLabel?: string;
  error?: string | null;
  onFlushRef?: { current: (() => string[]) | null };
  onAbrirItensVinculados?: () => void;
  itensVinculadosCount?: number;
  onDelete?: () => void;
  deleting?: boolean;
};

const inputBaseClassName =
  'w-full px-3 py-2 border border-[#E5E8F0] rounded-xl bg-white text-sm text-[#1D2939] focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:text-gray-500';

export default function EstoqueGrupoDialog({
  open,
  onOpenChange,
  draft,
  onDraftChange,
  classificacoes,
  canManageStock,
  onConfirm,
  title = 'Novo grupo',
  description = 'Crie o grupo em um modal e, se quiser, já vincule uma classificação a ele.',
  confirmLabel = 'Criar grupo',
  error,
  onFlushRef,
  onAbrirItensVinculados,
  itensVinculadosCount,
  onDelete,
  deleting = false,
}: EstoqueGrupoDialogProps) {
  const [confirmandoExclusao, setConfirmandoExclusao] = useState(false);
  const internalFlushRef = useRef<(() => string[]) | null>(null);
  const activeFlushRef = onFlushRef || internalFlushRef;

  useEffect(() => {
    if (!open) {
      setConfirmandoExclusao(false);
    }
  }, [open]);

  useEffect(() => {
    setConfirmandoExclusao(false);
  }, [draft.id]);

  const handleConfirm = () => {
    if (activeFlushRef.current) {
      const palavras = activeFlushRef.current();
      onDraftChange({ ...draft, palavrasChave: palavras });
    }
    onConfirm();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        {confirmandoExclusao ? (
          <>
            <DialogHeader>
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-rose-100 border border-rose-200 flex items-center justify-center text-rose-600 shrink-0 shadow-2xs">
                  <Trash2 className="w-5 h-5 stroke-[2.2]" />
                </div>
                <div>
                  <DialogTitle className="text-gray-900 text-lg font-bold">
                    Confirmar exclusão de grupo
                  </DialogTitle>
                  <DialogDescription className="text-xs text-gray-500 mt-0.5">
                    Revise as informações antes de confirmar a exclusão definitiva deste grupo.
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>

            {error ? (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {error}
              </div>
            ) : null}

            <div className="space-y-3.5 py-1">
              {/* Card Resumo do Grupo */}
              <div className="bg-rose-50/70 border border-rose-200/80 rounded-2xl p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-gray-900 text-base">
                    {draft.nome || 'Grupo sem nome'}
                  </span>
                  <span className="text-[11px] font-semibold text-rose-700 bg-white border border-rose-200 px-2.5 py-0.5 rounded-full inline-flex items-center gap-1 shadow-2xs shrink-0">
                    <AlertTriangle className="w-3 h-3 text-rose-600" />
                    Exclusão Definitiva
                  </span>
                </div>

                <div className="text-xs text-gray-600 flex flex-wrap items-center gap-x-3 gap-y-1 pt-2 border-t border-rose-200/60">
                  {draft.classificacao && (
                    <span>
                      Classificação: <strong className="text-gray-800">{draft.classificacao}</strong>
                    </span>
                  )}
                  <span>
                    Estoque mínimo: <strong className="text-gray-800">{draft.estoqueMinimo || 0} {draft.unidade || 'UN'}</strong>
                  </span>
                  {itensVinculadosCount !== undefined && (
                    <span className={itensVinculadosCount > 0 ? 'text-amber-800 font-semibold' : 'text-gray-500'}>
                      • {itensVinculadosCount === 0
                        ? '0 itens vinculados com estoque'
                        : `${itensVinculadosCount} ${itensVinculadosCount === 1 ? 'item vinculado com estoque' : 'itens vinculados com estoque'}`}
                    </span>
                  )}
                </div>
              </div>

              {/* Mensagem e aviso de confirmação */}
              <div className="rounded-xl bg-amber-50 border border-amber-200/90 p-3.5 flex items-start gap-2.5 text-xs text-amber-900">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-semibold text-amber-950">
                    Deseja realmente apagar o grupo "{draft.nome}"?
                  </p>
                  <p className="text-[11.5px] text-amber-800 leading-relaxed">
                    Esta ação removerá permanentemente o grupo das cotações e da lista de grupos do catálogo. Os materiais anteriormente associados perderão o vínculo com este grupo.
                  </p>
                </div>
              </div>
            </div>

            <DialogFooter className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmandoExclusao(false)}
                disabled={deleting}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 font-semibold text-sm transition shadow-2xs cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={onDelete}
                disabled={deleting || !canManageStock}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 active:bg-rose-800 text-white font-semibold text-sm transition shadow-sm cursor-pointer disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
              >
                {deleting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-white" />
                    <span>Excluindo grupo...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-4 h-4 text-white" />
                    <span>Sim, excluir grupo</span>
                  </>
                )}
              </button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>{title}</DialogTitle>
              <DialogDescription>{description}</DialogDescription>
            </DialogHeader>

            {error ? (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {error}
              </div>
            ) : null}

            <div className="space-y-4">
              {draft.id && onAbrirItensVinculados && (
                <div className="rounded-xl border border-indigo-100 bg-gradient-to-r from-indigo-50/80 via-blue-50/60 to-white p-3 flex items-center justify-between shadow-xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center font-bold text-xs shrink-0 shadow-xs">
                      📦
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-gray-900 truncate">Itens vinculados ao grupo</p>
                      <p className="text-[11px] text-gray-500">
                        {itensVinculadosCount !== undefined
                          ? itensVinculadosCount === 0
                            ? '0 itens em estoque (zerado)'
                            : `${itensVinculadosCount} ${itensVinculadosCount === 1 ? 'item com estoque' : 'itens com estoque'}`
                          : 'Alterar cadastros, dar entrada ou saída'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onAbrirItensVinculados}
                    className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold transition shadow-xs shrink-0 flex items-center gap-1 cursor-pointer"
                  >
                    Ver Itens & Estoque →
                  </button>
                </div>
              )}
              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">Nome do grupo</label>
                <input
                  value={draft.nome}
                  onChange={(e) => onDraftChange({ ...draft, nome: e.target.value })}
                  disabled={!canManageStock}
                  placeholder="Ex.: Tubos citrato"
                  className={inputBaseClassName}
                  autoFocus
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">Classificação vinculada</label>
                <select
                  value={draft.classificacao || ''}
                  onChange={(e) =>
                    onDraftChange({
                      ...draft,
                      classificacao: e.target.value || undefined,
                    })
                  }
                  disabled={!canManageStock}
                  className={inputBaseClassName}
                >
                  <option value="">Sem classificação vinculada</option>
                  {classificacoes.map((classificacao) => (
                    <option key={classificacao} value={classificacao}>
                      {classificacao}
                    </option>
                  ))}
                </select>
              </div>

              <EstoqueGrupoPalavrasChaveInput
                palavrasChave={draft.palavrasChave}
                onChange={(palavras) => onDraftChange({ ...draft, palavrasChave: palavras })}
                disabled={!canManageStock}
                onFlushRef={activeFlushRef}
              />

              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">Descrição</label>
                <textarea
                  value={draft.descricao || ''}
                  onChange={(e) => onDraftChange({ ...draft, descricao: e.target.value })}
                  disabled={!canManageStock}
                  rows={3}
                  placeholder="Descrição opcional para facilitar a identificação do grupo"
                  className={`${inputBaseClassName} resize-none`}
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">Estoque mínimo</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-gray-500 mb-1">Quantidade mínima</label>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={draft.estoqueMinimo}
                      onChange={(e) =>
                        onDraftChange({
                          ...draft,
                          estoqueMinimo: parseFloat(e.target.value) || 0,
                        })
                      }
                      disabled={!canManageStock}
                      placeholder="Ex.: 10"
                      className={inputBaseClassName}
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-gray-500 mb-1">Unidade de medida</label>
                    <UnidadeMedidaInput
                      aria-label="Unidade de medida do estoque mínimo"
                      value={draft.unidade || ''}
                      onChange={(val) => onDraftChange({ ...draft, unidade: val })}
                      disabled={!canManageStock}
                      placeholder="Ex: UN, CX, ML, L, KG"
                      className={inputBaseClassName}
                    />
                  </div>
                </div>
                <p className="mt-1 text-xs text-gray-500">
                  Cadastre a quantidade e a unidade mínima de segurança (ex: CX, PCT, UN, FR, etc.).
                </p>
              </div>
            </div>

            <DialogFooter className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 pt-3">
              {onDelete && draft.id ? (
                <button
                  type="button"
                  onClick={() => setConfirmandoExclusao(true)}
                  disabled={!canManageStock || deleting}
                  className="w-full sm:w-auto px-3.5 py-2.5 rounded-xl border border-rose-200 bg-rose-50 text-sm font-semibold text-rose-600 hover:bg-rose-100 hover:border-rose-300 active:bg-rose-200 disabled:opacity-50 transition cursor-pointer inline-flex items-center justify-center gap-1.5"
                  title={`Excluir o grupo ${draft.nome || ''}`}
                >
                  <Trash2 className="w-4 h-4 text-rose-600" />
                  <span>Excluir grupo</span>
                </button>
              ) : (
                <div />
              )}
              <div className="flex flex-col-reverse sm:flex-row items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => onOpenChange(false)}
                  className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-[#E5E8F0] bg-white text-sm font-medium text-gray-700 hover:bg-[#F8FAFC] transition"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleConfirm}
                  disabled={!canManageStock}
                  className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-[#4169E1] text-sm font-medium text-white hover:bg-[#3558C8] disabled:opacity-60 transition"
                >
                  {confirmLabel}
                </button>
              </div>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
