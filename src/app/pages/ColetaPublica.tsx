import { useState, useMemo, useRef, useEffect, useId } from 'react';
import { CheckCircle2, XCircle, X, Scan, AlertCircle, RotateCcw, Sparkles, Keyboard, Loader2 } from 'lucide-react';
import {
  ConfiguracaoColetaParametros,
  NovoAtendimentoColetaInput,
  SituacaoColetaOrigem,
} from '../types/coleta';
import {
  COLETA_CONFIG_UPDATED_EVENT,
  salvarNovoAtendimentoAsync,
  carregarUsuariosResponsaveisColeta,
  filtrarUsuariosResponsaveisColeta,
  sincronizarColetasRemotas,
  sincronizarConfiguracaoColeta,
  obterConfiguracaoColeta,
  analisarLoteEtiquetasColeta,
  descreverPadraoColeta,
  formatarMensagemCodigoForaPadrao,
  UsuarioResponsavelColeta,
} from '../services/coletaService';
import { getSession } from '../utils/session';

type Props = {
  usuariosResponsaveis?: UsuarioResponsavelColeta[];
  aoSucesso?: (codigo: string) => void;
};

const obterDataHojeFormatada = (): string => {
  const hoje = new Date();
  const dia = String(hoje.getDate()).padStart(2, '0');
  const mes = String(hoje.getMonth() + 1).padStart(2, '0');
  const ano = hoje.getFullYear();
  return `${dia}/${mes}/${ano}`;
};

export default function ColetaPublica({ usuariosResponsaveis, aoSucesso }: Props) {
  const session = getSession();
  const usuarioLogadoNome = session?.nome || '';
  const unidadePadrao = session?.unidadeSlug || 'MTZ';

  const [codigoComanda, setCodigoComanda] = useState('');
  const [dataHoje, setDataHoje] = useState<string>(() => obterDataHojeFormatada());

  const [responsavelColeta, setResponsavelColeta] = useState('');
  const [opcoesResponsaveis, setOpcoesResponsaveis] = useState<UsuarioResponsavelColeta[]>([]);
  const [carregandoResponsaveis, setCarregandoResponsaveis] = useState(false);
  const [barcodesText, setBarcodesText] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [sucessoMensagem, setSucessoMensagem] = useState<string | null>(null);
  const [confirmacaoAberta, setConfirmacaoAberta] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [statusColetaPorCodigo, setStatusColetaPorCodigo] = useState<
    Record<string, SituacaoColetaOrigem>
  >({});
  const [quantidadeTubosPorCodigo, setQuantidadeTubosPorCodigo] = useState<
    Record<string, number>
  >({});
  const [configColeta, setConfigColeta] = useState<ConfiguracaoColetaParametros>(() =>
    obterConfiguracaoColeta()
  );

  const comandaInputRef = useRef<HTMLInputElement>(null);
  const barcodeInputRef = useRef<HTMLTextAreaElement>(null);
  const ultimaInteracaoRef = useRef<number>(Date.now());
  const baseId = useId();

  useEffect(() => {
    const registrarInteracao = () => {
      ultimaInteracaoRef.current = Date.now();
    };

    const eventos: Array<keyof WindowEventMap> = [
      'keydown',
      'mousedown',
      'touchstart',
      'input',
      'change',
    ];
    eventos.forEach((ev) => window.addEventListener(ev, registrarInteracao, { passive: true }));

    const verificarAtualizacaoAutomatica = () => {
      const temDadosEmAndamento = Boolean(
        codigoComanda.trim() || barcodesText.trim() || confirmacaoAberta || salvando
      );
      if (temDadosEmAndamento) return;

      const tempoOciosoMs = Date.now() - ultimaInteracaoRef.current;
      const dataAtual = obterDataHojeFormatada();
      const virouODia = dataAtual !== dataHoje;

      // Atualiza se o dia virou (sem interação nos últimos 30s) ou se ficou 5 min sem uso
      if ((virouODia && tempoOciosoMs >= 30_000) || tempoOciosoMs >= 5 * 60_000) {
        if (virouODia) {
          setDataHoje(dataAtual);
        }
        window.location.reload();
      }
    };

    const intervalId = window.setInterval(verificarAtualizacaoAutomatica, 30_000);
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        verificarAtualizacaoAutomatica();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      eventos.forEach((ev) => window.removeEventListener(ev, registrarInteracao));
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [codigoComanda, barcodesText, confirmacaoAberta, salvando, dataHoje]);

  useEffect(() => {
    void sincronizarColetasRemotas();
    void sincronizarConfiguracaoColeta().then(setConfigColeta);

    const handleConfigAtualizada = (ev: Event) => {
      const detail = (ev as CustomEvent<ConfiguracaoColetaParametros>)?.detail;
      setConfigColeta(detail || obterConfiguracaoColeta());
    };
    const handleFocusConfig = () => {
      void sincronizarConfiguracaoColeta({ forcar: true }).then(setConfigColeta);
    };
    window.addEventListener(COLETA_CONFIG_UPDATED_EVENT, handleConfigAtualizada);
    window.addEventListener('focus', handleFocusConfig);

    if (Array.isArray(usuariosResponsaveis)) {
      const filtrados = filtrarUsuariosResponsaveisColeta(usuariosResponsaveis);
      setOpcoesResponsaveis(filtrados);
      const matchLogado = filtrados.find(
        (u) => u.nome.trim().toLowerCase() === usuarioLogadoNome.trim().toLowerCase()
      );
      if (matchLogado) setResponsavelColeta(matchLogado.nome);
      return;
    }

    let ativo = true;
    setCarregandoResponsaveis(true);
    carregarUsuariosResponsaveisColeta()
      .then((filtrados) => {
        if (!ativo) return;
        setOpcoesResponsaveis(filtrados);
        const matchLogado = filtrados.find(
          (u) => u.nome.trim().toLowerCase() === usuarioLogadoNome.trim().toLowerCase()
        );
        if (matchLogado) {
          setResponsavelColeta((prev) => prev || matchLogado.nome);
        }
      })
      .catch(() => {
        if (!ativo) return;
        setOpcoesResponsaveis([]);
      })
      .finally(() => {
        if (ativo) setCarregandoResponsaveis(false);
      });

    return () => {
      ativo = false;
      window.removeEventListener(COLETA_CONFIG_UPDATED_EVENT, handleConfigAtualizada);
      window.removeEventListener('focus', handleFocusConfig);
    };
  }, [usuarioLogadoNome, usuariosResponsaveis]);

  const parsedBarcodes = useMemo(() => {
    return String(barcodesText || '')
      .split(/\r?\n|,|;/g)
      .map((v) => v.trim())
      .filter(Boolean);
  }, [barcodesText]);

  const analiseLote = useMemo(
    () => analisarLoteEtiquetasColeta(parsedBarcodes, configColeta),
    [parsedBarcodes, configColeta]
  );

  const descricaoPadraoColeta = useMemo(
    () => descreverPadraoColeta(configColeta),
    [configColeta]
  );

  const codigosForaPadrao = useMemo(
    () =>
      analiseLote.itensAnalisados
        .filter((item) => item.tipoOrigem === 'outro')
        .map((item) => item.codigoBarras),
    [analiseLote.itensAnalisados]
  );

  const comandaEfetiva = analiseLote.comandaAutomatica ?? codigoComanda;
  const comandaPreenchidaAutomaticamente = Boolean(analiseLote.comandaAutomatica);

  const handleLimpar = () => {
    setCodigoComanda('');
    setBarcodesText('');
    setStatusColetaPorCodigo({});
    setConfirmacaoAberta(false);
    setErro(null);
    barcodeInputRef.current?.focus();
  };

  const handleAbrirConfirmacao = (e: React.FormEvent) => {
    e.preventDefault();
    setErro(null);
    setSucessoMensagem(null);

    if (parsedBarcodes.length === 0) {
      setErro('Bipe pelo menos uma etiqueta de amostra (tubo ou frasco).');
      barcodeInputRef.current?.focus();
      return;
    }

    if (codigosForaPadrao.length > 0) {
      setErro(formatarMensagemCodigoForaPadrao(codigosForaPadrao, configColeta));
      barcodeInputRef.current?.focus();
      return;
    }

    if (analiseLote.conflitoComandasLocais) {
      setErro(
        `Foram bipadas etiquetas locais (8 dígitos) de comandas diferentes na mesma coleta: ${analiseLote.comandasLocaisDetectadas.join(', ')}. Verifique os tubos bipados.`
      );
      barcodeInputRef.current?.focus();
      return;
    }

    const comanda = comandaEfetiva.trim();
    if (!comanda) {
      setErro(
        analiseLote.somenteTerceirizados
          ? 'Como há somente etiquetas de 12 dígitos (exames terceirizados), informe o número da comanda manualmente.'
          : 'Informe o número da comanda.'
      );
      comandaInputRef.current?.focus();
      return;
    }

    if (!responsavelColeta.trim()) {
      setErro('Selecione o responsável pela coleta.');
      return;
    }

    const mapaInicial: Record<string, SituacaoColetaOrigem> = {};
    const mapaTubosInicial: Record<string, number> = {};
    for (const item of analiseLote.itensAnalisados) {
      mapaInicial[item.codigoBarras] =
        statusColetaPorCodigo[item.codigoBarras] || 'coletado';
      mapaTubosInicial[item.codigoBarras] =
        quantidadeTubosPorCodigo[item.codigoBarras] ?? 1;
    }
    setStatusColetaPorCodigo(mapaInicial);
    setQuantidadeTubosPorCodigo(mapaTubosInicial);
    setConfirmacaoAberta(true);
  };

  const handleDefinirSituacaoEtiqueta = (
    codigoBarras: string,
    situacao: SituacaoColetaOrigem
  ) => {
    setStatusColetaPorCodigo((prev) => ({
      ...prev,
      [codigoBarras]: situacao,
    }));
  };

  const handleDefinirQuantidadeTubos = (codigoBarras: string, quantidade: number) => {
    const normalizada = Math.max(1, Math.min(99, Math.floor(quantidade || 1)));
    setQuantidadeTubosPorCodigo((prev) => ({
      ...prev,
      [codigoBarras]: normalizada,
    }));
  };

  const resumoConfirmacao = useMemo(() => {
    let coletadas = 0;
    let naoColetadas = 0;
    let totalTubos = 0;
    for (const item of analiseLote.itensAnalisados) {
      if (statusColetaPorCodigo[item.codigoBarras] === 'nao_coletado') {
        naoColetadas += 1;
      } else {
        coletadas += 1;
        totalTubos += quantidadeTubosPorCodigo[item.codigoBarras] ?? 1;
      }
    }
    return { coletadas, naoColetadas, totalTubos };
  }, [analiseLote.itensAnalisados, statusColetaPorCodigo, quantidadeTubosPorCodigo]);

  const handleConfirmarESalvar = async () => {
    if (salvando) return;
    setErro(null);
    setSalvando(true);
    const comanda = comandaEfetiva.trim();

    const input: NovoAtendimentoColetaInput = {
      codigo: comanda,
      data: dataHoje,
      coletadora: responsavelColeta.trim(),
      unidade: unidadePadrao,
      codigosBarras: parsedBarcodes,
      statusColetaPorCodigo,
      quantidadeTubosPorCodigo,
    };

    try {
      const salvo = await salvarNovoAtendimentoAsync(input);
      const detalheNaoColetadas =
        resumoConfirmacao.naoColetadas > 0
          ? ` (${resumoConfirmacao.coletadas} coletada(s) e ${resumoConfirmacao.naoColetadas} não coletada(s))`
          : ` (${salvo.totalAmostras} etiqueta(s) coletada(s))`;
      setSucessoMensagem(
        `Comanda #${salvo.codigo}${detalheNaoColetadas} registrada com sucesso e enviada para a Triagem de Coleta!`
      );
      setConfirmacaoAberta(false);
      setCodigoComanda('');
      setBarcodesText('');
      setStatusColetaPorCodigo({});
      setQuantidadeTubosPorCodigo({});
      aoSucesso?.(salvo.codigo);
      barcodeInputRef.current?.focus();
    } catch (err: any) {
      setConfirmacaoAberta(false);
      setErro(err?.message || 'Falha ao registrar a coleta.');
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F7FB] flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-xl max-w-xl w-full flex flex-col overflow-hidden border border-slate-200">
        {/* Header */}
        <div className="px-6 py-5 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-blue-600 rounded-xl shadow-sm">
              <Scan className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-lg font-bold leading-tight">Novo Atendimento / Coleta</h1>
              <p className="text-xs text-slate-300 mt-0.5">
                1ª Bipagem das etiquetas vinculadas à comanda (Acesso Direto)
              </p>
            </div>
          </div>
          <span className="bg-blue-500/20 text-blue-300 border border-blue-400/30 text-[11px] font-bold px-2.5 py-1 rounded-full">
            1º Bip
          </span>
        </div>

        {/* Form Body */}
        <form onSubmit={handleAbrirConfirmacao} noValidate className="p-6 space-y-4">
          {erro && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2 text-xs text-red-700 font-medium">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
              <span>{erro}</span>
            </div>
          )}

          {sucessoMensagem && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center gap-2 text-xs text-emerald-800 font-semibold">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
              <span>{sucessoMensagem}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* 1. Data da Coleta (Fixa na data de hoje) */}
            <div>
              <label
                htmlFor={`${baseId}-data`}
                className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1"
              >
                Data da Coleta
              </label>
              <input
                id={`${baseId}-data`}
                type="text"
                value={dataHoje}
                readOnly
                disabled
                aria-label="Data da Coleta"
                className="w-full px-3.5 py-2.5 border border-slate-200 bg-slate-100 text-slate-600 rounded-lg text-xs font-semibold cursor-not-allowed select-none"
              />
            </div>

            {/* 2. Responsável pela Coleta */}
            <div>
              <label
                htmlFor={`${baseId}-resp`}
                className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1"
              >
                Responsável pela Coleta *
              </label>
              <select
                id={`${baseId}-resp`}
                value={responsavelColeta}
                onChange={(e) => setResponsavelColeta(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 border border-slate-300 bg-white rounded-lg text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
              >
                <option value="">
                  {carregandoResponsaveis
                    ? 'Carregando responsáveis...'
                    : opcoesResponsaveis.length === 0
                      ? 'Nenhum responsável elegível encontrado'
                      : 'Selecione o responsável...'}
                </option>
                {opcoesResponsaveis.map((u) => (
                  <option key={u.email || u.nome} value={u.nome}>
                    {u.nome} ({u.organizationalLevel})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 3. Bipagem das Etiquetas */}
          <div className="space-y-1.5 pt-1">
            <div className="flex items-center justify-between">
              <label
                htmlFor={`${baseId}-barcodes`}
                className="text-xs font-bold text-slate-800 uppercase tracking-wide flex items-center gap-1.5"
              >
                <Scan className="w-3.5 h-3.5 text-blue-600" />
                Bipar Etiquetas dos Tubos e Frascos *
              </label>
              <span className="text-[11px] font-bold text-blue-600 bg-blue-50 px-2.5 py-0.5 rounded-full border border-blue-200">
                {analiseLote.itensAnalisados.length} etiqueta(s) bipada(s)
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              {descricaoPadraoColeta === 'local: 8 dígitos | terceirizado: 12 dígitos' ? (
                <>
                  <strong>8 dígitos</strong> = Exame Local (6 primeiros = Comanda, 2 últimos = Tipo de Exame) •{' '}
                  <strong>12 dígitos</strong> = Exame Terceirizado.
                </>
              ) : (
                <>
                  Padrão aceito: <strong>{descricaoPadraoColeta}</strong>
                </>
              )}
            </p>
            <textarea
              id={`${baseId}-barcodes`}
              ref={barcodeInputRef}
              rows={5}
              autoFocus
              value={barcodesText}
              onChange={(e) => {
                setBarcodesText(e.target.value);
                if (erro) setErro(null);
              }}
              placeholder="Escaneie ou digite as etiquetas aqui (uma por linha)...&#10;Ex. Local (8 dígitos): 13901201&#10;Ex. Terceirizado (12 dígitos): 789123456789"
              className={`w-full rounded-lg border p-3 text-xs font-mono outline-none transition ${
                codigosForaPadrao.length > 0
                  ? 'border-red-500 bg-red-50/40 text-red-700 focus:border-red-500 focus:ring-2 focus:ring-red-500/30'
                  : 'border-slate-300 text-slate-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-500'
              }`}
            />

            {codigosForaPadrao.length > 0 && (
              <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-[11px] text-red-700 font-semibold flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <div>
                  <p>
                    Código fora do padrão ({descricaoPadraoColeta}). Bipe novamente:
                  </p>
                  <p className="font-mono font-bold text-red-600 break-all mt-0.5">
                    {codigosForaPadrao.join(', ')}
                  </p>
                </div>
              </div>
            )}

            {analiseLote.conflitoComandasLocais && (
              <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-[11px] text-red-700 font-semibold flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span>
                  Atenção: foram bipadas etiquetas locais de 8 dígitos com números de comanda diferentes (
                  <strong>{analiseLote.comandasLocaisDetectadas.join(', ')}</strong>). Mantenha apenas os tubos da mesma comanda.
                </span>
              </div>
            )}

            {analiseLote.itensAnalisados.length > 0 && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="font-bold text-slate-700 uppercase tracking-wide">
                    Leitura das Etiquetas
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {analiseLote.qtdLocais > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 font-bold">
                        {analiseLote.qtdLocais} Local(is)
                      </span>
                    )}
                    {analiseLote.qtdTerceirizados > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 font-bold">
                        {analiseLote.qtdTerceirizados} Terceirizado(s)
                      </span>
                    )}
                    {analiseLote.qtdOutros > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-700 font-bold">
                        {analiseLote.qtdOutros} Fora do padrão
                      </span>
                    )}
                  </div>
                </div>

                <div className="max-h-32 overflow-y-auto space-y-1 pr-1">
                  {analiseLote.itensAnalisados.map((item) => (
                    <div
                      key={item.codigoBarras}
                      className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-white border border-slate-200 text-[11px]"
                    >
                      <span className="font-mono font-bold text-slate-800">{item.codigoBarras}</span>
                      {item.tipoOrigem === 'local' ? (
                        <span className="inline-flex items-center gap-1.5 text-blue-700 font-semibold">
                          <span className="px-1.5 py-0.5 rounded bg-blue-50 border border-blue-200 font-bold">
                            Exame Local
                          </span>
                          <span className="font-mono text-[10px] text-slate-600">
                            Comanda {item.comandaExtraida} • Exame {item.codigoTipoExame}
                          </span>
                        </span>
                      ) : item.tipoOrigem === 'terceirizado' ? (
                        <span className="px-1.5 py-0.5 rounded bg-purple-50 border border-purple-200 text-purple-700 font-bold">
                          Exame Terceirizado (12 díg.)
                        </span>
                      ) : (
                        <span className="px-1.5 py-0.5 rounded bg-red-50 border border-red-200 text-red-700 font-bold">
                          Fora do padrão
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* 4. Número da Comanda (Automático se houver 8 dígitos, ou Manual se só houver 12 dígitos) */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label
                htmlFor={`${baseId}-comanda`}
                className="block text-xs font-bold text-slate-700 uppercase tracking-wide"
              >
                Número da Comanda *
              </label>

              {comandaPreenchidaAutomaticamente ? (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                  <Sparkles className="w-3 h-3" />
                  Automática pelos 6 primeiros dígitos
                </span>
              ) : analiseLote.somenteTerceirizados ? (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300">
                  <Keyboard className="w-3 h-3" />
                  Preenchimento manual obrigatório (só 12 dígitos)
                </span>
              ) : null}
            </div>

            <input
              ref={comandaInputRef}
              id={`${baseId}-comanda`}
              type="text"
              value={comandaEfetiva}
              onChange={(e) => {
                if (!comandaPreenchidaAutomaticamente) {
                  setCodigoComanda(e.target.value);
                }
              }}
              readOnly={comandaPreenchidaAutomaticamente}
              placeholder={
                analiseLote.somenteTerceirizados
                  ? 'Digite o número da comanda manualmente (ex: 139012)'
                  : 'Automático ao bipar exame local (8 dígitos) ou digite manualmente'
              }
              required={!comandaPreenchidaAutomaticamente}
              className={`w-full px-3.5 py-2.5 border rounded-lg text-sm font-mono font-semibold focus:outline-none transition ${comandaPreenchidaAutomaticamente
                  ? 'border-emerald-300 bg-emerald-50/60 text-emerald-900 cursor-default'
                  : analiseLote.somenteTerceirizados
                    ? 'border-amber-400 bg-amber-50/30 text-slate-900 focus:ring-2 focus:ring-amber-500'
                    : 'border-slate-300 bg-white text-slate-900 focus:ring-2 focus:ring-blue-500'
                }`}
            />

            {comandaPreenchidaAutomaticamente && analiseLote.qtdTerceirizados > 0 && (
              <p className="text-[11px] text-emerald-700 font-medium mt-1">
                As {analiseLote.qtdTerceirizados} etiqueta(s) terceirizada(s) de 12 dígitos também serão vinculadas automaticamente à comanda <strong>{comandaEfetiva}</strong>.
              </p>
            )}

            {analiseLote.somenteTerceirizados && (
              <p className="text-[11px] text-amber-700 font-medium mt-1">
                Somente etiquetas de 12 dígitos (exames terceirizados) foram bipadas — digite o Número da Comanda acima manualmente.
              </p>
            )}
          </div>

          {/* Footer */}
          <div className="pt-4 border-t border-slate-200 flex items-center justify-between">
            <button
              type="button"
              onClick={handleLimpar}
              className="px-4 py-2.5 border border-slate-300 text-slate-700 hover:bg-slate-100 rounded-lg text-xs font-medium transition flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Limpar Campos
            </button>
            <button
              type="submit"
              className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold transition shadow-sm flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" />
              Confirmar Coleta
            </button>
          </div>
        </form>
      </div>

      {/* Modal de Confirmação das Etiquetas (Coletado / Não coletado) antes de salvar */}
      {confirmacaoAberta && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirmação das Etiquetas da Coleta"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm animate-in fade-in duration-200"
        >
          <div className="bg-white rounded-2xl shadow-2xl max-w-xl w-full max-h-[90vh] flex flex-col overflow-hidden border border-slate-200">
            {/* Header da Confirmação */}
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-blue-400 block">
                  Revisão Antes de Salvar
                </span>
                <h2 className="text-base font-bold leading-tight">
                  Confirmar Etiquetas da Comanda #{comandaEfetiva.trim()}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setConfirmacaoAberta(false)}
                aria-label="Fechar confirmação"
                className="text-slate-400 hover:text-white p-1 rounded-lg transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Resumo da Coleta */}
            <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="text-slate-600">
                Responsável: <strong className="text-slate-900">{responsavelColeta}</strong> • Data:{' '}
                <strong className="text-slate-900">{dataHoje}</strong>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[11px]">
                  {resumoConfirmacao.coletadas} Coletado(s)
                </span>
                <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 font-bold text-[11px]">
                  {resumoConfirmacao.totalTubos} Tubo(s)
                </span>
                <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-800 font-bold text-[11px]">
                  {resumoConfirmacao.naoColetadas} Não coletado(s)
                </span>
              </div>
            </div>

            {/* Lista de Etiquetas com botões Coletado (verde) e Não coletado (vermelho) */}
            <div className="p-6 overflow-y-auto space-y-2.5 flex-1">
              <p className="text-xs text-slate-600 mb-1">
                Verifique cada etiqueta abaixo e marque se o tubo/frasco foi <strong>Coletado</strong> ou{' '}
                <strong>Não coletado</strong>. Todas as etiquetas serão salvas na rastreabilidade.
              </p>

              {analiseLote.itensAnalisados.map((item, idx) => {
                const situacao = statusColetaPorCodigo[item.codigoBarras] || 'coletado';
                const isColetado = situacao === 'coletado';

                return (
                  <div
                    key={item.codigoBarras}
                    className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition ${isColetado
                        ? 'bg-emerald-50/40 border-emerald-200'
                        : 'bg-red-50/50 border-red-300'
                      }`}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="w-6 h-6 rounded-full bg-white border border-slate-200 text-slate-600 font-bold text-[11px] flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <span className="font-mono text-xs font-bold text-slate-900">
                        {item.codigoBarras}
                      </span>
                      {item.tipoOrigem === 'local' && (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-100 text-blue-700">
                          Local • Ex.{item.codigoTipoExame}
                        </span>
                      )}
                      {item.tipoOrigem === 'terceirizado' && (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-purple-100 text-purple-700">
                          Terceirizado
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        aria-pressed={isColetado}
                        onClick={() => handleDefinirSituacaoEtiqueta(item.codigoBarras, 'coletado')}
                        className={`px-3 py-1.5 rounded-lg text-xs border transition flex items-center gap-1 ${isColetado
                            ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-700 font-bold shadow-sm ring-2 ring-emerald-200'
                            : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-300 font-semibold'
                          }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Coletado
                      </button>

                      <button
                        type="button"
                        aria-pressed={!isColetado}
                        onClick={() =>
                          handleDefinirSituacaoEtiqueta(item.codigoBarras, 'nao_coletado')
                        }
                        className={`px-3 py-1.5 rounded-lg text-xs border transition flex items-center gap-1 ${!isColetado
                            ? 'bg-red-600 hover:bg-red-700 text-white border-red-700 font-bold shadow-sm ring-2 ring-red-200'
                            : 'bg-red-50 hover:bg-red-100 text-red-700 border-red-300 font-semibold'
                          }`}
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Não coletado
                      </button>

                      <div
                        className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs ${
                          isColetado
                            ? 'bg-white border-slate-300 text-slate-800'
                            : 'bg-slate-100 border-slate-200 text-slate-400 opacity-60'
                        }`}
                        title="Quantidade de tubos para esta etiqueta"
                      >
                        <span className="text-[11px] font-semibold text-slate-500">Tubos:</span>
                        <input
                          type="number"
                          min={1}
                          max={99}
                          aria-label={`Quantidade de tubos da etiqueta ${item.codigoBarras}`}
                          disabled={!isColetado}
                          value={isColetado ? (quantidadeTubosPorCodigo[item.codigoBarras] ?? 1) : 0}
                          onChange={(e) => {
                            const val = Math.max(1, Math.min(99, Number(e.target.value) || 1));
                            handleDefinirQuantidadeTubos(item.codigoBarras, val);
                          }}
                          className="w-11 text-center font-bold text-xs bg-transparent focus:outline-none disabled:cursor-not-allowed"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Footer da Confirmação */}
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
              <button
                type="button"
                disabled={salvando}
                onClick={() => setConfirmacaoAberta(false)}
                className="px-4 py-2 border border-slate-300 text-slate-700 hover:bg-slate-100 disabled:opacity-50 rounded-lg text-xs font-medium transition"
              >
                Voltar
              </button>
              <button
                type="button"
                disabled={salvando}
                onClick={() => void handleConfirmarESalvar()}
                className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white rounded-lg text-xs font-bold transition shadow-sm flex items-center gap-1.5"
              >
                {salvando ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Salvando...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    Salvar Coleta
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

