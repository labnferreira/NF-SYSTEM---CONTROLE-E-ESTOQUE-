import { useState } from 'react';
import { ResumoItemHistorico } from '../utils/estoqueHistoricoResumoItem';

interface PainelResumoItemHistoricoProps {
  resumo: ResumoItemHistorico;
  dataInicio?: string;
  dataFim?: string;
  formatarDataHora: (value?: string) => string;
}

function formatarDataCurtaBR(isoDate?: string): string {
  if (!isoDate) return '';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function formatarIntervaloPeriodo(dataInicio?: string, dataFim?: string): string {
  if (dataInicio && dataFim) {
    return `${formatarDataCurtaBR(dataInicio)} até ${formatarDataCurtaBR(dataFim)}`;
  }
  if (dataInicio) {
    return `A partir de ${formatarDataCurtaBR(dataInicio)}`;
  }
  if (dataFim) {
    return `Até ${formatarDataCurtaBR(dataFim)}`;
  }
  return 'Todo o histórico';
}

export function PainelResumoItemHistorico({
  resumo,
  dataInicio,
  dataFim,
  formatarDataHora,
}: PainelResumoItemHistoricoProps) {
  const [mostrarTodasEntradas, setMostrarTodasEntradas] = useState(false);
  const [unidadesExpandidas, setUnidadesExpandidas] = useState<Record<string, boolean>>({});

  const alternarUnidade = (unidadeKey: string) => {
    setUnidadesExpandidas((prev) => ({
      ...prev,
      [unidadeKey]: !prev[unidadeKey],
    }));
  };

  const periodoTexto = formatarIntervaloPeriodo(dataInicio, dataFim);

  return (
    <section
      aria-label="Resumo e rastreamento do item"
      className="bg-white rounded-2xl border border-[#CBD5E1] shadow-sm p-4 sm:p-5 space-y-4"
    >
      {/* Cabeçalho do Painel */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#4169E1]">
            Resumo e Rastreamento por Item
          </p>
          <h3 className="text-base sm:text-lg font-bold text-gray-900 break-words">
            {resumo.termoBuscado}
          </h3>
        </div>
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F8FAFC] border border-[#E2E8F0] text-xs font-medium text-gray-700 self-start sm:self-auto">
          <span>📅</span>
          <span>Período: {periodoTexto}</span>
        </div>
      </div>

      {/* Cards de Entradas e Saídas */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {/* Entradas no sistema */}
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-emerald-800">
              📥 Entradas no sistema
            </span>
            <span className="text-xs font-medium text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
              {resumo.quantidadeRegistrosEntrada} registro{resumo.quantidadeRegistrosEntrada === 1 ? '' : 's'}
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold text-emerald-900">
              {resumo.totalEntradas.toLocaleString('pt-BR')}
            </span>
            <span className="text-xs text-emerald-700">unidades recebidas</span>
          </div>
          <p className="text-xs text-emerald-800">
            <span className="font-medium">Última entrada:</span>{' '}
            {resumo.ultimaEntrada ? formatarDataHora(resumo.ultimaEntrada) : 'Nenhuma entrada no período'}
          </p>

          {resumo.entradas.length > 0 && (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setMostrarTodasEntradas((prev) => !prev)}
                className="text-xs font-semibold text-emerald-700 hover:text-emerald-900 underline underline-offset-2 cursor-pointer"
              >
                {mostrarTodasEntradas
                  ? 'Ocultar datas de entrada'
                  : `Ver todas as datas de entrada (${resumo.entradas.length})`}
              </button>

              {mostrarTodasEntradas && (
                <ul className="mt-2 space-y-1.5 max-h-44 overflow-y-auto pr-1">
                  {resumo.entradas.map((ent, idx) => (
                    <li
                      key={`${ent.id || ent.data}-${idx}`}
                      className="flex flex-wrap items-center justify-between gap-2 text-xs bg-white/90 border border-emerald-100 rounded-lg px-2.5 py-1.5 text-gray-700"
                    >
                      <span className="font-medium text-gray-900">
                        {formatarDataHora(ent.data)}
                      </span>
                      <div className="flex items-center gap-2">
                        {ent.fornecedor && (
                          <span className="text-[11px] text-gray-500">
                            {ent.fornecedor}
                          </span>
                        )}
                        <span className="font-semibold text-emerald-700">
                          +{ent.quantidade.toLocaleString('pt-BR')}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        {/* Saídas para unidades */}
        <div className="rounded-xl border border-rose-200 bg-rose-50/40 p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-rose-800">
              📤 Saídas para unidades
            </span>
            <span className="text-xs font-medium text-rose-700 bg-rose-100 px-2 py-0.5 rounded-full">
              {resumo.quantidadeRegistrosSaida} envio{resumo.quantidadeRegistrosSaida === 1 ? '' : 's'}
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold text-rose-900">
              {resumo.totalSaidas.toLocaleString('pt-BR')}
            </span>
            <span className="text-xs text-rose-700">unidades enviadas</span>
          </div>
          <p className="text-xs text-rose-800">
            <span className="font-medium">Última saída:</span>{' '}
            {resumo.ultimaSaida ? formatarDataHora(resumo.ultimaSaida) : 'Nenhuma saída no período'}
          </p>
          <p className="text-xs text-rose-700">
            {resumo.saidasPorUnidade.length > 0
              ? `Distribuído para ${resumo.saidasPorUnidade.length} unidade${resumo.saidasPorUnidade.length === 1 ? '' : 's'}`
              : 'Sem envios registrados para unidades'}
          </p>
        </div>
      </div>

      {/* Detalhamento por Unidade */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-gray-600">
            Detalhamento por Unidade de Destino
          </h4>
        </div>

        {resumo.saidasPorUnidade.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-4 text-center text-xs text-gray-500">
            Nenhuma saída para unidades encontrada para este item no período selecionado.
          </div>
        ) : (
          <div className="space-y-2">
            {resumo.saidasPorUnidade.map((unidade) => {
              const aberta = Boolean(unidadesExpandidas[unidade.unidadeKey]);
              return (
                <div
                  key={unidade.unidadeKey}
                  className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => alternarUnidade(unidade.unidadeKey)}
                    aria-expanded={aberta}
                    className="w-full px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-left hover:bg-gray-100/70 transition cursor-pointer"
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-gray-500">{aberta ? '▼' : '▶'}</span>
                      <span className="text-sm font-semibold text-gray-900">
                        {unidade.unidadeNome}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-gray-600 pl-5 sm:pl-0">
                      <span className="font-semibold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-full">
                        {unidade.totalQuantidade.toLocaleString('pt-BR')} un.
                      </span>
                      <span>
                        {unidade.numeroEnvios} envio{unidade.numeroEnvios === 1 ? '' : 's'}
                      </span>
                      <span className="text-gray-500">
                        Última: {formatarDataHora(unidade.ultimaSaida)}
                      </span>
                    </div>
                  </button>

                  {aberta && (
                    <div className="border-t border-[#E2E8F0] bg-white px-3.5 py-2.5">
                      <ul className="divide-y divide-gray-100">
                        {unidade.movimentacoes.map((mov, idx) => (
                          <li
                            key={`${mov.id || mov.data}-${idx}`}
                            className="py-2 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs"
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-medium text-gray-900">
                                {formatarDataHora(mov.data)}
                              </span>
                              <span className="text-gray-500">
                                • Responsável: {mov.responsavel}
                              </span>
                              {mov.origem && (
                                <span className="text-gray-500">
                                  • Origem: {mov.origem}
                                </span>
                              )}
                              <span className="text-gray-700 font-medium">
                                • Destino: {unidade.unidadeNome}
                              </span>
                              {mov.lote && (
                                <span className="text-[11px] text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded">
                                  Lote: {mov.lote}
                                </span>
                              )}
                            </div>
                            <span className="font-semibold text-rose-700">
                              -{mov.quantidade.toLocaleString('pt-BR')} un.
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
