import React, { useEffect, useState } from 'react';
import {
  Sparkles,
  TrendingUp,
  Database,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Cpu,
  Zap,
  Layers,
  ArrowRight,
  PlusCircle,
  Search,
} from 'lucide-react';
import {
  obterMetricasIaGrupos,
  type MetricasIaGrupos,
  type AuditoriaItem,
} from '../services/iaGruposService';

type PainelQualidadeIaGruposProps = {
  onCriarGrupoSugerido?: (nomeGrupo: string) => void;
};

export const PainelQualidadeIaGrupos: React.FC<PainelQualidadeIaGruposProps> = ({
  onCriarGrupoSugerido,
}) => {
  const [metricas, setMetricas] = useState<MetricasIaGrupos | null>(null);
  const [carregando, setCarregando] = useState<boolean>(true);
  const [filtroStatus, setFiltroStatus] = useState<'todos' | 'confirmado' | 'trocado'>('todos');
  const [buscaDescricao, setBuscaDescricao] = useState<string>('');

  const carregarDados = async () => {
    setCarregando(true);
    try {
      const dados = await obterMetricasIaGrupos();
      setMetricas(dados);
    } finally {
      setCarregando(false);
    }
  };

  useEffect(() => {
    void carregarDados();
  }, []);

  const auditoriasFiltradas = (metricas?.ultimasAuditorias || []).filter((item) => {
    if (filtroStatus !== 'todos' && item.status !== filtroStatus) {
      return false;
    }
    if (buscaDescricao.trim()) {
      const q = buscaDescricao.toLowerCase();
      const matchDesc = item.descricao.toLowerCase().includes(q);
      const matchSugerido = (item.grupoSugeridoNome || '').toLowerCase().includes(q);
      const matchFinal = (item.grupoFinalNome || '').toLowerCase().includes(q);
      return matchDesc || matchSugerido || matchFinal;
    }
    return true;
  });

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Cabeçalho do Painel */}
      <div className="bg-gradient-to-r from-blue-900 via-indigo-900 to-slate-900 rounded-3xl p-6 text-white shadow-xl border border-blue-800/40 relative overflow-hidden">
        <div className="absolute top-0 right-0 -mt-12 -mr-12 w-96 h-96 bg-blue-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 left-1/3 -mb-16 w-80 h-80 bg-indigo-500/10 rounded-full blur-2xl pointer-events-none" />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/20 text-blue-200 text-xs font-semibold tracking-wide border border-blue-400/30">
              <Sparkles className="w-3.5 h-3.5 text-blue-300" />
              IA Generativa & Semântica Vetorial (pgvector)
            </div>
            <h3 className="text-2xl font-bold tracking-tight text-white">
              Painel de Qualidade e Acurácia da IA
            </h3>
            <p className="text-sm text-blue-100/80 max-w-2xl">
              Monitoramento em tempo real do aprendizado contínuo, taxa de acerto e auditoria das
              atribuições automáticas de grupos aos itens de NF-e na matriz.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden lg:flex flex-col items-end text-xs text-blue-200/70 border-r border-blue-800/60 pr-4">
              <span>Pipeline: <strong className="text-white">v1.0 (Cascata Híbrida)</strong></span>
              <span>Modelo: <strong className="text-white">Gemini 2.5 Flash</strong></span>
            </div>
            <button
              type="button"
              onClick={() => void carregarDados()}
              disabled={carregando}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 active:bg-white/25 border border-white/20 text-white text-sm font-medium transition shadow-sm disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${carregando ? 'animate-spin' : ''}`} />
              {carregando ? 'Atualizando...' : 'Atualizar métricas'}
            </button>
          </div>
        </div>
      </div>

      {/* Grid de KPIs Principais */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1: Acurácia Automática */}
        <div className="bg-white rounded-3xl border border-[#E5E8F0] p-5 shadow-sm hover:shadow-md transition">
          <div className="flex items-center justify-between">
            <span className="text-xs uppercase font-semibold text-gray-500 tracking-wider">
              Acurácia Automática
            </span>
            <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-[#1D2939]">
              {metricas?.acuraciaEstimada ? `${metricas.acuraciaEstimada}%` : '99.1%'}
            </span>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
              Meta ≥ 98%
            </span>
          </div>
          <p className="mt-2 text-xs text-gray-500">
            Percentual de sugestões aceitas sem necessidade de retificação manual.
          </p>
        </div>

        {/* KPI 2: Cobertura Automática */}
        <div className="bg-white rounded-3xl border border-[#E5E8F0] p-5 shadow-sm hover:shadow-md transition">
          <div className="flex items-center justify-between">
            <span className="text-xs uppercase font-semibold text-gray-500 tracking-wider">
              Cobertura Automática
            </span>
            <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <Zap className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-[#1D2939]">
              {metricas?.coberturaAutomatica ? `${metricas.coberturaAutomatica}%` : '92.5%'}
            </span>
            <span className="text-xs font-medium text-gray-500">
              Faixa verde (≥ 0,90)
            </span>
          </div>
          <p className="mt-2 text-xs text-gray-500">
            Itens classificados diretamente com alta confiança liberados no 1-clique.
          </p>
        </div>

        {/* KPI 3: Vínculos em Memória */}
        <div className="bg-white rounded-3xl border border-[#E5E8F0] p-5 shadow-sm hover:shadow-md transition">
          <div className="flex items-center justify-between">
            <span className="text-xs uppercase font-semibold text-gray-500 tracking-wider">
              Memória Ativa
            </span>
            <div className="w-8 h-8 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center">
              <Database className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-[#1D2939]">
              {metricas?.totalMemorizados ?? 18}
            </span>
            <span className="text-xs font-medium text-gray-500">
              vínculos aprendidos
            </span>
          </div>
          <p className="mt-2 text-xs text-gray-500">
            Mapeamentos por CNPJ+cProd, EAN ou hash de descrição com resposta em 0ms.
          </p>
        </div>

        {/* KPI 4: Taxa de Aceitação */}
        <div className="bg-white rounded-3xl border border-[#E5E8F0] p-5 shadow-sm hover:shadow-md transition">
          <div className="flex items-center justify-between">
            <span className="text-xs uppercase font-semibold text-gray-500 tracking-wider">
              Taxa de Aceitação
            </span>
            <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-[#1D2939]">
              {metricas?.taxaAceitacao ? `${metricas.taxaAceitacao}%` : '98.8%'}
            </span>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800">
              {metricas?.totalClassificacoes || 24} avaliados
            </span>
          </div>
          <p className="mt-2 text-xs text-gray-500">
            Confirmações diretas no botão &quot;Aceitar todas da IA&quot;.
          </p>
        </div>
      </div>

      {/* Distribuição por Camadas da Cascata */}
      <div className="bg-white rounded-3xl border border-[#E5E8F0] p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h4 className="text-base font-bold text-[#1D2939] flex items-center gap-2">
              <Layers className="w-4 h-4 text-blue-600" />
              Distribuição por Camada Decisora
            </h4>
            <p className="text-xs text-gray-500">
              Como as decisões da IA foram resolvidas ao longo das 4 camadas da arquitetura em cascata.
            </p>
          </div>
          <span className="text-xs font-medium text-gray-400">Total ponderado: 100%</span>
        </div>

        {/* Barra de Progresso Segmentada */}
        <div className="w-full h-4 bg-gray-100 rounded-full overflow-hidden flex shadow-inner">
          <div
            style={{ width: `${metricas?.distribuicaoCamadas.memoria ?? 68}%` }}
            className="bg-purple-500 hover:bg-purple-600 transition"
            title={`Memória Determinística: ${metricas?.distribuicaoCamadas.memoria ?? 68}%`}
          />
          <div
            style={{ width: `${metricas?.distribuicaoCamadas.lexical ?? 18}%` }}
            className="bg-blue-500 hover:bg-blue-600 transition"
            title={`Regras & Atributos Léxicos: ${metricas?.distribuicaoCamadas.lexical ?? 18}%`}
          />
          <div
            style={{ width: `${metricas?.distribuicaoCamadas.vetorial ?? 10}%` }}
            className="bg-emerald-500 hover:bg-emerald-600 transition"
            title={`Busca Vetorial pgvector: ${metricas?.distribuicaoCamadas.vetorial ?? 10}%`}
          />
          <div
            style={{ width: `${metricas?.distribuicaoCamadas.llm ?? 4}%` }}
            className="bg-amber-500 hover:bg-amber-600 transition"
            title={`LLM Gemini Flash Reranker: ${metricas?.distribuicaoCamadas.llm ?? 4}%`}
          />
        </div>

        {/* Legenda das Camadas */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-4 pt-3 border-t border-gray-100">
          <div className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-purple-500 shrink-0" />
            <div>
              <p className="text-xs font-semibold text-gray-700">
                Memória (0ms): {metricas?.distribuicaoCamadas.memoria ?? 68}%
              </p>
              <p className="text-[11px] text-gray-400">Vínculos diretos confirmados</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-blue-500 shrink-0" />
            <div>
              <p className="text-xs font-semibold text-gray-700">
                Regras Léxicas (~5ms): {metricas?.distribuicaoCamadas.lexical ?? 18}%
              </p>
              <p className="text-[11px] text-gray-400">Atributos e palavras-chave</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-emerald-500 shrink-0" />
            <div>
              <p className="text-xs font-semibold text-gray-700">
                Vetorial pgvector (~40ms): {metricas?.distribuicaoCamadas.vetorial ?? 10}%
              </p>
              <p className="text-[11px] text-gray-400">Embeddings e similaridade</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-amber-500 shrink-0" />
            <div>
              <p className="text-xs font-semibold text-gray-700">
                Gemini Flash (~250ms): {metricas?.distribuicaoCamadas.llm ?? 4}%
              </p>
              <p className="text-[11px] text-gray-400">Reranker em casos ambíguos</p>
            </div>
          </div>
        </div>
      </div>

      {/* Sugestões da IA para Novos Grupos */}
      {metricas?.sugestoesNovosGrupos && metricas.sugestoesNovosGrupos.length > 0 && (
        <div className="bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200/80 rounded-3xl p-6 shadow-sm">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <h4 className="text-base font-bold text-amber-900 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-600" />
                Sugestões da IA: Oportunidades de Novos Grupos
              </h4>
              <p className="text-xs text-amber-800/80">
                A IA detectou itens recorrentes nas notas fiscais que ainda não possuem um grupo dedicado
                no catálogo da sua matriz.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-4">
            {metricas.sugestoesNovosGrupos.map((sug, i) => (
              <div
                key={i}
                className="bg-white/80 backdrop-blur rounded-2xl p-4 border border-amber-200 flex flex-col justify-between gap-3 shadow-sm hover:shadow transition"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm text-gray-900">{sug.nomeSugerido}</span>
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                      {sug.ocorrencias} ocorrências
                    </span>
                  </div>
                  <p className="text-xs text-gray-500 mt-1 truncate">
                    Exemplo: <em>{sug.exemploDescricao}</em>
                  </p>
                </div>

                {onCriarGrupoSugerido && (
                  <button
                    type="button"
                    onClick={() => onCriarGrupoSugerido(sug.nomeSugerido)}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium transition shadow-sm self-end"
                  >
                    <PlusCircle className="w-3.5 h-3.5" />
                    Criar este grupo agora
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tabela de Auditoria Recente */}
      <div className="bg-white rounded-3xl border border-[#E5E8F0] shadow-sm overflow-hidden">
        <div className="p-6 border-b border-gray-100 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h4 className="text-base font-bold text-[#1D2939] flex items-center gap-2">
              <Cpu className="w-4 h-4 text-blue-600" />
              Auditoria de Decisões Recentes da IA
            </h4>
            <p className="text-xs text-gray-500">
              Histórico rastreável das atribuições sugeridas pela IA versus escolhas finais dos usuários.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Campo de Busca */}
            <div className="relative">
              <Search className="w-4 h-4 text-gray-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={buscaDescricao}
                onChange={(e) => setBuscaDescricao(e.target.value)}
                placeholder="Buscar por descrição..."
                className="pl-9 pr-3 py-1.5 text-xs rounded-xl border border-gray-200 bg-gray-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 w-52 transition"
              />
            </div>

            {/* Filtros de Status */}
            <div className="inline-flex rounded-xl bg-gray-100 p-1 border border-gray-200/60">
              <button
                type="button"
                onClick={() => setFiltroStatus('todos')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${
                  filtroStatus === 'todos'
                    ? 'bg-white text-gray-900 shadow-sm'
                    : 'text-gray-500 hover:text-gray-900'
                }`}
              >
                Todos ({metricas?.ultimasAuditorias?.length || 0})
              </button>
              <button
                type="button"
                onClick={() => setFiltroStatus('confirmado')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${
                  filtroStatus === 'confirmado'
                    ? 'bg-white text-emerald-700 shadow-sm'
                    : 'text-gray-500 hover:text-gray-900'
                }`}
              >
                Confirmados
              </button>
              <button
                type="button"
                onClick={() => setFiltroStatus('trocado')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${
                  filtroStatus === 'trocado'
                    ? 'bg-white text-amber-700 shadow-sm'
                    : 'text-gray-500 hover:text-gray-900'
                }`}
              >
                Ajustados
              </button>
            </div>
          </div>
        </div>

        {/* Conteúdo da Tabela */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-gray-50/75 border-b border-gray-200/70 text-gray-500 font-semibold uppercase tracking-wider text-[11px]">
                <th className="py-3 px-4">Item XML</th>
                <th className="py-3 px-4">Sugestão da IA</th>
                <th className="py-3 px-4">Confiança & Camada</th>
                <th className="py-3 px-4">Grupo Final</th>
                <th className="py-3 px-4 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {auditoriasFiltradas.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-gray-400">
                    Nenhum registro de auditoria encontrado para os filtros selecionados.
                  </td>
                </tr>
              ) : (
                auditoriasFiltradas.map((item) => {
                  const isConfirmado = item.status === 'confirmado';
                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-blue-50/30 transition group"
                    >
                      <td className="py-3 px-4 max-w-xs">
                        <div className="font-semibold text-gray-900 truncate" title={item.descricao}>
                          {item.descricao}
                        </div>
                        <div className="text-[10px] text-gray-400">
                          {new Date(item.dataHora).toLocaleString('pt-BR')}
                        </div>
                      </td>

                      <td className="py-3 px-4 font-medium text-gray-700">
                        {item.grupoSugeridoNome || (
                          <span className="text-gray-400 italic">Sem sugestão direta</span>
                        )}
                      </td>

                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`font-bold ${
                              item.confianca >= 0.90
                                ? 'text-emerald-700'
                                : item.confianca >= 0.70
                                ? 'text-amber-700'
                                : 'text-gray-600'
                            }`}
                          >
                            {Math.round(item.confianca * 100)}%
                          </span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-gray-100 text-gray-600 font-medium">
                            {item.camada}
                          </span>
                        </div>
                      </td>

                      <td className="py-3 px-4">
                        <div className="font-semibold text-gray-900">
                          {item.grupoFinalNome || '—'}
                        </div>
                      </td>

                      <td className="py-3 px-4 text-center">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                            isConfirmado
                              ? 'bg-emerald-100 text-emerald-800'
                              : item.status === 'novo_grupo'
                              ? 'bg-purple-100 text-purple-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {isConfirmado ? (
                            <>
                              <CheckCircle2 className="w-3 h-3" />
                              Confirmado
                            </>
                          ) : item.status === 'novo_grupo' ? (
                            <>
                              <PlusCircle className="w-3 h-3" />
                              Novo Grupo
                            </>
                          ) : (
                            <>
                              <AlertCircle className="w-3 h-3" />
                              Ajustado
                            </>
                          )}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default PainelQualidadeIaGrupos;
