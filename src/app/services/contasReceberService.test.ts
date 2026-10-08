import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  calcularStatusPorDataEmissao,
  avaliarStatusContaReceber,
  calcularMetricasContasReceber,
  listarContasReceberLocal,
  salvarContasReceberLocal,
  calcularMesAnoReferencia,
  obterCompetenciaReferencia,
  calcularDataMesSubsequente,
  gerarContasRecorrentesSubsequentes,
  carregarContasReceber,
  salvarContaReceber,
  excluirContaReceber,
  obterPrioridadeStatusContaReceber,
  ordenarContasReceber,
  MESES_NOMES,
} from './contasReceberService';
import { ContaReceberItem } from '../types/contasReceber';

describe('contasReceberService - 3 Dependências e Métricas com base na Data de Emissão', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  describe('calcularStatusPorDataEmissao', () => {
    it('deve retornar PENDENTE (🟡 Amarelo) quando a data de emissão for hoje (ainda não passou)', () => {
      const hojeStr = new Date().toISOString().slice(0, 10);
      expect(calcularStatusPorDataEmissao(hojeStr)).toBe('PENDENTE');
    });

    it('deve retornar PENDENTE (🟡 Amarelo) quando a data de emissão for futura (ainda não passou)', () => {
      const dFutura = new Date();
      dFutura.setDate(dFutura.getDate() + 3);
      expect(calcularStatusPorDataEmissao(dFutura.toISOString().slice(0, 10))).toBe('PENDENTE');
    });

    it('deve retornar PENDENTE se não houver data informada', () => {
      expect(calcularStatusPorDataEmissao(undefined)).toBe('PENDENTE');
    });

    it('deve retornar ATRASADO (🔴 Vermelho) quando a data de emissão já passou (ontem ou anterior)', () => {
      const dataPassada = new Date();
      dataPassada.setDate(dataPassada.getDate() - 1);
      const dataPassadaStr = dataPassada.toISOString().slice(0, 10);
      expect(calcularStatusPorDataEmissao(dataPassadaStr)).toBe('ATRASADO');
    });

    it('deve retornar ATRASADO (🔴 Vermelho) quando a data de emissão for há mais de 10 dias atrás', () => {
      const dataAntiga = new Date();
      dataAntiga.setDate(dataAntiga.getDate() - 10);
      const dataAntigaStr = dataAntiga.toISOString().slice(0, 10);
      expect(calcularStatusPorDataEmissao(dataAntigaStr)).toBe('ATRASADO');
    });
  });

  describe('avaliarStatusContaReceber', () => {
    it('deve retornar CADASTRADO se a conta estiver marcada como cadastrada (já colocada em Contas a Pagar)', () => {
      const item: Partial<ContaReceberItem> = {
        status: 'CADASTRADO',
        dataEmissao: '2020-01-01',
      };
      expect(avaliarStatusContaReceber(item as any)).toBe('CADASTRADO');
    });

    it('deve retornar PENDENTE se não estiver cadastrada e a data de emissão ainda não passou', () => {
      const dataFutura = new Date();
      dataFutura.setDate(dataFutura.getDate() + 2);
      const item: Partial<ContaReceberItem> = {
        dataEmissao: dataFutura.toISOString().slice(0, 10),
      };
      expect(avaliarStatusContaReceber(item as any)).toBe('PENDENTE');
    });

    it('deve retornar ATRASADO se não estiver cadastrada e a data de emissão já passou', () => {
      const dataPassada = new Date();
      dataPassada.setDate(dataPassada.getDate() - 5);
      const item: Partial<ContaReceberItem> = {
        dataEmissao: dataPassada.toISOString().slice(0, 10),
      };
      expect(avaliarStatusContaReceber(item as any)).toBe('ATRASADO');
    });
  });

  describe('calcularMetricasContasReceber', () => {
    it('deve contabilizar corretamente as 3 dependências', () => {
      const dataFutura = new Date();
      dataFutura.setDate(dataFutura.getDate() + 2);

      const dataPassada = new Date();
      dataPassada.setDate(dataPassada.getDate() - 5);

      const itens: ContaReceberItem[] = [
        {
          id: '1',
          matrizId: 'matriz-padrao',
          unidadeId: 'u1',
          unidadeNome: 'Matriz',
          descricao: 'Unimed',
          origem: 'Convênio',
          dataEmissao: new Date().toISOString().slice(0, 10),
          status: 'CADASTRADO', // Marcada como cadastrada em contas a pagar
          createdAt: '',
          updatedAt: '',
        },
        {
          id: '2',
          matrizId: 'matriz-padrao',
          unidadeId: 'u1',
          unidadeNome: 'Matriz',
          descricao: 'Bradesco',
          origem: 'Convênio',
          dataEmissao: dataFutura.toISOString().slice(0, 10), // Data ainda não passou -> Pendente
          status: 'PENDENTE',
          createdAt: '',
          updatedAt: '',
        },
        {
          id: '3',
          matrizId: 'matriz-padrao',
          unidadeId: 'u2',
          unidadeNome: 'Filial',
          descricao: 'Prefeitura',
          origem: 'Prefeitura',
          dataEmissao: dataPassada.toISOString().slice(0, 10), // Data já passou -> Atrasada
          status: 'ATRASADO',
          createdAt: '',
          updatedAt: '',
        },
      ];

      const metricas = calcularMetricasContasReceber(itens);

      expect(metricas.totalQtd).toBe(3);
      expect(metricas.qtdCadastrado).toBe(1);
      expect(metricas.qtdPendente).toBe(1);
      expect(metricas.qtdAtrasado).toBe(1);
    });
  });

  describe('persistência local', () => {
    it('deve salvar e listar contas no localStorage', () => {
      const dados: ContaReceberItem[] = [
        {
          id: 'test-1',
          matrizId: 'matriz-padrao',
          unidadeId: 'u1',
          unidadeNome: 'Matriz',
          descricao: 'Conta Teste',
          dataEmissao: '2026-10-08',
          status: 'CADASTRADO',
          createdAt: '',
          updatedAt: '',
        },
      ];

      salvarContasReceberLocal(dados);
      const recuperados = listarContasReceberLocal();
      expect(recuperados.length).toBe(1);
      expect(recuperados[0].descricao).toBe('Conta Teste');
    });
  });

  describe('calcularMesAnoReferencia - Competência de Referência', () => {
    it('se cadastrou/emitiu conta no mês 1 (Janeiro), a competência de referência é Janeiro', () => {
      const res = calcularMesAnoReferencia('2026-01-15');
      expect(res.mes).toBe('01');
      expect(res.ano).toBe('2026');
      expect(res.rotulo).toBe('01/2026');
      expect(res.nomeMes).toBe('Janeiro');
    });

    it('se cadastrou/emitiu conta no mês 5 (Maio), a competência de referência é Maio', () => {
      const res = calcularMesAnoReferencia('2026-05-20');
      expect(res.mes).toBe('05');
      expect(res.ano).toBe('2026');
      expect(res.rotulo).toBe('05/2026');
      expect(res.nomeMes).toBe('Maio');
    });

    it('se cadastrou/emitiu conta no mês 12 (Dezembro), a competência de referência é Dezembro', () => {
      const res = calcularMesAnoReferencia('2026-12-10');
      expect(res.mes).toBe('12');
      expect(res.ano).toBe('2026');
      expect(res.rotulo).toBe('12/2026');
      expect(res.nomeMes).toBe('Dezembro');
    });

    it('obterCompetenciaReferencia deve extrair a competência calculada pela data da emissão', () => {
      const conta: Partial<ContaReceberItem> = {
        dataEmissao: '2026-01-05',
      };
      const comp = obterCompetenciaReferencia(conta as any);
      expect(comp.mes).toBe('01');
      expect(comp.ano).toBe('2026');
      expect(comp.nomeMes).toBe('Janeiro');
    });
  });

  describe('Banco de Dados Supabase - Persistência Remota e Carregamento', () => {
    it('salvarContaReceber deve enviar a conta para o banco de dados Supabase com POST e Prefer merge-duplicates', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({}),
      });
      vi.stubGlobal('fetch', fetchMock);

      const novaConta: ContaReceberItem = {
        id: 'cr-db-1',
        matrizId: 'matriz-padrao',
        unidadeId: 'uni-1',
        unidadeNome: 'Matriz',
        descricao: 'Fatura Laboratorial',
        dataEmissao: '2026-03-10',
        status: 'PENDENTE',
        createdAt: '',
        updatedAt: '',
      };

      const salva = await salvarContaReceber(novaConta);

      expect(salva.descricao).toBe('Fatura Laboratorial');
      expect(salva.dataEmissao).toBe('2026-03-10'); // conta adicionada no próprio mês informado
      expect(fetchMock).toHaveBeenCalled();
      const chamadasSupabase = fetchMock.mock.calls.filter((call) =>
        String(call[0]).includes('kv_store_6f68749b')
      );
      expect(chamadasSupabase.length).toBeGreaterThan(0);
      const [, options] = chamadasSupabase[0];
      expect(options.method).toBe('POST');
      expect(options.headers.Prefer).toBe('resolution=merge-duplicates');
      const body = JSON.parse(options.body);
      expect(body.value.descricao).toBe('Fatura Laboratorial');

      vi.unstubAllGlobals();
    });

    it('carregarContasReceber deve consultar o banco de dados Supabase e priorizar os registros da nuvem', async () => {
      const mockContaBanco: ContaReceberItem = {
        id: 'cr-db-nuvem',
        matrizId: 'matriz-padrao',
        unidadeId: 'uni-matriz',
        unidadeNome: 'Matriz Central Lab',
        descricao: 'Conta Direto do Supabase',
        dataEmissao: '2026-04-01',
        status: 'PENDENTE',
        createdAt: '',
        updatedAt: '',
      };

      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => [{ key: 'tenant:matriz-padrao:financeiro:contas_receber:cr-db-nuvem', value: mockContaBanco }],
      });
      vi.stubGlobal('fetch', fetchMock);

      const contas = await carregarContasReceber();

      expect(contas.length).toBeGreaterThan(0);
      const encontrada = contas.find((c) => c.id === 'cr-db-nuvem');
      expect(encontrada).toBeDefined();
      expect(encontrada?.descricao).toBe('Conta Direto do Supabase');

      vi.unstubAllGlobals();
    });

    it('excluirContaReceber deve enviar requisição DELETE para o banco de dados Supabase', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({}),
      });
      vi.stubGlobal('fetch', fetchMock);

      await excluirContaReceber('cr-delete-1');

      expect(fetchMock).toHaveBeenCalled();
      const chamadasDelete = fetchMock.mock.calls.filter(
        (call) =>
          String(call[0]).includes('cr-delete-1') &&
          call[1]?.method === 'DELETE'
      );
      expect(chamadasDelete.length).toBeGreaterThan(0);

      vi.unstubAllGlobals();
    });
  });

  describe('Recorrência Mensal Subsequente e Regra de Exclusão da Sequência', () => {
    it('deve calcular corretamente os meses subsequentes mantendo o mesmo dia (ex: mês 08 vai para 09, 10, 11, 12, 01/ano seguinte, etc.)', () => {
      // Base: cadastrou no mês 08, dia 15
      const dataBase = '2026-08-15';
      expect(calcularDataMesSubsequente(dataBase, 1)).toBe('2026-09-15');
      expect(calcularDataMesSubsequente(dataBase, 2)).toBe('2026-10-15');
      expect(calcularDataMesSubsequente(dataBase, 3)).toBe('2026-11-15');
      expect(calcularDataMesSubsequente(dataBase, 4)).toBe('2026-12-15');
      expect(calcularDataMesSubsequente(dataBase, 5)).toBe('2027-01-15'); // 01 do ano seguinte!
      expect(calcularDataMesSubsequente(dataBase, 6)).toBe('2027-02-15');
      expect(calcularDataMesSubsequente(dataBase, 7)).toBe('2027-03-15');
    });

    it('ao salvar um novo cadastro no mês 08, gera as contas para os meses 09, 10, 11... para frente, nunca para trás', async () => {
      const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) });
      vi.stubGlobal('fetch', fetchMock);

      const novaConta: ContaReceberItem = {
        id: '',
        matrizId: 'matriz-padrao',
        unidadeId: 'uni-1',
        unidadeNome: 'Matriz',
        descricao: 'Energisa Matriz',
        dataEmissao: '2026-08-10', // Cadastrada no mês 08, dia 10
        status: 'PENDENTE',
        createdAt: '',
        updatedAt: '',
      };

      const primeira = await salvarContaReceber(novaConta);
      expect(primeira.dataEmissao).toBe('2026-08-10'); // Adicionada no próprio mês 08

      const todasLocais = listarContasReceberLocal();
      // Deve conter o mês 08 adicionado e as cópias nos meses 09, 10, 11, 12, 01/2027
      const temMes08Adicionado = todasLocais.some((c) => c.dataEmissao === '2026-08-10');
      const temMes09 = todasLocais.some((c) => c.dataEmissao === '2026-09-10');
      const temMes10 = todasLocais.some((c) => c.dataEmissao === '2026-10-10');
      const temMes11 = todasLocais.some((c) => c.dataEmissao === '2026-11-10');
      const temMes12 = todasLocais.some((c) => c.dataEmissao === '2026-12-10');
      const temMes01Seguinte = todasLocais.some((c) => c.dataEmissao === '2027-01-10');
      const temMes07Anterior = todasLocais.some((c) => c.dataEmissao === '2026-07-10');

      expect(temMes08Adicionado).toBe(true);
      expect(temMes09).toBe(true);
      expect(temMes10).toBe(true);
      expect(temMes11).toBe(true);
      expect(temMes12).toBe(true);
      expect(temMes01Seguinte).toBe(true);
      expect(temMes07Anterior).toBe(false); // Nunca para trás!

      vi.unstubAllGlobals();
    });

    it('regra de exclusão: se for deletado do mês 11 os meses seguintes são apagados, mas os anteriores (09 e 10) NÃO são apagados', async () => {
      const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) });
      vi.stubGlobal('fetch', fetchMock);

      const serieId = 'serie_teste_corte';
      const itensSerie: ContaReceberItem[] = [
        {
          id: `${serieId}_2026-09`,
          serieId,
          matrizId: 'matriz-padrao',
          unidadeId: 'uni-1',
          unidadeNome: 'Matriz',
          descricao: 'Energisa Matriz',
          dataEmissao: '2026-09-15',
          status: 'PENDENTE',
          createdAt: '',
          updatedAt: '',
        },
        {
          id: `${serieId}_2026-10`,
          serieId,
          matrizId: 'matriz-padrao',
          unidadeId: 'uni-1',
          unidadeNome: 'Matriz',
          descricao: 'Energisa Matriz',
          dataEmissao: '2026-10-15',
          status: 'PENDENTE',
          createdAt: '',
          updatedAt: '',
        },
        {
          id: `${serieId}_2026-11`,
          serieId,
          matrizId: 'matriz-padrao',
          unidadeId: 'uni-1',
          unidadeNome: 'Matriz',
          descricao: 'Energisa Matriz',
          dataEmissao: '2026-11-15',
          status: 'PENDENTE',
          createdAt: '',
          updatedAt: '',
        },
        {
          id: `${serieId}_2026-12`,
          serieId,
          matrizId: 'matriz-padrao',
          unidadeId: 'uni-1',
          unidadeNome: 'Matriz',
          descricao: 'Energisa Matriz',
          dataEmissao: '2026-12-15',
          status: 'PENDENTE',
          createdAt: '',
          updatedAt: '',
        },
        {
          id: `${serieId}_2027-01`,
          serieId,
          matrizId: 'matriz-padrao',
          unidadeId: 'uni-1',
          unidadeNome: 'Matriz',
          descricao: 'Energisa Matriz',
          dataEmissao: '2027-01-15',
          status: 'PENDENTE',
          createdAt: '',
          updatedAt: '',
        },
      ];

      salvarContasReceberLocal(itensSerie);

      // Deletar a conta do mês 11
      await excluirContaReceber(`${serieId}_2026-11`);

      const restantes = listarContasReceberLocal();

      // Meses 11, 12 e 01/2027 foram excluídos
      expect(restantes.some((c) => c.id === `${serieId}_2026-11`)).toBe(false);
      expect(restantes.some((c) => c.id === `${serieId}_2026-12`)).toBe(false);
      expect(restantes.some((c) => c.id === `${serieId}_2027-01`)).toBe(false);

      // Meses 09 e 10 foram PRESERVADOS!
      expect(restantes.some((c) => c.id === `${serieId}_2026-09`)).toBe(true);
      expect(restantes.some((c) => c.id === `${serieId}_2026-10`)).toBe(true);

      vi.unstubAllGlobals();
    });
  });

  describe('ordenarContasReceber - Regra de Ordenação da Tabela', () => {
    it('obterPrioridadeStatusContaReceber deve atribuir prioridade correta: 1 para ATRASADO, 2 para PENDENTE e 3 para CADASTRADO', () => {
      expect(obterPrioridadeStatusContaReceber('ATRASADO')).toBe(1);
      expect(obterPrioridadeStatusContaReceber('PENDENTE')).toBe(2);
      expect(obterPrioridadeStatusContaReceber('CADASTRADO')).toBe(3);
    });

    it('deve ordenar: atrasados no topo, seguidos por pendentes, e registrados/cadastrados no final da tabela em ordem de data', () => {
      const contasDesordenadas: ContaReceberItem[] = [
        {
          id: 'c-cadastrada-1',
          matrizId: 'matriz-padrao',
          unidadeId: 'uni-1',
          unidadeNome: 'Matriz',
          descricao: 'Registrada / Cadastrada Antiga',
          dataEmissao: '2026-01-10',
          status: 'CADASTRADO', // Registrado -> Deve ir para o final
          createdAt: '',
          updatedAt: '',
        },
        {
          id: 'c-pendente-2',
          matrizId: 'matriz-padrao',
          unidadeId: 'uni-1',
          unidadeNome: 'Matriz',
          descricao: 'Pendente Mais Distante',
          dataEmissao: '2026-12-20',
          status: 'PENDENTE', // Pendente -> Deve ficar no meio, após pendente mais antiga
          createdAt: '',
          updatedAt: '',
        },
        {
          id: 'c-atrasada-2',
          matrizId: 'matriz-padrao',
          unidadeId: 'uni-1',
          unidadeNome: 'Matriz',
          descricao: 'Atrasada Mais Recente',
          dataEmissao: '2026-03-01',
          status: 'ATRASADO', // Atrasada -> Deve ficar no topo, após atrasada mais antiga
          createdAt: '',
          updatedAt: '',
        },
        {
          id: 'c-cadastrada-2',
          matrizId: 'matriz-padrao',
          unidadeId: 'uni-1',
          unidadeNome: 'Matriz',
          descricao: 'Registrada / Cadastrada Recente',
          dataEmissao: '2026-05-15',
          status: 'CADASTRADO', // Registrado -> Final da tabela
          createdAt: '',
          updatedAt: '',
        },
        {
          id: 'c-pendente-1',
          matrizId: 'matriz-padrao',
          unidadeId: 'uni-1',
          unidadeNome: 'Matriz',
          descricao: 'Pendente Mais Próxima',
          dataEmissao: '2026-11-10',
          status: 'PENDENTE', // Pendente -> Primeiro entre os pendentes
          createdAt: '',
          updatedAt: '',
        },
        {
          id: 'c-atrasada-1',
          matrizId: 'matriz-padrao',
          unidadeId: 'uni-1',
          unidadeNome: 'Matriz',
          descricao: 'Atrasada Mais Antiga',
          dataEmissao: '2026-02-15',
          status: 'ATRASADO', // Atrasada -> Primeiro item de todos no topo
          createdAt: '',
          updatedAt: '',
        },
      ];

      const ordenadas = ordenarContasReceber(contasDesordenadas);

      // Ordem esperada dos IDs:
      // 1. Atrasados primeiro (em ordem cronológica de data de emissão):
      //    'c-atrasada-1' (2026-02-15)
      //    'c-atrasada-2' (2026-03-01)
      // 2. Pendentes em seguida (em ordem cronológica de data de emissão):
      //    'c-pendente-1' (2026-11-10)
      //    'c-pendente-2' (2026-12-20)
      // 3. Cadastrados/Registrados no final da tabela (em ordem cronológica):
      //    'c-cadastrada-1' (2026-01-10)
      //    'c-cadastrada-2' (2026-05-15)
      expect(ordenadas.map((c) => c.id)).toEqual([
        'c-atrasada-1',
        'c-atrasada-2',
        'c-pendente-1',
        'c-pendente-2',
        'c-cadastrada-1',
        'c-cadastrada-2',
      ]);
    });
  });
});

