import { useEffect, useMemo, useState, useRef } from 'react';
import { Link } from 'react-router';
import {
  Laptop,
  Monitor,
  Printer as PrinterIcon,
  Smartphone,
  Tablet,
  Projector,
  Server,
  Cpu,
  Plus,
  Search,
  Filter,
  ArrowRightLeft,
  Wrench,
  Trash2,
  Archive,
  CheckCircle2,
  AlertTriangle,
  TrendingUp,
  Building2,
  QrCode,
  Eye,
  Settings,
  RefreshCw,
  FileSpreadsheet,
  Calendar,
  DollarSign,
  Tag,
  ShieldCheck,
  X,
  Upload,
  Info,
  Clock,
  Layers,
  Globe,
  ExternalLink,
  Copy,
  Radio,
  ClipboardCheck,
  FileText,
  Recycle,
  Leaf,
  ShieldAlert,
  User,
  MapPin,
  Download,
  Loader2,
  Check,
  Sparkles,
  Camera,
} from 'lucide-react';
import {
  baixarFichaTecnicaEquipamentoPdf,
  exportarTodasFichasTecnicasPdf,
} from '../../utils/fichaTecnicaEquipamentoPdf';
import { toast } from 'sonner';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/ui/tabs';
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
  TooltipProvider,
} from '../../components/ui/tooltip';
import {
  listarEquipamentos,
  obterMetricasEquipamentos,
  obterConfigEquipamentos,
  salvarConfigEquipamentos,
  criarEquipamento,
  atualizarEquipamento,
  transferirEquipamento,
  registrarManutencaoEquipamento,
  darBaixaEquipamento,
  descartarEquipamento,
  obterEspecificacoesDescarte,
  marcarEtiquetaImpressa,
  excluirEquipamento,
  obterEquipamentoDetalhes,
  formatarPatrimonio,
  type PayloadBaixaEquipamento,
  type PayloadDescarteEquipamento,
  type EspecificacaoDescarte,
} from '../../utils/equipamentosApi';
import { listarUnidades, type UnidadeResumo } from '../../utils/unidadesApi';
import {
  imprimirEtiquetaPatrimonio50x25,
  obterUrlConsultaPublica,
  obterUrlBasePublica,
} from '../../utils/etiquetaPatrimonioImpressao';
import type {
  Equipamento,
  EquipamentosConfig,
  MetricasEquipamentos,
  StatusEquipamento,
  CategoriaEquipamentoDef,
  EventoEquipamento,
} from '../../types/equipamentos';
import { CATEGORIAS_PADRAO, CONFIG_PADRAO } from '../../../../supabase/functions/server/equipamentos';

import {
  buscarMinhaMatrizConfiguracao,
  obterLogoMatrizSalvaLocal,
} from '../../utils/matrizConfiguracoesApi';
import { getSession } from '../../utils/session';
import ModalExportarQrCode from './ModalExportarQrCode';
import ModalConfirmacaoSalvo from './ModalConfirmacaoSalvo';
import ModalConfirmarExclusao from './ModalConfirmarExclusao';
import ModalLeitorCameraColeta from '../../components/ModalLeitorCameraColeta';

const statusBadgeClasses: Record<
  StatusEquipamento,
  { label: string; descricao: string; bg: string; text: string; dot: string }
> = {
  em_uso: {
    label: 'Em uso',
    descricao: 'Equipamento funcionando e sendo utilizado normalmente.',
    bg: 'bg-emerald-50 border-emerald-200',
    text: 'text-emerald-700',
    dot: 'bg-emerald-500',
  },
  estoque: {
    label: 'Disponível',
    descricao: 'Equipamento funcionando, mas sem usuário ou setor atribuído.',
    bg: 'bg-blue-50 border-blue-200',
    text: 'text-blue-700',
    dot: 'bg-blue-500',
  },
  manutencao: {
    label: 'Em manutenção',
    descricao: 'Equipamento quebrado, aguardando reparo ou em conserto.',
    bg: 'bg-amber-50 border-amber-200',
    text: 'text-amber-700',
    dot: 'bg-amber-500',
  },
  inoperante: {
    label: 'Inoperante',
    descricao: 'Equipamento que não pode ser utilizado, mas ainda não teve sua baixa definitiva.',
    bg: 'bg-orange-50 border-orange-200',
    text: 'text-orange-700',
    dot: 'bg-orange-500',
  },
  baixado: {
    label: 'Baixado',
    descricao: 'Equipamento retirado oficialmente do controle de bens ativos.',
    bg: 'bg-zinc-100 border-zinc-300',
    text: 'text-zinc-600',
    dot: 'bg-zinc-400',
  },
  descartado: {
    label: 'Descartado',
    descricao: 'Equipamento que já foi destinado ao descarte.',
    bg: 'bg-rose-50 border-rose-200',
    text: 'text-rose-700',
    dot: 'bg-rose-500',
  },
  emprestado: {
    label: 'Emprestado',
    descricao: 'Equipamento cedido temporariamente a terceiro, parceiro ou evento externo.',
    bg: 'bg-purple-50 border-purple-200',
    text: 'text-purple-700',
    dot: 'bg-purple-500',
  },
  extraviado: {
    label: 'Extraviado',
    descricao: 'Equipamento com paradeiro não localizado após auditoria ou inventário físico.',
    bg: 'bg-red-50 border-red-200',
    text: 'text-red-700',
    dot: 'bg-red-500',
  },
};

function StatusBadgeComTooltip({ status }: { status: StatusEquipamento | string }) {
  const st =
    (statusBadgeClasses as Record<string, typeof statusBadgeClasses['em_uso']>)[status] ||
    statusBadgeClasses.em_uso;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          tabIndex={0}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-help transition-all hover:brightness-95 hover:shadow-xs select-none ${st.bg} ${st.text}`}
        >
          <span className={`h-1.5 w-1.5 rounded-full ${st.dot}`} />
          {st.label}
        </span>
      </TooltipTrigger>
      <TooltipContent
        side="top"
        sideOffset={6}
        className="bg-slate-900/95 backdrop-blur border border-slate-700 text-white shadow-2xl rounded-xl p-3 max-w-[260px] text-left pointer-events-none z-50"
      >
        <div className="flex items-center gap-1.5 font-bold text-xs text-white mb-1">
          <span className={`h-2 w-2 rounded-full ${st.dot}`} />
          <span>Status: {st.label}</span>
        </div>
        <p className="text-[11px] text-slate-300 leading-snug">
          {st.descricao}
        </p>
      </TooltipContent>
    </Tooltip>
  );
}

function BotoesAcaoEquipamento({
  item,
  onImprimir,
  onTransferir,
  onManutencao,
  onDetalhes,
  onConfigurar,
  onBaixa,
  onDescarte,
  onExcluir,
  onBaixarPdf,
  onExportarQr,
}: {
  item: Equipamento;
  onImprimir: (item: Equipamento) => void;
  onTransferir: (item: Equipamento) => void;
  onManutencao: (item: Equipamento) => void;
  onDetalhes: (item: Equipamento) => void;
  onConfigurar: (item: Equipamento) => void;
  onBaixa: (item: Equipamento) => void;
  onDescarte: (item: Equipamento) => void;
  onExcluir: (item: Equipamento) => void;
  onBaixarPdf?: (item: Equipamento) => void;
  onExportarQr?: (item: Equipamento) => void;
}) {
  return (
    <TooltipProvider delayDuration={150}>
      <div className="flex items-center justify-end gap-1 w-full">
        {onBaixarPdf && (
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={() => onBaixarPdf(item)}
                aria-label="Baixar Ficha Técnica em PDF"
                className="min-h-[38px] min-w-[38px] sm:min-h-0 sm:min-w-0 p-2 sm:p-1.5 flex items-center justify-center text-indigo-600 hover:text-indigo-800 hover:bg-indigo-50 rounded-lg transition cursor-pointer"
              >
                <Download className="h-4 w-4" />
              </button>
            </TooltipTrigger>
            <TooltipContent
              side="top"
              sideOffset={8}
              className="bg-slate-900/95 backdrop-blur border border-slate-700 text-white shadow-2xl rounded-xl p-3 max-w-[240px] text-left pointer-events-none z-50"
            >
              <div className="flex items-center gap-1.5 font-bold text-xs text-white mb-1">
                <FileText className="h-3.5 w-3.5 text-emerald-400" />
                <span>Ficha Técnica (PDF)</span>
                <span className="ml-auto text-[10px] font-medium px-1.5 py-0.5 bg-emerald-500/20 text-emerald-300 rounded border border-emerald-500/30">
                  Download
                </span>
              </div>
              <p className="text-[11px] text-slate-300 leading-snug">
                Baixa imediatamente a ficha técnica do produto em PDF com especificações e dados do responsável.
              </p>
            </TooltipContent>
          </Tooltip>
        )}

        {/* BOTÃO UNIFICADO: IMPRIMIR ETIQUETA TÉRMICA & QR CODE DE DOWNLOAD DO PDF */}
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={() => {
                if (onExportarQr) {
                  onExportarQr(item);
                } else if (onImprimir) {
                  onImprimir(item);
                }
              }}
              aria-label="Imprimir etiqueta e QR Code de download do PDF"
              className="min-h-[38px] min-w-[38px] sm:min-h-0 sm:min-w-0 p-2 sm:p-1.5 flex items-center justify-center text-slate-700 hover:text-indigo-700 hover:bg-indigo-50 rounded-lg transition cursor-pointer"
            >
              <QrCode className="h-4 w-4" />
            </button>
          </TooltipTrigger>
          <TooltipContent
            side="top"
            sideOffset={8}
            className="bg-slate-900/95 backdrop-blur border border-slate-700 text-white shadow-2xl rounded-xl p-3 max-w-[260px] text-left pointer-events-none z-50"
          >
            <div className="flex items-center gap-1.5 font-bold text-xs text-white mb-1">
              <QrCode className="h-3.5 w-3.5 text-indigo-400" />
              <span>Etiqueta & QR Code (Download PDF)</span>
              <span className="ml-auto text-[10px] font-medium px-1.5 py-0.5 bg-indigo-500/20 text-indigo-300 rounded border border-indigo-500/30">
                50x25 mm
              </span>
            </div>
            <p className="text-[11px] text-slate-300 leading-snug">
              Imprima a etiqueta térmica oficial com QR Code de download direto da ficha técnica em PDF ou exporte em alta resolução.
            </p>
          </TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={() => onTransferir(item)}
              aria-label="Transferir equipamento"
              className="min-h-[38px] min-w-[38px] sm:min-h-0 sm:min-w-0 p-2 sm:p-1.5 flex items-center justify-center text-gray-500 hover:text-indigo-600 hover:bg-gray-100 rounded-lg transition"
            >
              <ArrowRightLeft className="h-4 w-4" />
            </button>
          </TooltipTrigger>
          <TooltipContent
            side="top"
            sideOffset={8}
            className="bg-slate-900/95 backdrop-blur border border-slate-700 text-white shadow-2xl rounded-xl p-3 max-w-[240px] text-left pointer-events-none z-50"
          >
            <div className="flex items-center gap-1.5 font-bold text-xs text-white mb-1">
              <ArrowRightLeft className="h-3.5 w-3.5 text-indigo-400" />
              <span>Transferir Equipamento</span>
              <span className="ml-auto text-[10px] font-medium px-1.5 py-0.5 bg-indigo-500/20 text-indigo-300 rounded border border-indigo-500/30">
                Mover
              </span>
            </div>
            <p className="text-[11px] text-slate-300 leading-snug">
              Movimenta o equipamento entre a Matriz e as Unidades ou altera o setor e responsável.
            </p>
          </TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={() => onManutencao(item)}
              aria-label="Registrar manutenção"
              className="min-h-[38px] min-w-[38px] sm:min-h-0 sm:min-w-0 p-2 sm:p-1.5 flex items-center justify-center text-gray-500 hover:text-amber-600 hover:bg-gray-100 rounded-lg transition"
            >
              <Wrench className="h-4 w-4" />
            </button>
          </TooltipTrigger>
          <TooltipContent
            side="top"
            sideOffset={8}
            className="bg-slate-900/95 backdrop-blur border border-slate-700 text-white shadow-2xl rounded-xl p-3 max-w-[240px] text-left pointer-events-none z-50"
          >
            <div className="flex items-center gap-1.5 font-bold text-xs text-white mb-1">
              <Wrench className="h-3.5 w-3.5 text-amber-400" />
              <span>Registrar Manutenção</span>
              <span className="ml-auto text-[10px] font-medium px-1.5 py-0.5 bg-amber-500/20 text-amber-300 rounded border border-amber-500/30">
                Serviços
              </span>
            </div>
            <p className="text-[11px] text-slate-300 leading-snug">
              Registra revisões preventivas, manutenções corretivas, peças substituídas e custos técnicos.
            </p>
          </TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={() => onDetalhes(item)}
              aria-label="Ver ficha e histórico"
              className="min-h-[38px] min-w-[38px] sm:min-h-0 sm:min-w-0 p-2 sm:p-1.5 flex items-center justify-center text-gray-500 hover:text-blue-600 hover:bg-gray-100 rounded-lg transition"
            >
              <Eye className="h-4 w-4" />
            </button>
          </TooltipTrigger>
          <TooltipContent
            side="top"
            sideOffset={8}
            className="bg-slate-900/95 backdrop-blur border border-slate-700 text-white shadow-2xl rounded-xl p-3 max-w-[240px] text-left pointer-events-none z-50"
          >
            <div className="flex items-center gap-1.5 font-bold text-xs text-white mb-1">
              <Eye className="h-3.5 w-3.5 text-sky-400" />
              <span>Ficha & Histórico</span>
              <span className="ml-auto text-[10px] font-medium px-1.5 py-0.5 bg-sky-500/20 text-sky-300 rounded border border-sky-500/30">
                Detalhes
              </span>
            </div>
            <p className="text-[11px] text-slate-300 leading-snug">
              Abre a ficha técnica com especificações, garantia, linha do tempo de eventos e link público.
            </p>
          </TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={() => onConfigurar(item)}
              aria-label="Configurar e alterar dados do equipamento"
              className="min-h-[38px] min-w-[38px] sm:min-h-0 sm:min-w-0 p-2 sm:p-1.5 flex items-center justify-center text-gray-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition"
            >
              <Settings className="h-4 w-4" />
            </button>
          </TooltipTrigger>
          <TooltipContent
            side="top"
            sideOffset={8}
            className="bg-slate-900/95 backdrop-blur border border-slate-700 text-white shadow-2xl rounded-xl p-3 max-w-[250px] text-left pointer-events-none z-50"
          >
            <div className="flex items-center gap-1.5 font-bold text-xs text-white mb-1">
              <Settings className="h-3.5 w-3.5 text-indigo-400" />
              <span>Configurações & Edição</span>
              <span className="ml-auto text-[10px] font-medium px-1.5 py-0.5 bg-indigo-500/20 text-indigo-300 rounded border border-indigo-500/30">
                Alterar
              </span>
            </div>
            <p className="text-[11px] text-slate-300 leading-snug">
              Altere a descrição, nome do responsável pelo aparelho, especificações técnicas, setor e dados gerais.
            </p>
          </TooltipContent>
        </Tooltip>

        {item.status !== 'baixado' && item.status !== 'descartado' && (
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={() => onBaixa(item)}
                aria-label="Baixa patrimonial"
                className="min-h-[38px] min-w-[38px] sm:min-h-0 sm:min-w-0 p-2 sm:p-1.5 flex items-center justify-center text-gray-500 hover:text-rose-600 hover:bg-gray-100 rounded-lg transition"
              >
                <Archive className="h-4 w-4" />
              </button>
            </TooltipTrigger>
            <TooltipContent
              side="top"
              sideOffset={8}
              className="bg-slate-900/95 backdrop-blur border border-slate-700 text-white shadow-2xl rounded-xl p-3 max-w-[240px] text-left pointer-events-none z-50"
            >
              <div className="flex items-center gap-1.5 font-bold text-xs text-white mb-1">
                <Archive className="h-3.5 w-3.5 text-rose-400" />
                <span>Baixa Patrimonial</span>
                <span className="ml-auto text-[10px] font-medium px-1.5 py-0.5 bg-rose-500/20 text-rose-300 rounded border border-rose-500/30">
                  Encerrar
                </span>
              </div>
              <p className="text-[11px] text-slate-300 leading-snug">
                Desativa o patrimônio por quebra, descarte ou fim de vida útil com fluxo de aprovação obrigatório.
              </p>
            </TooltipContent>
          </Tooltip>
        )}

        {/* Botão de Descarte Correto para produto baixado */}
        {item.status === 'baixado' && (
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={() => onDescarte(item)}
                aria-label="Descarte técnico e ambiental do item"
                className="min-h-[38px] min-w-[38px] sm:min-h-0 sm:min-w-0 p-2 sm:p-1.5 flex items-center justify-center text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg transition border border-emerald-200/80 shadow-2xs"
              >
                <Recycle className="h-4 w-4" />
              </button>
            </TooltipTrigger>
            <TooltipContent
              side="top"
              sideOffset={8}
              className="bg-slate-900/95 backdrop-blur border border-slate-700 text-white shadow-2xl rounded-xl p-3 max-w-[260px] text-left pointer-events-none z-50"
            >
              <div className="flex items-center gap-1.5 font-bold text-xs text-white mb-1">
                <Recycle className="h-3.5 w-3.5 text-emerald-400" />
                <span>Descarte Técnico do Item</span>
                <span className="ml-auto text-[10px] font-medium px-1.5 py-0.5 bg-emerald-500/20 text-emerald-300 rounded border border-emerald-500/30">
                  Ecológico
                </span>
              </div>
              <p className="text-[11px] text-slate-300 leading-snug">
                Produto baixado. Registre o descarte e confira as especificações técnicas, sanitização de dados e normas de descarte correto.
              </p>
            </TooltipContent>
          </Tooltip>
        )}

        {/* Botão para itens já descartados */}
        {item.status === 'descartado' && (
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={() => onDescarte(item)}
                aria-label="Ver especificações de descarte"
                className="min-h-[38px] min-w-[38px] sm:min-h-0 sm:min-w-0 p-2 sm:p-1.5 flex items-center justify-center text-emerald-700 hover:text-emerald-800 hover:bg-emerald-50 rounded-lg transition"
              >
                <Leaf className="h-4 w-4 text-emerald-600" />
              </button>
            </TooltipTrigger>
            <TooltipContent
              side="top"
              sideOffset={8}
              className="bg-slate-900/95 backdrop-blur border border-slate-700 text-white shadow-2xl rounded-xl p-3 max-w-[260px] text-left pointer-events-none z-50"
            >
              <div className="flex items-center gap-1.5 font-bold text-xs text-white mb-1">
                <Leaf className="h-3.5 w-3.5 text-emerald-400" />
                <span>Descarte Concluído</span>
              </div>
              <p className="text-[11px] text-slate-300 leading-snug">
                Item descartado ecologicamente. Clique para ver o comprovante, dados de destinação e normas aplicadas.
              </p>
            </TooltipContent>
          </Tooltip>
        )}

        {!item.etiquetaImpressaEm && (
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={() => onExcluir(item)}
                aria-label="Excluir cadastro"
                className="min-h-[38px] min-w-[38px] sm:min-h-0 sm:min-w-0 p-2 sm:p-1.5 flex items-center justify-center text-gray-400 hover:text-red-600 hover:bg-gray-100 rounded-lg transition"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </TooltipTrigger>
            <TooltipContent
              side="top"
              sideOffset={8}
              className="bg-slate-900/95 backdrop-blur border border-slate-700 text-white shadow-2xl rounded-xl p-3 max-w-[240px] text-left pointer-events-none z-50"
            >
              <div className="flex items-center gap-1.5 font-bold text-xs text-white mb-1">
                <Trash2 className="h-3.5 w-3.5 text-red-400" />
                <span>Excluir Cadastro</span>
                <span className="ml-auto text-[10px] font-medium px-1.5 py-0.5 bg-red-500/20 text-red-300 rounded border border-red-500/30">
                  Remover
                </span>
              </div>
              <p className="text-[11px] text-slate-300 leading-snug">
                Remove em definitivo este cadastro caso tenha sido criado por engano (antes da emissão).
              </p>
            </TooltipContent>
          </Tooltip>
        )}
      </div>
    </TooltipProvider>
  );
}

export default function Equipamentos() {
  const [equipamentos, setEquipamentos] = useState<Equipamento[]>([]);
  const [metricas, setMetricas] = useState<MetricasEquipamentos | null>(null);
  const [config, setConfig] = useState<EquipamentosConfig>(CONFIG_PADRAO);
  const [matrizInfo, setMatrizInfo] = useState<{
    nome: string;
    logoUrl: string;
    cidade?: string;
    cnpj?: string;
    gestorNome?: string;
  }>({
    nome: getSession()?.matrizNome || '',
    logoUrl: getSession()?.matrizLogoUrl || obterLogoMatrizSalvaLocal() || '',
    cidade: '',
    cnpj: '',
    gestorNome: getSession()?.matrizGestorNome || '',
  });
  const [unidades, setUnidades] = useState<UnidadeResumo[]>([]);
  const [carregando, setCarregando] = useState(true);

  // Abas
  const [abaAtiva, setAbaAtiva] = useState('inventario');

  // Filtros
  const [busca, setBusca] = useState('');
  const [filtroCategoria, setFiltroCategoria] = useState<string>('todas');
  const [filtroLocal, setFiltroLocal] = useState<string>('todos');
  const [filtroStatus, setFiltroStatus] = useState<string>('todos');

  // Modais
  const [modalNovoAberto, setModalNovoAberto] = useState(false);
  const [equipamentoEdicao, setEquipamentoEdicao] = useState<Equipamento | null>(null);
  const [recemCadastradoId, setRecemCadastradoId] = useState<string | null>(null);
  const [confirmacaoSalvo, setConfirmacaoSalvo] = useState<{
    equipamento: Equipamento;
    modo: 'cadastro' | 'edicao';
  } | null>(null);

  const [modalTransferirAberto, setModalTransferirAberto] = useState(false);
  const [equipamentoTransferir, setEquipamentoTransferir] = useState<Equipamento | null>(null);

  const [modalManutencaoAberto, setModalManutencaoAberto] = useState(false);
  const [equipamentoManutencao, setEquipamentoManutencao] = useState<Equipamento | null>(null);

  const [modalBaixaAberto, setModalBaixaAberto] = useState(false);
  const [equipamentoBaixa, setEquipamentoBaixa] = useState<Equipamento | null>(null);

  const [modalDescarteAberto, setModalDescarteAberto] = useState(false);
  const [equipamentoDescarte, setEquipamentoDescarte] = useState<Equipamento | null>(null);

  const [modalDetalheAberto, setModalDetalheAberto] = useState(false);
  const [equipamentoDetalhe, setEquipamentoDetalhe] = useState<Equipamento | null>(null);
  const [eventosDetalhe, setEventosDetalhe] = useState<EventoEquipamento[]>([]);
  const [carregandoEventos, setCarregandoEventos] = useState(false);

  const [modalQrAberto, setModalQrAberto] = useState(false);
  const [equipamentoQr, setEquipamentoQr] = useState<Equipamento | null>(null);
  const [modalCameraAberto, setModalCameraAberto] = useState(false);

  const [modalExcluirAberto, setModalExcluirAberto] = useState(false);
  const [setorImpressaoLote, setSetorImpressaoLote] = useState('');

  const algumModalAberto =
    modalNovoAberto ||
    modalTransferirAberto ||
    modalManutencaoAberto ||
    modalBaixaAberto ||
    modalDescarteAberto ||
    modalDetalheAberto ||
    modalQrAberto ||
    modalCameraAberto ||
    modalExcluirAberto;

  useEffect(() => {
    if (!algumModalAberto) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [algumModalAberto]);
  const [equipamentoExcluir, setEquipamentoExcluir] = useState<Equipamento | null>(null);
  const [excluindoEquipamento, setExcluindoEquipamento] = useState(false);

  const abrirExportacaoQr = (item: Equipamento) => {
    setEquipamentoQr(item);
    setModalQrAberto(true);
  };

  // Carregar dados
  const carregarDados = async () => {
    setCarregando(true);
    try {
      const [lista, met, cfg, unids, mat] = await Promise.all([
        Promise.resolve(listarEquipamentos()).catch(() => []),
        Promise.resolve(obterMetricasEquipamentos()).catch(() => null),
        Promise.resolve(obterConfigEquipamentos()).catch(() => null),
        Promise.resolve(listarUnidades()).catch(() => []),
        Promise.resolve(buscarMinhaMatrizConfiguracao()).catch(() => null),
      ]);
      setEquipamentos((prev) => {
        const itensRemotos = Array.isArray(lista) ? lista : [];
        const idsRemotos = new Set(itensRemotos.map((i) => i.id));
        const pendentesLocais = prev.filter((p) => !idsRemotos.has(p.id));
        return [...pendentesLocais, ...itensRemotos];
      });
      setMetricas(met);
      if (cfg) setConfig(cfg);
      setUnidades(unids || []);

      const session = getSession();
      const logoLocal = obterLogoMatrizSalvaLocal();
      const nomeMatriz = mat?.nome || session?.matrizNome || cfg?.nomeEmpresa || 'Matriz';
      const logoMatriz = mat?.logoUrl || session?.matrizLogoUrl || logoLocal || cfg?.logoDataUrl || '';
      setMatrizInfo({
        nome: nomeMatriz,
        logoUrl: logoMatriz,
        cidade: mat?.cidade || '',
        cnpj: mat?.cnpj || '',
        gestorNome: mat?.gestorNome || session?.matrizGestorNome || '',
      });
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao carregar dados de equipamentos.');
    } finally {
      setCarregando(false);
    }
  };

  useEffect(() => {
    carregarDados();

    // Sincronização em tempo real se o logo for alterado em outra tela/aba
    const handleLogoUpdate = (e: any) => {
      const novaLogo = e?.detail?.logoUrl;
      if (typeof novaLogo === 'string') {
        setMatrizInfo((prev) => ({ ...prev, logoUrl: novaLogo }));
      }
    };
    window.addEventListener('matriz_logo_updated', handleLogoUpdate);
    return () => window.removeEventListener('matriz_logo_updated', handleLogoUpdate);
  }, []);

  // Lista de todas as categorias ativas (padrão + personalizadas)
  const categoriasTotais = useMemo(() => {
    return [...CATEGORIAS_PADRAO, ...(config.categoriasPersonalizadas || [])];
  }, [config]);

  // Filtro dos equipamentos
  const equipamentosFiltrados = useMemo(() => {
    return (equipamentos || []).filter((item) => {
      if (!item) return false;
      if (busca) {
        const termo = busca.toLowerCase();
        const noPatr = (item.patrimonio || '').toLowerCase().includes(termo);
        const naDesc = (item.descricao || '').toLowerCase().includes(termo);
        const naMarca = (item.marca || '').toLowerCase().includes(termo);
        const noModelo = (item.modelo || '').toLowerCase().includes(termo);
        const noSerie = (item.numeroSerie || '').toLowerCase().includes(termo);
        const noSetor = (item.setor || '').toLowerCase().includes(termo);
        if (!noPatr && !naDesc && !naMarca && !noModelo && !noSerie && !noSetor) {
          return false;
        }
      }

      if (filtroCategoria !== 'todas' && item.categoria !== filtroCategoria) {
        return false;
      }

      if (filtroStatus !== 'todos' && item.status !== filtroStatus) {
        return false;
      }

      if (filtroLocal !== 'todos') {
        if (filtroLocal === 'matriz' && item.localTipo !== 'matriz') return false;
        if (filtroLocal !== 'matriz') {
          if (item.localTipo !== 'unidade' || item.unidadeSlug !== filtroLocal) return false;
        }
      }

      return true;
    });
  }, [equipamentos, busca, filtroCategoria, filtroLocal, filtroStatus]);

  const temFiltroAtivo = useMemo(() => {
    return (
      busca.trim() !== '' ||
      filtroCategoria !== 'todas' ||
      filtroLocal !== 'todos' ||
      filtroStatus !== 'todos'
    );
  }, [busca, filtroCategoria, filtroLocal, filtroStatus]);

  // Lista de pendentes de impressão
  const pendentesImpressao = useMemo(() => {
    return (equipamentos || []).filter((i) => i && i.status !== 'baixado' && !i.etiquetaImpressaEm);
  }, [equipamentos]);

  // Ação: Imprimir Etiqueta Térmica
  const lidarComImpressaoEtiqueta = async (item: Equipamento) => {
    try {
      const ok = await imprimirEtiquetaPatrimonio50x25(item, config, matrizInfo);
      if (ok) {
        await marcarEtiquetaImpressa(item.id);
        toast.success(`Etiqueta do patrimônio ${item.patrimonio} enviada para impressão!`);
        carregarDados();
      } else {
        toast.error('Não foi possível disparar a impressão da etiqueta.');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao imprimir etiqueta.');
    }
  };

  // Ação: Abrir Detalhes
  const abrirDetalhes = async (item: Equipamento) => {
    setEquipamentoDetalhe(item);
    setModalDetalheAberto(true);
    setCarregandoEventos(true);
    try {
      const res = await obterEquipamentoDetalhes(item.id);
      setEventosDetalhe(res.eventos);
    } catch {
      setEventosDetalhe([]);
    } finally {
      setCarregandoEventos(false);
    }
  };

  // Ação: Abrir confirmação de exclusão definitiva de cadastro
  const lidarComExclusao = (item: Equipamento) => {
    if (item.etiquetaImpressaEm) {
      toast.error('Este equipamento já possui etiqueta oficial impressa. Utilize a Baixa Patrimonial.');
      return;
    }
    setEquipamentoExcluir(item);
    setModalExcluirAberto(true);
  };

  // Confirmação e execução da exclusão definitiva via modal
  const confirmarExclusaoDefinitiva = async () => {
    if (!equipamentoExcluir) return;
    setExcluindoEquipamento(true);
    try {
      await excluirEquipamento(equipamentoExcluir.id);
      toast.success(`Equipamento ${equipamentoExcluir.patrimonio} excluído com sucesso.`);
      setModalExcluirAberto(false);
      setEquipamentoExcluir(null);
      await carregarDados();
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao excluir equipamento.');
    } finally {
      setExcluindoEquipamento(false);
    }
  };

  // Ação: Baixar Ficha Técnica Oficial de um Equipamento em PDF
  const lidarComBaixarPdf = async (item: Equipamento) => {
    try {
      toast.info(`Gerando Ficha Técnica em PDF do patrimônio ${item.patrimonio}...`);
      await baixarFichaTecnicaEquipamentoPdf({
        patrimonio: item.patrimonio,
        descricao: item.descricao,
        categoria: item.categoria,
        marca: item.marca,
        modelo: item.modelo,
        numeroSerie: item.numeroSerie,
        especificacoes: item.especificacoes || {},
        local: item.localTipo === 'unidade' ? item.unidadeNome || 'Unidade' : `Matriz (${matrizInfo.nome || 'Sede'})`,
        setor: item.setor,
        responsavelNome: item.responsavelNome,
        status: item.status,
        garantiaAte: item.garantiaAte,
        dataAquisicao: item.dataAquisicao,
        valorAquisicao: item.valorAquisicao,
        fornecedor: item.fornecedor,
        notaFiscal: item.notaFiscal,
        observacoes: item.observacoes,
        criadoEm: item.criadoEm,
        dadosBaixa: item.dadosBaixa,
        dadosDescarte: item.dadosDescarte,
        empresaNome: matrizInfo.nome,
      });
      toast.success(`Ficha Técnica do patrimônio ${item.patrimonio} baixada com sucesso!`);
    } catch (err: any) {
      toast.error('Erro ao gerar Ficha Técnica em PDF.');
    }
  };

  // Ação: Exportar TODAS as Fichas Técnicas dos equipamentos cadastrados em um único PDF
  const lidarComExportarTodasFichasPdf = async () => {
    if (equipamentos.length === 0) {
      toast.error('Nenhum equipamento cadastrado no momento para exportar.');
      return;
    }
    try {
      toast.info(`Gerando dossiê em PDF com ${equipamentos.length} fichas técnicas...`);
      const listaFormatada = equipamentos.map((item) => ({
        patrimonio: item.patrimonio,
        descricao: item.descricao,
        categoria: item.categoria,
        marca: item.marca,
        modelo: item.modelo,
        numeroSerie: item.numeroSerie,
        especificacoes: item.especificacoes || {},
        local: item.localTipo === 'unidade' ? item.unidadeNome || 'Unidade' : `Matriz (${matrizInfo.nome || 'Sede'})`,
        setor: item.setor,
        responsavelNome: item.responsavelNome,
        status: item.status,
        garantiaAte: item.garantiaAte,
        dataAquisicao: item.dataAquisicao,
        valorAquisicao: item.valorAquisicao,
        fornecedor: item.fornecedor,
        notaFiscal: item.notaFiscal,
        observacoes: item.observacoes,
        criadoEm: item.criadoEm,
        dadosBaixa: item.dadosBaixa,
        dadosDescarte: item.dadosDescarte,
        empresaNome: matrizInfo.nome,
      }));
      await exportarTodasFichasTecnicasPdf(listaFormatada);
      toast.success('Dossiê com todas as Fichas Técnicas baixado em PDF com sucesso!');
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao exportar fichas técnicas em PDF.');
    }
  };

  return (
    <div className="space-y-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
      {/* Topo do Módulo */}
      <div className="bg-white border border-[#E5E8F0] rounded-2xl p-4 sm:p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <div className="h-10 w-10 rounded-xl bg-slate-900 text-white flex items-center justify-center font-bold shadow-sm shrink-0">
                <Laptop className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-lg sm:text-xl font-bold text-gray-900 tracking-tight">
                  Equipamentos & Patrimônio
                </h1>
                <p className="text-xs text-gray-500">
                  Controle de computadores, monitores, projetores, impressoras e aparelhos da matriz e unidades.
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={carregarDados}
              disabled={carregando}
              className="inline-flex items-center justify-center gap-1.5 flex-1 sm:flex-none px-3.5 py-2 rounded-xl border border-gray-200 bg-white text-xs font-semibold text-gray-700 hover:bg-gray-50 transition shadow-xs"
              title="Atualizar lista"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${carregando ? 'animate-spin' : ''}`} />
              Atualizar
            </button>

            <button
              type="button"
              onClick={lidarComExportarTodasFichasPdf}
              className="inline-flex items-center justify-center gap-1.5 flex-1 sm:flex-none px-3.5 py-2 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold transition shadow-xs"
              title="Baixar todas as fichas técnicas dos equipamentos em um único documento PDF"
            >
              <Download className="h-3.5 w-3.5 text-indigo-600" />
              Baixar Fichas (PDF)
            </button>

            <button
              type="button"
              onClick={() => {
                setEquipamentoEdicao(null);
                setModalNovoAberto(true);
              }}
              className="inline-flex items-center justify-center gap-2 flex-1 sm:flex-none px-4 py-2 rounded-xl bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800 transition shadow-xs"
            >
              <Plus className="h-4 w-4" />
              Novo Equipamento
            </button>
          </div>
        </div>
      </div>

      {/* Abas do Módulo */}
      <Tabs value={abaAtiva} onValueChange={setAbaAtiva} className="space-y-6">
        <div className="bg-white border border-[#E5E8F0] p-1.5 rounded-2xl shadow-sm w-full overflow-x-auto no-scrollbar">
          <TabsList className="bg-transparent border-none p-0 flex gap-1.5 min-w-max sm:min-w-0 sm:grid sm:grid-cols-4 w-full">
            <TabsTrigger
              value="inventario"
              onClick={() => setAbaAtiva('inventario')}
              className="data-[state=active]:bg-slate-900 data-[state=active]:text-white rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap justify-center"
            >
              <Laptop className="h-3.5 w-3.5 mr-1.5 shrink-0" />
              Inventário ({equipamentos.length})
            </TabsTrigger>
            <TabsTrigger
              value="metricas"
              onClick={() => setAbaAtiva('metricas')}
              className="data-[state=active]:bg-slate-900 data-[state=active]:text-white rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap justify-center"
            >
              <TrendingUp className="h-3.5 w-3.5 mr-1.5 shrink-0" />
              Métricas & Painel
            </TabsTrigger>
            <TabsTrigger
              value="etiquetas"
              onClick={() => setAbaAtiva('etiquetas')}
              className="data-[state=active]:bg-slate-900 data-[state=active]:text-white rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap justify-center"
            >
              <Tag className="h-3.5 w-3.5 mr-1.5 shrink-0" />
              Etiquetas Pendentes ({pendentesImpressao.length})
            </TabsTrigger>
            <TabsTrigger
              value="config"
              onClick={() => setAbaAtiva('config')}
              className="data-[state=active]:bg-slate-900 data-[state=active]:text-white rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap justify-center"
            >
              <Settings className="h-3.5 w-3.5 mr-1.5 shrink-0" />
              Configurações & Tipos
            </TabsTrigger>
          </TabsList>
        </div>

        {/* ── ABA 1: INVENTÁRIO ────────────────────────────────────────────── */}
        <TabsContent value="inventario" className="space-y-4 m-0">
          {/* Barra de Filtros */}
          <div className="bg-white border border-[#E5E8F0] rounded-2xl p-4 shadow-sm grid grid-cols-1 md:grid-cols-4 gap-3">
            <div className="flex gap-2 md:col-span-1">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
                <input
                  type="text"
                  placeholder="Buscar patrimônio, modelo, série..."
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900 transition min-h-[40px] sm:min-h-0"
                />
              </div>
              <button
                type="button"
                onClick={() => setModalCameraAberto(true)}
                title="Ler QR Code ou Código de Barras pela câmera"
                aria-label="Escanear QR Code do Equipamento"
                className="min-h-[40px] min-w-[40px] px-2.5 rounded-xl border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 flex items-center justify-center transition shadow-xs cursor-pointer shrink-0"
              >
                <Camera className="h-4 w-4" />
              </button>
            </div>

            <div>
              <select
                value={filtroCategoria}
                onChange={(e) => setFiltroCategoria(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900 bg-white"
              >
                <option value="todas">Selecione dentre os Tipos ({categoriasTotais.length})</option>
                {categoriasTotais.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <select
                value={filtroLocal}
                onChange={(e) => setFiltroLocal(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900 bg-white"
              >
                <option value="todos">Selecione o Local</option>
                <option value="matriz">Matriz</option>
                {unidades.map((u) => (
                  <option key={u.slug} value={u.slug}>
                    {u.nome}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <select
                value={filtroStatus}
                onChange={(e) => setFiltroStatus(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900 bg-white"
              >
                <option value="todos">Selecione o Status</option>
                <option value="em_uso">Em uso</option>
                <option value="estoque">Disponível</option>
                <option value="manutencao">Em manutenção</option>
                <option value="inoperante">Inoperante</option>
                <option value="baixado">Baixado</option>
                <option value="descartado">Descartado</option>
                <option value="emprestado">Emprestado</option>
                <option value="extraviado">Extraviado</option>
              </select>
            </div>
          </div>

          {/* Visualização Dupla Responsiva (Mobile Cards + Desktop Tabela) */}
          {!temFiltroAtivo ? (
            <div className="bg-white border border-[#E5E8F0] rounded-2xl p-12 text-center shadow-xs">
              <div className="w-16 h-16 bg-slate-100 text-slate-700 rounded-2xl mx-auto flex items-center justify-center mb-4 shadow-xs">
                <Filter className="h-8 w-8" />
              </div>
              <h3 className="text-base font-bold text-gray-900 mb-1">
                Selecione um tipo, local ou status para visualizar os equipamentos
              </h3>
              <p className="text-sm text-gray-500 max-w-md mx-auto">
                Utilize a busca ou os seletores acima para carregar os equipamentos cadastrados no inventário.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
            {/* Banner de Retorno Visual: Equipamento Recém-Cadastrado */}
            {recemCadastradoId && (
              <div className="bg-emerald-50 border border-emerald-300 text-emerald-950 px-4 py-3 rounded-2xl text-xs flex items-center justify-between shadow-sm animate-fadeIn">
                <div className="flex items-center gap-2.5 font-medium">
                  <div className="p-1 rounded-lg bg-emerald-600 text-white shrink-0">
                    <CheckCircle2 className="h-4 w-4" />
                  </div>
                  <span>
                    Equipamento salvo com sucesso! Veja o item destacado em verde logo abaixo na lista.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setRecemCadastradoId(null)}
                  className="text-emerald-800 hover:text-emerald-950 font-semibold px-2.5 py-1 rounded-lg hover:bg-emerald-100 transition shrink-0 ml-2"
                >
                  Fechar
                </button>
              </div>
            )}

            {/* 1. Modo Mobile: Cards de Equipamentos (< 768px) */}
            <div className="block md:hidden space-y-3">
              {equipamentosFiltrados.length === 0 ? (
                <div className="p-8 text-center text-gray-400 bg-white rounded-2xl border border-gray-200">
                  {carregando ? 'Carregando dados...' : 'Nenhum equipamento encontrado com os filtros aplicados.'}
                </div>
              ) : (
                equipamentosFiltrados.map((item) => {
                  const codigoPatrimonio = item.sequencial
                    ? formatarPatrimonio(item.sequencial, config.prefixo, config.digitos)
                    : item.patrimonio;
                  const catNome =
                    categoriasTotais.find((c) => c.id === item.categoria)?.nome || item.categoria;
                  const isRecem = item.id === recemCadastradoId;

                  return (
                    <div
                      key={item.id}
                      className={
                        isRecem
                          ? 'bg-emerald-50/90 border-2 border-emerald-400 rounded-2xl p-4 shadow-md space-y-3 transition-all duration-500'
                          : 'bg-white border border-[#E5E8F0] rounded-2xl p-4 shadow-xs space-y-3'
                      }
                    >
                      {/* Topo do Card Mobile */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="px-2.5 py-1 rounded-lg bg-slate-900 text-white font-mono font-bold text-xs tracking-wider shadow-xs">
                            {codigoPatrimonio}
                          </span>
                          {isRecem && (
                            <span className="inline-flex items-center gap-1 text-[10px] bg-emerald-600 text-white font-bold px-2 py-0.5 rounded-full shadow-xs animate-pulse">
                              <Sparkles className="h-3 w-3" /> NOVO
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 flex-wrap justify-end">
                          <StatusBadgeComTooltip status={item.status} />
                          {item.etiquetaImpressaEm ? (
                            <span className="inline-flex items-center gap-1 text-[10px] text-emerald-700 font-semibold bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                              <CheckCircle2 className="h-3 w-3" />
                              Emitida
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[10px] text-amber-700 font-semibold bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                              <AlertTriangle className="h-3 w-3" />
                              Pendente
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Descrição e Especificações Rápidas */}
                      <div>
                        <div className="font-semibold text-gray-900 text-sm leading-snug">
                          {item.descricao}
                        </div>
                        <div className="text-[11px] text-gray-500 flex flex-wrap items-center gap-x-2.5 gap-y-1 mt-1">
                          <span className="font-medium text-slate-700 capitalize bg-slate-100 px-2 py-0.5 rounded-md">
                            {catNome}
                          </span>
                          {item.marca && <span>Marca: <strong className="text-gray-700">{item.marca}</strong></span>}
                          {item.modelo && <span>Mod: <strong className="text-gray-700">{item.modelo}</strong></span>}
                          {item.numeroSerie && (
                            <span className="font-mono text-gray-600">Série: {item.numeroSerie}</span>
                          )}
                        </div>
                      </div>

                      {/* Localização e Setor */}
                      <div className="text-xs text-gray-600 bg-slate-50/80 p-2.5 rounded-xl border border-gray-100 flex flex-wrap items-center justify-between gap-1.5">
                        <span className="flex items-center gap-1.5 font-medium">
                          <Building2 className="h-3.5 w-3.5 text-gray-500" />
                          {item.localTipo === 'unidade' ? item.unidadeNome || 'Unidade' : 'Matriz'}
                        </span>
                        {item.setor && (
                          <span className="text-[11px] text-gray-500">
                            Setor: <strong className="text-gray-800">{item.setor}</strong>
                          </span>
                        )}
                        {item.responsavelNome && (
                          <span className="text-[11px] text-indigo-700 font-medium flex items-center gap-1 w-full pt-1 border-t border-gray-200/60 mt-0.5">
                            <User className="h-3 w-3 shrink-0 text-indigo-500" />
                            <span>Responsável: <strong>{item.responsavelNome}</strong></span>
                          </span>
                        )}
                      </div>

                      {/* Barra de Ações Rápidas no Mobile */}
                      <div className="pt-2 border-t border-gray-100 flex items-center justify-between">
                        <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">
                          Ações Rápidas
                        </span>
                        <BotoesAcaoEquipamento
                          item={item}
                          onImprimir={lidarComImpressaoEtiqueta}
                          onTransferir={(i) => {
                            setEquipamentoTransferir(i);
                            setModalTransferirAberto(true);
                          }}
                          onManutencao={(i) => {
                            setEquipamentoManutencao(i);
                            setModalManutencaoAberto(true);
                          }}
                          onDetalhes={abrirDetalhes}
                          onConfigurar={(i) => {
                            setEquipamentoEdicao(i);
                            setModalNovoAberto(true);
                          }}
                          onBaixa={(i) => {
                            setEquipamentoBaixa(i);
                            setModalBaixaAberto(true);
                          }}
                          onDescarte={(i) => {
                            setEquipamentoDescarte(i);
                            setModalDescarteAberto(true);
                          }}
                          onExcluir={lidarComExclusao}
                          onBaixarPdf={lidarComBaixarPdf}
                          onExportarQr={abrirExportacaoQr}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* 2. Modo Desktop / Tablet: Tabela Completa (>= 768px) */}
            <div className="hidden md:block bg-white border border-[#E5E8F0] rounded-2xl shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-gray-200 text-xs text-left">
                  <thead className="bg-slate-50 text-gray-500 font-semibold uppercase tracking-wider">
                    <tr>
                      <th className="px-5 py-3.5">Patrimônio</th>
                      <th className="px-5 py-3.5">Equipamento</th>
                      <th className="px-5 py-3.5">Tipo</th>
                      <th className="px-5 py-3.5">Localização / Setor</th>
                      <th className="px-5 py-3.5">Status</th>
                      <th className="px-5 py-3.5">Etiqueta</th>
                      <th className="px-5 py-3.5 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 bg-white">
                    {equipamentosFiltrados.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-5 py-12 text-center text-gray-400">
                          {carregando ? 'Carregando dados...' : 'Nenhum equipamento encontrado com os filtros aplicados.'}
                        </td>
                      </tr>
                    ) : (
                      equipamentosFiltrados.map((item) => {
                        const codigoPatrimonio = item.sequencial
                          ? formatarPatrimonio(item.sequencial, config.prefixo, config.digitos)
                          : item.patrimonio;
                        const catNome =
                          categoriasTotais.find((c) => c.id === item.categoria)?.nome || item.categoria;
                        const isRecem = item.id === recemCadastradoId;

                        return (
                          <tr
                            key={item.id}
                            className={
                              isRecem
                                ? 'bg-emerald-50/90 ring-2 ring-emerald-400 transition-all duration-500'
                                : 'hover:bg-slate-50/60 transition'
                            }
                          >
                            <td className="px-5 py-3.5 font-mono font-bold text-slate-900 whitespace-nowrap">
                              <div className="flex items-center gap-2">
                                <span className="px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200">
                                  {codigoPatrimonio}
                                </span>
                                {isRecem && (
                                  <span className="inline-flex items-center gap-1 text-[10px] bg-emerald-600 text-white font-bold px-2 py-0.5 rounded-full shadow-xs animate-pulse">
                                    <Sparkles className="h-3 w-3" /> NOVO
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-5 py-3.5">
                              <div className="font-semibold text-gray-900">{item.descricao}</div>
                              <div className="text-[11px] text-gray-400 flex items-center gap-2 mt-0.5">
                                {item.marca && <span>Marca: {item.marca}</span>}
                                {item.modelo && <span>Modelo: {item.modelo}</span>}
                                {item.numeroSerie && <span>Série: {item.numeroSerie}</span>}
                              </div>
                            </td>
                            <td className="px-5 py-3.5 capitalize font-medium text-gray-600">
                              {catNome}
                            </td>
                            <td className="px-5 py-3.5">
                              <div className="font-medium text-gray-800">
                                {item.localTipo === 'unidade' ? item.unidadeNome || 'Unidade' : 'Matriz'}
                              </div>
                              {item.setor && (
                                <div className="text-[11px] text-gray-400">Setor: {item.setor}</div>
                              )}
                              {item.responsavelNome && (
                                <div
                                  className="text-[11px] text-indigo-700 font-medium flex items-center gap-1 mt-0.5"
                                  title={`Responsável: ${item.responsavelNome}`}
                                >
                                  <User className="h-3 w-3 shrink-0 text-indigo-500" />
                                  <span className="truncate max-w-[150px]">{item.responsavelNome}</span>
                                </div>
                              )}
                            </td>
                            <td className="px-5 py-3.5 whitespace-nowrap">
                              <StatusBadgeComTooltip status={item.status} />
                            </td>
                            <td className="px-5 py-3.5 whitespace-nowrap">
                              {item.etiquetaImpressaEm ? (
                                <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 font-semibold bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                                  <CheckCircle2 className="h-3 w-3" />
                                  Emitida
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[11px] text-amber-700 font-semibold bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                                  <AlertTriangle className="h-3 w-3" />
                                  Pendente
                                </span>
                              )}
                            </td>
                            <td className="px-5 py-3.5 text-right whitespace-nowrap">
                              <div className="flex items-center justify-end">
                                <BotoesAcaoEquipamento
                                  item={item}
                                  onImprimir={lidarComImpressaoEtiqueta}
                                  onTransferir={(i) => {
                                    setEquipamentoTransferir(i);
                                    setModalTransferirAberto(true);
                                  }}
                                  onManutencao={(i) => {
                                    setEquipamentoManutencao(i);
                                    setModalManutencaoAberto(true);
                                  }}
                                  onDetalhes={abrirDetalhes}
                                  onConfigurar={(i) => {
                                    setEquipamentoEdicao(i);
                                    setModalNovoAberto(true);
                                  }}
                                  onBaixa={(i) => {
                                    setEquipamentoBaixa(i);
                                    setModalBaixaAberto(true);
                                  }}
                                  onDescarte={(i) => {
                                    setEquipamentoDescarte(i);
                                    setModalDescarteAberto(true);
                                  }}
                                  onExcluir={lidarComExclusao}
                                  onBaixarPdf={lidarComBaixarPdf}
                                  onExportarQr={abrirExportacaoQr}
                                />
                              </div>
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
          )}
        </TabsContent>

        {/* ── ABA 2: MÉTRICAS & PAINEL ────────────────────────────────────── */}
        <TabsContent value="metricas" className="space-y-6 m-0">
          {metricas ? (
            <>
              {/* Cards de Métricas Principais */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-[#E5E8F0] rounded-2xl p-5 shadow-sm">
                  <div className="flex items-center justify-between text-gray-500 text-xs font-semibold uppercase">
                    <span>Equipamentos Ativos</span>
                    <Laptop className="h-4 w-4 text-slate-700" />
                  </div>
                  <div className="mt-2 text-2xl font-bold text-slate-900">
                    {metricas.totalAtivos}
                  </div>
                  <div className="text-[11px] text-gray-400 mt-1">
                    Total cadastrado: {metricas.totalEquipamentos} ({metricas.totalBaixados} baixados)
                  </div>
                </div>

                <div className="bg-white border border-[#E5E8F0] rounded-2xl p-5 shadow-sm">
                  <div className="flex items-center justify-between text-gray-500 text-xs font-semibold uppercase">
                    <span>Valor Patrimonial</span>
                    <DollarSign className="h-4 w-4 text-emerald-600" />
                  </div>
                  <div className="mt-2 text-2xl font-bold text-emerald-700">
                    {metricas.valorPatrimonialTotal.toLocaleString('pt-BR', {
                      style: 'currency',
                      currency: 'BRL',
                    })}
                  </div>
                  <div className="text-[11px] text-gray-400 mt-1">
                    Soma de valor de aquisição dos ativos
                  </div>
                </div>

                <div className="bg-white border border-[#E5E8F0] rounded-2xl p-5 shadow-sm">
                  <div className="flex items-center justify-between text-gray-500 text-xs font-semibold uppercase">
                    <span>Garantias a Vencer</span>
                    <Calendar className="h-4 w-4 text-amber-600" />
                  </div>
                  <div className="mt-2 text-2xl font-bold text-amber-600">
                    {metricas.garantias.vencendo30Dias + metricas.garantias.vencendo60Dias}
                  </div>
                  <div className="text-[11px] text-gray-400 mt-1">
                    {metricas.garantias.vencendo30Dias} em 30 dias &bull; {metricas.garantias.vencendo60Dias} em 60 dias
                  </div>
                </div>

                <div className="bg-white border border-[#E5E8F0] rounded-2xl p-5 shadow-sm">
                  <div className="flex items-center justify-between text-gray-500 text-xs font-semibold uppercase">
                    <span>Etiquetas Pendentes</span>
                    <Tag className="h-4 w-4 text-indigo-600" />
                  </div>
                  <div className="mt-2 text-2xl font-bold text-indigo-700">
                    {metricas.etiquetasPendentes}
                  </div>
                  <div className="text-[11px] text-gray-400 mt-1">
                    Aguardando impressão térmica
                  </div>
                </div>
              </div>

              {/* Distribuição por Tipo e Local */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="bg-white border border-[#E5E8F0] rounded-2xl p-6 shadow-sm">
                  <h3 className="text-sm font-bold text-gray-900 mb-4 flex items-center gap-2">
                    <Laptop className="h-4 w-4 text-slate-700" />
                    Distribuição por Tipo de Máquina
                  </h3>
                  <div className="space-y-3">
                    {Object.entries(metricas.porTipo).map(([tipo, qtd]) => {
                      const pct = Math.round((qtd / (metricas.totalEquipamentos || 1)) * 100);
                      const catDef = categoriasTotais.find((c) => c.id === tipo);
                      return (
                        <div key={tipo} className="space-y-1">
                          <div className="flex justify-between text-xs font-medium text-gray-700">
                            <span className="capitalize">{catDef?.nome || tipo}</span>
                            <span className="text-gray-500">
                              {qtd} un ({pct}%)
                            </span>
                          </div>
                          <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                            <div className="bg-slate-900 h-2 rounded-full" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="bg-white border border-[#E5E8F0] rounded-2xl p-6 shadow-sm">
                  <h3 className="text-sm font-bold text-gray-900 mb-4 flex items-center gap-2">
                    <Building2 className="h-4 w-4 text-slate-700" />
                    Distribuição por Localização
                  </h3>
                  <div className="space-y-3">
                    {Object.entries(metricas.porLocal).map(([local, qtd]) => {
                      const pct = Math.round((qtd / (metricas.totalEquipamentos || 1)) * 100);
                      return (
                        <div key={local} className="space-y-1">
                          <div className="flex justify-between text-xs font-medium text-gray-700">
                            <span>{local}</span>
                            <span className="text-gray-500">
                              {qtd} un ({pct}%)
                            </span>
                          </div>
                          <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                            <div className="bg-indigo-600 h-2 rounded-full" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="bg-white rounded-2xl border p-8 text-center text-gray-400">
              Carregando indicadores do painel...
            </div>
          )}
        </TabsContent>

        {/* ── ABA 3: ETIQUETAS PENDENTES ──────────────────────────────────── */}
        <TabsContent value="etiquetas" className="space-y-4 m-0">
          <div className="bg-white border border-[#E5E8F0] rounded-2xl p-6 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-bold text-gray-900">Fila de Emissão de Etiquetas</h2>
                <p className="text-xs text-gray-500">
                  Equipamentos cadastrados no sistema que ainda não possuem etiqueta impressa no rolo 50x25 mm.
                </p>
              </div>

              {pendentesImpressao.length > 0 && (
                <button
                  type="button"
                  onClick={async () => {
                    for (const item of pendentesImpressao) {
                      await lidarComImpressaoEtiqueta(item);
                    }
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800 transition"
                >
                  <Tag className="h-4 w-4" />
                  Imprimir Todas em Sequência ({pendentesImpressao.length})
                </button>
              )}
            </div>

            {/* Impressão de Etiquetas por Setor (inclui já impressas) */}
            {(() => {
              const setoresUnicos = Array.from(
                new Set(equipamentos.map((e) => (e.setor || '').trim()).filter(Boolean)),
              ).sort((a, b) => a.localeCompare(b, 'pt-BR'));
              const itensDoSetor = setorImpressaoLote
                ? equipamentos.filter((e) => (e.setor || '').trim() === setorImpressaoLote)
                : [];

              return (
                <div className="mb-5 p-4 rounded-xl border border-indigo-100 bg-indigo-50/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-indigo-950">
                      Imprimir Etiquetas por Setor (mesmo já impressas)
                    </div>
                    <div className="text-[11px] text-indigo-700/80">
                      Selecione um setor para reimprimir ou imprimir em sequência todas as etiquetas daquele setor.
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Selecionar setor para impressão de etiquetas"
                      value={setorImpressaoLote}
                      onChange={(e) => setSetorImpressaoLote(e.target.value)}
                      className="px-3 py-2 rounded-xl border border-indigo-200 bg-white text-xs font-semibold text-gray-800 min-w-[180px]"
                    >
                      <option value="">Selecione um setor...</option>
                      {setoresUnicos.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!setorImpressaoLote || itensDoSetor.length === 0}
                      onClick={async () => {
                        for (const item of itensDoSetor) {
                          await lidarComImpressaoEtiqueta(item);
                        }
                      }}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 text-xs font-semibold text-white hover:bg-indigo-700 transition disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <Tag className="h-4 w-4" />
                      Imprimir Setor ({itensDoSetor.length})
                    </button>
                  </div>
                </div>
              );
            })()}

            {pendentesImpressao.length === 0 ? (
              <div className="py-12 text-center text-gray-400 text-xs">
                <CheckCircle2 className="h-8 w-8 text-emerald-500 mx-auto mb-2" />
                Todas as etiquetas de patrimônio estão impressas e atualizadas!
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {pendentesImpressao.map((item) => (
                  <div
                    key={item.id}
                    className="p-4 rounded-xl border border-gray-200 bg-slate-50/50 flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="font-mono font-bold text-sm text-slate-900">
                        {item.sequencial
                          ? formatarPatrimonio(item.sequencial, config.prefixo, config.digitos)
                          : item.patrimonio}
                      </div>
                      <div className="text-xs font-semibold text-gray-800 line-clamp-1">
                        {item.descricao}
                      </div>
                      <div className="text-[11px] text-gray-400 mt-0.5">
                        {item.localTipo === 'unidade' ? item.unidadeNome : 'Matriz'}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => abrirExportacaoQr(item)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-gray-300 text-xs font-semibold text-gray-700 hover:bg-slate-900 hover:text-white transition shadow-sm"
                    >
                      <QrCode className="h-3.5 w-3.5 text-indigo-600" />
                      Imprimir Etiqueta
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </TabsContent>

        {/* ── ABA 4: CONFIGURAÇÕES & TIPOS PERSONALIZADOS ─────────────────── */}
        <TabsContent value="config" className="space-y-6 m-0">
          <ConfiguracoesPainel
            config={config}
            matrizInfo={matrizInfo}
            equipamentos={equipamentos}
            onPreviewConfig={(parcial) => {
              setConfig((prev) => ({ ...prev, ...parcial }));
            }}
            onRecarregarMatriz={async () => {
              await carregarDados();
              toast.success('Identificação visual e dados da matriz atualizados!');
            }}
            onSalvar={async (nova) => {
              try {
                const salvo = await salvarConfigEquipamentos(nova);
                setConfig(salvo);
                if (salvo.equipamentos && salvo.equipamentos.length > 0) {
                  setEquipamentos(salvo.equipamentos);
                } else {
                  setEquipamentos((prev) =>
                    prev.map((i) => ({
                      ...i,
                      patrimonio: i.sequencial
                        ? formatarPatrimonio(i.sequencial, salvo.prefixo, salvo.digitos)
                        : i.patrimonio,
                    }))
                  );
                }
                obterMetricasEquipamentos().then((m) => m && setMetricas(m));
              } catch (err: any) {
                toast.error(err?.message || 'Erro ao sincronizar configurações.');
                throw err;
              }
            }}
          />
        </TabsContent>
      </Tabs>

      {/* MODAL NOVO / EDITAR EQUIPAMENTO */}
      {modalNovoAberto && (
        <ModalNovoEquipamento
          equipamento={equipamentoEdicao}
          config={config}
          unidades={unidades}
          matrizNome={matrizInfo.nome}
          onAdicionarTipo={async (nome: string) => {
            const limpo = nome.trim();
            if (!limpo) return null;
            const id = `custom_${limpo.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || Date.now()}`;
            const jaExiste = [...CATEGORIAS_PADRAO, ...(config.categoriasPersonalizadas || [])].find(
              (c) => c.id === id || c.nome.toLowerCase() === limpo.toLowerCase(),
            );
            if (jaExiste) return jaExiste.id;
            const novas = [...(config.categoriasPersonalizadas || []), { id, nome: limpo }];
            const novaConfig = { ...config, categoriasPersonalizadas: novas };
            setConfig(novaConfig);
            try {
              await salvarEquipamentosConfig(novaConfig);
            } catch {
              // mantém localmente mesmo se falhar persistência remota
            }
            return id;
          }}
          onFechar={() => {
            setModalNovoAberto(false);
            setEquipamentoEdicao(null);
          }}
          onSalvar={async (payload, imprimirApos = false, manterAberto = false, baixarPdfApos = false) => {
            try {
              if (equipamentoEdicao) {
                const atualizado = await atualizarEquipamento(equipamentoEdicao.id, payload);
                setEquipamentos((prev) =>
                  prev.map((it) => (it.id === equipamentoEdicao.id ? atualizado : it)),
                );
                setRecemCadastradoId(atualizado.id);
                setTimeout(() => setRecemCadastradoId(null), 8000);
                toast.success('Equipamento atualizado com sucesso!', {
                  description: `Patrimônio ${atualizado.patrimonio} - ${atualizado.descricao}`,
                  duration: 5000,
                });
                if (baixarPdfApos) {
                  await lidarComBaixarPdf(atualizado);
                }
                if (imprimirApos) {
                  abrirExportacaoQr(atualizado);
                }
                if (!manterAberto) {
                  setModalNovoAberto(false);
                  setEquipamentoEdicao(null);
                  setConfirmacaoSalvo({ equipamento: atualizado, modo: 'edicao' });
                }
              } else {
                const criado = await criarEquipamento(payload);
                // Atualização instantânea na lista em memória sem precisar de reload
                setEquipamentos((prev) => [criado, ...prev.filter((i) => i.id !== criado.id)]);
                setRecemCadastradoId(criado.id);
                setTimeout(() => setRecemCadastradoId(null), 8000);

                // Limpa filtros para garantir visibilidade imediata
                setBusca('');
                setFiltroCategoria('todas');
                setFiltroStatus('todos');
                setFiltroLocal('todos');
                setAbaAtiva('inventario');

                toast.success('Equipamento cadastrado com sucesso!', {
                  description: `Patrimônio ${criado.patrimonio} - ${criado.descricao} adicionado à listagem.`,
                  duration: 6000,
                });

                if (imprimirApos) {
                  abrirExportacaoQr(criado);
                }
                if (baixarPdfApos) {
                  await lidarComBaixarPdf(criado);
                }
                if (!manterAberto) {
                  setModalNovoAberto(false);
                  setEquipamentoEdicao(null);
                  setConfirmacaoSalvo({ equipamento: criado, modo: 'cadastro' });
                }
              }
              await carregarDados();
            } catch (err: any) {
              toast.error(err?.message || 'Erro ao salvar equipamento.');
            }
          }}
        />
      )}

      {/* MODAL TRANSFERIR */}
      {modalTransferirAberto && equipamentoTransferir && (
        <ModalTransferir
          equipamento={equipamentoTransferir}
          unidades={unidades}
          matrizNome={matrizInfo.nome}
          onFechar={() => setModalTransferirAberto(false)}
          onTransferir={async (payload) => {
            try {
              await transferirEquipamento(equipamentoTransferir.id, payload);
              toast.success(`Equipamento ${equipamentoTransferir.patrimonio} transferido!`);
              setModalTransferirAberto(false);
              carregarDados();
            } catch (err: any) {
              toast.error(err?.message || 'Erro ao transferir.');
            }
          }}
        />
      )}

      {/* MODAL MANUTENÇÃO */}
      {modalManutencaoAberto && equipamentoManutencao && (
        <ModalManutencao
          equipamento={equipamentoManutencao}
          onFechar={() => setModalManutencaoAberto(false)}
          onSalvar={async (payload) => {
            try {
              await registrarManutencaoEquipamento(equipamentoManutencao.id, payload);
              toast.success('Manutenção registrada!');
              setModalManutencaoAberto(false);
              carregarDados();
            } catch (err: any) {
              toast.error(err?.message || 'Erro ao registrar manutenção.');
            }
          }}
        />
      )}

      {/* MODAL BAIXA PATRIMONIAL */}
      {modalBaixaAberto && equipamentoBaixa && (
        <ModalBaixa
          equipamento={equipamentoBaixa}
          onFechar={() => setModalBaixaAberto(false)}
          onConfirmar={async (payloadBaixa) => {
            try {
              await darBaixaEquipamento(equipamentoBaixa.id, payloadBaixa);
              toast.success(`Baixa patrimonial do equipamento ${equipamentoBaixa.patrimonio} concluída com sucesso!`);
              setModalBaixaAberto(false);
              carregarDados();
            } catch (err: any) {
              toast.error(err?.message || 'Erro ao registrar baixa patrimonial.');
            }
          }}
        />
      )}

      {/* MODAL DESCARTE TÉCNICO & AMBIENTAL */}
      {modalDescarteAberto && equipamentoDescarte && (
        <ModalDescarte
          equipamento={equipamentoDescarte}
          onFechar={() => setModalDescarteAberto(false)}
          onConfirmar={async (payloadDescarte) => {
            try {
              await descartarEquipamento(equipamentoDescarte.id, payloadDescarte);
              toast.success(`Descarte ambiental do equipamento ${equipamentoDescarte.patrimonio} registrado com sucesso!`);
              setModalDescarteAberto(false);
              carregarDados();
            } catch (err: any) {
              toast.error(err?.message || 'Erro ao registrar descarte ecológico.');
            }
          }}
        />
      )}

      {/* DRAWER / MODAL DE DETALHES E HISTÓRICO */}
      {modalDetalheAberto && equipamentoDetalhe && (
        <ModalDetalhes
          equipamento={equipamentoDetalhe}
          eventos={eventosDetalhe}
          carregandoEventos={carregandoEventos}
          categorias={categoriasTotais}
          matrizNome={matrizInfo.nome}
          urlBasePublica={config.urlBasePublica}
          onImprimir={() => lidarComImpressaoEtiqueta(equipamentoDetalhe)}
          onExportarQr={abrirExportacaoQr}
          onConfigurar={(eq) => {
            setModalDetalheAberto(false);
            setEquipamentoEdicao(eq);
            setModalNovoAberto(true);
          }}
          onFechar={() => setModalDetalheAberto(false)}
        />
      )}

      {/* MODAL UNIFICADO: ETIQUETA TÉRMICA & QR CODE DE DOWNLOAD DO PDF */}
      {modalQrAberto && equipamentoQr && (
        <ModalExportarQrCode
          aberto={modalQrAberto}
          equipamento={equipamentoQr}
          config={config}
          matrizInfo={matrizInfo}
          onImpresso={async (eq) => {
            await marcarEtiquetaImpressa(eq.id);
            setEquipamentos((prev) =>
              prev.map((i) =>
                i.id === eq.id ? { ...i, etiquetaImpressaEm: new Date().toISOString() } : i,
              ),
            );
            await carregarDados();
          }}
          onFechar={() => {
            setModalQrAberto(false);
            setEquipamentoQr(null);
          }}
        />
      )}

      {/* MODAL RÁPIDO DE CONFIRMAÇÃO DE SALVAMENTO */}
      {confirmacaoSalvo && (
        <ModalConfirmacaoSalvo
          aberto={!!confirmacaoSalvo}
          equipamento={confirmacaoSalvo.equipamento}
          modo={confirmacaoSalvo.modo}
          config={config}
          onImprimir={(eq) => {
            setConfirmacaoSalvo(null);
            abrirExportacaoQr(eq);
          }}
          onBaixarPdf={(eq) => {
            lidarComBaixarPdf(eq);
          }}
          onFechar={() => setConfirmacaoSalvo(null)}
        />
      )}

      {/* MODAL CONFIRMAÇÃO DE EXCLUSÃO DEFINITIVA */}
      {modalExcluirAberto && equipamentoExcluir && (
        <ModalConfirmarExclusao
          aberto={modalExcluirAberto}
          equipamento={equipamentoExcluir}
          config={config}
          carregando={excluindoEquipamento}
          onConfirmar={confirmarExclusaoDefinitiva}
          onFechar={() => {
            if (!excluindoEquipamento) {
              setModalExcluirAberto(false);
              setEquipamentoExcluir(null);
            }
          }}
        />
      )}

      {/* LEITOR DE CÂMERA MOBILE / QR CODE & CÓDIGO DE BARRAS */}
      <ModalLeitorCameraColeta
        aberto={modalCameraAberto}
        onFechar={() => setModalCameraAberto(false)}
        onDetectarCodigo={(codigo) => {
          let termo = codigo.trim();
          if (termo.includes('patrimonio=')) {
            const match = termo.match(/patrimonio=([^&]+)/);
            if (match) termo = decodeURIComponent(match[1]);
          } else if (termo.includes('eq=')) {
            const match = termo.match(/eq=([^&]+)/);
            if (match) termo = decodeURIComponent(match[1]);
          }
          setBusca(termo);
          setModalCameraAberto(false);
          toast.success(`Código escaneado: ${termo}`);
        }}
      />
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Subcomponente: Painel de Configurações e Gerenciador de Tipos Personalizados
// ─────────────────────────────────────────────────────────────────────────────
function ConfiguracoesPainel({
  config,
  matrizInfo,
  equipamentos = [],
  onRecarregarMatriz,
  onSalvar,
  onPreviewConfig,
}: {
  config: EquipamentosConfig;
  matrizInfo: {
    nome: string;
    logoUrl: string;
    cidade?: string;
    cnpj?: string;
    gestorNome?: string;
  };
  equipamentos?: Equipamento[];
  onRecarregarMatriz?: () => void;
  onSalvar: (cfg: Partial<EquipamentosConfig>) => Promise<void>;
  onPreviewConfig?: (cfg: Partial<EquipamentosConfig>) => void;
}) {
  const [prefixo, setPrefixo] = useState(config.prefixo || '');
  const [digitos, setDigitos] = useState(config.digitos || 6);
  const [salvando, setSalvando] = useState(false);
  const [statusAoVivo, setStatusAoVivo] = useState<'salvo' | 'salvando' | 'ocioso'>('salvo');
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const montouRef = useRef(false);

  // Tipos personalizados
  const [personalizadas, setPersonalizadas] = useState<CategoriaEquipamentoDef[]>(
    config.categoriasPersonalizadas || [],
  );
  const [novoTipoNome, setNovoTipoNome] = useState('');
  const [novoTipoCampos, setNovoTipoCampos] = useState('');

  // Sincronização ao vivo no servidor (Supabase) sem ficar só no cache local
  useEffect(() => {
    if (!montouRef.current) {
      montouRef.current = true;
      return;
    }

    setStatusAoVivo('salvando');
    const prefixoFormatado = prefixo.trim().toUpperCase();
    const digitosNum = Number(digitos) || 6;

    // Notifica preview instantâneo no inventário imediatamente
    onPreviewConfig?.({
      prefixo: prefixoFormatado,
      digitos: digitosNum,
      categoriasPersonalizadas: personalizadas,
    });

    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(async () => {
      try {
        await onSalvar({
          prefixo: prefixoFormatado,
          digitos: digitosNum,
          categoriasPersonalizadas: personalizadas,
        });
        setStatusAoVivo('salvo');
      } catch {
        setStatusAoVivo('ocioso');
      }
    }, 500);

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [prefixo, digitos, personalizadas]);

  const adicionarTipo = () => {
    const nome = novoTipoNome.trim();
    if (!nome) {
      toast.error('Informe o nome do novo tipo.');
      return;
    }
    const id = nome
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');

    if (personalizadas.some((p) => p.id === id) || CATEGORIAS_PADRAO.some((p) => p.id === id)) {
      toast.error('Já existe um tipo com esse nome ou identificador.');
      return;
    }

    const campos = novoTipoCampos
      .split(',')
      .map((c) => c.trim())
      .filter(Boolean);

    setPersonalizadas((prev) => [...prev, { id, nome, campos }]);
    setNovoTipoNome('');
    setNovoTipoCampos('');
    toast.success(`Tipo "${nome}" adicionado e salvo ao vivo!`);
  };

  const removerTipo = (id: string) => {
    setPersonalizadas((prev) => prev.filter((p) => p.id !== id));
    toast.info('Tipo removido e atualizado ao vivo.');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSalvando(true);
    setStatusAoVivo('salvando');
    try {
      await onSalvar({
        prefixo: prefixo.trim().toUpperCase(),
        digitos: Number(digitos) || 6,
        categoriasPersonalizadas: personalizadas,
      });
      setStatusAoVivo('salvo');
      toast.success('Configurações salvas e sincronizadas!');
    } finally {
      setSalvando(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Bloco 1: Identificação Visual Herdada de /app/configuracoes */}
      <div className="bg-white border border-[#E5E8F0] rounded-2xl p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-gray-900">
              Identificação Visual e Dados da Matriz
            </h2>
            <p className="text-xs text-gray-500 mt-1">
              A Logo, o Nome da Matriz e dados cadastrais são centralizados nas Configurações Gerais para manter a mesma identidade nas etiquetas térmicas 50x25 mm e nas Fichas Técnicas em PDF.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onRecarregarMatriz && (
              <button
                type="button"
                onClick={onRecarregarMatriz}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs font-semibold text-gray-700 hover:bg-slate-50 transition shadow-xs"
                title="Sincronizar novamente com /app/configuracoes"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Sincronizar
              </button>
            )}
            <Link
              to="/app/configuracoes"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#C7D2FE] bg-[#EEF2FF] text-xs font-semibold text-[#3558C8] hover:bg-[#E0E7FF] transition shadow-xs"
            >
              <Settings className="h-3.5 w-3.5" />
              Editar em Configurações
            </Link>
          </div>
        </div>

        <div className="p-4 rounded-xl border border-gray-100 bg-slate-50/70 flex flex-col md:flex-row items-start md:items-center gap-5">
          <div className="h-16 w-32 rounded-xl bg-white border border-gray-200 flex items-center justify-center p-2 overflow-hidden shadow-xs shrink-0">
            {matrizInfo.logoUrl ? (
              <img
                src={matrizInfo.logoUrl}
                alt="Logo da Matriz"
                className="max-h-full max-w-full object-contain filter grayscale"
              />
            ) : (
              <span className="text-[11px] text-gray-400 font-medium text-center">
                Sem logo em /app/configuracoes
              </span>
            )}
          </div>

          <div className="flex-1 space-y-1">
            <div className="text-xs text-gray-500 font-medium">Nome exibido na Etiqueta e nas Fichas Técnicas:</div>
            <div className="text-base font-bold text-gray-900">
              {matrizInfo.nome || 'Matriz do Laboratório'}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-500 pt-0.5">
              {matrizInfo.cidade && (
                <span>
                  Cidade: <strong className="text-gray-700">{matrizInfo.cidade}</strong>
                </span>
              )}
              {matrizInfo.cnpj && (
                <span>
                  CNPJ: <strong className="text-gray-700">{matrizInfo.cnpj}</strong>
                </span>
              )}
              {matrizInfo.gestorNome && (
                <span>
                  Responsável: <strong className="text-gray-700">{matrizInfo.gestorNome}</strong>
                </span>
              )}
            </div>
            <div className="text-[11px] text-gray-400 pt-1">
              Caso deseje alterar o logotipo ou o nome, atualize na aba <strong>Identificação visual</strong> em Configurações da Matriz.
            </div>
          </div>
        </div>
      </div>


      {/* Bloco 2: Formato do Código de Patrimônio */}
      <div className="bg-white border border-[#E5E8F0] rounded-2xl p-6 shadow-sm space-y-4">
        <div>
          <h2 className="text-base font-bold text-gray-900">Código de Controle de Patrimônio</h2>
          <p className="text-xs text-gray-500">
            Formato sequencial automático para as etiquetas térmicas (50x25 mm).
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="text-xs font-medium text-gray-700 block mb-1">
              Prefixo Opcional (Ex: NF, LAB, TI)
            </label>
            <input
              type="text"
              placeholder="Vazio para numérico puro"
              value={prefixo}
              onChange={(e) => setPrefixo(e.target.value.toUpperCase())}
              className="w-full px-3 py-2 text-xs rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900 font-mono"
            />
            <p className="text-[11px] text-gray-400 mt-1">
              Exemplo gerado: <strong>{prefixo ? `${prefixo}-000001` : '000001'}</strong>
            </p>
          </div>

          <div>
            <label className="text-xs font-medium text-gray-700 block mb-1">
              Quantidade de Dígitos
            </label>
            <input
              type="number"
              min={3}
              max={8}
              value={digitos}
              onChange={(e) => setDigitos(Number(e.target.value))}
              className="w-full px-3 py-2 text-xs rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900 font-mono"
            />
            <p className="text-[11px] text-gray-400 mt-1">Padrão da etiqueta térmica: 6 dígitos (000001)</p>
          </div>
        </div>
      </div>

      {/* Bloco 3: Gerenciador de Tipos Personalizados */}
      <div className="bg-white border border-[#E5E8F0] rounded-2xl p-6 shadow-sm space-y-5">
        <div>
          <h2 className="text-base font-bold text-gray-900">
            Tipos de Equipamento & Máquinas
          </h2>
          <p className="text-xs text-gray-500">
            Cadastre outros tipos de equipamentos além dos padrões (computador, tela, projetor, impressora, etc.).
          </p>
        </div>

        {/* Adicionar novo tipo */}
        <div className="p-4 rounded-xl border border-dashed border-gray-300 bg-slate-50/70 space-y-3">
          <div className="text-xs font-bold text-gray-800 uppercase tracking-wider">
            + Cadastrar Novo Tipo
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="text-[11px] font-medium text-gray-600 block mb-1">
                Nome do Tipo *
              </label>
              <input
                type="text"
                placeholder="Ex: Centrífuga, Microscópio, TV..."
                value={novoTipoNome}
                onChange={(e) => setNovoTipoNome(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-gray-200 bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900"
              />
            </div>

            <div className="md:col-span-2">
              <label className="text-[11px] font-medium text-gray-600 block mb-1">
                Campos Técnicos Específicos (separados por vírgula)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Ex: RPM Máximo, Capacidade de Tubos, Tensão Elétrica"
                  value={novoTipoCampos}
                  onChange={(e) => setNovoTipoCampos(e.target.value)}
                  className="flex-1 px-3 py-2 text-xs rounded-xl border border-gray-200 bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900"
                />
                <button
                  type="button"
                  onClick={adicionarTipo}
                  className="px-4 py-2 rounded-xl bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800 transition"
                >
                  Adicionar
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Lista de Tipos */}
        <div className="space-y-2">
          <div className="text-xs font-semibold text-gray-700">Tipos Ativos no Sistema</div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {CATEGORIAS_PADRAO.map((c) => (
              <div
                key={c.id}
                className="p-3 rounded-xl border border-gray-200 bg-white flex items-start justify-between"
              >
                <div>
                  <div className="font-semibold text-xs text-gray-900 flex items-center gap-1.5">
                    {c.nome}
                    <span className="text-[10px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded font-normal">
                      Padrão
                    </span>
                  </div>
                  {c.campos.length > 0 && (
                    <div className="text-[11px] text-gray-400 mt-1 line-clamp-1">
                      Campos: {c.campos.join(', ')}
                    </div>
                  )}
                </div>
              </div>
            ))}

            {personalizadas.map((c) => (
              <div
                key={c.id}
                className="p-3 rounded-xl border border-indigo-200 bg-indigo-50/30 flex items-start justify-between"
              >
                <div>
                  <div className="font-semibold text-xs text-indigo-900 flex items-center gap-1.5">
                    {c.nome}
                    <span className="text-[10px] bg-indigo-100 text-indigo-700 px-1.5 py-0.5 rounded font-medium">
                      Personalizado
                    </span>
                  </div>
                  {c.campos.length > 0 && (
                    <div className="text-[11px] text-indigo-900/60 mt-1 line-clamp-1">
                      Campos: {c.campos.join(', ')}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => removerTipo(c.id)}
                  className="text-gray-400 hover:text-red-600 p-1 rounded transition"
                  title="Remover tipo personalizado"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
        <div className="flex items-center gap-2 w-full sm:w-auto justify-start">
          {statusAoVivo === 'salvando' && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200 animate-pulse">
              <RefreshCw className="h-3.5 w-3.5 animate-spin text-amber-600" />
              Sincronizando com o servidor...
            </span>
          )}
        </div>

        <button
          type="submit"
          disabled={salvando}
          className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800 transition shadow-sm disabled:opacity-50 flex items-center justify-center gap-2"
        >
          {salvando ? (
            <>
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              Salvando...
            </>
          ) : (
            'Salvar Agora'
          )}
        </button>
      </div>
    </form>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Modal: Novo / Editar Equipamento (Ultra-Fácil e Rápido)
// ─────────────────────────────────────────────────────────────────────────────
function ModalNovoEquipamento({
  equipamento,
  config,
  unidades,
  matrizNome,
  onAdicionarTipo,
  onFechar,
  onSalvar,
}: {
  equipamento: Equipamento | null;
  config: EquipamentosConfig;
  unidades: UnidadeResumo[];
  matrizNome?: string;
  onAdicionarTipo?: (nome: string) => Promise<string | null>;
  onFechar: () => void;
  onSalvar: (dados: any, imprimirApos?: boolean, manterAberto?: boolean, baixarPdfApos?: boolean) => Promise<void>;
}) {
  const todasCategorias = [...CATEGORIAS_PADRAO, ...(config.categoriasPersonalizadas || [])];

  const [categoria, setCategoria] = useState(equipamento?.categoria || 'computador');
  const [novoTipoNome, setNovoTipoNome] = useState('');
  const [salvandoTipo, setSalvandoTipo] = useState(false);
  const [descricao, setDescricao] = useState(equipamento?.descricao || '');
  const [marca, setMarca] = useState(equipamento?.marca || '');
  const [modelo, setModelo] = useState(equipamento?.modelo || '');
  const [numeroSerie, setNumeroSerie] = useState(equipamento?.numeroSerie || '');
  const [localTipo, setLocalTipo] = useState<'matriz' | 'unidade'>(equipamento?.localTipo || 'matriz');
  const [unidadeSlug, setUnidadeSlug] = useState(equipamento?.unidadeSlug || '');
  const [setor, setSetor] = useState(equipamento?.setor || '');
  const [responsavelNome, setResponsavelNome] = useState(equipamento?.responsavelNome || '');
  const [status, setStatus] = useState<StatusEquipamento>(equipamento?.status || 'em_uso');
  const [dataAquisicao, setDataAquisicao] = useState(equipamento?.dataAquisicao || '');
  const [dataAquisicaoIndeterminavel, setDataAquisicaoIndeterminavel] = useState(false);
  const [valorAquisicao, setValorAquisicao] = useState<string>(
    equipamento?.valorAquisicao !== undefined ? String(equipamento.valorAquisicao) : '',
  );
  const [notaFiscal, setNotaFiscal] = useState(equipamento?.notaFiscal || '');
  const [fornecedor, setFornecedor] = useState(equipamento?.fornecedor || '');
  const [garantiaAte, setGarantiaAte] = useState(equipamento?.garantiaAte || '');
  const [semGarantia, setSemGarantia] = useState(false);
  const [observacoes, setObservacoes] = useState(equipamento?.observacoes || '');
  const [abaAtiva, setAbaAtiva] = useState<'geral' | 'localizacao' | 'especificacoes' | 'aquisicao'>('geral');

  // Campos específicos do tipo selecionado
  const [especificacoes, setEspecificacoes] = useState<Record<string, string>>(
    equipamento?.especificacoes || {},
  );

  const camposDoTipo = useMemo(() => {
    return todasCategorias.find((c) => c.id === categoria)?.campos || [];
  }, [categoria, todasCategorias]);

  const [salvando, setSalvando] = useState(false);
  const [ultimoSalvo, setUltimoSalvo] = useState<{ descricao: string } | null>(null);

  // Se digitar marca ou modelo e descrição estiver em branco, sugere automaticamente
  const autoDescricao = useMemo(() => {
    if (descricao.trim()) return descricao;
    if (marca.trim() || modelo.trim()) {
      return [marca.trim(), modelo.trim()].filter(Boolean).join(' ');
    }
    const catNome = todasCategorias.find((c) => c.id === categoria)?.nome || categoria;
    return `${catNome}`;
  }, [descricao, marca, modelo, categoria, todasCategorias]);

  const executarSalvar = async (imprimirApos = false, manterAberto = false, baixarPdfApos = false) => {
    const descFinal = descricao.trim() || autoDescricao;

    if (!descFinal) {
      setAbaAtiva('geral');
      toast.error('Informe a descrição ou nome do equipamento.');
      return;
    }

    // Em Cadastrar Novo Equipamento, exige obrigatoriamente Responsável, Marca, Modelo e Nº de Série / Service Tag
    if (!equipamento) {
      if (!responsavelNome.trim()) {
        setAbaAtiva('geral');
        toast.error('Informe o Nome do Responsável pelo Aparelho.');
        return;
      }

      if (!marca.trim()) {
        setAbaAtiva('geral');
        toast.error('Informe a Marca do equipamento.');
        return;
      }

      if (!modelo.trim()) {
        setAbaAtiva('geral');
        toast.error('Informe o Modelo do equipamento.');
        return;
      }

      if (!numeroSerie.trim()) {
        setAbaAtiva('geral');
        toast.error('Informe o Nº de Série / Service Tag do equipamento.');
        return;
      }
    }

    if (localTipo === 'unidade' && !unidadeSlug) {
      setAbaAtiva('localizacao');
      toast.error('Selecione qual a unidade do equipamento.');
      return;
    }

    setSalvando(true);
    try {
      const unidNome = unidades.find((u) => u.slug === unidadeSlug)?.nome;
      await onSalvar(
        {
          categoria,
          descricao: descFinal,
          marca: marca.trim() || undefined,
          modelo: modelo.trim() || undefined,
          numeroSerie: numeroSerie.trim() || undefined,
          localTipo,
          unidadeSlug: localTipo === 'unidade' ? unidadeSlug : undefined,
          unidadeNome: localTipo === 'unidade' ? unidNome : undefined,
          setor: setor.trim() || undefined,
          responsavelNome: responsavelNome.trim() || undefined,
          status,
          dataAquisicao: dataAquisicao || undefined,
          valorAquisicao: valorAquisicao ? Number(valorAquisicao.replace(',', '.')) : undefined,
          notaFiscal: notaFiscal.trim() || undefined,
          fornecedor: fornecedor.trim() || undefined,
          garantiaAte: garantiaAte || undefined,
          observacoes: observacoes.trim() || undefined,
          especificacoes,
        },
        imprimirApos,
        manterAberto,
        baixarPdfApos,
      );

      if (manterAberto) {
        setUltimoSalvo({ descricao: descFinal });
        // Limpa para o próximo
        setDescricao('');
        setMarca('');
        setModelo('');
        setNumeroSerie('');
        setResponsavelNome('');
        setValorAquisicao('');
        setNotaFiscal('');
        setEspecificacoes({});
      }
    } finally {
      setSalvando(false);
    }
  };

  const chipsRapidos = [
    { id: 'computador', label: 'Computador', icon: Laptop },
    { id: 'notebook', label: 'Notebook', icon: Laptop },
    { id: 'monitor', label: 'Monitor / Tela', icon: Monitor },
    { id: 'impressora', label: 'Impressora', icon: PrinterIcon },
    { id: 'celular', label: 'Celular', icon: Smartphone },
    { id: 'tablet', label: 'Tablet', icon: Tablet },
    { id: 'projetor', label: 'Projetor', icon: Projector },
    { id: 'nobreak', label: 'Nobreak', icon: Cpu },
    { id: 'rede', label: 'Rede / Roteador', icon: Server },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-t-3xl sm:rounded-2xl border border-gray-200 shadow-2xl max-w-2xl w-full p-4 sm:p-6 space-y-4 my-0 sm:my-auto max-h-[92dvh] pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-6 flex flex-col">
        {/* Cabeçalho */}
        <div className="flex items-center justify-between border-b pb-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-700">
              <Settings className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-gray-900 flex items-center gap-2">
                {equipamento ? (
                  <>
                    <span>Configurações do Equipamento</span>
                    <span className="font-mono text-xs px-2 py-0.5 rounded-lg bg-slate-100 border border-slate-200 text-slate-800">
                      {equipamento.patrimonio}
                    </span>
                  </>
                ) : (
                  'Cadastrar Novo Equipamento'
                )}
              </h2>
              <p className="text-xs text-gray-500">
                {equipamento
                  ? 'Altere a descrição, nome do responsável pelo aparelho, localização, status e dados técnicos.'
                  : 'Preenchimento ágil: selecione o tipo, digite os dados e salve.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onFechar}
            className="text-gray-400 hover:text-gray-600 p-1 rounded-lg"
            aria-label="Fechar janela"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Aviso de Confirmação quando usa "Salvar e +1 Outro" */}
        {ultimoSalvo && (
          <div className="bg-emerald-50 border border-emerald-300 text-emerald-950 px-3.5 py-2.5 rounded-xl text-xs flex items-center justify-between shrink-0 shadow-xs animate-fadeIn">
            <div className="flex items-center gap-2 font-medium">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
              <span>
                Equipamento <strong>"{ultimoSalvo.descricao}"</strong> salvo com sucesso! O formulário foi limpo para cadastrar o próximo.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setUltimoSalvo(null)}
              className="text-emerald-700 hover:text-emerald-900 font-bold px-1.5 py-0.5 rounded hover:bg-emerald-100"
            >
              ✕
            </button>
          </div>
        )}

        {/* Abas de Navegação das Configurações */}
        <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-xl border border-slate-200 shrink-0">
          <button
            type="button"
            onClick={() => setAbaAtiva('geral')}
            className={`py-2 px-2 rounded-lg text-xs font-semibold transition flex items-center justify-center gap-1.5 ${
              abaAtiva === 'geral'
                ? 'bg-white text-indigo-700 shadow-2xs border border-gray-200 font-bold'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <User className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
            <span className="truncate">Geral & Responsável</span>
          </button>
          <button
            type="button"
            onClick={() => setAbaAtiva('especificacoes')}
            className={`py-2 px-2 rounded-lg text-xs font-semibold transition flex items-center justify-center gap-1.5 ${
              abaAtiva === 'especificacoes'
                ? 'bg-white text-indigo-700 shadow-2xs border border-gray-200 font-bold'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <Cpu className="h-3.5 w-3.5 text-slate-600 shrink-0" />
            <span className="truncate">Config. Técnicas</span>
          </button>
          <button
            type="button"
            onClick={() => setAbaAtiva('aquisicao')}
            className={`py-2 px-2 rounded-lg text-xs font-semibold transition flex items-center justify-center gap-1.5 ${
              abaAtiva === 'aquisicao'
                ? 'bg-white text-indigo-700 shadow-2xs border border-gray-200 font-bold'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <DollarSign className="h-3.5 w-3.5 text-slate-600 shrink-0" />
            <span className="truncate">Aquisição & NF</span>
          </button>
        </div>

        {/* Conteúdo com rolagem interna */}
        <div className="overflow-y-auto flex-1 pr-1">
          {/* ── ABA 1: GERAL & RESPONSÁVEL (FORMULÁRIO PRINCIPAL COMPLETO) ── */}
          {abaAtiva === 'geral' && (
            <div className="space-y-4 text-xs">
              {/* 1. Tipo da Máquina (Chips) */}
              <div>
                <label className="font-semibold text-gray-700 block mb-1.5">
                  1. Selecione o Tipo da Máquina:
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {chipsRapidos.map((chip) => {
                    const Icon = chip.icon;
                    const selecionado = categoria === chip.id;
                    return (
                      <button
                        key={chip.id}
                        type="button"
                        onClick={() => setCategoria(chip.id)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition border ${
                          selecionado
                            ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                            : 'bg-white text-gray-700 border-gray-200 hover:bg-slate-50'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        {chip.label}
                      </button>
                    );
                  })}

                  {config.categoriasPersonalizadas?.map((cp) => {
                    const selecionado = categoria === cp.id;
                    return (
                      <button
                        key={cp.id}
                        type="button"
                        onClick={() => setCategoria(cp.id)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition border ${
                          selecionado
                            ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                            : 'bg-indigo-50/60 text-indigo-700 border-indigo-200 hover:bg-indigo-100/50'
                        }`}
                      >
                        <Layers className="h-3.5 w-3.5" />
                        {cp.nome}
                      </button>
                    );
                  })}
                </div>
                {onAdicionarTipo && (
                  <div className="flex items-center gap-1.5 mt-2">
                    <input
                      type="text"
                      placeholder="Adicionar outro tipo (ex: Leitor Biométrico)..."
                      value={novoTipoNome}
                      onChange={(e) => setNovoTipoNome(e.target.value)}
                      onKeyDown={async (e) => {
                        if (e.key === 'Enter' && novoTipoNome.trim() && !salvandoTipo) {
                          e.preventDefault();
                          setSalvandoTipo(true);
                          const id = await onAdicionarTipo(novoTipoNome);
                          if (id) setCategoria(id);
                          setNovoTipoNome('');
                          setSalvandoTipo(false);
                        }
                      }}
                      className="flex-1 max-w-xs px-3 py-1.5 rounded-xl border border-gray-200 bg-white text-xs"
                    />
                    <button
                      type="button"
                      disabled={!novoTipoNome.trim() || salvandoTipo}
                      onClick={async () => {
                        if (!novoTipoNome.trim() || salvandoTipo) return;
                        setSalvandoTipo(true);
                        const id = await onAdicionarTipo(novoTipoNome);
                        if (id) setCategoria(id);
                        setNovoTipoNome('');
                        setSalvandoTipo(false);
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 disabled:opacity-50 disabled:cursor-not-allowed transition"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Adicionar tipo
                    </button>
                  </div>
                )}
              </div>

              {/* 2. Descrição / Nome Principal */}
              <div className="space-y-1">
                <label htmlFor="equip-descricao" className="font-semibold text-gray-700 block">
                  2. Descrição / Nome do Equipamento <span className="text-rose-500">*</span>
                </label>
                <input
                  id="equip-descricao"
                  type="text"
                  placeholder={`Ex: ${autoDescricao || 'Notebook Dell Latitude 5420'}`}
                  value={descricao}
                  onChange={(e) => setDescricao(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-gray-300 focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-900 font-medium"
                  autoFocus
                />
                {!descricao && (marca || modelo) && (
                  <div className="text-[11px] text-gray-400">
                    Será salvo como: <strong className="text-gray-600">{autoDescricao}</strong>
                  </div>
                )}
              </div>

              {/* 3. NOME DO RESPONSÁVEL PELO APARELHO COM MÁXIMO DESTAQUE */}
              <div className="p-3.5 rounded-xl border-2 border-indigo-200 bg-indigo-50/70 space-y-1.5 shadow-2xs">
                <div className="flex items-center justify-between">
                  <label htmlFor="equip-responsavel" className="font-bold text-indigo-950 flex items-center gap-1.5 text-xs">
                    <User className="h-4 w-4 text-indigo-600" />
                    <span>Nome do Responsável pelo Aparelho</span>
                    <span className="text-rose-500 font-bold">*</span>
                  </label>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 border border-indigo-200">
                    Custódia / Guarda do Aparelho
                  </span>
                </div>
                <input
                  id="equip-responsavel"
                  type="text"
                  placeholder="Ex: Dra. Mariana Costa, Carlos da TI, Setor Financeiro..."
                  value={responsavelNome}
                  onChange={(e) => setResponsavelNome(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-indigo-300 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-600 font-semibold text-gray-900 placeholder:text-gray-400"
                />
                <p className="text-[11px] text-indigo-900/80 leading-snug">
                  Colaborador, médico ou profissional responsável pela posse, uso diário e guarda deste aparelho.
                </p>
              </div>

              {/* Marca, Modelo e Número de Série */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="equip-marca" className="font-medium text-gray-700 block mb-1">
                    Marca <span className="text-rose-500 font-bold">*</span>
                  </label>
                  <input
                    id="equip-marca"
                    type="text"
                    placeholder="Ex: Dell, HP, Epson..."
                    value={marca}
                    onChange={(e) => setMarca(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 focus:outline-none focus:border-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="equip-modelo" className="font-medium text-gray-700 block mb-1">
                    Modelo <span className="text-rose-500 font-bold">*</span>
                  </label>
                  <input
                    id="equip-modelo"
                    type="text"
                    placeholder="Ex: Latitude 5420..."
                    value={modelo}
                    onChange={(e) => setModelo(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 focus:outline-none focus:border-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="equip-serie" className="font-medium text-gray-700 block mb-1">
                    Nº de Série / Service Tag <span className="text-rose-500 font-bold">*</span>
                  </label>
                  <input
                    id="equip-serie"
                    type="text"
                    placeholder="Ex: 5CD12345..."
                    value={numeroSerie}
                    onChange={(e) => setNumeroSerie(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 font-mono focus:outline-none focus:border-slate-900"
                  />
                </div>
              </div>

              {/* Localização e Setor / Unidade e Status Operacional */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-gray-200/80 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="equip-local-tipo" className="font-medium text-gray-700 block mb-1">Localização *</label>
                  <select
                    id="equip-local-tipo"
                    value={localTipo}
                    onChange={(e) => setLocalTipo(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white"
                  >
                    <option value="matriz">Matriz {matrizNome ? `(${matrizNome})` : ''}</option>
                    <option value="unidade">Unidade</option>
                  </select>
                </div>

                {localTipo === 'unidade' ? (
                  <div>
                    <label htmlFor="equip-unidade" className="font-medium text-gray-700 block mb-1">Qual Unidade? *</label>
                    <select
                      id="equip-unidade"
                      value={unidadeSlug}
                      onChange={(e) => setUnidadeSlug(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white"
                      required
                    >
                      <option value="">Selecione...</option>
                      {unidades.map((u) => (
                        <option key={u.slug} value={u.slug}>
                          {u.nome}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div>
                    <label htmlFor="equip-setor" className="font-medium text-gray-700 block mb-1">Setor / Sala</label>
                    <input
                      id="equip-setor"
                      type="text"
                      placeholder="Ex: Recepção, TI, Coleta..."
                      value={setor}
                      onChange={(e) => setSetor(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white"
                    />
                  </div>
                )}

                <div>
                  <label htmlFor="equip-status" className="font-medium text-gray-700 block mb-1">Status Operacional</label>
                  <select
                    id="equip-status"
                    value={status}
                    onChange={(e) => setStatus(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white"
                  >
                    <option value="em_uso">Em uso</option>
                    <option value="estoque">Disponível</option>
                    <option value="manutencao">Em manutenção</option>
                    <option value="inoperante">Inoperante</option>
                    <option value="baixado">Baixado</option>
                    <option value="descartado">Descartado</option>
                    <option value="emprestado">Emprestado</option>
                    <option value="extraviado">Extraviado</option>
                  </select>
                  {statusBadgeClasses[status] && (
                    <div className="mt-1.5 flex items-start gap-1.5 text-[11px] text-gray-600 bg-slate-50 border border-slate-200 rounded-lg p-2">
                      <span className={`h-2 w-2 rounded-full mt-0.5 shrink-0 ${statusBadgeClasses[status].dot}`} />
                      <span>{statusBadgeClasses[status].descricao}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Botão de atalho para adicionar valor e garantia se não quiser mudar de aba */}
              <div className="pt-1 flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={() => setAbaAtiva('aquisicao')}
                  className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 flex items-center gap-1"
                >
                  + Adicionar valor, garantia ou nota fiscal (opcional)
                </button>
                {camposDoTipo.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setAbaAtiva('especificacoes')}
                    className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 flex items-center gap-1"
                  >
                    + Configurar campos técnicos de {todasCategorias.find((c) => c.id === categoria)?.nome || categoria}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* ── ABA 3: ESPECIFICAÇÕES TÉCNICAS & NOTAS ── */}
          {abaAtiva === 'especificacoes' && (
            <div className="space-y-4 text-xs">
              {camposDoTipo.length > 0 ? (
                <div className="border border-indigo-100 bg-indigo-50/25 p-3.5 rounded-xl space-y-2.5">
                  <div className="font-semibold text-indigo-950 text-xs flex items-center gap-1.5">
                    <Cpu className="h-3.5 w-3.5 text-indigo-600" />
                    Campos Técnicos de {todasCategorias.find((c) => c.id === categoria)?.nome || categoria}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {camposDoTipo.map((campo) => (
                      <div key={campo}>
                        <label htmlFor={`spec-${campo}`} className="text-[11px] text-gray-600 block mb-0.5 font-medium">
                          {campo}
                        </label>
                        <input
                          id={`spec-${campo}`}
                          type="text"
                          value={especificacoes[campo] || ''}
                          onChange={(e) =>
                            setEspecificacoes((prev) => ({ ...prev, [campo]: e.target.value }))
                          }
                          placeholder={`Ex: Informar ${campo.toLowerCase()}...`}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white text-xs focus:outline-none focus:border-indigo-600"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-xl border border-gray-200 bg-slate-50 text-gray-500 text-center leading-relaxed">
                  Este tipo de equipamento não possui campos técnicos adicionais pré-configurados. Você pode gerenciar ou adicionar novos tipos e campos na aba <strong>Configurações</strong> da tela principal.
                </div>
              )}

              <div>
                <label htmlFor="equip-observacoes" className="font-medium text-gray-700 block mb-1">
                  Observações e Informações Adicionais
                </label>
                <textarea
                  id="equip-observacoes"
                  rows={3}
                  placeholder="Detalhes adicionais sobre integridade física, histórico de uso, acessórios inclusos, etc."
                  value={observacoes}
                  onChange={(e) => setObservacoes(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white focus:outline-none focus:border-slate-900"
                />
              </div>
            </div>
          )}

          {/* ── ABA 4: AQUISIÇÃO, NF & VALOR ── */}
          {abaAtiva === 'aquisicao' && (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 bg-slate-50 rounded-xl border border-gray-200">
                <div>
                  <label htmlFor="equip-valor" className="font-medium text-gray-700 block mb-1">
                    Valor de Aquisição (R$)
                  </label>
                  <input
                    id="equip-valor"
                    type="text"
                    placeholder="0,00"
                    value={valorAquisicao}
                    onChange={(e) => setValorAquisicao(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label htmlFor="equip-data-aquisicao" className="font-medium text-gray-700">
                      Data de Aquisição
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const next = !dataAquisicaoIndeterminavel;
                        setDataAquisicaoIndeterminavel(next);
                        if (next) setDataAquisicao('');
                      }}
                      className={`px-2 py-0.5 rounded-md text-[11px] font-medium border transition-colors ${
                        dataAquisicaoIndeterminavel
                          ? 'bg-indigo-100 text-indigo-700 border-indigo-300'
                          : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-100'
                      }`}
                    >
                      Indeterminável
                    </button>
                  </div>
                  <input
                    id="equip-data-aquisicao"
                    type="date"
                    disabled={dataAquisicaoIndeterminavel}
                    value={dataAquisicao}
                    onChange={(e) => {
                      setDataAquisicao(e.target.value);
                      if (e.target.value) setDataAquisicaoIndeterminavel(false);
                    }}
                    className={`w-full px-3 py-2 rounded-xl border border-gray-200 ${
                      dataAquisicaoIndeterminavel ? 'bg-gray-100 text-gray-400 cursor-not-allowed' : 'bg-white'
                    }`}
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label htmlFor="equip-garantia" className="font-medium text-gray-700">
                      Garantia Até
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const next = !semGarantia;
                        setSemGarantia(next);
                        if (next) setGarantiaAte('');
                      }}
                      className={`px-2 py-0.5 rounded-md text-[11px] font-medium border transition-colors ${
                        semGarantia
                          ? 'bg-indigo-100 text-indigo-700 border-indigo-300'
                          : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-100'
                      }`}
                    >
                      Sem garantia
                    </button>
                  </div>
                  <input
                    id="equip-garantia"
                    type="date"
                    disabled={semGarantia}
                    value={garantiaAte}
                    onChange={(e) => {
                      setGarantiaAte(e.target.value);
                      if (e.target.value) setSemGarantia(false);
                    }}
                    className={`w-full px-3 py-2 rounded-xl border border-gray-200 ${
                      semGarantia ? 'bg-gray-100 text-gray-400 cursor-not-allowed' : 'bg-white'
                    }`}
                  />
                </div>
                <div>
                  <label htmlFor="equip-nf" className="font-medium text-gray-700 block mb-1">
                    Nota Fiscal
                  </label>
                  <input
                    id="equip-nf"
                    type="text"
                    placeholder="Ex: NF-001234"
                    value={notaFiscal}
                    onChange={(e) => setNotaFiscal(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="equip-fornecedor" className="font-medium text-gray-700 block mb-1">
                    Fornecedor / Loja
                  </label>
                  <input
                    id="equip-fornecedor"
                    type="text"
                    placeholder="Ex: Dell Computadores do Brasil, Kalunga, Distribuidor Autorizado..."
                    value={fornecedor}
                    onChange={(e) => setFornecedor(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white"
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Rodapé com Botões de Ação */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-2 pt-3 border-t shrink-0">
          <button
            type="button"
            onClick={onFechar}
            className="w-full sm:w-auto px-4 py-2 rounded-xl border border-gray-200 text-gray-700 hover:bg-gray-50 font-medium text-xs"
          >
            Cancelar
          </button>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
            {!equipamento && (
              <button
                type="button"
                disabled={salvando}
                onClick={() => executarSalvar(false, true)}
                className="px-3.5 py-2 rounded-xl border border-gray-300 text-gray-700 hover:bg-slate-50 font-semibold text-xs transition disabled:opacity-50"
                title="Salva este e mantém a janela aberta para cadastrar o próximo"
              >
                Salvar e +1 Outro
              </button>
            )}

            <button
              type="button"
              disabled={salvando}
              onClick={() => executarSalvar(false, false, true)}
              className="px-4 py-2 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-700 hover:bg-indigo-100 font-semibold text-xs transition flex items-center gap-1.5 disabled:opacity-50"
              title="Salva o equipamento e já baixa imediatamente a Ficha Técnica em PDF"
            >
              <Download className="h-3.5 w-3.5 text-indigo-600" />
              {equipamento ? 'Salvar e Baixar PDF' : 'Salvar e Baixar Ficha (PDF)'}
            </button>

            <button
              type="button"
              disabled={salvando}
              onClick={() => executarSalvar(true, false)}
              className="px-4 py-2 rounded-xl border border-slate-900 text-slate-900 hover:bg-slate-900 hover:text-white font-semibold text-xs transition flex items-center gap-1.5 disabled:opacity-50"
              title="Salva e já abre a janela de impressão térmica da etiqueta 50x25"
            >
              <Tag className="h-3.5 w-3.5" />
              {equipamento ? 'Salvar e Imprimir Etiqueta' : 'Salvar e Imprimir'}
            </button>

            <button
              type="button"
              disabled={salvando}
              onClick={() => executarSalvar(false, false)}
              className="px-5 py-2 rounded-xl bg-slate-900 text-white font-semibold text-xs hover:bg-slate-800 transition shadow-sm disabled:opacity-50 flex items-center gap-1.5"
            >
              {salvando ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-white" />
                  <span>Salvando...</span>
                </>
              ) : (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                  <span>{equipamento ? 'Salvar Configurações' : 'Salvar Equipamento'}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}


// ─────────────────────────────────────────────────────────────────────────────
// Modal: Transferência
// ─────────────────────────────────────────────────────────────────────────────
function ModalTransferir({
  equipamento,
  unidades,
  matrizNome,
  onFechar,
  onTransferir,
}: {
  equipamento: Equipamento;
  unidades: UnidadeResumo[];
  matrizNome?: string;
  onFechar: () => void;
  onTransferir: (payload: any) => Promise<void>;
}) {
  const [localTipo, setLocalTipo] = useState<'matriz' | 'unidade'>(equipamento.localTipo);
  const [unidadeSlug, setUnidadeSlug] = useState(equipamento.unidadeSlug || '');
  const [setor, setSetor] = useState(equipamento.setor || '');
  const [responsavelNome, setResponsavelNome] = useState(equipamento.responsavelNome || '');
  const [transferindo, setTransferindo] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTransferindo(true);
    try {
      const unidNome = unidades.find((u) => u.slug === unidadeSlug)?.nome;
      await onTransferir({
        localTipo,
        unidadeSlug: localTipo === 'unidade' ? unidadeSlug : undefined,
        unidadeNome: localTipo === 'unidade' ? unidNome : undefined,
        setor: setor.trim() || undefined,
        responsavelNome: responsavelNome.trim() || undefined,
      });
    } finally {
      setTransferindo(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-t-3xl sm:rounded-2xl border border-gray-200 shadow-2xl max-w-md w-full p-4 sm:p-6 space-y-4 my-0 sm:my-auto max-h-[92dvh] pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-6 overflow-y-auto">
        <div className="flex items-center justify-between border-b pb-3">
          <h2 className="text-sm font-bold text-gray-900">
            Transferir Patrimônio {equipamento.patrimonio}
          </h2>
          <button type="button" onClick={onFechar} className="text-gray-400 hover:text-gray-600">
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div>
            <label className="font-medium text-gray-700 block mb-1">Destino</label>
            <select
              value={localTipo}
              onChange={(e) => setLocalTipo(e.target.value as any)}
              className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white"
            >
              <option value="matriz">Matriz {matrizNome ? `(${matrizNome})` : ''}</option>
              <option value="unidade">Unidade</option>
            </select>
          </div>

          {localTipo === 'unidade' && (
            <div>
              <label className="font-medium text-gray-700 block mb-1">Selecione a Unidade</label>
              <select
                value={unidadeSlug}
                onChange={(e) => setUnidadeSlug(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white"
                required
              >
                <option value="">Selecione...</option>
                {unidades.map((u) => (
                  <option key={u.slug} value={u.slug}>
                    {u.nome}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="font-medium text-gray-700 block mb-1">Setor / Sala de Destino</label>
            <input
              type="text"
              placeholder="Ex: Recepção, Coleta, Sala 02"
              value={setor}
              onChange={(e) => setSetor(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-gray-200"
            />
          </div>

          <div>
            <label className="font-medium text-gray-700 block mb-1">Novo Responsável</label>
            <input
              type="text"
              placeholder="Nome do colaborador"
              value={responsavelNome}
              onChange={(e) => setResponsavelNome(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-gray-200"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t">
            <button
              type="button"
              onClick={onFechar}
              className="px-4 py-2 rounded-xl border border-gray-200 text-gray-700 hover:bg-gray-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={transferindo}
              className="px-5 py-2 rounded-xl bg-slate-900 text-white font-semibold hover:bg-slate-800 disabled:opacity-50"
            >
              {transferindo ? 'Transferindo...' : 'Confirmar Transferência'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Modal: Manutenção
// ─────────────────────────────────────────────────────────────────────────────
function ModalManutencao({
  equipamento,
  onFechar,
  onSalvar,
}: {
  equipamento: Equipamento;
  onFechar: () => void;
  onSalvar: (dados: any) => Promise<void>;
}) {
  const [descricao, setDescricao] = useState('');
  const [custo, setCusto] = useState('');
  const [status, setStatus] = useState<'em_uso' | 'estoque' | 'manutencao'>('em_uso');
  const [salvando, setSalvando] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!descricao.trim()) {
      toast.error('Informe a descrição do serviço de manutenção.');
      return;
    }
    setSalvando(true);
    try {
      await onSalvar({
        descricao: descricao.trim(),
        custo: custo ? Number(custo.replace(',', '.')) : undefined,
        status,
      });
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-t-3xl sm:rounded-2xl border border-gray-200 shadow-2xl max-w-md w-full p-4 sm:p-6 space-y-4 my-0 sm:my-auto max-h-[92dvh] pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-6 overflow-y-auto">
        <div className="flex items-center justify-between border-b pb-3">
          <h2 className="text-sm font-bold text-gray-900">
            Registrar Manutenção - {equipamento.patrimonio}
          </h2>
          <button type="button" onClick={onFechar} className="text-gray-400 hover:text-gray-600">
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div>
            <label className="font-medium text-gray-700 block mb-1">
              Descrição do Serviço / Troca de Peças *
            </label>
            <textarea
              rows={3}
              placeholder="Ex: Troca de bateria e limpeza interna preventiva..."
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-gray-200"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-medium text-gray-700 block mb-1">Custo (R$)</label>
              <input
                type="text"
                placeholder="0,00"
                value={custo}
                onChange={(e) => setCusto(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-gray-200"
              />
            </div>

            <div>
              <label className="font-medium text-gray-700 block mb-1">Status Resultante</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as any)}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white"
              >
                <option value="em_uso">Em uso (Concluído)</option>
                <option value="estoque">Disponível</option>
                <option value="manutencao">Permanece em manutenção</option>
                <option value="inoperante">Inoperante (Sem conserto viável)</option>
              </select>
              {statusBadgeClasses[status as StatusEquipamento] && (
                <div className="mt-1.5 flex items-start gap-1.5 text-[11px] text-gray-600 bg-slate-50 border border-slate-200 rounded-lg p-2">
                  <span
                    className={`h-2 w-2 rounded-full mt-0.5 shrink-0 ${
                      statusBadgeClasses[status as StatusEquipamento].dot
                    }`}
                  />
                  <span>{statusBadgeClasses[status as StatusEquipamento].descricao}</span>
                </div>
              )}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t">
            <button
              type="button"
              onClick={onFechar}
              className="px-4 py-2 rounded-xl border border-gray-200 text-gray-700 hover:bg-gray-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={salvando}
              className="px-5 py-2 rounded-xl bg-slate-900 text-white font-semibold hover:bg-slate-800 disabled:opacity-50"
            >
              {salvando ? 'Salvando...' : 'Salvar Manutenção'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Modal: Baixa Patrimonial (Fluxo Obrigatório em 3 Etapas)
// ─────────────────────────────────────────────────────────────────────────────
function ModalBaixa({
  equipamento,
  onFechar,
  onConfirmar,
}: {
  equipamento: Equipamento;
  onFechar: () => void;
  onConfirmar: (payload: PayloadBaixaEquipamento) => Promise<void>;
}) {
  const [motivoCategoria, setMotivoCategoria] = useState('Quebra / Defeito Irreparável');
  const [motivo, setMotivo] = useState('');
  const [dataBaixa, setDataBaixa] = useState(new Date().toISOString().slice(0, 10));
  const [responsavel, setResponsavel] = useState('');
  const [laudoTecnico, setLaudoTecnico] = useState('');
  const [confirmacaoAvaliacao, setConfirmacaoAvaliacao] = useState(false);
  const [baixando, setBaixando] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!motivoCategoria.trim()) {
      toast.error('Selecione a categoria do motivo da baixa.');
      return;
    }
    if (!dataBaixa.trim()) {
      toast.error('Informe a data da baixa patrimonial.');
      return;
    }
    if (!responsavel.trim()) {
      toast.error('Informe o nome do responsável pela decisão da baixa.');
      return;
    }
    if (!motivo.trim()) {
      toast.error('Informe a justificativa/motivo detalhado da baixa patrimonial.');
      return;
    }
    if (!laudoTecnico.trim()) {
      toast.error('Informe o laudo técnico ou parecer que justifica a retirada do equipamento.');
      return;
    }
    if (!confirmacaoAvaliacao) {
      toast.error('Confirme a avaliação técnica e a autorização de retirada do patrimônio.');
      return;
    }

    setBaixando(true);
    try {
      await onConfirmar({
        motivoCategoria: motivoCategoria.trim(),
        motivo: motivo.trim(),
        dataBaixa: dataBaixa.trim(),
        responsavel: responsavel.trim(),
        laudoTecnico: laudoTecnico.trim(),
        equipamentoAvaliadoEmManutencao: true,
      });
    } finally {
      setBaixando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-t-3xl sm:rounded-2xl border border-gray-200 shadow-2xl max-w-xl w-full p-4 sm:p-6 space-y-4 my-0 sm:my-auto max-h-[92dvh] pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-6 overflow-y-auto">
        <div className="flex items-center justify-between border-b pb-3">
          <div className="flex items-center gap-2">
            <span className="font-mono font-bold text-xs bg-slate-100 border border-slate-200 px-2.5 py-1 rounded-lg text-slate-800">
              {equipamento.patrimonio}
            </span>
            <h2 className="text-sm font-bold text-gray-900">
              Processo de Baixa Patrimonial
            </h2>
          </div>
          <button type="button" onClick={onFechar} className="text-gray-400 hover:text-gray-600 transition">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Guia Oficial das 3 Etapas de Baixa (Equipamento Quebra -> Decisão -> Baixa Concluída) */}
        <div className="rounded-2xl bg-zinc-950 p-4 sm:p-4.5 text-zinc-100 border border-zinc-800 space-y-3.5 shadow-inner">
          {/* 1. Equipamento quebra */}
          <div className="flex items-start gap-3 border-b border-zinc-800/80 pb-3">
            <div className="p-2 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-300 shrink-0">
              <Monitor className="h-4 w-4" />
            </div>
            <div className="space-y-0.5 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold text-white">1. Equipamento quebra</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-950/80 text-amber-400 border border-amber-800/60">
                  Em manutenção
                </span>
              </div>
              <p className="text-[11px] text-zinc-400 leading-relaxed">
                O equipamento fica indisponível enquanto se avalia a possibilidade de reparo.
              </p>
            </div>
          </div>

          {/* 2. Decisão de dar baixa */}
          <div className="flex items-start gap-3 border-b border-zinc-800/80 pb-3">
            <div className="p-2 rounded-xl bg-indigo-950/80 border border-indigo-700/60 text-indigo-400 shrink-0">
              <ClipboardCheck className="h-4 w-4" />
            </div>
            <div className="space-y-0.5 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold text-white">2. Decisão de dar baixa</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-950/80 text-indigo-300 border border-indigo-700/60">
                  Obrigatório
                </span>
              </div>
              <p className="text-[11px] text-zinc-300 leading-relaxed font-medium">
                Registre o motivo, a data, o responsável e, se possível, o laudo técnico que justifica a retirada.
              </p>
            </div>
          </div>

          {/* 3. Baixa concluída */}
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-300 shrink-0">
              <Archive className="h-4 w-4" />
            </div>
            <div className="space-y-0.5 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold text-white">3. Baixa concluída</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-950/80 text-rose-400 border border-rose-800/60">
                  Baixado
                </span>
              </div>
              <p className="text-[11px] text-zinc-400 leading-relaxed">
                O equipamento deixa de fazer parte dos equipamentos ativos, mas seu histórico permanece disponível.
              </p>
            </div>
          </div>
        </div>

        {/* Formulário: Campos Obrigatórios da Decisão de Baixa */}
        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label htmlFor="baixa-categoria" className="font-semibold text-gray-700 block mb-1">
                Motivo / Categoria da Baixa *
              </label>
              <select
                id="baixa-categoria"
                value={motivoCategoria}
                onChange={(e) => setMotivoCategoria(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs font-medium focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                required
              >
                <option value="Quebra / Defeito Irreparável">Quebra / Defeito Irreparável</option>
                <option value="Inviabilidade Econômica de Reparo">Inviabilidade Econômica de Reparo</option>
                <option value="Obsolescência Tecnológica">Obsolescência Tecnológica</option>
                <option value="Descarte por Fim de Vida Útil">Descarte por Fim de Vida Útil</option>
                <option value="Furto / Extravio">Furto / Extravio</option>
                <option value="Doação ou Venda de Ativo">Doação ou Venda de Ativo</option>
                <option value="Outro Motivo Formal">Outro Motivo Formal</option>
              </select>
            </div>

            <div>
              <label htmlFor="baixa-data" className="font-semibold text-gray-700 block mb-1">
                Data da Baixa *
              </label>
              <input
                id="baixa-data"
                type="date"
                value={dataBaixa}
                onChange={(e) => setDataBaixa(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs font-medium focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                required
              />
            </div>
          </div>

          <div>
            <label htmlFor="baixa-responsavel" className="font-semibold text-gray-700 block mb-1">
              Responsável pela Decisão da Baixa *
            </label>
            <input
              id="baixa-responsavel"
              type="text"
              placeholder="Ex.: Carlos Mendes (Técnico TI) / Dra. Ana Silva (Gestão Patrimonial)"
              value={responsavel}
              onChange={(e) => setResponsavel(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              required
            />
          </div>

          <div>
            <label htmlFor="baixa-motivo" className="font-semibold text-gray-700 block mb-1">
              Motivo e Justificativa Detalhada *
            </label>
            <textarea
              id="baixa-motivo"
              rows={2}
              placeholder="Descreva detalhadamente o ocorrido que motivou a retirada definitiva..."
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              required
            />
          </div>

          <div>
            <label htmlFor="baixa-laudo" className="font-semibold text-gray-700 block mb-1">
              Laudo Técnico / Parecer que Justifica a Retirada *
            </label>
            <textarea
              id="baixa-laudo"
              rows={2}
              placeholder="Ex.: Laudo técnico interno nº 2026/04: Placa-mãe queimada após sobretensão, valor do reparo orçado em R$ 3.800 excede o valor residual do bem, inviabilizando conserto."
              value={laudoTecnico}
              onChange={(e) => setLaudoTecnico(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 font-mono text-[11px]"
              required
            />
          </div>

          <div className="p-3 rounded-xl bg-amber-50/80 border border-amber-200 text-amber-900 flex items-start gap-2.5">
            <input
              type="checkbox"
              id="confirmacaoAvaliacao"
              checked={confirmacaoAvaliacao}
              onChange={(e) => setConfirmacaoAvaliacao(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-amber-300 text-amber-600 focus:ring-amber-500 cursor-pointer"
              required
            />
            <label htmlFor="confirmacaoAvaliacao" className="text-[11px] leading-relaxed cursor-pointer font-medium">
              Confirmo que o equipamento passou por avaliação técnica e que a retirada definitiva do ativo foi devidamente justificada e autorizada.
            </label>
          </div>

          <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-3 border-t">
            <button
              type="button"
              onClick={onFechar}
              className="px-4 py-2 rounded-xl border border-gray-200 text-gray-700 hover:bg-gray-50 font-medium"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={baixando || !confirmacaoAvaliacao}
              className="px-5 py-2 rounded-xl bg-rose-600 text-white font-semibold hover:bg-rose-700 disabled:opacity-50 transition shadow-xs"
            >
              {baixando ? 'Concluindo Baixa...' : 'Confirmar e Concluir Baixa'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Modal: Descarte Técnico & Ambiental de Equipamento Baixado
// ─────────────────────────────────────────────────────────────────────────────
function ModalDescarte({
  equipamento,
  onFechar,
  onConfirmar,
}: {
  equipamento: Equipamento;
  onFechar: () => void;
  onConfirmar: (payload: {
    destinatario: string;
    dataDescarte: string;
    responsavel: string;
    certificadoDestinacao?: string;
    checklistConformidade?: string[];
    observacoes?: string;
  }) => Promise<void>;
}) {
  const [abaAtiva, setAbaAtiva] = useState<'especificacoes' | 'registro'>('especificacoes');
  const [destinatario, setDestinatario] = useState('');
  const [dataDescarte, setDataDescarte] = useState(new Date().toISOString().split('T')[0]);
  const [responsavel, setResponsavel] = useState('');
  const [certificadoDestinacao, setCertificadoDestinacao] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [checklistMarcados, setChecklistMarcados] = useState<string[]>([]);
  const [descartando, setDescartando] = useState(false);

  const especificacoes = useMemo(() => {
    return obterEspecificacoesDescarte(equipamento.categoria);
  }, [equipamento.categoria]);

  // Inicializa checklist se ainda vazio
  useEffect(() => {
    if (especificacoes && checklistMarcados.length === 0) {
      const passos = Array.isArray(especificacoes.passoAPassoDescarte)
        ? especificacoes.passoAPassoDescarte.map((p: any) => (typeof p === 'string' ? p : p.titulo))
        : [];
      if (passos.length > 0) {
        setChecklistMarcados(passos);
      }
    }
  }, [especificacoes]);

  const toggleChecklistItem = (item: string) => {
    setChecklistMarcados((prev) =>
      prev.includes(item) ? prev.filter((i) => i !== item) : [...prev, item]
    );
  };

  const lidarComSubmissao = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!destinatario.trim()) {
      toast.error('Informe a empresa coletora ou destinatário ambiental.');
      setAbaAtiva('registro');
      return;
    }
    if (!responsavel.trim()) {
      toast.error('Informe o responsável interno pelo descarte.');
      setAbaAtiva('registro');
      return;
    }
    setDescartando(true);
    try {
      await onConfirmar({
        destinatario: destinatario.trim(),
        dataDescarte,
        responsavel: responsavel.trim(),
        certificadoDestinacao: certificadoDestinacao.trim() || undefined,
        checklistConformidade: checklistMarcados,
        observacoes: observacoes.trim() || undefined,
      });
    } finally {
      setDescartando(false);
    }
  };

  const normasLista = especificacoes?.normasAplicaveis || especificacoes?.normasRegulamentadoras || [];
  const cuidadosLista = especificacoes?.cuidadosCriticos || especificacoes?.cuidadosAmbientais || [];
  const passosLista = especificacoes?.passoAPassoDescarte || [];

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-t-3xl sm:rounded-2xl border border-emerald-200 shadow-2xl max-w-2xl w-full p-4 sm:p-6 space-y-4 my-0 sm:my-auto max-h-[92dvh] pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-6 flex flex-col">
        {/* Cabeçalho */}
        <div className="flex items-center justify-between border-b pb-3 shrink-0">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-emerald-100 text-emerald-800 border border-emerald-200">
              <Recycle className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-gray-900 flex items-center gap-2">
                Descarte Técnico & Ambiental
                <span className="text-xs font-mono font-bold bg-slate-100 border px-2 py-0.5 rounded text-slate-700">
                  {equipamento.patrimonio}
                </span>
              </h2>
              <p className="text-xs text-gray-500">
                {equipamento.descricao} • {equipamento.categoria}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onFechar}
            className="text-gray-400 hover:text-gray-600 p-1 rounded-lg"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Abas do Modal */}
        <div className="flex border-b border-gray-200 shrink-0 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setAbaAtiva('especificacoes')}
            className={`flex items-center gap-1.5 px-4 py-2.5 border-b-2 transition ${
              abaAtiva === 'especificacoes'
                ? 'border-emerald-600 text-emerald-700 bg-emerald-50/50'
                : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            <Leaf className="h-4 w-4" />
            Especificações de Descarte
          </button>
          <button
            type="button"
            onClick={() => setAbaAtiva('registro')}
            className={`flex items-center gap-1.5 px-4 py-2.5 border-b-2 transition ${
              abaAtiva === 'registro'
                ? 'border-emerald-600 text-emerald-700 bg-emerald-50/50'
                : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            <ClipboardCheck className="h-4 w-4" />
            Registrar Destinação Final
          </button>
        </div>

        {/* Conteúdo com Scroll */}
        <div className="flex-1 overflow-y-auto pr-1 space-y-4 text-xs">
          {abaAtiva === 'especificacoes' ? (
            <div className="space-y-4">
              {/* Classificação do Resíduo */}
              <div className="p-3 rounded-xl border border-emerald-200 bg-emerald-50/70 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-emerald-950 flex items-center gap-1.5">
                    <Leaf className="h-4 w-4 text-emerald-700" />
                    Classificação Oficial do Resíduo
                  </span>
                  <span className="text-[10.5px] font-mono bg-emerald-100 text-emerald-900 border border-emerald-300 px-2 py-0.5 rounded-full font-semibold">
                    {especificacoes?.classificacaoResiduo || 'Resíduo Eletroeletrônico / Patrimonial (PNRS)'}
                  </span>
                </div>
                {normasLista.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {normasLista.map((norma, idx) => (
                      <span
                        key={idx}
                        className="text-[10px] bg-white border border-emerald-200 text-emerald-800 px-2 py-0.5 rounded-md font-medium"
                      >
                        {norma}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Cuidados Críticos */}
              {cuidadosLista.length > 0 && (
                <div className="p-3.5 rounded-xl border border-amber-200 bg-amber-50/80 space-y-2">
                  <span className="font-bold text-amber-950 flex items-center gap-1.5">
                    <ShieldAlert className="h-4 w-4 text-amber-700" />
                    Cuidados Críticos de Segurança e Meio Ambiente
                  </span>
                  <ul className="list-disc pl-4 space-y-1 text-amber-900 text-[11.5px]">
                    {cuidadosLista.map((cuidado, idx) => (
                      <li key={idx} className="leading-relaxed">
                        {cuidado}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Procedimento Operacional Padrão (POP) */}
              {passosLista.length > 0 && (
                <div className="space-y-2.5">
                  <span className="font-bold text-gray-900 flex items-center gap-1.5">
                    <FileText className="h-4 w-4 text-emerald-700" />
                    Procedimento Operacional Padrão (Passo a Passo)
                  </span>
                  <div className="space-y-2">
                    {passosLista.map((etapa: any, idx) => {
                      const titulo = typeof etapa === 'string' ? `Etapa ${idx + 1}` : etapa.titulo;
                      const desc = typeof etapa === 'string' ? etapa : etapa.descricao;
                      return (
                        <div
                          key={idx}
                          className="p-3 rounded-xl border border-gray-100 bg-slate-50 hover:bg-slate-100/80 transition"
                        >
                          <div className="font-semibold text-gray-800 flex items-center gap-2">
                            <span className="flex items-center justify-center w-5 h-5 rounded-full bg-emerald-600 text-white font-mono text-[10px]">
                              {idx + 1}
                            </span>
                            {titulo}
                          </div>
                          <p className="text-gray-600 text-[11px] mt-1 pl-7 leading-relaxed">
                            {desc}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Destinação Recomendada */}
              <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-1">
                <span className="font-bold text-slate-800 block">
                  Destinação Final Recomendada:
                </span>
                <p className="text-slate-600 text-[11.5px] leading-relaxed">
                  {especificacoes?.destinacaoRecomendada || 'Centro de reciclagem homologado ou logística reversa certificada.'}
                </p>
              </div>
            </div>
          ) : (
            <form id="form-descarte-tecnico" onSubmit={lidarComSubmissao} className="space-y-4">
              <div className="p-3 rounded-xl border border-blue-200 bg-blue-50/70 text-blue-900 text-[11.5px] leading-relaxed">
                Preencha as informações do operador/empresa de coleta especializada para concluir
                a destinação ambiental do bem patrimonial. Este registro será gravado no histórico
                definitivo de auditoria.
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label htmlFor="descarte-destinatario" className="block text-gray-700 font-semibold mb-1">
                    Empresa Coletora / Destinatário Ambiental <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="descarte-destinatario"
                    type="text"
                    value={destinatario}
                    onChange={(e) => setDestinatario(e.target.value)}
                    placeholder="Ex: ReciclaTech Logística Reversa / Ponto de Coleta Municipal"
                    className="w-full px-3 py-2 rounded-xl border border-gray-300 focus:outline-none focus:ring-2 focus:ring-emerald-500 text-xs"
                    required
                  />
                </div>

                <div>
                  <label htmlFor="descarte-responsavel" className="block text-gray-700 font-semibold mb-1">
                    Responsável Interno <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="descarte-responsavel"
                    type="text"
                    value={responsavel}
                    onChange={(e) => setResponsavel(e.target.value)}
                    placeholder="Nome do colaborador que entregou o item"
                    className="w-full px-3 py-2 rounded-xl border border-gray-300 focus:outline-none focus:ring-2 focus:ring-emerald-500 text-xs"
                    required
                  />
                </div>

                <div>
                  <label htmlFor="descarte-data" className="block text-gray-700 font-semibold mb-1">
                    Data do Descarte <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="descarte-data"
                    type="date"
                    value={dataDescarte}
                    onChange={(e) => setDataDescarte(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-gray-300 focus:outline-none focus:ring-2 focus:ring-emerald-500 text-xs"
                    required
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="descarte-certificado" className="block text-gray-700 font-semibold mb-1">
                    Nº do Certificado de Destinação Final (CDF) ou MTR
                  </label>
                  <input
                    id="descarte-certificado"
                    type="text"
                    value={certificadoDestinacao}
                    onChange={(e) => setCertificadoDestinacao(e.target.value)}
                    placeholder="Ex: CDF-2026/8941 ou MTR-MG-10294"
                    className="w-full px-3 py-2 rounded-xl border border-gray-300 focus:outline-none focus:ring-2 focus:ring-emerald-500 text-xs font-mono"
                  />
                </div>

                {/* Checklist de Conformidade */}
                <div className="sm:col-span-2 space-y-2">
                  <label className="block text-gray-700 font-semibold">
                    Checklist de Conformidade Técnica & Ambiental
                  </label>
                  <div className="space-y-1.5 bg-slate-50 p-3 rounded-xl border border-gray-200">
                    {passosLista.map((p: any, idx) => {
                      const titulo = typeof p === 'string' ? `Etapa ${idx + 1}` : p.titulo;
                      const desc = typeof p === 'string' ? p : p.descricao;
                      return (
                        <label
                          key={idx}
                          className="flex items-start gap-2 text-[11px] text-gray-700 cursor-pointer select-none"
                        >
                          <input
                            type="checkbox"
                            checked={checklistMarcados.includes(titulo)}
                            onChange={() => toggleChecklistItem(titulo)}
                            className="mt-0.5 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                          />
                          <span>
                            <strong>{titulo}:</strong> {desc}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-gray-700 font-semibold mb-1">
                    Observações Adicionais
                  </label>
                  <textarea
                    rows={2}
                    value={observacoes}
                    onChange={(e) => setObservacoes(e.target.value)}
                    placeholder="Notas adicionais sobre a coleta, peso aproximado de lotes, integridade de componentes, etc."
                    className="w-full px-3 py-2 rounded-xl border border-gray-300 focus:outline-none focus:ring-2 focus:ring-emerald-500 text-xs"
                  />
                </div>
              </div>
            </form>
          )}
        </div>

        {/* Rodapé com Ações */}
        <div className="flex flex-col-reverse sm:flex-row justify-between items-center gap-2 pt-3 border-t shrink-0">
          <button
            type="button"
            onClick={onFechar}
            className="w-full sm:w-auto px-4 py-2 rounded-xl border border-gray-200 text-gray-700 hover:bg-gray-50 font-medium"
          >
            Cancelar
          </button>

          {abaAtiva === 'especificacoes' ? (
            <button
              type="button"
              onClick={() => setAbaAtiva('registro')}
              className="w-full sm:w-auto px-5 py-2 rounded-xl bg-emerald-600 text-white font-semibold hover:bg-emerald-700 transition shadow-xs flex items-center justify-center gap-2"
            >
              Registrar Destinação Final
              <ArrowRightLeft className="h-4 w-4" />
            </button>
          ) : (
            <div className="flex gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setAbaAtiva('especificacoes')}
                className="px-3 py-2 rounded-xl border border-gray-200 text-gray-700 hover:bg-gray-50 font-medium"
              >
                Voltar às Especificações
              </button>
              <button
                type="submit"
                form="form-descarte-tecnico"
                disabled={descartando}
                className="flex-1 sm:flex-initial px-5 py-2 rounded-xl bg-emerald-600 text-white font-semibold hover:bg-emerald-700 disabled:opacity-50 transition shadow-xs flex items-center justify-center gap-1.5"
              >
                <Recycle className="h-4 w-4" />
                {descartando ? 'Registrando Descarte...' : 'Confirmar Descarte Ambiental'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Modal: Ficha Detalhada & Linha do Tempo (Eventos)
// ─────────────────────────────────────────────────────────────────────────────
function ModalDetalhes({
  equipamento,
  eventos,
  carregandoEventos,
  categorias,
  matrizNome,
  urlBasePublica,
  onImprimir,
  onExportarQr,
  onConfigurar,
  onFechar,
}: {
  equipamento: Equipamento;
  eventos: EventoEquipamento[];
  carregandoEventos: boolean;
  categorias: CategoriaEquipamentoDef[];
  matrizNome?: string;
  urlBasePublica?: string;
  onImprimir?: () => void;
  onExportarQr?: (equipamento: Equipamento) => void;
  onConfigurar?: (equipamento: Equipamento) => void;
  onFechar: () => void;
}) {
  const catNome = categorias.find((c) => c.id === equipamento.categoria)?.nome || equipamento.categoria;
  const st = statusBadgeClasses[equipamento.status] || statusBadgeClasses.em_uso;
  const urlPublica = obterUrlConsultaPublica(equipamento.patrimonio, urlBasePublica);

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-t-3xl sm:rounded-2xl border border-gray-200 shadow-xl max-w-2xl w-full p-4 sm:p-6 space-y-5 my-0 sm:my-auto max-h-[92dvh] pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-6 overflow-y-auto">
        <div className="flex items-center justify-between border-b pb-3">
          <div className="flex items-center gap-2">
            <span className="font-mono font-bold text-sm bg-slate-100 border border-slate-200 px-2.5 py-0.5 rounded-lg">
              {equipamento.patrimonio}
            </span>
            <StatusBadgeComTooltip status={equipamento.status} />
          </div>
          <button type="button" onClick={onFechar} className="text-gray-400 hover:text-gray-600">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 text-xs">
          <div>
            <h1 className="text-base font-bold text-gray-900">{equipamento.descricao}</h1>
            <div className="text-gray-500 mt-1 flex flex-wrap gap-2 sm:gap-3">
              <span>Tipo: <strong className="text-gray-700 capitalize">{catNome}</strong></span>
              {equipamento.marca && <span>Marca: <strong className="text-gray-700">{equipamento.marca}</strong></span>}
              {equipamento.modelo && <span>Modelo: <strong className="text-gray-700">{equipamento.modelo}</strong></span>}
              {equipamento.numeroSerie && <span>Série: <strong className="text-gray-700 font-mono">{equipamento.numeroSerie}</strong></span>}
            </div>
          </div>

          {/* Ficha Técnica Oficial em PDF (Sem necessidade de links) */}
          <div className="p-3.5 rounded-xl border border-indigo-100 bg-indigo-50/70 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
            <div className="space-y-0.5">
              <span className="font-semibold text-indigo-950 flex items-center gap-1.5">
                <FileText className="h-4 w-4 text-indigo-600 shrink-0" />
                Ficha Técnica Oficial do Produto (PDF)
              </span>
              <span className="text-[11px] text-indigo-700 block">
                Prontuário patrimonial oficial com especificações técnicas e responsável pelo aparelho.
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
              <button
                type="button"
                onClick={async () => {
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
                          : `Matriz (${matrizNome || 'Sede'})`,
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
                      dadosBaixa: equipamento.dadosBaixa,
                      dadosDescarte: equipamento.dadosDescarte,
                      empresaNome: matrizNome,
                    });
                    toast.success('Ficha Técnica baixada com sucesso!');
                  } catch (err: any) {
                    toast.error('Erro ao gerar PDF.');
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 text-white font-semibold text-xs hover:bg-slate-800 transition shadow-xs"
              >
                <Download className="h-3.5 w-3.5 text-emerald-400" />
                Baixar Ficha (PDF)
              </button>

              {onExportarQr && (
                <button
                  type="button"
                  onClick={() => onExportarQr(equipamento)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-indigo-200 bg-white text-indigo-700 font-semibold text-xs hover:bg-indigo-50 transition shadow-xs cursor-pointer"
                  title="Ver etiqueta térmica e exportar QR Code de Download do PDF"
                >
                  <QrCode className="h-3.5 w-3.5" />
                  Etiqueta & QR Code
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 p-3.5 rounded-xl border border-gray-100">
            <div>
              <span className="text-gray-400 block mb-0.5 font-medium">Localização</span>
              <span className="font-semibold text-gray-800">
                {equipamento.localTipo === 'unidade'
                  ? equipamento.unidadeNome || 'Unidade'
                  : `Matriz (${matrizNome || 'Sede'})`}
                {equipamento.setor && ` - ${equipamento.setor}`}
              </span>
            </div>
            <div>
              <span className="text-gray-400 block mb-0.5 font-medium">Responsável pelo Aparelho</span>
              <span className="font-semibold text-gray-800 flex items-center gap-1.5">
                <User className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
                <span className="truncate">{equipamento.responsavelNome || 'Não informado'}</span>
              </span>
            </div>
            <div>
              <span className="text-gray-400 block mb-0.5 font-medium">Garantia</span>
              <span className="font-semibold text-gray-800">
                {equipamento.garantiaAte
                  ? new Date(`${equipamento.garantiaAte}T12:00:00`).toLocaleDateString('pt-BR')
                  : 'Não informada'}
              </span>
            </div>
          </div>

          {/* Registro Oficial de Baixa Patrimonial se baixado */}
          {(equipamento.status === 'baixado' || equipamento.dadosBaixa) && (
            <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3.5 space-y-2 text-xs">
              <div className="font-bold text-rose-950 flex items-center gap-1.5 text-xs">
                <Archive className="h-4 w-4 text-rose-700" />
                Registro Oficial de Baixa Patrimonial
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                <div>
                  <span className="text-rose-700 block font-medium">Data da Baixa:</span>
                  <strong className="text-rose-950">
                    {equipamento.dadosBaixa?.dataBaixa
                      ? new Date(`${equipamento.dadosBaixa.dataBaixa}T12:00:00`).toLocaleDateString('pt-BR')
                      : 'Registrada'}
                  </strong>
                </div>
                <div>
                  <span className="text-rose-700 block font-medium">Responsável:</span>
                  <strong className="text-rose-950">{equipamento.dadosBaixa?.responsavel || 'Não informado'}</strong>
                </div>
                {equipamento.dadosBaixa?.motivoCategoria && (
                  <div className="sm:col-span-2">
                    <span className="text-rose-700 block font-medium">Motivo / Categoria:</span>
                    <span className="text-rose-950 font-semibold">
                      {equipamento.dadosBaixa.motivoCategoria} — {equipamento.dadosBaixa.motivo}
                    </span>
                  </div>
                )}
                {equipamento.dadosBaixa?.laudoTecnico && (
                  <div className="sm:col-span-2">
                    <span className="text-rose-700 block font-medium">Laudo Técnico / Parecer de Retirada:</span>
                    <p className="text-rose-900 bg-white/90 p-2 rounded-lg border border-rose-200 font-mono text-[10.5px] mt-0.5 leading-relaxed">
                      {equipamento.dadosBaixa.laudoTecnico}
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Registro Oficial de Descarte Ambiental se descartado */}
          {(equipamento.status === 'descartado' || equipamento.dadosDescarte) && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 space-y-2 text-xs">
              <div className="font-bold text-emerald-950 flex items-center gap-1.5 text-xs">
                <Recycle className="h-4 w-4 text-emerald-700" />
                Registro Oficial de Descarte Técnico & Ambiental (Logística Reversa)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                <div>
                  <span className="text-emerald-700 block font-medium">Data do Descarte:</span>
                  <strong className="text-emerald-950">
                    {equipamento.dadosDescarte?.dataDescarte
                      ? new Date(`${equipamento.dadosDescarte.dataDescarte}T12:00:00`).toLocaleDateString('pt-BR')
                      : 'Registrada'}
                  </strong>
                </div>
                <div>
                  <span className="text-emerald-700 block font-medium">Responsável Interno:</span>
                  <strong className="text-emerald-950">{equipamento.dadosDescarte?.responsavel || 'Não informado'}</strong>
                </div>
                <div>
                  <span className="text-emerald-700 block font-medium">Empresa Destinatária / Coletora:</span>
                  <strong className="text-emerald-950">{equipamento.dadosDescarte?.destinatario || 'Não informada'}</strong>
                </div>
                <div>
                  <span className="text-emerald-700 block font-medium">Certificado / MTR:</span>
                  <strong className="text-emerald-950 font-mono">{equipamento.dadosDescarte?.certificadoDestinacao || 'Pendente / Não anexado'}</strong>
                </div>
                {equipamento.dadosDescarte?.checklistConformidade && equipamento.dadosDescarte.checklistConformidade.length > 0 && (
                  <div className="sm:col-span-2">
                    <span className="text-emerald-700 block font-medium mb-1">Checklist de Conformidade Cumprido:</span>
                    <ul className="list-disc pl-4 space-y-0.5 text-emerald-900">
                      {equipamento.dadosDescarte.checklistConformidade.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {equipamento.dadosDescarte?.observacoes && (
                  <div className="sm:col-span-2">
                    <span className="text-emerald-700 block font-medium">Observações do Descarte:</span>
                    <p className="text-emerald-900 bg-white/90 p-2 rounded-lg border border-emerald-200 font-mono text-[10.5px] mt-0.5 leading-relaxed">
                      {equipamento.dadosDescarte.observacoes}
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Especificações Técnicas */}
          {equipamento.especificacoes && Object.keys(equipamento.especificacoes).length > 0 && (
            <div className="space-y-2">
              <div className="font-bold text-gray-700 uppercase tracking-wider text-[11px]">
                Especificações Técnicas
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {Object.entries(equipamento.especificacoes).map(([campo, val]) => (
                  <div key={campo} className="p-2.5 rounded-lg border border-gray-200 bg-white">
                    <span className="text-gray-400 block text-[10px] uppercase font-semibold">{campo}</span>
                    <span className="font-medium text-gray-800 break-words">{val}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Linha do Tempo / Histórico de Eventos */}
          <div className="border-t pt-4 space-y-3">
            <div className="font-bold text-gray-800 text-xs flex items-center gap-1.5">
              <Clock className="h-4 w-4 text-slate-700" />
              Histórico & Linha do Tempo do Patrimônio
            </div>

            {carregandoEventos ? (
              <div className="text-center text-gray-400 py-4">Carregando histórico...</div>
            ) : eventos.length === 0 ? (
              <div className="text-center text-gray-400 py-4">Nenhum evento registrado até o momento.</div>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {eventos.map((ev) => (
                  <div
                    key={ev.id}
                    className="p-3 rounded-xl border border-gray-100 bg-slate-50/70 text-xs flex flex-col sm:flex-row sm:items-start sm:justify-between gap-1.5 sm:gap-3"
                  >
                    <div>
                      <div className="font-semibold text-gray-800">{ev.descricao}</div>
                      {ev.custo && (
                        <div className="text-emerald-700 font-medium text-[11px] mt-0.5">
                          Custo: {ev.custo.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                        </div>
                      )}
                      <div className="text-[10px] text-gray-400 mt-1">
                        Registrado por: {ev.usuario || 'Sistema'}
                      </div>
                    </div>
                    <div className="text-[10px] text-gray-400 whitespace-nowrap">
                      {new Date(ev.criadoEm).toLocaleString('pt-BR')}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-2.5 pt-3 border-t">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                try {
                  toast.info('Gerando Ficha Técnica oficial em PDF...');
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
                        : `Matriz (${matrizNome || 'Sede'})`,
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
                    dadosBaixa: equipamento.dadosBaixa,
                    dadosDescarte: equipamento.dadosDescarte,
                    empresaNome: matrizNome,
                  }, { urlBasePublica });
                  toast.success('Ficha Técnica em PDF baixada com sucesso!');
                } catch (err: any) {
                  toast.error('Erro ao gerar Ficha Técnica em PDF.');
                }
              }}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs transition shadow-xs"
              title="Baixar Ficha Técnica do Produto em formato PDF"
            >
              <Download className="h-3.5 w-3.5 text-emerald-400" />
              Ficha Técnica (PDF)
            </button>
            {(onExportarQr || onImprimir) && (
              <button
                type="button"
                onClick={() => {
                  if (onExportarQr) onExportarQr(equipamento);
                  else if (onImprimir) onImprimir();
                }}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-gray-300 bg-white hover:bg-slate-50 text-gray-700 font-semibold text-xs transition shadow-xs cursor-pointer"
                title="Imprimir etiqueta térmica e exportar QR Code de download do PDF"
              >
                <QrCode className="h-3.5 w-3.5 text-indigo-600" />
                Etiqueta & QR Code
              </button>
            )}
            {onConfigurar && (
              <button
                type="button"
                onClick={() => onConfigurar(equipamento)}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-semibold text-xs transition shadow-xs"
              >
                <Settings className="h-3.5 w-3.5 text-indigo-600" />
                Configurar Equipamento
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onFechar}
            className="px-5 py-2 rounded-xl bg-slate-900 text-white font-semibold hover:bg-slate-800 text-xs transition shadow-xs text-center"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}
