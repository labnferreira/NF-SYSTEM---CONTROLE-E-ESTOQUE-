import { useEffect } from 'react';
import {
  Trash2,
  X,
  AlertTriangle,
  User,
  Building2,
  Loader2,
} from 'lucide-react';
import type { Equipamento, EquipamentosConfig } from '../../types/equipamentos';
import { formatarPatrimonio } from '../../utils/equipamentosApi';

interface ModalConfirmarExclusaoProps {
  aberto: boolean;
  equipamento: Equipamento | null;
  config?: EquipamentosConfig;
  carregando?: boolean;
  onConfirmar: () => void;
  onFechar: () => void;
}

export default function ModalConfirmarExclusao({
  aberto,
  equipamento,
  config,
  carregando = false,
  onConfirmar,
  onFechar,
}: ModalConfirmarExclusaoProps) {
  useEffect(() => {
    if (!aberto) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !carregando) {
        onFechar();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [aberto, carregando, onFechar]);

  if (!aberto || !equipamento) return null;

  const codigoPatrimonio =
    equipamento.sequencial && config
      ? formatarPatrimonio(equipamento.sequencial, config.prefixo, config.digitos)
      : equipamento.patrimonio;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-confirmar-exclusao"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm overflow-y-auto animate-in fade-in duration-150"
    >
      <div className="bg-white rounded-3xl border border-gray-100 shadow-2xl max-w-md w-full p-5 sm:p-6 space-y-4 my-auto max-h-[92vh] overflow-y-auto text-center transform transition-all animate-in zoom-in-95 duration-200 relative">
        {/* Botão de Fechar Rápido */}
        <button
          type="button"
          onClick={onFechar}
          disabled={carregando}
          className="absolute top-4 right-4 text-gray-400 hover:text-gray-600 p-1.5 rounded-xl hover:bg-gray-100 transition cursor-pointer disabled:opacity-50"
          aria-label="Fechar"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Ícone de Exclusão / Perigo */}
        <div className="mx-auto w-16 h-16 rounded-full bg-rose-100 border-4 border-rose-50 flex items-center justify-center text-rose-600 shadow-xs animate-in zoom-in-75 duration-200">
          <Trash2 className="w-8 h-8 stroke-[2.2]" />
        </div>

        {/* Título e Pergunta de Confirmação */}
        <div className="space-y-2">
          <h3
            id="titulo-confirmar-exclusao"
            className="text-lg font-bold text-gray-900 tracking-tight"
          >
            Confirmar Exclusão de Cadastro
          </h3>
          <p className="text-xs sm:text-sm text-gray-700 leading-relaxed font-medium px-2">
            Deseja excluir definitivamente o cadastro do equipamento{' '}
            <strong className="text-slate-900 font-mono font-bold">{codigoPatrimonio}</strong>{' '}
            <span className="text-gray-600">({equipamento.descricao})</span>?
          </p>
        </div>

        {/* Card Resumo do Equipamento a ser Excluído */}
        <div className="bg-rose-50/60 border border-rose-100 rounded-2xl p-4 text-left space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="px-2.5 py-1 rounded-lg bg-slate-900 text-white font-mono font-bold text-xs tracking-wider shadow-xs">
              {codigoPatrimonio}
            </span>
            <span className="text-[11px] font-semibold text-rose-700 bg-white border border-rose-200 px-2.5 py-0.5 rounded-full inline-flex items-center gap-1 shadow-2xs">
              <AlertTriangle className="w-3 h-3 text-rose-600" />
              Exclusão Definitiva
            </span>
          </div>

          <div className="font-bold text-gray-900 text-sm leading-snug pt-0.5">
            {equipamento.descricao}
          </div>

          <div className="text-xs text-gray-600 flex flex-wrap items-center gap-x-3 gap-y-1 pt-1.5 border-t border-rose-200/60">
            {equipamento.marca && (
              <span>
                Marca: <strong className="text-gray-800">{equipamento.marca}</strong>
              </span>
            )}
            {equipamento.modelo && (
              <span>
                Modelo: <strong className="text-gray-800">{equipamento.modelo}</strong>
              </span>
            )}
            {equipamento.responsavelNome && (
              <span className="flex items-center gap-1 text-indigo-700 font-medium">
                <User className="w-3 h-3 text-indigo-600" />
                <span>{equipamento.responsavelNome}</span>
              </span>
            )}
            <span className="flex items-center gap-1 text-gray-700">
              <Building2 className="w-3 h-3 text-gray-500" />
              <span>
                {equipamento.localTipo === 'unidade'
                  ? equipamento.unidadeNome || 'Unidade'
                  : 'Matriz'}
                {equipamento.setor ? ` • ${equipamento.setor}` : ''}
              </span>
            </span>
          </div>
        </div>

        {/* Aviso de Irreversibilidade */}
        <div className="rounded-xl bg-amber-50 border border-amber-200/80 p-3 text-left flex items-start gap-2.5 text-xs text-amber-900">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <p className="text-[11.5px] leading-relaxed">
            Esta ação removerá permanentemente este cadastro antes da emissão da etiqueta. O histórico será excluído em definitivo.
          </p>
        </div>

        {/* Botões de Ação */}
        <div className="flex flex-col-reverse sm:flex-row items-center gap-2 pt-2">
          <button
            type="button"
            onClick={onFechar}
            disabled={carregando}
            className="w-full sm:w-1/2 py-2.5 px-4 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 font-semibold text-xs transition shadow-2xs cursor-pointer disabled:opacity-50"
          >
            Cancelar
          </button>

          <button
            type="button"
            onClick={onConfirmar}
            disabled={carregando}
            className="w-full sm:w-1/2 py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 active:bg-rose-800 text-white font-semibold text-xs transition shadow-sm cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5"
          >
            {carregando ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin text-white" />
                <span>Excluindo...</span>
              </>
            ) : (
              <>
                <Trash2 className="w-3.5 h-3.5 text-white" />
                <span>Sim, Excluir Definitivamente</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
