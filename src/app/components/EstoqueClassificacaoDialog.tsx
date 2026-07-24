import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';

type EstoqueClassificacaoDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  value: string;
  onValueChange: (value: string) => void;
  canManageStock: boolean;
  onConfirm: () => void;
  error?: string | null;
  title?: string;
  description?: string;
  confirmLabel?: string;
};

const inputBaseClassName =
  'w-full px-3 py-2 border border-[#E5E8F0] rounded-xl bg-white text-sm text-[#1D2939] focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:text-gray-500';

export default function EstoqueClassificacaoDialog({
  open,
  onOpenChange,
  value,
  onValueChange,
  canManageStock,
  onConfirm,
  error,
  title = 'Nova classificação',
  description = 'Cadastre uma nova classificação para ser usada nos grupos e itens do estoque.',
  confirmLabel = 'Criar classificação',
}: EstoqueClassificacaoDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        {error ? (
          <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </div>
        ) : null}

        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">Nome da classificação</label>
          <input
            value={value}
            onChange={(e) => onValueChange(e.target.value)}
            disabled={!canManageStock}
            placeholder="Ex.: Bioquímica"
            className={inputBaseClassName}
            autoFocus
          />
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
            onClick={onConfirm}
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
