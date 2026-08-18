import { useEffect, useMemo, useState } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/ui/tabs';
import { classificarProcedimento, type ClassificacaoProcedimento } from '../../utils/examesSus';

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
    <div className="space-y-6">
      <div className="bg-white border border-[#E5E8F0] rounded-xl p-6">
        <h1 className="text-gray-900 text-lg font-semibold">Exames</h1>
        <p className="text-sm text-gray-500 mt-2">
          Classificação automática de procedimentos em SUS e não SUS. Quando o nome não estiver na base SUS, o sistema envia direto para não SUS.
        </p>
      </div>

      {feedback ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {feedback}
        </div>
      ) : null}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-xl border border-[#E5E8F0] bg-white p-5">
          <div className="text-sm text-gray-500">Total</div>
          <div className="mt-2 text-2xl font-semibold text-gray-900">{resumo.total}</div>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-white p-5">
          <div className="text-sm text-emerald-700">SUS</div>
          <div className="mt-2 text-2xl font-semibold text-emerald-700">{resumo.sus}</div>
        </div>
        <div className="rounded-xl border border-amber-200 bg-white p-5">
          <div className="text-sm text-amber-700">Não SUS</div>
          <div className="mt-2 text-2xl font-semibold text-amber-700">{resumo.naoSus}</div>
        </div>
      </div>

      <Tabs defaultValue="individual" className="gap-4">
        <TabsList className="bg-white border border-[#E5E8F0] p-1 w-full sm:w-fit">
          <TabsTrigger value="individual">Cadastro individual</TabsTrigger>
          <TabsTrigger value="lote">Cadastro em lote</TabsTrigger>
        </TabsList>

        <TabsContent value="individual">
          <div className="rounded-xl border border-[#E5E8F0] bg-white p-6 space-y-4">
            <div>
              <div className="text-sm font-semibold text-gray-900">Classificar exame</div>
              <p className="text-sm text-gray-500 mt-1">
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
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-600">Classificação</label>
                <div className="h-10 rounded-lg border border-zinc-200 bg-zinc-50 px-3 flex items-center">
                  {classificacaoAtual ? (
                    <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${getBadgeClassName(classificacaoAtual)}`}>
                      {getClassificacaoLabel(classificacaoAtual)}
                    </span>
                  ) : (
                    <span className="text-sm text-zinc-400">Aguardando nome do exame</span>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={adicionarExame}
                disabled={!nomeExame.trim()}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 disabled:cursor-not-allowed transition-all"
              >
                Adicionar
              </button>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="lote">
          <div className="rounded-xl border border-[#E5E8F0] bg-white p-6 space-y-4">
            <div>
              <div className="text-sm font-semibold text-gray-900">Classificação em lote</div>
              <p className="text-sm text-gray-500 mt-1">
                Cole vários exames, um por linha. Os nomes encontrados na base vão para SUS; os demais vão para não SUS.
              </p>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-600">Lista de exames</label>
              <textarea
                value={loteTexto}
                onChange={(e) => setLoteTexto(e.target.value)}
                placeholder={'Hemograma completo\nCreatinina\nPainel genético premium'}
                className="min-h-[180px] w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={processarLote}
                disabled={splitExamLines(loteTexto).length === 0}
                className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-800 disabled:opacity-60 disabled:cursor-not-allowed transition-all"
              >
                Processar lista
              </button>
            </div>
          </div>
        </TabsContent>
      </Tabs>

      <div className="rounded-xl border border-[#E5E8F0] bg-white overflow-hidden">
        <div className="px-6 py-4 border-b border-zinc-200 bg-zinc-50/70 flex items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-gray-900">Lista classificada</div>
            <p className="text-xs text-gray-500 mt-1">Sem categoria intermediária. Tudo que não estiver na base SUS fica como não SUS.</p>
          </div>
          <button
            type="button"
            onClick={limparLista}
            disabled={itens.length === 0}
            className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-60 disabled:cursor-not-allowed transition-all"
          >
            Limpar lista
          </button>
        </div>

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
                        className="text-sm font-medium text-red-600 hover:text-red-700 transition"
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
      </div>
    </div>
  );
}
