import { useState, useMemo } from 'react';
import {
  BarChart3,
  TrendingUp,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Download,
  Calendar,
  Building2,
  Filter,
  FileSpreadsheet,
  FileText,
  Printer,
  Layers,
  ArrowUpRight,
  ArrowDownRight,
  Sparkles,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { useIsMobile } from '../../components/ui/use-mobile';

interface IndicadorUnidade {
  unidade: string;
  totalExames: number;
  tatMedioHoras: number;
  conformidade: number;
  custoMedio: number;
  metaAtingida: boolean;
}

const DADOS_VOLUME_DIARIO = [
  { dia: 'Seg', exames: 480, previstos: 420 },
  { dia: 'Ter', exames: 540, previstos: 490 },
  { dia: 'Qua', exames: 610, previstos: 520 },
  { dia: 'Qui', exames: 580, previstos: 510 },
  { dia: 'Sex', exames: 690, previstos: 580 },
  { dia: 'Sáb', exames: 320, previstos: 300 },
  { dia: 'Dom', exames: 110, previstos: 100 },
];

const DADOS_POR_UNIDADE = [
  { nome: 'Matriz', exames: 5200, cor: '#2952F3' },
  { nome: 'Unid. Centro', exames: 3400, cor: '#4F46E5' },
  { nome: 'Zona Norte', exames: 2650, cor: '#06B6D4' },
  { nome: 'Zona Sul', exames: 2100, cor: '#10B981' },
  { nome: 'Zona Leste', exames: 1500, cor: '#F59E0B' },
];

const DADOS_ESPECIALIDADE = [
  { name: 'Hematologia', value: 38, color: '#2952F3' },
  { name: 'Bioquímica', value: 27, color: '#4F46E5' },
  { name: 'Imunologia', value: 16, color: '#06B6D4' },
  { name: 'Citologia', value: 11, color: '#10B981' },
  { name: 'Outros', value: 8, color: '#F59E0B' },
];

const INDICADORES_UNIDADES: IndicadorUnidade[] = [
  {
    unidade: 'Matriz - Central Laboratorial',
    totalExames: 5200,
    tatMedioHoras: 3.2,
    conformidade: 99.6,
    custoMedio: 4.5,
    metaAtingida: true,
  },
  {
    unidade: 'Posto de Coleta Centro',
    totalExames: 3400,
    tatMedioHoras: 3.8,
    conformidade: 99.2,
    custoMedio: 4.8,
    metaAtingida: true,
  },
  {
    unidade: 'Posto de Coleta Zona Norte',
    totalExames: 2650,
    tatMedioHoras: 4.1,
    conformidade: 98.9,
    custoMedio: 5.1,
    metaAtingida: true,
  },
  {
    unidade: 'Posto de Coleta Zona Sul',
    totalExames: 2100,
    tatMedioHoras: 4.4,
    conformidade: 98.4,
    custoMedio: 5.3,
    metaAtingida: false,
  },
  {
    unidade: 'Posto de Coleta Zona Leste',
    totalExames: 1500,
    tatMedioHoras: 4.0,
    conformidade: 99.1,
    custoMedio: 4.9,
    metaAtingida: true,
  },
];

export default function Relatorios() {
  const isMobile = useIsMobile();
  const [periodo, setPeriodo] = useState<'hoje' | '7dias' | 'mes' | 'ano'>('mes');
  const [unidadeFiltro, setUnidadeFiltro] = useState<string>('todas');

  const metricas = useMemo(() => {
    return {
      producaoTotal: '14.850',
      tatMedio: '3,8 horas',
      conformidadeGeral: '99,2%',
      custoUnitario: 'R$ 4,82',
    };
  }, []);

  const handleExportarRelatorio = (tipo: 'pdf' | 'csv') => {
    if (tipo === 'csv') {
      const cabecalho = 'Unidade;Total de Exames;TAT Medio (h);Conformidade (%);Custo Medio (R$)\n';
      const linhas = INDICADORES_UNIDADES.map(
        (u) => `${u.unidade};${u.totalExames};${u.tatMedioHoras};${u.conformidade}%;${u.custoMedio.toFixed(2)}`,
      ).join('\n');
      const blob = new Blob([cabecalho + linhas], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', `relatorio_nfsystem_${periodo}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } else {
      window.print();
    }
  };

  return (
    <div className="space-y-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
      {/* 1. Cabeçalho Executivo */}
      <div className="bg-white border border-[#E5E8F0] rounded-2xl p-5 sm:p-6 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <div className="h-9 w-9 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600">
              <BarChart3 className="h-5 w-5" />
            </div>
            <h1 className="text-gray-900 text-lg sm:text-xl font-bold">Relatórios & Indicadores</h1>
          </div>
          <p className="text-xs sm:text-sm text-gray-500 mt-1">
            Produção laboratorial, tempo de resposta (TAT), controle de qualidade e consumo operacional.
          </p>
        </div>

        {/* Botões de Exportação */}
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => handleExportarRelatorio('csv')}
            className="flex-1 sm:flex-none min-h-[44px] px-3.5 py-2 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 font-semibold text-xs flex items-center justify-center gap-2 transition shadow-xs cursor-pointer"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
            <span>Excel / CSV</span>
          </button>

          <button
            type="button"
            onClick={() => handleExportarRelatorio('pdf')}
            className="flex-1 sm:flex-none min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs flex items-center justify-center gap-2 transition shadow-xs cursor-pointer"
          >
            <Printer className="h-4 w-4 text-blue-400" />
            <span>Imprimir / PDF</span>
          </button>
        </div>
      </div>

      {/* 2. Barra de Filtros de Período e Unidade */}
      <div className="bg-white border border-[#E5E8F0] rounded-2xl p-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        {/* Pills de Período com rolagem horizontal suave */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider mr-1 shrink-0">
            Período:
          </span>
          {[
            { id: 'hoje', label: 'Hoje' },
            { id: '7dias', label: '7 Dias' },
            { id: 'mes', label: 'Este Mês' },
            { id: 'ano', label: 'Ano 2026' },
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPeriodo(p.id as any)}
              className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                periodo === p.id
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* Filtro de Unidade */}
        <div className="flex items-center gap-2">
          <Building2 className="w-4 h-4 text-gray-400 shrink-0" />
          <select
            value={unidadeFiltro}
            onChange={(e) => setUnidadeFiltro(e.target.value)}
            className="min-h-[40px] text-xs font-semibold bg-gray-50 border border-gray-200 rounded-xl px-3 py-1.5 text-gray-700 focus:outline-hidden focus:ring-2 focus:ring-blue-500 w-full sm:w-auto cursor-pointer"
          >
            <option value="todas">Todas as Unidades</option>
            <option value="matriz">Matriz Central</option>
            <option value="centro">Posto Centro</option>
            <option value="norte">Posto Zona Norte</option>
            <option value="sul">Posto Zona Sul</option>
            <option value="leste">Posto Zona Leste</option>
          </select>
        </div>
      </div>

      {/* 3. Cards KPI Empilhados (1 coluna no mobile, 2 em tablets, 4 no desktop) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* KPI 1 */}
        <div className="bg-white border border-[#E5E8F0] rounded-2xl p-4 sm:p-5 shadow-xs space-y-2">
          <div className="flex items-center justify-between text-gray-500 text-xs font-medium">
            <span>Produção de Exames</span>
            <div className="h-7 w-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
              <TrendingUp className="h-4 w-4" />
            </div>
          </div>
          <div className="text-2xl font-bold text-gray-900 leading-none">{metricas.producaoTotal}</div>
          <div className="flex items-center gap-1 text-[11px] text-emerald-600 font-semibold pt-1">
            <ArrowUpRight className="h-3.5 w-3.5" />
            <span>+12.4% vs mês anterior</span>
          </div>
        </div>

        {/* KPI 2 */}
        <div className="bg-white border border-[#E5E8F0] rounded-2xl p-4 sm:p-5 shadow-xs space-y-2">
          <div className="flex items-center justify-between text-gray-500 text-xs font-medium">
            <span>Tempo de Resposta (TAT)</span>
            <div className="h-7 w-7 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Clock className="h-4 w-4" />
            </div>
          </div>
          <div className="text-2xl font-bold text-gray-900 leading-none">{metricas.tatMedio}</div>
          <div className="flex items-center gap-1 text-[11px] text-emerald-600 font-semibold pt-1">
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>Dentro da meta (&lt; 4h)</span>
          </div>
        </div>

        {/* KPI 3 */}
        <div className="bg-white border border-[#E5E8F0] rounded-2xl p-4 sm:p-5 shadow-xs space-y-2">
          <div className="flex items-center justify-between text-gray-500 text-xs font-medium">
            <span>Índice de Conformidade</span>
            <div className="h-7 w-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <CheckCircle2 className="h-4 w-4" />
            </div>
          </div>
          <div className="text-2xl font-bold text-gray-900 leading-none">{metricas.conformidadeGeral}</div>
          <div className="flex items-center gap-1 text-[11px] text-emerald-600 font-semibold pt-1">
            <Sparkles className="h-3.5 w-3.5" />
            <span>Qualidade Acreditada</span>
          </div>
        </div>

        {/* KPI 4 */}
        <div className="bg-white border border-[#E5E8F0] rounded-2xl p-4 sm:p-5 shadow-xs space-y-2">
          <div className="flex items-center justify-between text-gray-500 text-xs font-medium">
            <span>Custo Médio / Exame</span>
            <div className="h-7 w-7 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
              <Layers className="h-4 w-4" />
            </div>
          </div>
          <div className="text-2xl font-bold text-gray-900 leading-none">{metricas.custoUnitario}</div>
          <div className="flex items-center gap-1 text-[11px] text-emerald-600 font-semibold pt-1">
            <ArrowDownRight className="h-3.5 w-3.5" />
            <span>-5.1% otimização em insumos</span>
          </div>
        </div>
      </div>

      {/* 4. Gráficos Responsivos (width="100%") */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Gráfico 1: Volume Diário de Exames */}
        <div className="bg-white border border-[#E5E8F0] rounded-2xl p-4 sm:p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-bold text-gray-900 text-sm">Volume de Atendimento Diário</h3>
              <p className="text-xs text-gray-500 mt-0.5">Acompanhamento de exames realizados vs previstos</p>
            </div>
          </div>

          <div className="h-64 sm:h-72 w-full pt-2">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={DADOS_VOLUME_DIARIO} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="corExames" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2952F3" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#2952F3" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E8F0" />
                <XAxis dataKey="dia" tick={{ fontSize: 12, fill: '#64748B' }} />
                <YAxis tick={{ fontSize: 12, fill: '#64748B' }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    borderRadius: '12px',
                    border: 'none',
                    color: '#fff',
                    fontSize: '12px',
                  }}
                />
                <Area type="monotone" dataKey="exames" stroke="#2952F3" strokeWidth={2.5} fillOpacity={1} fill="url(#corExames)" name="Realizados" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Gráfico 2: Produção por Unidade */}
        <div className="bg-white border border-[#E5E8F0] rounded-2xl p-4 sm:p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-bold text-gray-900 text-sm">Distribuição por Unidade</h3>
              <p className="text-xs text-gray-500 mt-0.5">Total consolidado no período selecionado</p>
            </div>
          </div>

          <div className="h-64 sm:h-72 w-full pt-2">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={DADOS_POR_UNIDADE} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E8F0" />
                <XAxis dataKey="nome" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis tick={{ fontSize: 12, fill: '#64748B' }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    borderRadius: '12px',
                    border: 'none',
                    color: '#fff',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="exames" fill="#2952F3" radius={[8, 8, 0, 0]} name="Exames Realizados" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* 5. Tabela de Indicadores por Unidade (Responsiva em cards no mobile) */}
      <div className="bg-white border border-[#E5E8F0] rounded-2xl shadow-xs overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-gray-100 flex items-center justify-between">
          <div>
            <h3 className="font-bold text-gray-900 text-sm">Desempenho por Posto / Unidade</h3>
            <p className="text-xs text-gray-500 mt-0.5">Indicadores chave de SLA, volume e custos</p>
          </div>
        </div>

        {isMobile ? (
          /* Cards Mobile Touch-Friendly */
          <div className="divide-y divide-gray-100 p-3 space-y-2">
            {INDICADORES_UNIDADES.map((item, idx) => (
              <div key={idx} className="bg-white border border-gray-100 rounded-xl p-3.5 shadow-2xs space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-gray-900 text-xs sm:text-sm line-clamp-1">{item.unidade}</span>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                      item.metaAtingida
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-amber-50 text-amber-700 border border-amber-200'
                    }`}
                  >
                    {item.metaAtingida ? 'Meta OK' : 'Atenção'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50/70 p-2.5 rounded-xl border border-gray-100">
                  <div>
                    <span className="text-gray-400 block text-[10px]">Volume Total:</span>
                    <strong className="text-gray-900 font-bold">{item.totalExames.toLocaleString('pt-BR')} exames</strong>
                  </div>
                  <div>
                    <span className="text-gray-400 block text-[10px]">Tempo Médio (TAT):</span>
                    <strong className="text-blue-700 font-bold">{item.tatMedioHoras}h</strong>
                  </div>
                  <div className="pt-1 border-t border-gray-200/50">
                    <span className="text-gray-400 block text-[10px]">Conformidade:</span>
                    <strong className="text-emerald-700 font-bold">{item.conformidade}%</strong>
                  </div>
                  <div className="pt-1 border-t border-gray-200/50">
                    <span className="text-gray-400 block text-[10px]">Custo Médio:</span>
                    <strong className="text-gray-800 font-bold">R$ {item.custoMedio.toFixed(2)}</strong>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          /* Tabela Desktop Preservada */
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs divide-y divide-gray-200">
              <thead className="bg-gray-50/80 text-gray-500 font-bold uppercase tracking-wider">
                <tr>
                  <th className="px-6 py-3.5">Unidade / Posto</th>
                  <th className="px-6 py-3.5">Total de Exames</th>
                  <th className="px-6 py-3.5">TAT Médio</th>
                  <th className="px-6 py-3.5">Conformidade</th>
                  <th className="px-6 py-3.5">Custo Médio</th>
                  <th className="px-6 py-3.5 text-right">Status da Meta</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 bg-white">
                {INDICADORES_UNIDADES.map((item, idx) => (
                  <tr key={idx} className="hover:bg-gray-50/60 transition">
                    <td className="px-6 py-4 font-semibold text-gray-900">{item.unidade}</td>
                    <td className="px-6 py-4 font-bold text-gray-800">{item.totalExames.toLocaleString('pt-BR')}</td>
                    <td className="px-6 py-4 text-blue-700 font-bold">{item.tatMedioHoras}h</td>
                    <td className="px-6 py-4 text-emerald-700 font-bold">{item.conformidade}%</td>
                    <td className="px-6 py-4 text-gray-700 font-medium">R$ {item.custoMedio.toFixed(2)}</td>
                    <td className="px-6 py-4 text-right">
                      <span
                        className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${
                          item.metaAtingida
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-amber-50 text-amber-700 border border-amber-200'
                        }`}
                      >
                        {item.metaAtingida ? 'Meta Atingida' : 'Atenção Necessária'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
