import {
  BarChart3,
  Building2,
  CalendarDays,
  ClipboardCheck,
  ClipboardList,
  FileCheck2,
  FlaskConical,
  Home,
  Microscope,
  Package,
  Settings,
  Tag,
  TestTube2,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

export interface LabMenuVisual {
  icon: LucideIcon;
  /** Caixinha arredondada com fundo suave (menu lateral e atalhos secundários) */
  softBgClass: string;
  /** Fundo em gradiente para os cards principais ("Mais acessadas por você") */
  gradientClass: string;
  /** Subtítulo curto exibido nos cards da tela inicial */
  subtitle: string;
}

export const LAB_MENU_VISUALS: Record<string, LabMenuVisual> = {
  inicio: {
    icon: Home,
    softBgClass: 'bg-blue-50 text-blue-600',
    gradientClass: 'bg-gradient-to-br from-blue-500 to-indigo-600',
    subtitle: 'Resumo geral e acesso rápido',
  },
  pacientes: {
    icon: Users,
    softBgClass: 'bg-emerald-50 text-emerald-600',
    gradientClass: 'bg-gradient-to-br from-emerald-500 to-teal-600',
    subtitle: 'Cadastros e histórico de atendimento',
  },
  agenda: {
    icon: CalendarDays,
    softBgClass: 'bg-indigo-50 text-indigo-600',
    gradientClass: 'bg-gradient-to-br from-indigo-500 to-blue-600',
    subtitle: 'Horários, encaixes e coletas do dia',
  },
  exames: {
    icon: FlaskConical,
    softBgClass: 'bg-orange-50 text-orange-600',
    gradientClass: 'bg-gradient-to-br from-orange-500 to-amber-600',
    subtitle: 'Fluxo técnico e execução de exames',
  },
  laudos: {
    icon: FileCheck2,
    softBgClass: 'bg-sky-50 text-sky-600',
    gradientClass: 'bg-gradient-to-br from-sky-500 to-blue-600',
    subtitle: 'Revisões e entrega de resultados',
  },
  equipamentos: {
    icon: Microscope,
    softBgClass: 'bg-slate-100 text-slate-600',
    gradientClass: 'bg-gradient-to-br from-slate-500 to-slate-700',
    subtitle: 'Controle técnico e manutenção',
  },
  relatorios: {
    icon: BarChart3,
    softBgClass: 'bg-teal-50 text-teal-600',
    gradientClass: 'bg-gradient-to-br from-teal-500 to-emerald-600',
    subtitle: 'Indicadores e desempenho operacional',
  },
  amostras: {
    icon: TestTube2,
    softBgClass: 'bg-pink-50 text-pink-600',
    gradientClass: 'bg-gradient-to-br from-pink-500 to-rose-600',
    subtitle: 'Rastreabilidade e fluxo interno',
  },
  coleta: {
    icon: ClipboardCheck,
    softBgClass: 'bg-green-50 text-green-600',
    gradientClass: 'bg-gradient-to-br from-green-500 to-emerald-600',
    subtitle: 'Triagem, bipagem e conferência',
  },
  financeiro: {
    icon: Wallet,
    softBgClass: 'bg-emerald-50 text-emerald-700',
    gradientClass: 'bg-gradient-to-br from-emerald-500 to-green-600',
    subtitle: 'Lançamentos e visão administrativa',
  },
  cotacao: {
    icon: Tag,
    softBgClass: 'bg-amber-50 text-amber-600',
    gradientClass: 'bg-gradient-to-br from-amber-500 to-orange-600',
    subtitle: 'Central de cotações integrada',
  },
  estoque: {
    icon: Package,
    softBgClass: 'bg-zinc-100 text-zinc-700',
    gradientClass: 'bg-gradient-to-br from-slate-700 to-slate-900',
    subtitle: 'Disponibilidade e movimentações',
  },
  'estoque-unidade': {
    icon: Package,
    softBgClass: 'bg-zinc-100 text-zinc-700',
    gradientClass: 'bg-gradient-to-br from-slate-700 to-slate-900',
    subtitle: 'Estoque local e reposição da unidade',
  },
  solicitacoes: {
    icon: ClipboardList,
    softBgClass: 'bg-violet-50 text-violet-600',
    gradientClass: 'bg-gradient-to-br from-violet-500 to-purple-600',
    subtitle: 'Demandas internas e reposição',
  },
  compras: {
    icon: ClipboardList,
    softBgClass: 'bg-violet-50 text-violet-600',
    gradientClass: 'bg-gradient-to-br from-violet-500 to-purple-600',
    subtitle: 'Solicitações para reposição operacional',
  },
  configuracoes: {
    icon: Settings,
    softBgClass: 'bg-slate-100 text-slate-500',
    gradientClass: 'bg-gradient-to-br from-slate-600 to-slate-800',
    subtitle: 'Ajustes, equipe e unidades',
  },
  equipe: {
    icon: Users,
    softBgClass: 'bg-violet-50 text-violet-600',
    gradientClass: 'bg-gradient-to-br from-violet-500 to-purple-600',
    subtitle: 'Acessos e permissões da equipe',
  },
  unidades: {
    icon: Building2,
    softBgClass: 'bg-blue-50 text-blue-600',
    gradientClass: 'bg-gradient-to-br from-blue-600 to-indigo-700',
    subtitle: 'Gestão da rede e unidades',
  },
};

const DEFAULT_VISUAL: LabMenuVisual = {
  icon: Home,
  softBgClass: 'bg-blue-50 text-blue-600',
  gradientClass: 'bg-gradient-to-br from-blue-500 to-indigo-600',
  subtitle: 'Acesso rápido ao módulo',
};

export function getLabMenuVisual(key: string): LabMenuVisual {
  return LAB_MENU_VISUALS[key] || DEFAULT_VISUAL;
}
