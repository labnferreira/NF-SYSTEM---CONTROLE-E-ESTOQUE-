import { useEffect, useMemo, useState } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/ui/tabs';
import { classificarProcedimento, type ClassificacaoProcedimento } from '../../utils/examesSus';
import { useIsMobile } from '../../components/ui/use-mobile';
import { Trash2, Plus, Sparkles, Layers, ListFilter } from 'lucide-react';

type ExameClassificado = {
  id: string;
  nome: string;
  classificacao: ClassificacaoProcedimento;
};

const STORAGE_KEY = 'circlelabs-exames-classificados';

const getClassificacaoLabel = (value: ClassificacaoProcedimento) => (value === 'SUS' ? 'SUS' : 'não SUS');

const getBadgeClassName = (value: ClassificacaoProcedimento) =>
  value === 'SUS'
    ? 'border border-emerald-200 bg-emerald-50 text-emerald-700'
    : 'border border-amber-200 bg-amber-50 text-amber-700';

const splitExamLines = (value: string) =>
  String(value || '')
    .split(/\r?\n|;/g)
    .map((item) => item.trim())
    .filter(Boolean);

export default function Exames() {
  const isMobile = useIsMobile();
  const [nomeExame, setNomeExame] = useState('');
  const [loteTexto, setLoteTexto] = useState('');
  const [itens, setItens] = useState<ExameClassificado[]>([]);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (!saved) return;
      const parsed = JSON.parse(saved);
      if (!Array.isArray(parsed)) return;
      setItens(
        parsed
          .map((item: any) => ({
            id: String(item?.id || crypto.randomUUID()),
            nome: String(item?.nome || '').trim(),
            classificacao: (item?.classificacao === 'SUS' ? 'SUS' : 'NAO_SUS') as ClassificacaoProcedimento,
          }))
          .filter((item) => item.nome),
      );
    } catch {
      setItens([]);
    }
  }, []);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(itens));
  }, [itens]);

  const classificacaoAtual = useMemo<ClassificacaoProcedimento | null>(() => {
    const nome = String(nomeExame || '').trim();
    if (!nome) return null;
    return classificarProcedimento(nome);
  }, [nomeExame]);

  const resumo = useMemo(() => {
    const sus = itens.filter((item) => item.classificacao === 'SUS').length;
    const naoSus = itens.length - sus;
    return {
      total: itens.length,
      sus,
      naoSus,
    };
  }, [itens]);

  const adicionarExame = () => {
    const nome = String(nomeExame || '').trim();
    if (!nome) return;
    const classificacao = classificarProcedimento(nome);
    setItens((prev) => [
      {
        id: crypto.randomUUID(),
        nome,
        classificacao,
      },
      ...prev,
    ]);
    setNomeExame('');
    setFeedback(`Exame classificado como ${getClassificacaoLabel(classificacao)}.`);
  };

  const processarLote = () => {
    const linhas = splitExamLines(loteTexto);
    if (linhas.length === 0) return;

    const novosItens = linhas.map<ExameClassificado>((nome) => ({
      id: crypto.randomUUID(),
      nome,
      classificacao: classificarProcedimento(nome),
    }));

    setItens((prev) => [...novosItens, ...prev]);
    setLoteTexto('');
    setFeedback(`${novosItens.length} exame(s) classificado(s) automaticamente.`);
  };

  const removerItem = (id: string) => {
    setItens((prev) => prev.filter((item) => item.id !== id));
  };

  const limparLista = () => {
    setItens([]);
    setFeedback('Lista de exames limpa.');
  };

  return (
    <div className="space-y-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
      <div className="bg-white border border-[#E5E8F0] rounded-xl p-5 sm:p-6 shadow-xs">
        <h1 className="text-gray-900 text-lg sm:text-xl font-bold">Exames</h1>
        <p className="text-xs sm:text-sm text-gray-500 mt-1">
          Classificação automática de procedimentos em SUS e não SUS. Quando o nome não estiver na base SUS, o sistema envia direto para não SUS.
        </p>
      </div>

      {feedback ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 shadow-xs">
          {feedback}
        </div>
      ) : null}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <div className="rounded-xl border border-[#E5E8F0] bg-white p-4 sm:p-5 shadow-xs">
          <div className="text-xs sm:text-sm text-gray-500 font-medium">Total</div>
          <div className="mt-1 sm:mt-2 text-xl sm:text-2xl font-bold text-gray-900">{resumo.total}</div>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-white p-4 sm:p-5 shadow-xs">
          <div className="text-xs sm:text-sm text-emerald-700 font-medium">SUS</div>
          <div className="mt-1 sm:mt-2 text-xl sm:text-2xl font-bold text-emerald-700">{resumo.sus}</div>
        </div>
        <div className="rounded-xl border border-amber-200 bg-white p-4 sm:p-5 shadow-xs">
          <div className="text-xs sm:text-sm text-amber-700 font-medium">Não SUS</div>
          <div className="mt-1 sm:mt-2 text-xl sm:text-2xl font-bold text-amber-700">{resumo.naoSus}</div>
        </div>
      </div>

      <Tabs defaultValue="individual" className="gap-4">
        <div className="w-full overflow-x-auto no-scrollbar">
          <TabsList className="bg-white border border-[#E5E8F0] p-1 w-full sm:w-fit flex min-w-max">
            <TabsTrigger value="individual" className="min-h-[40px] px-4 text-xs font-semibold">
              Cadastro individual
            </TabsTrigger>
            <TabsTrigger value="lote" className="min-h-[40px] px-4 text-xs font-semibold">
              Cadastro em lote
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="individual">
          <div className="rounded-xl border border-[#E5E8F0] bg-white p-5 sm:p-6 space-y-4 shadow-xs">
            <div>
              <div className="text-sm font-semibold text-gray-900">Classificar exame</div>
              <p className="text-xs sm:text-sm text-gray-500 mt-1">
                Digite o nome do exame ou procedimento. A classificação aparece automaticamente.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-[1fr_220px_auto] gap-3 items-end">
              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-600">Nome do exame</label>
                <input
                  value={nomeExame}
                  onChange={(e) => setNomeExame(e.target.value)}
                  placeholder="Ex: Hemograma completo"
                  className="w-full min-h-[44px] rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-600">Classificação</label>
                <div className="min-h-[44px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 flex items-center">
                  {classificacaoAtual ? (
                    <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${getBadgeClassName(classificacaoAtual)}`}>
                      {getClassificacaoLabel(classificacaoAtual)}
                    </span>
                  ) : (
                    <span className="text-xs sm:text-sm text-zinc-400">Aguardando nome do exame</span>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={adicionarExame}
                disabled={!nomeExame.trim()}
                className="min-h-[44px] w-full lg:w-auto rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 disabled:cursor-not-allowed transition-all cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Plus className="h-4 w-4" />
                <span>Adicionar</span>
              </button>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="lote">
          <div className="rounded-xl border border-[#E5E8F0] bg-white p-5 sm:p-6 space-y-4 shadow-xs">
            <div>
              <div className="text-sm font-semibold text-gray-900">Classificação em lote</div>
              <p className="text-xs sm:text-sm text-gray-500 mt-1">
                Cole vários exames, um por linha. Os nomes encontrados na base vão para SUS; os demais vão para não SUS.
              </p>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-600">Lista de exames</label>
              <textarea
                value={loteTexto}
                onChange={(e) => setLoteTexto(e.target.value)}
                placeholder={'Hemograma completo\nCreatinina\nPainel genético premium'}
                className="min-h-[160px] sm:min-h-[180px] w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all font-mono text-xs sm:text-sm"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={processarLote}
                disabled={splitExamLines(loteTexto).length === 0}
                className="min-h-[44px] w-full sm:w-auto rounded-lg bg-zinc-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-zinc-800 disabled:opacity-60 disabled:cursor-not-allowed transition-all cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Layers className="h-4 w-4" />
                <span>Processar lista</span>
              </button>
            </div>
          </div>
        </TabsContent>
      </Tabs>

      <div className="rounded-xl border border-[#E5E8F0] bg-white overflow-hidden shadow-xs">
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-zinc-200 bg-zinc-50/70 flex items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-gray-900">Lista classificada</div>
            <p className="text-xs text-gray-500 mt-0.5">Sem categoria intermediária. Não SUS para o que não constar no SUS.</p>
          </div>
          <button
            type="button"
            onClick={limparLista}
            disabled={itens.length === 0}
            className="min-h-[36px] rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs sm:text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-60 disabled:cursor-not-allowed transition-all cursor-pointer shrink-0"
          >
            Limpar lista
          </button>
        </div>

        {isMobile ? (
          /* Modo Mobile: Cards verticais touch-friendly */
          <div className="divide-y divide-gray-100 p-3 space-y-2">
            {itens.length === 0 ? (
              <div className="p-8 text-center text-sm text-zinc-400">
                Nenhum exame classificado até o momento.
              </div>
            ) : (
              itens.map((item) => (
                <div
                  key={item.id}
                  className="bg-white border border-gray-100 rounded-xl p-3.5 flex items-center justify-between gap-3 shadow-xs"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="text-sm font-bold text-zinc-900 truncate">{item.nome}</div>
                    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${getBadgeClassName(item.classificacao)}`}>
                      {getClassificacaoLabel(item.classificacao)}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => removerItem(item.id)}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center text-red-600 bg-red-50 hover:bg-red-100 rounded-xl transition border border-red-100 shrink-0"
                    title="Remover exame"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        ) : (
          /* Modo Desktop: Tabela clássica mantida 100% intacta */
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-zinc-200">
              <thead className="bg-zinc-50">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-zinc-500">Exame</th>
                  <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-zinc-500">Classificação</th>
                  <th className="px-6 py-3 text-right text-xs font-medium uppercase tracking-wider text-zinc-500">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 bg-white">
                {itens.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="px-6 py-10 text-center text-sm text-zinc-500">
                      Nenhum exame classificado até o momento.
                    </td>
                  </tr>
                ) : (
                  itens.map((item) => (
                    <tr key={item.id} className="hover:bg-zinc-50 transition-colors">
                      <td className="px-6 py-4 text-sm font-medium text-zinc-900">{item.nome}</td>
                      <td className="px-6 py-4">
                        <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${getBadgeClassName(item.classificacao)}`}>
                          {getClassificacaoLabel(item.classificacao)}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-right">
                        <button
                          type="button"
                          onClick={() => removerItem(item.id)}
                          className="text-sm font-medium text-red-600 hover:text-red-700 transition cursor-pointer"
                        >
                          Remover
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
