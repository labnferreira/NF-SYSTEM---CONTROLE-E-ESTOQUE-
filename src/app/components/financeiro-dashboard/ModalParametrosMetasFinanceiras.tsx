import { useEffect, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';
import type {
  DashboardFinanceiroConfig,
  IndicadorChave,
  NaturezaCustoGerencial,
} from '../../types/financeiroDashboard';
import type { FinanceiroCatalogos } from '../../utils/financeiroApi';

interface ModalParametrosMetasFinanceirasProps {
  aberto: boolean;
  onOpenChange: (aberto: boolean) => void;
  config: DashboardFinanceiroConfig;
  catalogos?: FinanceiroCatalogos;
  onSalvar: (novaConfig: DashboardFinanceiroConfig) => Promise<void>;
}

const NATUREZAS_OPCOES: Array<{ valor: NaturezaCustoGerencial; rotulo: string }> = [
  { valor: 'fixo', rotulo: 'Custo / Despesa Fixa' },
  { valor: 'variavel', rotulo: 'Custo Variável / Insumo' },
  { valor: 'imposto', rotulo: 'Impostos e Deduções' },
  { valor: 'juros', rotulo: 'Juros e Encargos' },
  { valor: 'depreciacao_amortizacao', rotulo: 'Depreciação e Amortização' },
  { valor: 'investimento', rotulo: 'Investimento / CapEx' },
  { valor: 'nao_classificado', rotulo: 'Sem Classificação' },
];

const METAS_EDITAVEIS: Array<{ chave: IndicadorChave; label: string; sufixo: string }> = [
  { chave: 'faturamento', label: '1. Faturamento do Período', sufixo: 'R$' },
  { chave: 'lucro_bruto', label: '2. Lucro Bruto', sufixo: 'R$' },
  { chave: 'ponto_equilibrio', label: '3. Ponto de Equilíbrio (máx.)', sufixo: 'R$' },
  { chave: 'margem_lucro', label: '4. Margem de Lucro', sufixo: '%' },
  { chave: 'margem_contribuicao', label: '5. Margem de Contribuição', sufixo: '%' },
  { chave: 'liquidez_corrente', label: '6. Liquidez Corrente', sufixo: 'índice' },
  { chave: 'ebitda', label: '7. EBITDA', sufixo: 'R$' },
  { chave: 'lucratividade', label: '8. Lucratividade', sufixo: '%' },
  { chave: 'rentabilidade', label: '9. Rentabilidade (s/ Investimento)', sufixo: '%' },
  { chave: 'roi', label: '10. ROI Consolidado de Projetos', sufixo: '%' },
  { chave: 'ticket_medio', label: '11. Ticket Médio', sufixo: 'R$' },
  { chave: 'giro_estoque', label: '12. Giro de Estoque', sufixo: 'x' },
  { chave: 'custos_fixos_pct', label: '13. Peso Máximo de Custos Fixos', sufixo: '%' },
  { chave: 'roe', label: '14. ROE (Retorno s/ Patrimônio)', sufixo: '%' },
  { chave: 'cobertura_juros', label: '15. Índice de Cobertura de Juros', sufixo: 'x' },
  { chave: 'tpv', label: 'TPV (Pagamentos Eletrônicos)', sufixo: 'R$' },
];

export default function ModalParametrosMetasFinanceiras({
  aberto,
  onOpenChange,
  config,
  catalogos,
  onSalvar,
}: ModalParametrosMetasFinanceirasProps) {
  const [aba, setAba] = useState<'patrimonio' | 'metas' | 'classificacao'>('patrimonio');
  const [draft, setDraft] = useState<DashboardFinanceiroConfig>(config);
  const [salvando, setSalvando] = useState(false);
  const [novoAnoPaciente, setNovoAnoPaciente] = useState('');
  const [anosExtrasPacientes, setAnosExtrasPacientes] = useState<string[]>([]);

  useEffect(() => {
    if (aberto) {
      setDraft(config);
      setNovoAnoPaciente('');
      setAnosExtrasPacientes([]);
    }
  }, [aberto, config]);

  const anosPacientes = Array.from(
    new Set([
      ...Object.keys(draft.parametros.pacientesPorAno || {}),
      ...anosExtrasPacientes,
    ]),
  )
    .filter((a) => /^\d{4}$/.test(a))
    .sort((a, b) => Number(a) - Number(b));

  const handleAdicionarAnoPaciente = () => {
    const anoLimpo = novoAnoPaciente.trim();
    if (!/^\d{4}$/.test(anoLimpo)) return;
    setAnosExtrasPacientes((prev) => (prev.includes(anoLimpo) ? prev : [...prev, anoLimpo]));
    setNovoAnoPaciente('');
  };

  const handleRemoverAnoPaciente = (ano: string) => {
    setAnosExtrasPacientes((prev) => prev.filter((a) => a !== ano));
    setDraft((d) => {
      const atual = { ...(d.parametros.pacientesPorAno || {}) };
      delete atual[ano];
      return {
        ...d,
        parametros: { ...d.parametros, pacientesPorAno: atual },
      };
    });
  };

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
            { id: 'classificacao', label: '3. Classificação DRE (Tipo/Custo)' },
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

            <div className="sm:col-span-2 rounded-xl border border-blue-200/80 bg-blue-50/40 p-3 space-y-2.5 mt-1">
              <div>
                <p className="text-xs font-bold text-slate-800">
                  Quantidade de Pacientes Atendidos por Ano (Base do Ticket Médio)
                </p>
                <p className="text-[11px] text-slate-500">
                  Informe o total anual de pacientes atendidos. Na visão consolidada (Todas as Unidades e Todos os Canais), o Ticket Médio divide o faturamento pelos pacientes proporcionais ao período filtrado; se ficar vazio ou zerado, usa a quantidade de lançamentos/fechamentos.
                </p>
              </div>
              {anosPacientes.length === 0 ? (
                <p className="text-[11px] text-slate-500 italic">
                  Nenhum ano adicionado ainda. Digite o ano abaixo e clique em &ldquo;+ Adicionar ano&rdquo;.
                </p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {anosPacientes.map((ano) => (
                    <div key={ano} className="rounded-lg border border-slate-200 bg-white p-2">
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <label
                          htmlFor={`pacientes-ano-${ano}`}
                          className="block text-[11px] font-semibold text-slate-600"
                        >
                          Pacientes em {ano}
                        </label>
                        <button
                          type="button"
                          onClick={() => handleRemoverAnoPaciente(ano)}
                          title={`Remover ano ${ano}`}
                          className="text-[10px] font-semibold text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          Remover
                        </button>
                      </div>
                      <input
                        id={`pacientes-ano-${ano}`}
                        type="number"
                        min="0"
                        step="1"
                        placeholder="Ex: 24000"
                        value={draft.parametros.pacientesPorAno?.[ano] ?? ''}
                        onChange={(e) => {
                          const val = Math.max(0, Math.round(Number(e.target.value) || 0));
                          setDraft((d) => {
                            const atual = { ...(d.parametros.pacientesPorAno || {}) };
                            if (val > 0) {
                              atual[ano] = val;
                            } else {
                              delete atual[ano];
                            }
                            return {
                              ...d,
                              parametros: { ...d.parametros, pacientesPorAno: atual },
                            };
                          });
                        }}
                        className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-900"
                      />
                    </div>
                  ))}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <input
                  type="number"
                  min="2000"
                  max="2100"
                  step="1"
                  placeholder="Ano (ex: 2026)"
                  value={novoAnoPaciente}
                  onChange={(e) => setNovoAnoPaciente(e.target.value)}
                  className="w-40 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
                />
                <button
                  type="button"
                  onClick={handleAdicionarAnoPaciente}
                  className="rounded-lg border border-[#2952F3]/30 bg-white px-2.5 py-1 text-xs font-semibold text-[#2952F3] hover:bg-[#F0F4FF] cursor-pointer"
                >
                  + Adicionar ano
                </button>
              </div>
            </div>
          </div>
        ) : aba === 'metas' ? (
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
        ) : (
          <div className="space-y-4 py-2">
            <p className="text-xs text-slate-500">
              Defina como tipos e categorias vindos de <strong>/app/financeiro/configuracoes</strong> devem ser classificados na DRE Gerencial (quando diferente da regra padrão).
            </p>

            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-700">Mapeamento por Tipo de Despesa</p>
              {(catalogos?.tipo || []).length === 0 ? (
                <p className="text-xs text-slate-400">Nenhum tipo cadastrado no catálogo financeiro.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {(catalogos?.tipo || []).map((tipoNome) => (
                    <div
                      key={tipoNome}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2"
                    >
                      <span className="text-xs font-medium text-slate-800 truncate">{tipoNome}</span>
                      <select
                        value={draft.classificacaoPorTipo?.[tipoNome] || ''}
                        onChange={(e) => {
                          const val = e.target.value as NaturezaCustoGerencial | '';
                          setDraft((d) => {
                            const next = { ...(d.classificacaoPorTipo || {}) };
                            if (!val) delete next[tipoNome];
                            else next[tipoNome] = val;
                            return { ...d, classificacaoPorTipo: next };
                          });
                        }}
                        className="rounded-lg border border-slate-300 px-2 py-1 text-xs bg-white"
                      >
                        <option value="">Automático</option>
                        {NATUREZAS_OPCOES.map((n) => (
                          <option key={n.valor} value={n.valor}>
                            {n.rotulo}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-100">
              <p className="text-xs font-bold text-slate-700">Mapeamento por Categoria (Custo)</p>
              {(catalogos?.custo || []).length === 0 ? (
                <p className="text-xs text-slate-400">Nenhuma categoria de Custo cadastrada no catálogo.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {(catalogos?.custo || []).map((custoNome) => (
                    <div
                      key={custoNome}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2"
                    >
                      <span className="text-xs font-medium text-slate-800 truncate">{custoNome}</span>
                      <select
                        value={draft.classificacaoPorCusto?.[custoNome] || ''}
                        onChange={(e) => {
                          const val = e.target.value as NaturezaCustoGerencial | '';
                          setDraft((d) => {
                            const next = { ...(d.classificacaoPorCusto || {}) };
                            if (!val) delete next[custoNome];
                            else next[custoNome] = val;
                            return { ...d, classificacaoPorCusto: next };
                          });
                        }}
                        className="rounded-lg border border-slate-300 px-2 py-1 text-xs bg-white"
                      >
                        <option value="">Automático</option>
                        {NATUREZAS_OPCOES.map((n) => (
                          <option key={n.valor} value={n.valor}>
                            {n.rotulo}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              )}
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
