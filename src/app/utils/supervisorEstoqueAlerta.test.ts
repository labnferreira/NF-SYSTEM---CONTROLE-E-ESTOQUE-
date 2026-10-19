import { describe, expect, it, beforeEach } from 'vitest';
import {
  isSupervisorDeVendas,
  obterGruposAbaixoDoMinimo,
  foiNotificacaoSupervisorVista,
  marcarNotificacaoSupervisorComoVista,
  limparNotificacaoSupervisorVista,
} from './supervisorEstoqueAlerta';
import { EstoqueConfiguracao } from './estoqueConfiguracoesApi';

describe('supervisorEstoqueAlerta', () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  describe('isSupervisorDeVendas', () => {
    it('identifica variações de Supervisor de Vendas corretamente', () => {
      expect(isSupervisorDeVendas('Supervisor de Vendas')).toBe(true);
      expect(isSupervisorDeVendas('supervisor de vendas')).toBe(true);
      expect(isSupervisorDeVendas('SUPERVISOR DE VENDAS')).toBe(true);
      expect(isSupervisorDeVendas('Supervisor de Vendas - Matriz')).toBe(true);
      expect(isSupervisorDeVendas('Supervisor Vendas')).toBe(true);
      expect(isSupervisorDeVendas('Supervisora de Vendas')).toBe(true);
    });

    it('rejeita outros cargos e valores nulos ou vazios', () => {
      expect(isSupervisorDeVendas('Gerente Geral')).toBe(false);
      expect(isSupervisorDeVendas('Supervisor de Qualidade')).toBe(false);
      expect(isSupervisorDeVendas('Técnico de Laboratório')).toBe(false);
      expect(isSupervisorDeVendas('')).toBe(false);
      expect(isSupervisorDeVendas(null)).toBe(false);
      expect(isSupervisorDeVendas(undefined)).toBe(false);
    });
  });

  describe('foiNotificacaoSupervisorVista / marcarNotificacaoSupervisorComoVista / limparNotificacaoSupervisorVista', () => {
    it('gerencia a flag de notificação visualizada na sessão', () => {
      expect(foiNotificacaoSupervisorVista()).toBe(false);
      marcarNotificacaoSupervisorComoVista();
      expect(foiNotificacaoSupervisorVista()).toBe(true);
      limparNotificacaoSupervisorVista();
      expect(foiNotificacaoSupervisorVista()).toBe(false);
    });
  });

  describe('obterGruposAbaixoDoMinimo', () => {
    it('filtra apenas grupos zerados e abaixo do mínimo, agrupando por classificação', () => {
      const mockConfig: EstoqueConfiguracao = {
        matrizSlug: 'matriz-teste',
        itens: [
          {
            id: 'item-1',
            codigo: 'TUB01',
            produto: 'Tubo EDTA',
            grupoId: 'grp-tubos',
            categoria: 'Consumíveis',
            classificacao: 'Tubos de Coleta',
            unidade: 'UN',
          } as any,
          {
            id: 'item-2',
            codigo: 'AGU01',
            produto: 'Agulha 25x7',
            grupoId: 'grp-agulhas',
            categoria: 'Consumíveis',
            classificacao: 'Agulhas e Seringas',
            unidade: 'UN',
          } as any,
          {
            id: 'item-3',
            codigo: 'REA01',
            produto: 'Reagente Glicose',
            grupoId: 'grp-reagentes',
            categoria: 'Bioquímica',
            classificacao: 'Reagentes Líquidos',
            unidade: 'UN',
          } as any,
          {
            id: 'item-4',
            codigo: 'LUV01',
            produto: 'Luva de Procedimento',
            grupoId: 'grp-luvas',
            categoria: 'EPIs',
            classificacao: 'Equipamentos de Proteção',
            unidade: 'UN',
          } as any,
        ],
        grupos: [
          {
            id: 'grp-tubos',
            nome: 'Tubos de Coleta a Vácuo',
            estoqueMinimo: 50,
            unidade: 'CX',
            classificacao: 'Tubos de Coleta',
          },
          {
            id: 'grp-agulhas',
            nome: 'Agulhas Múltiplas',
            estoqueMinimo: 20,
            unidade: 'CX',
            classificacao: 'Agulhas e Seringas',
          },
          {
            id: 'grp-reagentes',
            nome: 'Kits Bioquímica Glicose',
            estoqueMinimo: 10,
            unidade: 'KIT',
            classificacao: 'Reagentes Líquidos',
          },
          {
            id: 'grp-luvas',
            nome: 'Luvas de Nitrila',
            estoqueMinimo: 5,
            unidade: 'CX',
            classificacao: 'Equipamentos de Proteção',
          },
        ],
        classificacoes: [],
      };

      const mockProdutos = [
        // Tubos: 30 CX (mínimo é 50 -> déficit de 20 -> status baixo)
        { id: 'p1', codigo: 'TUB01', nome: 'Tubo EDTA', qtdDisponivel: 30, grupoId: 'grp-tubos', unidade: 'UN' },
        // Agulhas: 0 disponível (mínimo é 20 -> déficit de 20 -> status zerado)
        // Reagentes: 15 KIT (mínimo é 10 -> status ok)
        { id: 'p3', codigo: 'REA01', nome: 'Reagente Glicose', qtdDisponivel: 15, grupoId: 'grp-reagentes', unidade: 'UN' },
        // Luvas: 20 CX (mínimo é 5 -> status ok)
        { id: 'p4', codigo: 'LUV01', nome: 'Luva Nitrila', qtdDisponivel: 20, grupoId: 'grp-luvas', unidade: 'UN' },
      ];

      const resultado = obterGruposAbaixoDoMinimo(mockConfig, mockProdutos);

      expect(resultado.temGruposParaComprar).toBe(true);
      expect(resultado.totalGruposAbaixoDoMinimo).toBe(2);

      // Deve agrupar por classificação
      expect(resultado.gruposPorClassificacao).toHaveLength(2);

      const grupoAgulhas = resultado.gruposPorClassificacao.find((c) => c.classificacao === 'Agulhas e Seringas');
      expect(grupoAgulhas).toBeDefined();
      expect(grupoAgulhas?.grupos).toHaveLength(1);
      expect(grupoAgulhas?.grupos[0].nome).toBe('Agulhas Múltiplas');
      expect(grupoAgulhas?.grupos[0].status).toBe('zerado');
      expect(grupoAgulhas?.grupos[0].qtdNecessariaCompra).toBe(20);

      const grupoTubos = resultado.gruposPorClassificacao.find((c) => c.classificacao === 'Tubos de Coleta');
      expect(grupoTubos).toBeDefined();
      expect(grupoTubos?.grupos).toHaveLength(1);
      expect(grupoTubos?.grupos[0].nome).toBe('Tubos de Coleta a Vácuo');
      expect(grupoTubos?.grupos[0].status).toBe('baixo');
      expect(grupoTubos?.grupos[0].totalAtual).toBe(30);
      expect(grupoTubos?.grupos[0].estoqueMinimo).toBe(50);
      expect(grupoTubos?.grupos[0].qtdNecessariaCompra).toBe(20);
    });

    it('retorna temGruposParaComprar falso quando todo o estoque está em dia', () => {
      const mockConfig: EstoqueConfiguracao = {
        matrizSlug: 'matriz-teste',
        itens: [],
        grupos: [
          { id: 'grp-1', nome: 'Seringas', estoqueMinimo: 10, unidade: 'CX' },
        ],
        classificacoes: [],
      };
      const mockProdutos = [
        { id: 'p1', codigo: 'S1', nome: 'Seringa', qtdDisponivel: 50, grupoId: 'grp-1', unidade: 'UN' },
      ];

      const resultado = obterGruposAbaixoDoMinimo(mockConfig, mockProdutos);
      expect(resultado.temGruposParaComprar).toBe(false);
      expect(resultado.totalGruposAbaixoDoMinimo).toBe(0);
      expect(resultado.gruposPorClassificacao).toHaveLength(0);
    });
  });
});
