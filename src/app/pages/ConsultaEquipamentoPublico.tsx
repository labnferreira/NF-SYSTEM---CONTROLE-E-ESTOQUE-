import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router';
import {
  ShieldCheck,
  Cpu,
  MapPin,
  Calendar,
  Layers,
  ArrowLeft,
  AlertCircle,
  Loader2,
  CheckCircle2,
  Clock,
  Wrench,
  Ban,
  Archive,
  Trash2,
} from 'lucide-react';
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
  TooltipProvider,
} from '../components/ui/tooltip';
import { consultarEquipamentoPublico } from '../utils/equipamentosApi';
import type { EquipamentoPublico, StatusEquipamento } from '../types/equipamentos';

const statusBadgeConfig: Record<
  StatusEquipamento,
  { label: string; descricao: string; bg: string; text: string; icon: any }
> = {
  em_uso: {
    label: 'Em uso',
    descricao: 'Equipamento funcionando e sendo utilizado normalmente.',
    bg: 'bg-emerald-500/20 border-emerald-500/40',
    text: 'text-emerald-300',
    icon: CheckCircle2,
  },
  estoque: {
    label: 'Disponível',
    descricao: 'Equipamento funcionando, mas sem usuário ou setor atribuído.',
    bg: 'bg-blue-500/20 border-blue-500/40',
    text: 'text-blue-300',
    icon: Layers,
  },
  manutencao: {
    label: 'Em manutenção',
    descricao: 'Equipamento quebrado, aguardando reparo ou em conserto.',
    bg: 'bg-amber-500/20 border-amber-500/40',
    text: 'text-amber-300',
    icon: Wrench,
  },
  inoperante: {
    label: 'Inoperante',
    descricao: 'Equipamento que não pode ser utilizado, mas ainda não teve sua baixa definitiva.',
    bg: 'bg-orange-500/20 border-orange-500/40',
    text: 'text-orange-300',
    icon: AlertCircle,
  },
  baixado: {
    label: 'Baixado',
    descricao: 'Equipamento retirado oficialmente do controle de bens ativos.',
    bg: 'bg-zinc-700/40 border-zinc-600',
    text: 'text-zinc-300',
    icon: Archive,
  },
  descartado: {
    label: 'Descartado',
    descricao: 'Equipamento que já foi destinado ao descarte.',
    bg: 'bg-rose-500/20 border-rose-500/40',
    text: 'text-rose-300',
    icon: Trash2,
  },
  emprestado: {
    label: 'Emprestado',
    descricao: 'Equipamento cedido temporariamente a terceiro, parceiro ou evento externo.',
    bg: 'bg-purple-500/20 border-purple-500/40',
    text: 'text-purple-300',
    icon: Clock,
  },
  extraviado: {
    label: 'Extraviado',
    descricao: 'Equipamento com paradeiro não localizado após auditoria ou inventário físico.',
    bg: 'bg-red-500/20 border-red-500/40',
    text: 'text-red-300',
    icon: Ban,
  },
};

export default function ConsultaEquipamentoPublico() {
  const { patrimonio } = useParams<{ patrimonio: string }>();
  const [carregando, setCarregando] = useState(true);
  const [equipamento, setEquipamento] = useState<EquipamentoPublico | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let ativo = true;

    async function buscar() {
      if (!patrimonio) {
        setErro('Código de patrimônio não informado na URL.');
        setCarregando(false);
        return;
      }

      setCarregando(true);
      setErro(null);
      try {
        const item = await consultarEquipamentoPublico(patrimonio);
        if (!ativo) return;
        if (!item) {
          setErro(`Nenhum equipamento localizado para o patrimônio "${patrimonio}".`);
        } else {
          setEquipamento(item);
        }
      } catch (err: any) {
        if (!ativo) return;
        setErro(err?.message || 'Erro ao consultar a ficha do patrimônio.');
      } finally {
        if (ativo) setCarregando(false);
      }
    }

    buscar();
    return () => {
      ativo = false;
    };
  }, [patrimonio]);

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-slate-100 text-slate-800 p-4 sm:p-6 flex flex-col justify-between">
      <div className="max-w-xl mx-auto w-full pt-4">
        {/* Topo / Marca */}
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            {equipamento?.logoUrl ? (
              <div className="h-11 w-16 rounded-xl bg-white border border-slate-200/90 p-1 flex items-center justify-center shadow-xs overflow-hidden shrink-0">
                <img
                  src={equipamento.logoUrl}
                  alt={equipamento?.empresaNome || 'Logo'}
                  className="max-h-full max-w-full object-contain filter grayscale"
                />
              </div>
            ) : (
              <div className="h-10 w-10 rounded-xl bg-indigo-600 flex items-center justify-center text-white font-bold shadow-md shadow-indigo-200 shrink-0">
                <ShieldCheck className="h-6 w-6" />
              </div>
            )}
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-indigo-600">
                Controle de Patrimônio
              </div>
              <div className="text-base font-bold text-slate-900 leading-tight">
                {equipamento?.empresaNome || 'Laboratório & Matriz'}
              </div>
            </div>
          </div>

          <Link
            to="/app/equipamentos"
            className="text-xs font-medium text-slate-500 hover:text-indigo-600 flex items-center gap-1 transition"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Acessar Sistema
          </Link>
        </div>

        {/* Conteúdo Principal */}
        {carregando ? (
          <div className="bg-white rounded-2xl border border-slate-200/80 p-8 shadow-sm text-center">
            <Loader2 className="h-8 w-8 text-indigo-600 animate-spin mx-auto mb-3" />
            <p className="text-sm text-slate-600 font-medium">Buscando dados do patrimônio...</p>
          </div>
        ) : erro ? (
          <div className="bg-white rounded-2xl border border-rose-200 p-8 shadow-sm text-center">
            <div className="h-12 w-12 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-3">
              <AlertCircle className="h-6 w-6" />
            </div>
            <h2 className="text-base font-bold text-slate-900 mb-1">Equipamento Não Encontrado</h2>
            <p className="text-sm text-slate-500 mb-6">{erro}</p>
            <Link
              to="/app/equipamentos"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition"
            >
              Ir para o Inventário Completo
            </Link>
          </div>
        ) : equipamento ? (
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
            {/* Header da Ficha */}
            <div className="bg-slate-900 text-white p-6">
              <div className="flex items-center justify-between gap-3 mb-2">
                <span className="text-xs font-semibold tracking-wider uppercase text-slate-400">
                  Código de Patrimônio
                </span>
                {(() => {
                  const cfg = statusBadgeConfig[equipamento.status] || statusBadgeConfig.em_uso;
                  const Icon = cfg.icon;
                  return (
                    <TooltipProvider delayDuration={100}>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span
                            tabIndex={0}
                            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border cursor-help transition-all hover:brightness-110 select-none ${cfg.bg} ${cfg.text}`}
                          >
                            <Icon className="h-3.5 w-3.5" />
                            {cfg.label}
                          </span>
                        </TooltipTrigger>
                        <TooltipContent
                          side="bottom"
                          sideOffset={6}
                          className="bg-slate-950 text-white border border-slate-700 shadow-2xl rounded-xl p-3 max-w-[260px] text-left pointer-events-none z-50"
                        >
                          <div className="flex items-center gap-1.5 font-bold text-xs text-white mb-1">
                            <Icon className="h-3.5 w-3.5 text-indigo-400" />
                            <span>Status: {cfg.label}</span>
                          </div>
                          <p className="text-[11px] text-slate-300 leading-snug">
                            {cfg.descricao}
                          </p>
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  );
                })()}
              </div>

              <div className="text-3xl font-mono font-black tracking-wide text-white mb-2">
                {equipamento.patrimonio}
              </div>

              <h1 className="text-lg font-bold text-slate-100 leading-snug">
                {equipamento.descricao}
              </h1>

              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-300">
                <span className="bg-slate-800 px-2.5 py-1 rounded-md border border-slate-700">
                  Tipo: <strong className="text-white capitalize">{equipamento.categoria}</strong>
                </span>
                {equipamento.marca && (
                  <span className="bg-slate-800 px-2.5 py-1 rounded-md border border-slate-700">
                    Marca: <strong className="text-white">{equipamento.marca}</strong>
                  </span>
                )}
                {equipamento.modelo && (
                  <span className="bg-slate-800 px-2.5 py-1 rounded-md border border-slate-700">
                    Modelo: <strong className="text-white">{equipamento.modelo}</strong>
                  </span>
                )}
              </div>
            </div>

            {/* Corpo dos Detalhes */}
            <div className="p-6 space-y-5">
              {/* Localização Atual */}
              <div className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200/70">
                <MapPin className="h-5 w-5 text-indigo-600 shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Localização Alocada
                  </div>
                  <div className="text-sm font-bold text-slate-800 mt-0.5">
                    {equipamento.local}
                  </div>
                </div>
              </div>

              {/* Número de Série */}
              {equipamento.numeroSerie && (
                <div className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200/70">
                  <Cpu className="h-5 w-5 text-indigo-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                      Número de Série / Chave
                    </div>
                    <div className="text-sm font-mono font-bold text-slate-800 mt-0.5">
                      {equipamento.numeroSerie}
                    </div>
                  </div>
                </div>
              )}

              {/* Garantia */}
              {equipamento.garantiaAte && (
                <div className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200/70">
                  <Calendar className="h-5 w-5 text-indigo-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                      Garantia
                    </div>
                    <div className="text-sm font-bold text-slate-800 mt-0.5">
                      Até {new Date(`${equipamento.garantiaAte}T12:00:00`).toLocaleDateString('pt-BR')}
                    </div>
                  </div>
                </div>
              )}

              {/* Especificações Técnicas Específicas do Tipo */}
              {equipamento.especificacoes && Object.keys(equipamento.especificacoes).length > 0 && (
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2.5">
                    Especificações Técnicas
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {Object.entries(equipamento.especificacoes).map(([campo, valor]) => (
                      <div
                        key={campo}
                        className="p-3 rounded-lg border border-slate-100 bg-slate-50/70 text-xs"
                      >
                        <span className="text-slate-500 block mb-0.5 font-medium">{campo}</span>
                        <span className="font-semibold text-slate-800">{valor}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Rodapé da Ficha com Selo de Autenticidade */}
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200/80 flex items-center justify-between text-xs text-slate-500">
              <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium">
                <CheckCircle2 className="h-4 w-4" />
                Patrimônio Ativo & Rastreável
              </span>
              <span>Consulta via QR Code</span>
            </div>
          </div>
        ) : null}
      </div>

      {/* Footer */}
      <div className="text-center text-xs text-slate-400 py-4">
        Sistema de Controle e Rastreabilidade de Equipamentos &bull; Matriz e Unidades
      </div>
    </div>
  );
}
