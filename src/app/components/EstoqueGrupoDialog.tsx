import { useRef } from 'react';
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
  UNIDADES_MEDIDA_ESTOQUE_PADRAO,
} from '../utils/estoqueConfiguracoesApi';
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
  onAbrirItensVinculados?: () => void;
  itensVinculadosCount?: number;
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
                className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold transition shadow-xs shrink-0 flex items-center gap-1"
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
                <div className="flex gap-1.5">
                  <select
                    aria-label="Unidade de medida do estoque mínimo"
                    value={
                      UNIDADES_MEDIDA_ESTOQUE_PADRAO.includes((draft.unidade || '').toUpperCase() as any)
                        ? (draft.unidade || 'UN').toUpperCase()
                        : 'OUTRA'
                    }
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === 'OUTRA') {
                        onDraftChange({ ...draft, unidade: '' });
                      } else {
                        onDraftChange({ ...draft, unidade: val.toUpperCase() });
                      }
                    }}
                    disabled={!canManageStock}
                    className={`${inputBaseClassName} font-medium`}
                  >
                    <option value="UN">UN - Unidade</option>
                    <option value="CX">CX - Caixa</option>
                    <option value="PCT">PCT - Pacote</option>
                    <option value="FR">FR - Frasco</option>
                    <option value="GL">GL - Galão</option>
                    <option value="AMP">AMP - Ampola</option>
                    <option value="FA">FA - Frasco-Ampola</option>
                    <option value="TUBO">TUBO - Tubo</option>
                    <option value="SER">SER - Seringa</option>
                    <option value="KIT">KIT - Kit</option>
                    <option value="PAR">PAR - Par</option>
                    <option value="ROLO">ROLO - Rolo</option>
                    <option value="ML">ML - Mililitro</option>
                    <option value="L">L - Litro</option>
                    <option value="KG">KG - Quilo</option>
                    <option value="G">G - Grama</option>
                    <option value="OUTRA">Outra unidade...</option>
                  </select>

                  {(!UNIDADES_MEDIDA_ESTOQUE_PADRAO.includes((draft.unidade || '').toUpperCase() as any) || draft.unidade === '') && (
                    <input
                      type="text"
                      value={draft.unidade || ''}
                      onChange={(e) => onDraftChange({ ...draft, unidade: e.target.value.toUpperCase() })}
                      disabled={!canManageStock}
                      placeholder="Ex: RESMA"
                      className="w-28 px-3 py-2 border border-[#E5E8F0] rounded-xl bg-white text-sm uppercase font-semibold text-[#1D2939] focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none"
                    />
                  )}
                </div>
              </div>
            </div>
            <p className="mt-1 text-xs text-gray-500">
              Cadastre a quantidade e a unidade mínima de segurança (ex: CX, PCT, UN, FR, etc.).
            </p>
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
