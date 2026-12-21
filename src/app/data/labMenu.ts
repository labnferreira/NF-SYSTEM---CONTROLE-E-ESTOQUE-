import { UserRole } from '../utils/session';

export type LabMenuItem = {
  key: string;
  label: string;
  path: string;
  iconPath: string;
  allow: UserRole[];
};

export const LAB_MENU: LabMenuItem[] = [
  {
    key: 'inicio',
    label: 'Início',
    path: '/app',
    iconPath: 'M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6',
    allow: ['gestor', 'tecnico', 'recepcao'],
  },
  {
    key: 'pacientes',
    label: 'Pacientes',
    path: '/app/pacientes',
    iconPath: 'M5.121 17.804A13.937 13.937 0 0112 16c2.5 0 4.847.655 6.879 1.804M15 10a3 3 0 11-6 0 3 3 0 016 0z',
    allow: ['gestor', 'recepcao'],
  },
  {
    key: 'agenda',
    label: 'Agenda',
    path: '/app/agenda',
    iconPath: 'M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z',
    allow: ['gestor', 'recepcao'],
  },
  {
    key: 'exames',
    label: 'Exames',
    path: '/app/exames',
    iconPath: 'M19.428 15.428a2 2 0 00-1.428-.595h-1.5a2 2 0 01-2-2v-1.5a2 2 0 00-.595-1.428l-2.667-2.667a2 2 0 00-1.428-.595H8.5a2 2 0 00-2 2V18.5a2 2 0 002 2H18.5a2 2 0 002-2v-1.238a2 2 0 00-.595-1.428l-.477-.406z',
    allow: ['gestor', 'tecnico'],
  },
  {
    key: 'laudos',
    label: 'Laudos',
    path: '/app/laudos',
    iconPath: 'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z',
    allow: ['gestor', 'tecnico'],
  },
  {
    key: 'equipamentos',
    label: 'Equipamentos',
    path: '/app/equipamentos',
    iconPath: 'M9.75 17L9 20l-1 1h8l-1-1-.75-3m-3.5 0h3.5M12 3v6m0 0l3-3m-3 3L9 6m12 9a2 2 0 01-2 2H5a2 2 0 01-2-2V11a2 2 0 012-2h14a2 2 0 012 2v4z',
    allow: ['gestor', 'tecnico'],
  },
  {
    key: 'relatorios',
    label: 'Relatórios',
    path: '/app/relatorios',
    iconPath: 'M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z',
    allow: ['gestor'],
  },
  {
    key: 'amostras',
    label: 'Amostras',
    path: '/app/amostras',
    iconPath: 'M12 2l2.2 6.6h6.8l-5.5 4 2.1 6.4-5.6-4.1-5.6 4.1 2.1-6.4-5.5-4h6.8L12 2z',
    allow: ['gestor'],
  },
  {
    key: 'coleta',
    label: 'Triagem das coletas',
    path: '/app/coleta',
    iconPath: 'M19.428 15.428a2 2 0 00-1.428-.595h-1.5a2 2 0 01-2-2v-1.5a2 2 0 00-.595-1.428l-2.667-2.667a2 2 0 00-1.428-.595H8.5a2 2 0 00-2 2V18.5a2 2 0 002 2H18.5a2 2 0 002-2v-1.238a2 2 0 00-.595-1.428l-.477-.406z',
    allow: ['gestor', 'tecnico', 'recepcao', 'unidade', 'auditoria'],
  },
  {
    key: 'financeiro',
    label: 'Financeiro',
    path: '/app/financeiro',
    iconPath: 'M5 3a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2V9.414a2 2 0 00-.586-1.414l-4.414-4.414A2 2 0 0014.586 3H5zm7 3a1 1 0 011 1v1h1a1 1 0 110 2h-1v1a1 1 0 11-2 0v-1h-1a1 1 0 110-2h1V7a1 1 0 011-1z',
    allow: ['gestor'],
  },
  {
    key: 'cotacao',
    label: 'Cotação',
    path: '/cotacao',
    iconPath: 'M9 14l2 2 4-4m5 1a9 9 0 11-18 0 9 9 0 0118 0z',
    allow: ['gestor'],
  },
  {
    key: 'estoque',
    label: 'Estoque',
    path: '/app/estoque',
    iconPath: 'M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4',
    allow: ['gestor', 'tecnico', 'recepcao', 'auditoria'],
  },
  {
    key: 'solicitacoes',
    label: 'Solicitações',
    path: '/app/solicitacoes',
    iconPath: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2',
    allow: ['gestor'],
  },
  {
    key: 'configuracoes',
    label: 'Configurações',
    path: '/app/configuracoes',
    iconPath: 'M10.325 4.317a1 1 0 011.35-.936l.108.043 1.2.6a1 1 0 00.894 0l1.2-.6a1 1 0 011.406.999l-.11 1.34a1 1 0 00.293.785l.948.949a1 1 0 01-.112 1.53l-.095.07-1.09.727a1 1 0 00-.444.739l-.12 1.325a1 1 0 01-1.284.875l-.116-.04-1.253-.5a1 1 0 00-.74 0l-1.253.5a1 1 0 01-1.384-.835l-.016-.116-.12-1.325a1 1 0 00-.444-.739l-1.09-.727a1 1 0 01-.207-1.6l.095-.07.948-.949a1 1 0 00.293-.785l-.11-1.34zM12 9.75a2.25 2.25 0 100 4.5 2.25 2.25 0 000-4.5z',
    allow: ['gestor'],
  },
];
