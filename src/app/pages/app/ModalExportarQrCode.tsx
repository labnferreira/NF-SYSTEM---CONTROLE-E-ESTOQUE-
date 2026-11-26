import { useState, useEffect } from 'react';
import {
  X,
  QrCode,
  Download,
  Copy,
  Check,
  ExternalLink,
  Printer,
  ShieldCheck,
  FileText,
  Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';
import type { Equipamento, EquipamentosConfig } from '../../types/equipamentos';
import {
  gerarTokenDownloadSeguro,
  montarUrlDownloadDiretoPdf,
  gerarQrCodeDownloadDataUrl,
  baixarImagemQrCodeAltaResolucao,
} from '../../utils/qrCodeDownloadPdf';
import { imprimirEtiquetaPatrimonio50x25 } from '../../utils/etiquetaPatrimonioImpressao';
import { baixarFichaTecnicaEquipamentoPdf } from '../../utils/fichaTecnicaEquipamentoPdf';

interface ModalExportarQrCodeProps {
  aberto: boolean;
  equipamento: Equipamento | null;
  config?: EquipamentosConfig;
  matrizInfo?: { nome: string; logoUrl: string };
  onImpresso?: (equipamento: Equipamento) => void;
  onFechar: () => void;
}

export default function ModalExportarQrCode({
  aberto,
  equipamento,
  config,
  matrizInfo,
  onImpresso,
  onFechar,
}: ModalExportarQrCodeProps) {
  const [dataUrl, setDataUrl] = useState<string>('');
  const [copiado, setCopiado] = useState(false);
  const [gerando, setGerando] = useState(false);
  const [nivelCorrecao, setNivelCorrecao] = useState<'M' | 'H'>('H');

  const token = equipamento
    ? gerarTokenDownloadSeguro(equipamento.patrimonio, equipamento.id, equipamento.criadoEm)
    : '';
  const urlDownload = equipamento
    ? montarUrlDownloadDiretoPdf(
        equipamento.patrimonio,
        config?.urlBasePublica,
        token,
        equipamento,
        matrizInfo?.nome || config?.nomeEmpresa,
      )
    : '';

  useEffect(() => {
    if (!aberto || !equipamento) return;
    let ativo = true;

    async function atualizarQr() {
      setGerando(true);
      try {
        const qr = await gerarQrCodeDownloadDataUrl(urlDownload, {
          largura: 400,
          margem: 2,
          nivelCorrecao,
        });
        if (ativo) setDataUrl(qr);
      } catch (err) {
        console.error('Erro ao renderizar prévia do QR Code:', err);
      } finally {
        if (ativo) setGerando(false);
      }
    }

    atualizarQr();

    return () => {
      ativo = false;
    };
  }, [aberto, equipamento, urlDownload, nivelCorrecao]);

  if (!aberto || !equipamento) return null;

  const handleCopiarLink = async () => {
    try {
      await navigator.clipboard.writeText(urlDownload);
      setCopiado(true);
      toast.success('Link de download direto copiado com sucesso!');
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      toast.error('Não foi possível copiar o link.');
    }
  };

  const handleBaixarPng = async () => {
    try {
      await baixarImagemQrCodeAltaResolucao(equipamento.patrimonio, urlDownload, 'png');
      toast.success('Imagem PNG (1024x1024 Alta Resolução) baixada!');
    } catch {
      toast.error('Erro ao exportar PNG.');
    }
  };

  const handleBaixarSvg = async () => {
    try {
      await baixarImagemQrCodeAltaResolucao(equipamento.patrimonio, urlDownload, 'svg');
      toast.success('Arquivo Vetorial SVG baixado!');
    } catch {
      toast.error('Erro ao exportar SVG.');
    }
  };

  const handleImprimirTermica = async () => {
    try {
      toast.info('Enviando etiqueta térmica 50x25 mm para a impressora...');
      const ok = await imprimirEtiquetaPatrimonio50x25(equipamento, config, matrizInfo);
      if (ok) {
        toast.success('Etiqueta enviada para impressão com sucesso!');
        if (onImpresso) {
          onImpresso(equipamento);
        }
      }
    } catch {
      toast.error('Erro ao disparar impressão da etiqueta.');
    }
  };

  const handleBaixarPdf = async () => {
    if (!equipamento) return;
    try {
      toast.info('Gerando Ficha Técnica em PDF...');
      await baixarFichaTecnicaEquipamentoPdf({
        patrimonio: equipamento.patrimonio,
        descricao: equipamento.descricao,
        categoria: equipamento.categoria,
        marca: equipamento.marca,
        modelo: equipamento.modelo,
        numeroSerie: equipamento.numeroSerie,
        especificacoes: equipamento.especificacoes || {},
        local:
          equipamento.localTipo === 'unidade'
            ? equipamento.unidadeNome || 'Unidade'
            : `Matriz (${matrizInfo?.nome || config?.nomeEmpresa || 'Sede'})`,
        setor: equipamento.setor,
        responsavelNome: equipamento.responsavelNome,
        status: equipamento.status,
        garantiaAte: equipamento.garantiaAte,
        dataAquisicao: equipamento.dataAquisicao,
        valorAquisicao: equipamento.valorAquisicao,
        fornecedor: equipamento.fornecedor,
        notaFiscal: equipamento.notaFiscal,
        observacoes: equipamento.observacoes,
        criadoEm: equipamento.criadoEm,
        empresaNome: matrizInfo?.nome || config?.nomeEmpresa,
        empresaLogoUrl: matrizInfo?.logoUrl || config?.logoUrl,
      });
      toast.success('Ficha Técnica baixada em PDF!');
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao gerar PDF da ficha técnica.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-t-3xl sm:rounded-3xl max-w-lg w-full shadow-2xl border border-gray-100 overflow-hidden animate-in fade-in zoom-in-95 duration-150 my-0 sm:my-auto max-h-[92dvh] pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-0 flex flex-col">
        {/* Cabeçalho */}
        <div className="bg-gradient-to-r from-slate-900 to-indigo-950 px-4 sm:px-6 py-4 sm:py-5 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-indigo-500/20 border border-indigo-400/30 flex items-center justify-center text-indigo-300 shrink-0">
              <QrCode className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm sm:text-base font-bold text-white">Etiqueta & Código QR de Download do PDF</h3>
                <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 flex items-center gap-1 shrink-0">
                  <ShieldCheck className="w-3 h-3" /> Seguro
                </span>
              </div>
              <p className="text-xs text-slate-300 font-mono mt-0.5 truncate">
                Patrimônio: <strong className="text-white">{equipamento.patrimonio}</strong> • {equipamento.descricao}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onFechar}
            className="p-1.5 rounded-xl hover:bg-white/10 text-slate-300 hover:text-white transition shrink-0 ml-2"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Corpo */}
        <div className="p-4 sm:p-6 space-y-5 overflow-y-auto flex-1">
          {/* Visualização do QR Code */}
          <div className="flex flex-col sm:flex-row items-center gap-5 p-4 rounded-2xl bg-slate-50 border border-slate-200/80">
            <div className="relative w-44 h-44 bg-white rounded-2xl border border-gray-200 p-2 shadow-xs shrink-0 flex items-center justify-center">
              {dataUrl ? (
                <img
                  src={dataUrl}
                  alt={`QR Code de Download ${equipamento.patrimonio}`}
                  className="w-full h-full object-contain"
                />
              ) : (
                <div className="text-xs text-gray-400 animate-pulse">Gerando QR Code...</div>
              )}
            </div>

            <div className="flex-1 space-y-2 text-center sm:text-left">
              <span className="text-xs font-bold text-gray-800 block">
                Link de Download Direto
              </span>
              <p className="text-[11.5px] text-gray-600 leading-relaxed">
                Ao ser escaneado por qualquer smartphone, este QR Code inicia imediatamente o download do arquivo PDF oficial contendo todas as especificações técnicas, dados do responsável e histórico.
              </p>

              <div className="pt-1 flex flex-wrap gap-2 justify-center sm:justify-start">
                <button
                  type="button"
                  onClick={() => setNivelCorrecao(nivelCorrecao === 'M' ? 'H' : 'M')}
                  className="text-[11px] font-medium px-2.5 py-1 rounded-lg border border-gray-200 bg-white hover:bg-slate-100 text-gray-700 transition"
                  title="Altera a redundância contra riscos na etiqueta"
                >
                  Correção de Erro: <strong>{nivelCorrecao === 'H' ? 'Alta (30% - Nível H)' : 'Média (15% - Nível M)'}</strong>
                </button>
              </div>
            </div>
          </div>

          {/* Campo da URL permanente com Ações */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-gray-700 block">
              URL Gravada no QR Code:
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={urlDownload}
                className="flex-1 px-3 py-2 text-xs font-mono bg-slate-100 border border-gray-200 rounded-xl text-gray-700 select-all focus:outline-none"
              />
              <button
                type="button"
                onClick={handleCopiarLink}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-gray-700 transition shrink-0 cursor-pointer"
                title="Copiar link para a área de transferência"
              >
                {copiado ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copiado ? 'Copiado!' : 'Copiar'}
              </button>
              <a
                href={urlDownload}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold transition shrink-0"
                title="Testar abertura direta do link"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Testar
              </a>
            </div>
          </div>

          {/* Botões de Ação Unificados */}
          <div className="space-y-2.5 pt-1">
            {/* Ação Principal: Imprimir Etiqueta Térmica 50x25 com QR Code */}
            <button
              type="button"
              onClick={handleImprimirTermica}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-bold transition shadow-sm cursor-pointer"
            >
              <Printer className="w-4 h-4 text-emerald-400" />
              <span>Imprimir Etiqueta Térmica (50x25 mm com QR Code)</span>
            </button>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={handleBaixarPng}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-gray-200 hover:bg-slate-50 text-gray-800 text-xs font-semibold transition shadow-2xs cursor-pointer"
                title="Exportar imagem do QR Code em PNG 1024x1024"
              >
                <Download className="w-3.5 h-3.5 text-emerald-600" />
                QR Code (PNG)
              </button>

              <button
                type="button"
                onClick={handleBaixarSvg}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-gray-200 bg-white hover:bg-slate-50 text-gray-800 text-xs font-semibold transition shadow-2xs cursor-pointer"
                title="Exportar vetor do QR Code em SVG"
              >
                <Download className="w-3.5 h-3.5 text-indigo-600" />
                QR Code (SVG)
              </button>

              <button
                type="button"
                onClick={handleBaixarPdf}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-gray-200 bg-white hover:bg-slate-50 text-gray-700 text-xs font-semibold transition shadow-2xs cursor-pointer"
                title="Baixar a Ficha Técnica completa em PDF"
              >
                <FileText className="w-3.5 h-3.5 text-rose-600" />
                Ficha (PDF)
              </button>
            </div>
          </div>
        </div>

        {/* Rodapé */}
        <div className="bg-slate-50 px-6 py-3.5 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500">
          <span>Padrão ISO/IEC 18004 • Compatível com câmeras Android e iOS</span>
          <button
            type="button"
            onClick={onFechar}
            className="px-4 py-1.5 rounded-xl bg-gray-200 hover:bg-gray-300 font-medium text-gray-800 transition cursor-pointer"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}
