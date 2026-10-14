import { useEffect, useState, useRef } from 'react';
import { useParams, useSearchParams, Link } from 'react-router';
import {
  FileText,
  Download,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  ShieldCheck,
  RefreshCw,
  Cpu,
  User,
  MapPin,
  Tag,
  Clock,
} from 'lucide-react';
import { consultarEquipamentoPublico } from '../utils/equipamentosApi';
import {
  baixarFichaTecnicaEquipamentoPdf,
  obterBlobUrlFichaTecnicaPdf,
} from '../utils/fichaTecnicaEquipamentoPdf';
import { validarTokenDownloadSeguro, descompactarDadosEquipamento } from '../utils/qrCodeDownloadPdf';
import type { EquipamentoPublico } from '../types/equipamentos';

export default function DownloadFichaTecnica() {
  const { patrimonio } = useParams<{ patrimonio: string }>();
  const [searchParams] = useSearchParams();
  const tokenParam = searchParams.get('token');
  const dParam = searchParams.get('d');

  const [carregando, setCarregando] = useState(true);
  const [equipamento, setEquipamento] = useState<EquipamentoPublico | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [avisoSeguranca, setAvisoSeguranca] = useState<string | null>(null);
  const [baixando, setBaixando] = useState(false);
  const [downloadConcluido, setDownloadConcluido] = useState(false);
  const downloadDisparadoRef = useRef(false);

  useEffect(() => {
    let ativo = true;

    async function carregarEBaixar() {
      if (!patrimonio) {
        setErro('Código de patrimônio não especificado no link do QR Code.');
        setCarregando(false);
        return;
      }

      setCarregando(true);
      setErro(null);

      try {
        // 1. Tenta carregar os dados imediatamente a partir do payload autónomo no QR Code (Zero Latência / Sem Erro de Vercel)
        let item: EquipamentoPublico | null = null;
      if (dParam) {
        item = descompactarDadosEquipamento(dParam);
      }

      // 2. Se não veio no QR Code (link legado), busca remotamente na base centralizada
      if (!item) {
        try {
          item = await consultarEquipamentoPublico(patrimonio);
        } catch (err: any) {
          console.warn('Falha na consulta remota pública do patrimônio:', err);
        }
      }

      if (!ativo) return;

      if (!item) {
        setErro(`Patrimônio "${patrimonio}" não localizado na base de dados centralizada.`);
        setCarregando(false);
        return;
      }

      // Validação de token de segurança se presente
      if (tokenParam) {
        const ehValido = validarTokenDownloadSeguro(item.patrimonio, tokenParam, item.id, item.criadoEm);
        if (!ehValido) {
          setAvisoSeguranca('Link de download com token desatualizado ou não autenticado.');
        }
      }

      setEquipamento(item);
      setCarregando(false);

        // Disparo automático imediato do download do PDF ao escanear o QR Code
        if (!downloadDisparadoRef.current) {
          downloadDisparadoRef.current = true;
          setBaixando(true);
          try {
            await baixarFichaTecnicaEquipamentoPdf(item);
            if (ativo) {
              setDownloadConcluido(true);
            }
          } catch (downErr) {
            console.warn('Disparo automático do PDF bloqueado pelo navegador mobile:', downErr);
          } finally {
            if (ativo) setBaixando(false);
          }
        }
      } catch (err: any) {
        if (!ativo) return;
        setErro(err?.message || 'Falha ao processar o download da ficha técnica.');
      } finally {
        if (ativo) setCarregando(false);
      }
    }

    carregarEBaixar();

    return () => {
      ativo = false;
    };
  }, [patrimonio, tokenParam]);

  const dispararDownloadManual = async () => {
    if (!equipamento || baixando) return;
    setBaixando(true);
    try {
      await baixarFichaTecnicaEquipamentoPdf(equipamento);
      setDownloadConcluido(true);
    } catch (err: any) {
      setErro(err?.message || 'Erro ao realizar o download do arquivo PDF.');
    } finally {
      setBaixando(false);
    }
  };

  const abrirVisualizacaoNavegador = async () => {
    if (!equipamento) return;
    try {
      const url = await obterBlobUrlFichaTecnicaPdf(equipamento);
      window.open(url, '_blank');
    } catch (err: any) {
      setErro(err?.message || 'Erro ao abrir visualizador do PDF.');
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-850 to-indigo-950 text-white flex flex-col justify-between p-4 sm:p-6 font-sans">
      <div className="max-w-md mx-auto w-full pt-4 sm:pt-8 space-y-6">
        {/* Cabeçalho */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-indigo-600/20 border border-indigo-500/30 text-indigo-400 mb-1 shadow-lg shadow-indigo-500/10 backdrop-blur-md">
            <FileText className="w-8 h-8" />
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-100">
            Download da Ficha Técnica
          </h1>
          <p className="text-xs text-slate-400 max-w-xs mx-auto">
            Acesso direto e seguro ao documento oficial em PDF do patrimônio escaneado via QR Code.
          </p>
        </div>

        {/* Estado: Carregando */}
        {carregando && (
          <div className="bg-slate-800/80 border border-slate-700/60 rounded-3xl p-6 text-center space-y-4 shadow-xl backdrop-blur-xl">
            <RefreshCw className="w-8 h-8 mx-auto text-indigo-400 animate-spin" />
            <div>
              <div className="text-sm font-semibold text-slate-200">
                Gerando documento PDF oficial...
              </div>
              <div className="text-xs text-slate-400 mt-1">
                Compilando especificações técnicas e dados de rastreabilidade.
              </div>
            </div>
          </div>
        )}

        {/* Estado: Erro */}
        {!carregando && erro && (
          <div className="bg-rose-950/60 border border-rose-800/50 rounded-3xl p-6 space-y-4 text-center shadow-xl backdrop-blur-xl">
            <AlertCircle className="w-10 h-10 mx-auto text-rose-400" />
            <div>
              <div className="text-sm font-bold text-rose-200">Falha no Acesso à Ficha Técnica</div>
              <div className="text-xs text-rose-300/80 mt-1">{erro}</div>
            </div>
            <Link
              to="/"
              className="inline-flex items-center justify-center px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 transition"
            >
              Voltar à Página Inicial
            </Link>
          </div>
        )}

        {/* Estado: Sucesso e Ações de Download */}
        {!carregando && equipamento && (
          <div className="space-y-4">
            {/* Card Principal de Download */}
            <div className="bg-slate-800/90 border border-slate-700/80 rounded-3xl p-6 shadow-2xl backdrop-blur-xl space-y-5">
              <div className="flex items-center justify-between border-b border-slate-700/60 pb-4">
                <div>
                  <span className="text-[10px] uppercase font-bold tracking-wider text-indigo-400 block">
                    Patrimônio
                  </span>
                  <span className="text-lg font-black font-mono text-white">
                    {equipamento.patrimonio}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-semibold">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Autenticado</span>
                </div>
              </div>

              <div>
                <h2 className="text-base font-bold text-slate-100">{equipamento.descricao}</h2>
                <div className="text-xs text-slate-400 mt-0.5">
                  {[equipamento.marca, equipamento.modelo].filter(Boolean).join(' • ') || 'Equipamento Corporativo'}
                </div>
              </div>

              {/* Status do Download */}
              <div className="p-3.5 rounded-2xl bg-slate-900/60 border border-slate-700/50 flex items-center gap-3">
                {downloadConcluido ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                ) : (
                  <Download className="w-5 h-5 text-indigo-400 shrink-0 animate-bounce" />
                )}
                <div className="text-xs">
                  <div className="font-semibold text-slate-200">
                    {downloadConcluido
                      ? 'Download iniciado com sucesso!'
                      : 'O download deve iniciar automaticamente.'}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Arquivo: <span className="font-mono text-indigo-300">Ficha_Tecnica_{equipamento.patrimonio}.pdf</span>
                  </div>
                </div>
              </div>

              {/* Botões de Ação Direta */}
              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  onClick={dispararDownloadManual}
                  disabled={baixando}
                  className="w-full py-3.5 px-4 rounded-2xl bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 text-white font-bold text-xs flex items-center justify-center gap-2 transition shadow-lg shadow-indigo-600/30 cursor-pointer disabled:opacity-50"
                >
                  <Download className="w-4 h-4" />
                  {baixando ? 'Baixando PDF...' : 'Baixar Arquivo PDF Novamente'}
                </button>

                <button
                  type="button"
                  onClick={abrirVisualizacaoNavegador}
                  className="w-full py-2.5 px-4 rounded-2xl bg-slate-700/60 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center justify-center gap-2 transition border border-slate-600/50 cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                  Abrir / Visualizar no Navegador
                </button>
              </div>

              {avisoSeguranca && (
                <div className="text-[11px] text-amber-400 bg-amber-500/10 border border-amber-500/20 p-2.5 rounded-xl text-center">
                  {avisoSeguranca}
                </div>
              )}
            </div>

            {/* Resumo Rápido das Especificações Técnicas */}
            <div className="bg-slate-800/60 border border-slate-700/50 rounded-2xl p-4 space-y-3 text-xs">
              <div className="font-bold text-slate-300 flex items-center gap-1.5 pb-1 border-b border-slate-700/40">
                <Cpu className="w-3.5 h-3.5 text-indigo-400" />
                Especificações Técnicas no PDF
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11.5px]">
                {equipamento.responsavelNome && (
                  <div className="col-span-2 flex items-center gap-1.5 text-slate-300">
                    <User className="w-3 h-3 text-slate-400 shrink-0" />
                    <span>Responsável: <strong className="text-white">{equipamento.responsavelNome}</strong></span>
                  </div>
                )}
                <div className="flex items-center gap-1.5 text-slate-300">
                  <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                  <span>Local: <strong className="text-white">{equipamento.local}</strong></span>
                </div>
                {equipamento.setor && (
                  <div className="flex items-center gap-1.5 text-slate-300">
                    <Tag className="w-3 h-3 text-slate-400 shrink-0" />
                    <span>Setor: <strong className="text-white">{equipamento.setor}</strong></span>
                  </div>
                )}
                {equipamento.numeroSerie && (
                  <div className="col-span-2 text-slate-300">
                    <span>Nº Série: <strong className="text-white font-mono">{equipamento.numeroSerie}</strong></span>
                  </div>
                )}
              </div>

              {Object.keys(equipamento.especificacoes || {}).length > 0 && (
                <div className="pt-2 border-t border-slate-700/40 space-y-1">
                  {Object.entries(equipamento.especificacoes).slice(0, 4).map(([k, v]) => (
                    <div key={k} className="flex justify-between text-[11px] text-slate-400">
                      <span>{k}:</span>
                      <span className="font-medium text-slate-200">{v}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Rodapé Corporativo */}
        <div className="text-center text-[11px] text-slate-500 pt-2 pb-4">
          Sistema de Rastreabilidade e Gestão de Patrimônio • PDF Oficial Autenticado
        </div>
      </div>
    </div>
  );
}
