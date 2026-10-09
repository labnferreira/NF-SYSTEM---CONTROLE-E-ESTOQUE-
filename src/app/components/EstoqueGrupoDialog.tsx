import { useRef } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import type { EstoqueGrupo } from '../utils/estoqueConfiguracoesApi';
import EstoqueGrupoPalavrasChaveInput from './EstoqueGrupoPalavrasChaveInput';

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
}: EstoqueGrupoDialogProps) {
  const internalFlushRef = useRef<(() => string[]) | null>(null);
  const activeFlushRef = onFlushRef || internalFlushRef;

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
            <input
              type="number"
              min={0}
              value={draft.estoqueMinimo}
              onChange={(e) =>
                onDraftChange({
                  ...draft,
                  estoqueMinimo: parseFloat(e.target.value) || 0,
                })
              }
              disabled={!canManageStock}
              placeholder="Quantidade mínima para alerta"
              className={inputBaseClassName}
            />
          </div>
        </div>

        <DialogFooter>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="px-4 py-2.5 rounded-xl border border-[#E5E8F0] bg-white text-sm font-medium text-gray-700 hover:bg-[#F8FAFC] transition"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={!canManageStock}
            className="px-4 py-2.5 rounded-xl bg-[#4169E1] text-sm font-medium text-white hover:bg-[#3558C8] disabled:opacity-60 transition"
          >
            {confirmLabel}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
