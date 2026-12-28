import { useEffect, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';
import type { DashboardFinanceiroConfig, IndicadorChave } from '../../types/financeiroDashboard';

interface ModalParametrosMetasFinanceirasProps {
  aberto: boolean;
  onOpenChange: (aberto: boolean) => void;
  config: DashboardFinanceiroConfig;
  onSalvar: (novaConfig: DashboardFinanceiroConfig) => Promise<void>;
}

const METAS_EDITAVEIS: Array<{ chave: IndicadorChave; label: string; sufixo: string }> = [
  { chave: 'faturamento', label: 'Faturamento do Período', sufixo: 'R$' },
  { chave: 'margem_contribuicao', label: 'Margem de Contribuição', sufixo: '%' },
  { chave: 'margem_lucro', label: 'Margem Líquida / Lucratividade', sufixo: '%' },
  { chave: 'liquidez_corrente', label: 'Liquidez Corrente', sufixo: 'índice' },
  { chave: 'rentabilidade', label: 'Rentabilidade (s/ Investimento)', sufixo: '%' },
  { chave: 'roe', label: 'ROE (Retorno s/ Patrimônio)', sufixo: '%' },
  { chave: 'roi', label: 'ROI Consolidado de Projetos', sufixo: '%' },
  { chave: 'giro_estoque', label: 'Giro de Estoque', sufixo: 'x' },
  { chave: 'custos_fixos_pct', label: 'Peso Máximo de Custos Fixos', sufixo: '%' },
  { chave: 'cobertura_juros', label: 'Índice de Cobertura de Juros', sufixo: 'x' },
];

export default function ModalParametrosMetasFinanceiras({
  aberto,
  onOpenChange,
  config,
  onSalvar,
}: ModalParametrosMetasFinanceirasProps) {
  const [aba, setAba] = useState<'patrimonio' | 'metas'>('patrimonio');
  const [draft, setDraft] = useState<DashboardFinanceiroConfig>(config);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (aberto) {
      setDraft(config);
    }
  }, [aberto, config]);

  const handleSalvar = async () => {
    setSalvando(true);
    try {
      await onSalvar(draft);
      onOpenChange(false);
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Dialog open={aberto} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[88vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Parâmetros Patrimoniais e Metas</DialogTitle>
          <DialogDescription>
            Custos fixos e variáveis são obtidos automaticamente das despesas cadastradas. Configure aqui os saldos patrimoniais e as metas do painel.
          </DialogDescription>
        </DialogHeader>

        {/* Navegação de abas */}
        <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
          {[
            { id: 'patrimonio', label: '1. Parâmetros Patrimoniais' },
            { id: 'metas', label: '2. Metas & Mercado' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setAba(t.id as typeof aba)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                aba === t.id
                  ? 'bg-[#2952F3] text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {aba === 'patrimonio' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 py-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Saldo Atual em Caixa / Bancos (R$)
              </label>
              <input
                type="number"
                step="0.01"
                value={draft.parametros.saldoCaixaBancos}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    parametros: { ...d.parametros, saldoCaixaBancos: Number(e.target.value) || 0 },
                  }))
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Investimento Total no Negócio (R$)
              </label>
              <input
                type="number"
                step="0.01"
                value={draft.parametros.investimentoTotal}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    parametros: { ...d.parametros, investimentoTotal: Number(e.target.value) || 0 },
                  }))
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Patrimônio Líquido (R$) — Base do ROE
              </label>
              <input
                type="number"
                step="0.01"
                value={draft.parametros.patrimonioLiquido}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    parametros: { ...d.parametros, patrimonioLiquido: Number(e.target.value) || 0 },
                  }))
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Alíquota Padrão de Imposto (%) (fallback)
              </label>
              <input
                type="number"
                step="0.1"
                min="0"
                max="100"
                value={draft.parametros.aliquotaImpostoPadraoPct}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    parametros: { ...d.parametros, aliquotaImpostoPadraoPct: Number(e.target.value) || 0 },
                  }))
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Outros Ativos Circulantes (R$)
              </label>
              <input
                type="number"
                step="0.01"
                value={draft.parametros.ativoCirculanteOutros}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    parametros: { ...d.parametros, ativoCirculanteOutros: Number(e.target.value) || 0 },
                  }))
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Outros Passivos Circulantes (R$)
              </label>
              <input
                type="number"
                step="0.01"
                value={draft.parametros.passivoCirculanteOutros}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    parametros: { ...d.parametros, passivoCirculanteOutros: Number(e.target.value) || 0 },
                  }))
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Depreciação / Amortização Mensal Estimada (R$) (quando não lançada como despesa)
              </label>
              <input
                type="number"
                step="0.01"
                value={draft.parametros.depreciacaoAmortizacaoMensal}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    parametros: {
                      ...d.parametros,
                      depreciacaoAmortizacaoMensal: Number(e.target.value) || 0,
                    },
                  }))
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
        ) : (
          <div className="space-y-2 py-2">
            <p className="text-xs text-slate-500">
              Defina a meta interna e a referência de mercado para cada indicador.
            </p>
            <div className="space-y-2">
              {METAS_EDITAVEIS.map((item) => {
                const atual = draft.metas[item.chave] || {
                  indicadorChave: item.chave,
                  metaValor: null,
                  referenciaMercado: null,
                };
                return (
                  <div
                    key={item.chave}
                    className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center rounded-xl border border-slate-200 p-2.5"
                  >
                    <span className="sm:col-span-6 text-xs font-semibold text-slate-800">
                      {item.label} ({item.sufixo})
                    </span>
                    <div className="sm:col-span-3">
                      <input
                        type="number"
                        step="0.01"
                        placeholder="Meta"
                        value={atual.metaValor ?? ''}
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            metas: {
                              ...d.metas,
                              [item.chave]: {
                                ...atual,
                                metaValor: e.target.value === '' ? null : Number(e.target.value),
                              },
                            },
                          }))
                        }
                        className="w-full rounded-lg border border-slate-300 px-2 py-1 text-xs"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <input
                        type="number"
                        step="0.01"
                        placeholder="Mercado"
                        value={atual.referenciaMercado ?? ''}
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            metas: {
                              ...d.metas,
                              [item.chave]: {
                                ...atual,
                                referenciaMercado: e.target.value === '' ? null : Number(e.target.value),
                              },
                            },
                          }))
                        }
                        className="w-full rounded-lg border border-slate-300 px-2 py-1 text-xs"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <DialogFooter>
          <button
            type="button"
            disabled={salvando}
            onClick={handleSalvar}
            className="w-full sm:w-auto rounded-xl bg-[#2952F3] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E40C8] disabled:opacity-60 cursor-pointer"
          >
            {salvando ? 'Salvando...' : 'Salvar Configurações'}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
