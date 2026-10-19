import React from 'react';
import { useNavigate } from 'react-router';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import {
  type RelatorioEstoqueSupervisor,
  marcarNotificacaoSupervisorComoVista,
} from '../utils/supervisorEstoqueAlerta';

interface ModalNotificacaoEstoqueSupervisorProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  relatorio: RelatorioEstoqueSupervisor;
}

export default function ModalNotificacaoEstoqueSupervisor({
  open,
  onOpenChange,
  relatorio,
}: ModalNotificacaoEstoqueSupervisorProps) {
  const navigate = useNavigate();

  const handleFechar = () => {
    marcarNotificacaoSupervisorComoVista();
    onOpenChange(false);
  };

  const handleIrParaCotacao = () => {
    marcarNotificacaoSupervisorComoVista();
    onOpenChange(false);
    navigate('/cotacao');
  };

  const totalClassificacoes = relatorio.gruposPorClassificacao.length;

  return (
    <Dialog open={open} onOpenChange={(novoOpen) => {
      if (!novoOpen) {
        marcarNotificacaoSupervisorComoVista();
      }
      onOpenChange(novoOpen);
    }}>
      <DialogContent className="sm:max-w-4xl max-h-[90vh] flex flex-col p-0 overflow-hidden border-0 shadow-2xl rounded-2xl bg-white">
        {/* Topo com gradiente de alerta moderno */}
        <div className="relative bg-gradient-to-r from-amber-600 via-orange-600 to-rose-600 px-6 py-6 text-white overflow-hidden shrink-0">
          <div className="absolute -right-6 -bottom-8 opacity-15 pointer-events-none">
            <svg className="w-48 h-48 text-white" fill="currentColor" viewBox="0 0 24 24">
              <path d="M12 2L1 21h22L12 2zm0 3.99L19.53 19H4.47L12 5.99zM11 10h2v4h-2zm0 6h2v2h-2z" />
            </svg>
          </div>

          <div className="flex items-start gap-4 relative z-10">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/20 backdrop-blur-md shadow-inner border border-white/30 text-white">
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
            </div>
            <div className="min-w-0 flex-1">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-0.5 text-xs font-semibold uppercase tracking-wider backdrop-blur-sm border border-white/20 mb-1.5">
                <span>Alerta de Compras</span>
                <span className="opacity-60">•</span>
                <span>Supervisor de Vendas</span>
              </div>
              <DialogTitle className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                Grupos Abaixo do Mínimo em Cotação
              </DialogTitle>
              <DialogDescription className="text-amber-50 text-xs sm:text-sm mt-1 leading-relaxed max-w-2xl">
                Identificamos materiais com estoque zerado ou abaixo do limite operacional cadastrado.
                Confira a listagem agrupada por classificação para providenciar os pedidos de compra necessários.
              </DialogDescription>
            </div>
          </div>

          {/* Cards resumo rápidos */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mt-4 pt-4 border-t border-white/20">
            <div className="bg-white/10 backdrop-blur-sm rounded-xl px-3 py-2 border border-white/15">
              <div className="text-[11px] font-medium text-amber-100 uppercase tracking-wider">Grupos para Comprar</div>
              <div className="text-xl font-bold text-white mt-0.5">{relatorio.totalGruposAbaixoDoMinimo}</div>
            </div>
            <div className="bg-white/10 backdrop-blur-sm rounded-xl px-3 py-2 border border-white/15">
              <div className="text-[11px] font-medium text-amber-100 uppercase tracking-wider">Classificações</div>
              <div className="text-xl font-bold text-white mt-0.5">{totalClassificacoes}</div>
            </div>
            <div className="hidden sm:block bg-white/10 backdrop-blur-sm rounded-xl px-3 py-2 border border-white/15">
              <div className="text-[11px] font-medium text-amber-100 uppercase tracking-wider">Ação Recomendada</div>
              <div className="text-xs font-semibold text-white mt-1.5 truncate">Cotar com Fornecedores</div>
            </div>
          </div>
        </div>

        {/* Lista agrupada por classificação com scroll */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6 bg-[#F8FAFC]">
          {relatorio.gruposPorClassificacao.length === 0 ? (
            <div className="text-center py-12">
              <div className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 mb-3">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <h3 className="text-sm font-semibold text-gray-900">Nenhum grupo abaixo do mínimo</h3>
              <p className="text-xs text-gray-500 mt-1 max-w-sm mx-auto">
                Todos os grupos de materiais estão dentro ou acima dos níveis mínimos de segurança cadastrados.
              </p>
            </div>
          ) : (
            relatorio.gruposPorClassificacao.map((item) => (
              <div
                key={item.classificacao}
                className="bg-white border border-gray-200/80 rounded-2xl shadow-xs overflow-hidden transition-all hover:border-gray-300"
              >
                {/* Cabeçalho da Classificação */}
                <div className="bg-gradient-to-r from-gray-50 to-gray-100/60 px-5 py-3 border-b border-gray-100 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-500/10 text-amber-700 font-bold text-xs">
                      📁
                    </span>
                    <div>
                      <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                        Classificação:
                      </span>{' '}
                      <span className="text-sm font-bold text-gray-900">
                        {item.classificacao}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-semibold text-orange-800">
                      {item.grupos.length} {item.grupos.length === 1 ? 'grupo' : 'grupos'}
                    </span>
                  </div>
                </div>

                {/* Tabela de Grupos da Classificação */}
                <div className="divide-y divide-gray-100">
                  {item.grupos.map((grupo) => {
                    const isZerado = grupo.status === 'zerado';
                    const unidade = grupo.unidade || 'UN';

                    return (
                      <div
                        key={grupo.id}
                        className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-gray-900 text-sm">{grupo.nome}</span>
                            {isZerado ? (
                              <span className="inline-flex items-center rounded-md bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-700 border border-red-200">
                                Sem Estoque
                              </span>
                            ) : (
                              <span className="inline-flex items-center rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800 border border-amber-200">
                                Abaixo do Mínimo
                              </span>
                            )}
                          </div>
                          {grupo.descricao ? (
                            <p className="text-xs text-gray-500 mt-0.5 line-clamp-1">{grupo.descricao}</p>
                          ) : null}
                        </div>

                        {/* Indicadores numéricos de estoque */}
                        <div className="flex items-center gap-3 shrink-0 self-end sm:self-center">
                          <div className="text-right">
                            <div className="text-[11px] uppercase tracking-wider text-gray-400">Estoque Atual</div>
                            <div className={`text-xs sm:text-sm font-bold ${isZerado ? 'text-red-600' : 'text-amber-700'}`}>
                              {grupo.totalAtual} {unidade}
                            </div>
                          </div>

                          <div className="h-6 w-px bg-gray-200" />

                          <div className="text-right">
                            <div className="text-[11px] uppercase tracking-wider text-gray-400">Mínimo</div>
                            <div className="text-xs sm:text-sm font-semibold text-gray-700">
                              {grupo.estoqueMinimo} {unidade}
                            </div>
                          </div>

                          <div className="h-6 w-px bg-gray-200" />

                          <div className="text-right pl-1">
                            <div className="text-[11px] uppercase tracking-wider text-orange-600 font-semibold">
                              Necessário
                            </div>
                            <div className="text-xs sm:text-sm font-bold text-orange-700">
                              +{grupo.qtdNecessariaCompra} {unidade}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Rodapé com botões de ação */}
        <DialogFooter className="px-6 py-4 bg-white border-t border-gray-100 flex-row items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-gray-500 hidden sm:block">
            Você pode consultar esta notificação a qualquer momento pelo menu de alertas.
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            <button
              type="button"
              onClick={handleFechar}
              className="px-4 py-2 text-xs sm:text-sm font-medium text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-xl transition cursor-pointer"
            >
              Fechar
            </button>
            <button
              type="button"
              onClick={handleIrParaCotacao}
              className="inline-flex items-center gap-2 px-5 py-2 text-xs sm:text-sm font-semibold text-white bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 rounded-xl shadow-md transition cursor-pointer"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z" />
              </svg>
              <span>Ir para Cotação</span>
            </button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
