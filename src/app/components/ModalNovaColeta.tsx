import { useState, useMemo, useRef, useEffect, useId } from 'react';
import { X, CheckCircle2, Scan, AlertCircle } from 'lucide-react';
import { ConfiguracaoColetaParametros, NovoAtendimentoColetaInput } from '../types/coleta';
import {
  COLETA_CONFIG_UPDATED_EVENT,
  salvarNovoAtendimento,
  carregarUsuariosResponsaveisColeta,
  filtrarUsuariosResponsaveisColeta,
  analisarLoteEtiquetasColeta,
  obterConfiguracaoColeta,
  sincronizarConfiguracaoColeta,
  formatarMensagemCodigoForaPadrao,
  UsuarioResponsavelColeta,
} from '../services/coletaService';

type Props = {
  aberto: boolean;
  aoFechar: () => void;
  aoSucesso: (codigo: string) => void;
  usuarioLogadoNome?: string;
  unidadePadrao?: string;
  usuariosResponsaveis?: UsuarioResponsavelColeta[];
};

export default function ModalNovaColeta({
  aberto,
  aoFechar,
  aoSucesso,
  usuarioLogadoNome = '',
  unidadePadrao = 'MTZ',
  usuariosResponsaveis,
}: Props) {
  const [codigoComanda, setCodigoComanda] = useState('');
  const dataHoje = useMemo(() => {
    const hoje = new Date();
    const dia = String(hoje.getDate()).padStart(2, '0');
    const mes = String(hoje.getMonth() + 1).padStart(2, '0');
    const ano = hoje.getFullYear();
    return `${dia}/${mes}/${ano}`;
  }, []);
  const [responsavelColeta, setResponsavelColeta] = useState('');
  const [opcoesResponsaveis, setOpcoesResponsaveis] = useState<UsuarioResponsavelColeta[]>([]);
  const [carregandoResponsaveis, setCarregandoResponsaveis] = useState(false);
  const [barcodesText, setBarcodesText] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [configColeta, setConfigColeta] = useState<ConfiguracaoColetaParametros>(() =>
    obterConfiguracaoColeta()
  );

  const barcodeInputRef = useRef<HTMLTextAreaElement>(null);
  const baseId = useId();

  useEffect(() => {
    if (!aberto) return;

    setCodigoComanda('');
    setBarcodesText('');
    setErro(null);
    setConfigColeta(obterConfiguracaoColeta());
    void sincronizarConfiguracaoColeta().then(setConfigColeta);

    const handleConfigAtualizada = (ev: Event) => {
      const detail = (ev as CustomEvent<ConfiguracaoColetaParametros>)?.detail;
      setConfigColeta(detail || obterConfiguracaoColeta());
    };
    window.addEventListener(COLETA_CONFIG_UPDATED_EVENT, handleConfigAtualizada);

    if (Array.isArray(usuariosResponsaveis)) {
      const filtrados = filtrarUsuariosResponsaveisColeta(usuariosResponsaveis);
      setOpcoesResponsaveis(filtrados);
      const matchLogado = filtrados.find(
        (u) => u.nome.trim().toLowerCase() === usuarioLogadoNome.trim().toLowerCase()
      );
      setResponsavelColeta(matchLogado ? matchLogado.nome : '');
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
        setResponsavelColeta(matchLogado ? matchLogado.nome : '');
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
    };
  }, [aberto, usuarioLogadoNome, usuariosResponsaveis]);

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

  const comandaEfetiva = analiseLote.comandaAutomatica ?? codigoComanda;
  const comandaPreenchidaAutomaticamente = Boolean(analiseLote.comandaAutomatica);

  if (!aberto) return null;

  const handleSalvar = (e: React.FormEvent) => {
    e.preventDefault();
    setErro(null);

    if (parsedBarcodes.length === 0) {
      setErro('Bipe pelo menos uma etiqueta de amostra (tubo ou frasco).');
      return;
    }

    const codigosForaPadrao = analiseLote.itensAnalisados
      .filter((item) => item.tipoOrigem === 'outro')
      .map((item) => item.codigoBarras);
    if (codigosForaPadrao.length > 0) {
      setErro(formatarMensagemCodigoForaPadrao(codigosForaPadrao, configColeta));
      return;
    }

    if (analiseLote.conflitoComandasLocais) {
      setErro(
        `Foram bipadas etiquetas locais (8 dígitos) de comandas diferentes na mesma coleta: ${analiseLote.comandasLocaisDetectadas.join(', ')}.`
      );
      return;
    }

    const comanda = comandaEfetiva.trim();
    if (!comanda) {
      setErro(
        analiseLote.somenteTerceirizados
          ? 'Como há somente etiquetas de 12 dígitos (exames terceirizados), informe o número da comanda manualmente.'
          : 'Informe o número da comanda.'
      );
      return;
    }

    if (!responsavelColeta.trim()) {
      setErro('Selecione o responsável pela coleta.');
      return;
    }

    const input: NovoAtendimentoColetaInput = {
      codigo: comanda,
      data: dataHoje,
      coletadora: responsavelColeta.trim(),
      unidade: unidadePadrao,
      codigosBarras: parsedBarcodes,
    };

    try {
      const salvo = salvarNovoAtendimento(input);
      aoSucesso(salvo.codigo);
      aoFechar();
    } catch (err: any) {
      setErro(err?.message || 'Falha ao registrar a coleta.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white rounded-xl shadow-2xl max-w-lg w-full flex flex-col overflow-hidden border border-slate-200">
        {/* Header */}
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-blue-600 rounded-lg">
              <Scan className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="text-base font-bold leading-tight">Novo Atendimento / Coleta</h2>
              <p className="text-xs text-slate-300">
                1ª Bipagem das etiquetas vinculadas à comanda
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={aoFechar}
            className="text-slate-400 hover:text-white p-1 rounded-lg transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSalvar} noValidate className="p-5 space-y-4">
          {erro && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2 text-xs text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
              <span>{erro}</span>
            </div>
          )}

          {/* 1. Número da Comanda */}
          <div>
            <label htmlFor={`${baseId}-comanda`} className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
              Número da Comanda *
            </label>
            <input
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
                  : 'Automático p/ 8 dígitos (local) ou manual p/ 12 dígitos'
              }
              required={!comandaPreenchidaAutomaticamente}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono font-semibold focus:ring-2 focus:ring-blue-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* 2. Data (Fixa na data de hoje) */}
            <div>
              <label htmlFor={`${baseId}-data`} className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                Data da Coleta
              </label>
              <input
                id={`${baseId}-data`}
                type="text"
                value={dataHoje}
                readOnly
                disabled
                aria-label="Data da Coleta"
                className="w-full px-3 py-2 border border-slate-200 bg-slate-100 text-slate-600 rounded-lg text-xs font-semibold cursor-not-allowed select-none"
              />
            </div>

            {/* 3. Responsável pela Coleta (Select com cargos técnicos) */}
            <div>
              <label htmlFor={`${baseId}-resp`} className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                Responsável pela Coleta *
              </label>
              <select
                id={`${baseId}-resp`}
                value={responsavelColeta}
                onChange={(e) => setResponsavelColeta(e.target.value)}
                required
                className="w-full px-3 py-2 border border-slate-300 bg-white rounded-lg text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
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

          {/* 4. Bipagem das Etiquetas (idêntico ao método de /app/amostras) */}
          <div className="space-y-1 pt-1">
            <div className="flex items-center justify-between">
              <label htmlFor={`${baseId}-barcodes`} className="text-xs font-bold text-slate-800 uppercase tracking-wide flex items-center gap-1.5">
                <Scan className="w-3.5 h-3.5 text-blue-600" />
                Bipar Etiquetas dos Tubos e Frascos *
              </label>
              <span className="text-[11px] font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded-full border border-blue-200">
                {parsedBarcodes.length} etiqueta(s) bipada(s)
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              Aponte o leitor de código de barras para bipar as etiquetas coladas nos tubos e frascos desta comanda (um por linha).
            </p>
            <textarea
              id={`${baseId}-barcodes`}
              ref={barcodeInputRef}
              rows={5}
              value={barcodesText}
              onChange={(e) => setBarcodesText(e.target.value)}
              placeholder="Escaneie ou digite as etiquetas aqui...&#10;Exemplo:&#10;0138940-1&#10;0138940-2&#10;0138940-3"
              className="w-full rounded-lg border border-slate-300 p-2.5 text-xs font-mono text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500 transition"
            />
          </div>

          {/* Footer */}
          <div className="pt-3 border-t border-slate-200 flex items-center justify-between">
            <button
              type="button"
              onClick={aoFechar}
              className="px-4 py-2 border border-slate-300 text-slate-700 hover:bg-slate-100 rounded-lg text-xs font-medium transition"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold transition shadow-sm flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" />
              Salvar Coleta
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
