import { useState } from 'react';
import { ResumoMensalUnidadesEMatriz } from '../utils/estoqueHistoricoResumoItem';

interface PainelResumoUnidadesMesProps {
  resumo: ResumoMensalUnidadesEMatriz;
  periodoLabel: string;
}

export function PainelResumoUnidadesMes({
  resumo,
  periodoLabel,
}: PainelResumoUnidadesMesProps) {
  const [matrizExpandida, setMatrizExpandida] = useState(false);
  const [unidadesExpandidas, setUnidadesExpandidas] = useState<Record<string, boolean>>({});

  const alternarUnidade = (key: string) => {
    setUnidadesExpandidas((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  return (
    <section
      aria-label="Resumo por unidades e matriz"
      className="bg-white rounded-2xl border border-[#CBD5E1] shadow-sm p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#4169E1]">
            Resumo por Unidades e Matriz
          </p>
          <h3 className="text-base font-bold text-gray-900">
            Recebimentos por Unidade e Gastos na Matriz
          </h3>
        </div>
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F8FAFC] border border-[#E2E8F0] text-xs font-medium text-gray-700 self-start sm:self-auto">
          <span>📅</span>
          <span>{periodoLabel}</span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Gasto na Matriz */}
        <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-amber-900">
              🏢 Gasto na Matriz
            </span>
            <span className="text-xs font-medium text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full">
              {resumo.registrosMatriz} baixa{resumo.registrosMatriz === 1 ? '' : 's'}
            </span>
          </div>

          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold text-amber-950">
              {resumo.totalGastoMatriz.toLocaleString('pt-BR')}
            </span>
            <span className="text-xs text-amber-800">unidades gastas na matriz</span>
          </div>

          {resumo.itensGastosMatriz.length === 0 ? (
            <p className="text-xs text-amber-800/80">
              Nenhum gasto interno registrado na matriz neste período.
            </p>
          ) : (
            <div>
              <button
                type="button"
                onClick={() => setMatrizExpandida((prev) => !prev)}
                className="text-xs font-semibold text-amber-800 hover:text-amber-950 underline underline-offset-2 cursor-pointer"
              >
                {matrizExpandida
                  ? 'Ocultar itens gastos na matriz'
                  : `Ver itens gastos (${resumo.itensGastosMatriz.length})`}
              </button>

              {matrizExpandida && (
                <ul className="mt-2 space-y-1.5 max-h-48 overflow-y-auto pr-1">
                  {resumo.itensGastosMatriz.map((item) => (
                    <li
                      key={item.nome}
                      className="flex items-center justify-between gap-2 text-xs bg-white/90 border border-amber-100 rounded-lg px-2.5 py-1.5 text-gray-800"
                    >
                      <span className="font-medium truncate">{item.nome}</span>
                      <span className="font-semibold text-amber-800 shrink-0">
                        {item.quantidade.toLocaleString('pt-BR')} un.
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        {/* Recebido por Unidades */}
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/30 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-indigo-900">
              🏥 Recebido por Unidade
            </span>
            <span className="text-xs font-medium text-indigo-800 bg-indigo-100 px-2 py-0.5 rounded-full">
              {resumo.unidades.length} unidade{resumo.unidades.length === 1 ? '' : 's'}
            </span>
          </div>

          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold text-indigo-950">
              {resumo.totalEnviadoUnidades.toLocaleString('pt-BR')}
            </span>
            <span className="text-xs text-indigo-800">unidades recebidas no total</span>
          </div>

          {resumo.unidades.length === 0 ? (
            <p className="text-xs text-indigo-800/80">
              Nenhum envio para unidades registrado neste período.
            </p>
          ) : (
            <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
              {resumo.unidades.map((u) => {
                const aberta = Boolean(unidadesExpandidas[u.unidadeKey]);
                return (
                  <div
                    key={u.unidadeKey}
                    className="rounded-lg border border-indigo-100 bg-white overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => alternarUnidade(u.unidadeKey)}
                      aria-expanded={aberta}
                      className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-indigo-50/50 transition cursor-pointer"
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-[10px] text-gray-500">{aberta ? '▼' : '▶'}</span>
                        <span className="text-xs font-semibold text-gray-900 truncate">
                          {u.unidadeNome}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 text-xs">
                        <span className="text-gray-500">
                          {u.numeroEnvios} envio{u.numeroEnvios === 1 ? '' : 's'}
                        </span>
                        <span className="font-semibold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-full">
                          {u.totalQuantidade.toLocaleString('pt-BR')} un.
                        </span>
                      </div>
                    </button>

                    {aberta && (
                      <ul className="border-t border-indigo-50 bg-[#F8FAFC] px-3 py-2 space-y-1">
                        {u.itens.map((item) => (
                          <li
                            key={item.nome}
                            className="flex items-center justify-between gap-2 text-xs text-gray-700"
                          >
                            <span className="truncate">{item.nome}</span>
                            <span className="font-semibold text-indigo-700 shrink-0">
                              {item.quantidade.toLocaleString('pt-BR')} un.
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
