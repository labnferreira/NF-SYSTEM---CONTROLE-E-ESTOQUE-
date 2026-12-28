import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Plus,
  RotateCcw,
  Scan,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import { ConfiguracaoColetaParametros, RegraEtiquetaColeta } from '../types/coleta';
import {
  CONFIGURACAO_COLETA_PADRAO,
  analisarEtiquetaColeta,
  descreverPadraoColeta,
  normalizarConfiguracaoColeta,
  obterConfiguracaoColeta,
  salvarConfiguracaoColeta,
  validarConfiguracaoColeta,
} from '../services/coletaService';

type Props = {
  aberto: boolean;
  aoFechar: () => void;
  aoSalvar?: (config: ConfiguracaoColetaParametros) => void;
  somenteLeitura?: boolean;
};

export default function ModalConfiguracaoColeta({
  aberto,
  aoFechar,
  aoSalvar,
  somenteLeitura = false,
}: Props) {
  const [rascunho, setRascunho] = useState<ConfiguracaoColetaParametros>(() =>
    obterConfiguracaoColeta()
  );
  const [novoPrefixoPorRegra, setNovoPrefixoPorRegra] = useState<Record<string, string>>({});
  const [codigoTeste, setCodigoTeste] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (!aberto) return;
    setRascunho(normalizarConfiguracaoColeta(obterConfiguracaoColeta()));
    setNovoPrefixoPorRegra({});
    setCodigoTeste('');
    setErro(null);
  }, [aberto]);

  const resultadoTeste = useMemo(() => {
    const limpo = codigoTeste.trim();
    if (!limpo) return null;
    return analisarEtiquetaColeta(limpo, rascunho);
  }, [codigoTeste, rascunho]);

  const resumoPadrao = useMemo(() => descreverPadraoColeta(rascunho), [rascunho]);

  if (!aberto) return null;

  const atualizarRegra = (idx: number, patch: Partial<RegraEtiquetaColeta>) => {
    setErro(null);
    setRascunho((prev) => ({
      ...prev,
      regras: prev.regras.map((regra, i) => (i === idx ? { ...regra, ...patch } : regra)),
    }));
  };

  const adicionarPrefixos = (idx: number, regraId: string) => {
    const texto = String(novoPrefixoPorRegra[regraId] || '').trim();
    if (!texto) return;

    const regra = rascunho.regras[idx];
    if (!regra) return;

    const novos = texto
      .split(/[,;\s]+/g)
      .map((p) => p.trim())
      .filter(Boolean);

    if (novos.length === 0) return;

    for (const p of novos) {
      if (regra.apenasNumeros && !/^\d+$/.test(p)) {
        setErro(`O prefixo "${p}" da regra "${regra.nome}" deve conter apenas números.`);
        return;
      }
      if (p.length > regra.quantidadeCaracteres) {
        setErro(
          `O prefixo "${p}" excede o tamanho de ${regra.quantidadeCaracteres} caracteres da regra "${regra.nome}".`
        );
        return;
      }
    }

    const existentes = new Set(
      regra.prefixosPermitidos.map((p) => (regra.apenasNumeros ? p : p.toUpperCase()))
    );
    const mesclados = [...regra.prefixosPermitidos];
    for (const p of novos) {
      const norm = regra.apenasNumeros ? p : p.toUpperCase();
      if (!existentes.has(norm)) {
        existentes.add(norm);
        mesclados.push(norm);
      }
    }

    atualizarRegra(idx, { prefixosPermitidos: mesclados });
    setNovoPrefixoPorRegra((prev) => ({ ...prev, [regraId]: '' }));
  };

  const removerPrefixo = (idx: number, prefixoAlvo: string) => {
    const regra = rascunho.regras[idx];
    if (!regra) return;
    atualizarRegra(idx, {
      prefixosPermitidos: regra.prefixosPermitidos.filter((p) => p !== prefixoAlvo),
    });
  };

  const adicionarNovaRegra = () => {
    setErro(null);
    const novaId = `regra-${Date.now()}`;
    const novaRegra: RegraEtiquetaColeta = {
      id: novaId,
      nome: `Regra Adicional ${rascunho.regras.length + 1}`,
      tipoOrigem: 'terceirizado',
      ativo: true,
      quantidadeCaracteres: 10,
      prefixosPermitidos: [],
      apenasNumeros: true,
      extrairComandaAutomatica: false,
    };
    setRascunho((prev) => ({
      ...prev,
      regras: [...prev.regras, novaRegra],
    }));
  };

  const removerRegra = (idx: number) => {
    if (rascunho.regras.length <= 1) return;
    setErro(null);
    setRascunho((prev) => ({
      ...prev,
      regras: prev.regras.filter((_, i) => i !== idx),
    }));
  };

  const restaurarPadrao = () => {
    setErro(null);
    setRascunho(normalizarConfiguracaoColeta(CONFIGURACAO_COLETA_PADRAO));
    setNovoPrefixoPorRegra({});
  };

  const handleSalvar = async () => {
    if (somenteLeitura || salvando) return;
    const erroValidacao = validarConfiguracaoColeta(rascunho);
    if (erroValidacao) {
      setErro(erroValidacao);
      return;
    }

    setSalvando(true);
    setErro(null);
    try {
      const salva = await salvarConfiguracaoColeta(rascunho);
      aoSalvar?.(salva);
      aoFechar();
    } catch (err: any) {
      setErro(err?.message || 'Erro ao salvar configuração de coleta.');
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Configuração de Coleta"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm animate-in fade-in duration-200"
    >
      <div className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full max-h-[92vh] flex flex-col overflow-hidden border border-slate-200">
        {/* Cabeçalho */}
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-indigo-500/20 border border-indigo-400/30 flex items-center justify-center">
              <Settings className="w-5 h-5 text-indigo-300" />
            </div>
            <div>
              <h2 className="text-base font-bold leading-tight">Configuração de Coleta</h2>
              <p className="text-xs text-slate-300 mt-0.5">
                Parâmetros de aceitação de etiquetas para /coleta, /app/coleta e /app/amostras
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={aoFechar}
            aria-label="Fechar configuração de coleta"
            className="text-slate-400 hover:text-white p-1 rounded-lg transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Corpo */}
        <div className="p-6 overflow-y-auto space-y-5">
          {erro && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-xl flex items-center gap-2 text-xs text-red-700 font-medium">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
              <span>{erro}</span>
            </div>
          )}

          <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-4 py-3 text-xs text-indigo-950 space-y-1">
            <div className="font-bold">Como funciona a aceitação</div>
            <p className="text-indigo-900/90 leading-relaxed">
              Cada regra define a <strong>quantidade exata de caracteres</strong> e os{' '}
              <strong>dígitos iniciais (prefixos)</strong> aceitos. Deixe os prefixos vazios para aceitar
              qualquer início naquela quantidade de caracteres, ou adicione um ou mais prefixos (ex.: 8
              dígitos iniciando com <code className="font-mono font-bold">13</code>; 12 dígitos iniciando
              com <code className="font-mono font-bold">789</code> ou{' '}
              <code className="font-mono font-bold">500</code>).
            </p>
            <div className="pt-1 text-[11px] font-mono font-semibold text-indigo-800">
              Regra vigente: {resumoPadrao}
            </div>
          </div>

          {/* Lista de Regras */}
          <div className="space-y-4">
            {rascunho.regras.map((regra, idx) => {
              const isBase = regra.id === 'local' || regra.id === 'terceirizado';
              const valorPrefixo = novoPrefixoPorRegra[regra.id] || '';

              return (
                <div
                  key={regra.id}
                  className={`rounded-xl border p-4 space-y-3.5 transition ${
                    regra.ativo
                      ? 'border-slate-200 bg-slate-50/80'
                      : 'border-slate-200/70 bg-slate-100/60 opacity-75'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                      <input
                        type="text"
                        aria-label={`Nome da regra ${idx + 1}`}
                        disabled={somenteLeitura}
                        value={regra.nome}
                        onChange={(e) => atualizarRegra(idx, { nome: e.target.value })}
                        className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-none w-48"
                      />
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          regra.tipoOrigem === 'local'
                            ? 'bg-blue-100 text-blue-800'
                            : 'bg-purple-100 text-purple-800'
                        }`}
                      >
                        {regra.tipoOrigem === 'local' ? 'Local' : 'Terceirizado'}
                      </span>
                    </div>

                    <div className="flex items-center gap-3">
                      <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={somenteLeitura}
                          checked={regra.ativo}
                          onChange={(e) => atualizarRegra(idx, { ativo: e.target.checked })}
                          className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                        />
                        Ativa
                      </label>

                      {!isBase && !somenteLeitura && (
                        <button
                          type="button"
                          onClick={() => removerRegra(idx)}
                          title="Remover regra"
                          className="p-1 text-slate-400 hover:text-red-600 transition cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wide mb-1">
                        Categoria
                      </label>
                      <select
                        aria-label={`Categoria da regra ${regra.nome}`}
                        disabled={somenteLeitura}
                        value={regra.tipoOrigem}
                        onChange={(e) => {
                          const novoTipo = e.target.value === 'terceirizado' ? 'terceirizado' : 'local';
                          atualizarRegra(idx, {
                            tipoOrigem: novoTipo,
                            extrairComandaAutomatica:
                              novoTipo === 'local' ? Boolean(regra.extrairComandaAutomatica ?? true) : false,
                          });
                        }}
                        className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                      >
                        <option value="local">Amostra Local</option>
                        <option value="terceirizado">Amostra Terceirizada</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wide mb-1">
                        Qtd. de Caracteres
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={64}
                        aria-label={`Quantidade de caracteres da regra ${regra.nome}`}
                        disabled={somenteLeitura}
                        value={regra.quantidadeCaracteres}
                        onChange={(e) =>
                          atualizarRegra(idx, {
                            quantidadeCaracteres: Math.max(1, Math.min(64, Number(e.target.value) || 1)),
                          })
                        }
                        className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono font-bold text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                      />
                    </div>

                    <div className="flex flex-col justify-end gap-1.5 pb-1">
                      <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={somenteLeitura}
                          checked={regra.apenasNumeros}
                          onChange={(e) => atualizarRegra(idx, { apenasNumeros: e.target.checked })}
                          className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                        />
                        Apenas números
                      </label>
                      {regra.tipoOrigem === 'local' && (
                        <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            disabled={somenteLeitura}
                            checked={Boolean(regra.extrairComandaAutomatica)}
                            onChange={(e) =>
                              atualizarRegra(idx, { extrairComandaAutomatica: e.target.checked })
                            }
                            className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                          />
                          Extrair comanda automática
                        </label>
                      )}
                    </div>
                  </div>

                  {/* Prefixos iniciais */}
                  <div className="space-y-2 pt-1 border-t border-slate-200/80">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-[11px] font-bold text-slate-700 uppercase tracking-wide">
                        Início permitido (prefixos)
                      </label>
                      <span className="text-[11px] text-slate-500">
                        {regra.prefixosPermitidos.length === 0
                          ? 'Aceita qualquer início'
                          : `${regra.prefixosPermitidos.length} prefixo(s) configurado(s)`}
                      </span>
                    </div>

                    {!somenteLeitura && (
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          aria-label={`Novo prefixo para ${regra.nome}`}
                          value={valorPrefixo}
                          onChange={(e) =>
                            setNovoPrefixoPorRegra((prev) => ({
                              ...prev,
                              [regra.id]: e.target.value,
                            }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              adicionarPrefixos(idx, regra.id);
                            }
                          }}
                          placeholder="Ex: 13 ou 789, 500 (Enter para adicionar)"
                          className="flex-1 px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => adicionarPrefixos(idx, regra.id)}
                          className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold transition flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Adicionar
                        </button>
                      </div>
                    )}

                    {regra.prefixosPermitidos.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {regra.prefixosPermitidos.map((p) => (
                          <span
                            key={p}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-indigo-200 text-xs font-mono font-bold text-indigo-800 shadow-2xs"
                          >
                            <span>Começa com {p}</span>
                            {!somenteLeitura && (
                              <button
                                type="button"
                                onClick={() => removerPrefixo(idx, p)}
                                aria-label={`Remover prefixo ${p} de ${regra.nome}`}
                                className="text-slate-400 hover:text-red-600 ml-0.5 cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {!somenteLeitura && (
            <button
              type="button"
              onClick={adicionarNovaRegra}
              className="w-full py-2 border border-dashed border-slate-300 hover:border-indigo-400 hover:bg-indigo-50/40 rounded-xl text-xs font-semibold text-slate-700 hover:text-indigo-700 transition flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Adicionar nova regra de etiqueta
            </button>
          )}

          {/* Simulador / Testador em tempo real */}
          <div className="rounded-xl border border-slate-200 bg-slate-900 text-white p-4 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-indigo-300">
              <Scan className="w-4 h-4" />
              Testar Código de Barras antes de Salvar
            </div>
            <input
              type="text"
              aria-label="Testar código de barras"
              value={codigoTeste}
              onChange={(e) => setCodigoTeste(e.target.value)}
              placeholder="Digite ou bipe um código para testar (ex: 13901201 ou 789123456789)..."
              className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-xs font-mono text-white placeholder-slate-400 focus:ring-2 focus:ring-indigo-400 focus:outline-none"
            />
            {resultadoTeste && (
              <div
                className={`px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 ${
                  resultadoTeste.tipoOrigem !== 'outro'
                    ? 'bg-emerald-950/90 text-emerald-200 border border-emerald-500/40'
                    : 'bg-rose-950/90 text-rose-200 border border-rose-500/40'
                }`}
              >
                {resultadoTeste.tipoOrigem !== 'outro' ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>
                      Aceito como <strong>{resultadoTeste.regraNome || resultadoTeste.tipoOrigem}</strong>
                      {resultadoTeste.comandaExtraida
                        ? ` • Comanda automática: #${resultadoTeste.comandaExtraida}`
                        : ''}
                    </span>
                  </>
                ) : (
                  <>
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>Rejeitado — não atende nenhuma regra ativa ({resumoPadrao}).</span>
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Rodapé */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            {!somenteLeitura && (
              <button
                type="button"
                onClick={restaurarPadrao}
                disabled={salvando}
                className="px-3 py-2 border border-slate-300 text-slate-700 hover:bg-slate-100 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Restaurar Padrão
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={aoFechar}
              disabled={salvando}
              className="px-4 py-2 border border-slate-300 text-slate-700 hover:bg-slate-100 rounded-lg text-xs font-medium transition cursor-pointer"
            >
              {somenteLeitura ? 'Fechar' : 'Cancelar'}
            </button>
            {!somenteLeitura && (
              <button
                type="button"
                onClick={() => void handleSalvar()}
                disabled={salvando}
                className="px-5 py-2 bg-[#4169E1] hover:bg-[#3558C8] disabled:opacity-60 text-white rounded-lg text-xs font-bold transition shadow-sm flex items-center gap-1.5 cursor-pointer"
              >
                {salvando ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                {salvando ? 'Salvando...' : 'Salvar Configuração'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
