import { useEffect, useState } from 'react';
import {
  Check,
  X,
  QrCode,
  Download,
  Sparkles,
  User,
  Building2,
  Tag,
} from 'lucide-react';
import type { Equipamento, EquipamentosConfig } from '../../types/equipamentos';
import { formatarPatrimonio } from '../../utils/equipamentosApi';

interface ModalConfirmacaoSalvoProps {
  aberto: boolean;
  equipamento: Equipamento | null;
  modo: 'cadastro' | 'edicao';
  config?: EquipamentosConfig;
  autoFecharSegundos?: number;
  onImprimir?: (item: Equipamento) => void;
  onBaixarPdf?: (item: Equipamento) => void;
  onFechar: () => void;
}

export default function ModalConfirmacaoSalvo({
  aberto,
  equipamento,
  modo,
  config,
  autoFecharSegundos = 10,
  onImprimir,
  onBaixarPdf,
  onFechar,
}: ModalConfirmacaoSalvoProps) {
  const [segundosRestantes, setSegundosRestantes] = useState<number>(autoFecharSegundos);

  useEffect(() => {
    if (!aberto || !equipamento) return;
    setSegundosRestantes(autoFecharSegundos);

    const interval = setInterval(() => {
      setSegundosRestantes((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          onFechar();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onFechar();
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      clearInterval(interval);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [aberto, equipamento, autoFecharSegundos, onFechar]);

  if (!aberto || !equipamento) return null;

  const isCadastro = modo === 'cadastro';
  const codigoPatrimonio = equipamento.sequencial && config
    ? formatarPatrimonio(equipamento.sequencial, config.prefixo, config.digitos)
    : equipamento.patrimonio;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-confirmacao-salvo"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs overflow-y-auto animate-in fade-in duration-150"
    >
      <div className="bg-white rounded-3xl border border-gray-100 shadow-2xl max-w-md w-full p-4 sm:p-6 space-y-4 my-auto max-h-[92vh] overflow-y-auto text-center transform transition-all animate-in zoom-in-95 duration-200 relative">
        {/* Botão de Fechar Rápido no Canto Superior */}
        <button
          type="button"
          onClick={onFechar}
          className="absolute top-4 right-4 text-gray-400 hover:text-gray-600 p-1 rounded-xl hover:bg-gray-100 transition cursor-pointer"
          aria-label="Fechar confirmação"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Ícone de Sucesso Animado */}
        <div className="mx-auto w-16 h-16 rounded-full bg-emerald-100 border-4 border-emerald-50 flex items-center justify-center text-emerald-600 shadow-xs animate-bounce">
          <Check className="w-8 h-8 stroke-[2.5]" />
        </div>

        {/* Textos de Confirmação */}
        <div className="space-y-1">
          <h3
            id="titulo-confirmacao-salvo"
            className="text-lg font-bold text-gray-900 tracking-tight"
          >
            {isCadastro ? 'Equipamento Cadastrado com Sucesso!' : 'Configurações Salvas com Sucesso!'}
          </h3>
          <p className="text-xs text-gray-500 leading-relaxed">
            {isCadastro
              ? 'O equipamento foi registrado e já está disponível em tempo real no inventário.'
              : 'As alterações foram salvas com sucesso e refletidas na listagem.'}
          </p>
        </div>

        {/* Card Resumo do Equipamento */}
        <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-4 text-left space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="px-2.5 py-1 rounded-lg bg-slate-900 text-white font-mono font-bold text-xs tracking-wider shadow-xs">
              {codigoPatrimonio}
            </span>
            <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full inline-flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-emerald-600" />
              {isCadastro ? 'Novo Cadastro' : 'Atualizado'}
            </span>
          </div>

          <div className="font-bold text-gray-900 text-sm leading-snug pt-0.5">
            {equipamento.descricao}
          </div>

          <div className="text-xs text-gray-600 flex flex-wrap items-center gap-x-3 gap-y-1 pt-1.5 border-t border-slate-200/70">
            {equipamento.marca && (
              <span>Marca: <strong className="text-gray-800">{equipamento.marca}</strong></span>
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
                {equipamento.localTipo === 'unidade' ? equipamento.unidadeNome || 'Unidade' : 'Matriz'}
                {equipamento.setor ? ` • ${equipamento.setor}` : ''}
              </span>
            </span>
          </div>
        </div>

        {/* Ações Rápidas no Modal */}
        <div className="space-y-2 pt-1">
          <button
            type="button"
            onClick={onFechar}
            className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs transition shadow-sm cursor-pointer flex items-center justify-center gap-2"
          >
            <span>Concluir & Ver no Inventário</span>
            <span className="text-[10px] text-slate-400 font-normal">
              ({segundosRestantes}s)
            </span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            {onImprimir && (
              <button
                type="button"
                onClick={() => onImprimir(equipamento)}
                className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border border-gray-200 bg-white hover:bg-slate-50 text-gray-700 font-semibold text-xs transition shadow-2xs cursor-pointer"
                title="Abrir central de emissão da etiqueta térmica e QR Code"
              >
                <QrCode className="w-3.5 h-3.5 text-indigo-600" />
                <span>Etiqueta & QR</span>
              </button>
            )}

            {onBaixarPdf && (
              <button
                type="button"
                onClick={() => onBaixarPdf(equipamento)}
                className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border border-gray-200 bg-white hover:bg-slate-50 text-gray-700 font-semibold text-xs transition shadow-2xs cursor-pointer"
                title="Baixar a Ficha Técnica oficial em PDF"
              >
                <Download className="w-3.5 h-3.5 text-emerald-600" />
                <span>Ficha (PDF)</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
