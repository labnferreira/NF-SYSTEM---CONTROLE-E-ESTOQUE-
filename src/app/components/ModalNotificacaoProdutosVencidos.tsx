import React from 'react';
import { useNavigate } from 'react-router';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from './ui/dialog';
import {
  type RelatorioProdutosVencidosMatriz,
  marcarNotificacaoProdutosVencidosComoVista,
} from '../utils/produtosVencidosAlerta';

interface ModalNotificacaoProdutosVencidosProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  relatorio: RelatorioProdutosVencidosMatriz;
}

export default function ModalNotificacaoProdutosVencidos({
  open,
  onOpenChange,
  relatorio,
}: ModalNotificacaoProdutosVencidosProps) {
  const navigate = useNavigate();

  const handleFechar = () => {
    marcarNotificacaoProdutosVencidosComoVista();
    onOpenChange(false);
  };

  const handleIrParaVencidos = () => {
    marcarNotificacaoProdutosVencidosComoVista();
    onOpenChange(false);
    navigate('/estoque-central?aba=resumo', { state: { abaResumo: 'validade' } });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(novoOpen) => {
        if (!novoOpen) {
          marcarNotificacaoProdutosVencidosComoVista();
        }
        onOpenChange(novoOpen);
      }}
    >
      <DialogContent className="sm:max-w-3xl max-h-[90vh] flex flex-col p-0 overflow-hidden border-0 shadow-2xl rounded-2xl bg-white">
        <div className="relative bg-gradient-to-r from-red-600 via-rose-600 to-red-700 px-6 py-6 text-white overflow-hidden shrink-0">
          <div className="flex items-start gap-4 relative z-10">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/20 backdrop-blur-md shadow-inner border border-white/30 text-white">
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                />
              </svg>
            </div>
            <div className="min-w-0 flex-1">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-0.5 text-xs font-semibold uppercase tracking-wider backdrop-blur-sm border border-white/20 mb-1.5">
                <span>Alerta de Validade</span>
                <span className="opacity-60">•</span>
                <span>Estoque Matriz</span>
              </div>
              <DialogTitle className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                Produtos Vencidos Ainda em Estoque
              </DialogTitle>
              <DialogDescription className="text-red-50 text-xs sm:text-sm mt-1 leading-relaxed max-w-2xl">
                Existem produtos com validade expirada e saldo disponível no estoque central.
                Acesse o resumo para conferir os itens vencidos e realizar a baixa necessária.
              </DialogDescription>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 mt-4 pt-4 border-t border-white/20">
            <div className="bg-white/10 backdrop-blur-sm rounded-xl px-3 py-2 border border-white/15">
              <div className="text-[11px] font-medium text-red-100 uppercase tracking-wider">
                Produtos Vencidos
              </div>
              <div className="text-xl font-bold text-white mt-0.5">{relatorio.totalProdutosVencidos}</div>
            </div>
            <div className="bg-white/10 backdrop-blur-sm rounded-xl px-3 py-2 border border-white/15">
              <div className="text-[11px] font-medium text-red-100 uppercase tracking-wider">
                Ação Recomendada
              </div>
              <div className="text-xs font-semibold text-white mt-1.5 truncate">
                Conferir e dar baixa no estoque
              </div>
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-3 bg-[#F8FAFC]">
          {relatorio.produtos.map((produto) => (
            <div
              key={produto.id}
              className="bg-white border border-red-200/80 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-2xs"
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold text-gray-900 truncate">{produto.nome}</p>
                <p className="text-xs text-gray-500 mt-0.5">
                  {produto.codigo ? `${produto.codigo} • ` : ''}
                  {produto.classificacao ? `${produto.classificacao} • ` : ''}
                  {produto.lote ? `Lote: ${produto.lote} • ` : ''}
                  Validade: <span className="font-semibold text-red-600">{produto.validade || '—'}</span>
                </p>
              </div>
              <div className="shrink-0 text-right">
                <span className="inline-flex items-center rounded-lg bg-red-50 border border-red-200 px-2.5 py-1 text-xs font-bold text-red-700">
                  {produto.qtdDisponivel} {produto.unidade || 'UN'}
                </span>
              </div>
            </div>
          ))}
        </div>

        <DialogFooter className="px-6 py-4 bg-white border-t border-gray-100 flex flex-col-reverse sm:flex-row sm:justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={handleFechar}
            className="px-4 py-2 rounded-xl border border-gray-200 text-gray-700 hover:bg-gray-50 text-sm font-medium transition cursor-pointer"
          >
            Fechar
          </button>
          <button
            type="button"
            onClick={handleIrParaVencidos}
            className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold transition shadow-sm cursor-pointer"
          >
            Visualizar Produtos Vencidos
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
