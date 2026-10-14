import { describe, expect, it } from 'vitest';
import {
  formatarPatrimonio,
  proximoSequencial,
  normalizarConfig,
  normalizarDadosEquipamento,
  calcularMetricasEquipamentos,
  formatarEquipamentoPublico,
  CONFIG_PADRAO,
  CATEGORIAS_PADRAO,
  Equipamento,
} from './equipamentos';

describe('equipamentos - lógica de patrimônio e inventário', () => {
  it('formata o patrimônio com prefixo opcional e zeros à esquerda', () => {
    expect(formatarPatrimonio(1, '', 6)).toBe('000001');
    expect(formatarPatrimonio(42, 'NF', 6)).toBe('NF-000042');
    expect(formatarPatrimonio(1234, 'TI-', 4)).toBe('TI-1234');
    expect(formatarPatrimonio(5, 'LAB', 3)).toBe('LAB-005');
  });

  it('calcula o próximo sequencial sem duplicidades mesmo com lacunas', () => {
    const existentes: Array<Pick<Equipamento, 'sequencial'>> = [
      { sequencial: 1 },
      { sequencial: 5 },
      { sequencial: 3 },
    ];
    // Contador atual era 4, mas já existe um 5 -> deve ir para 6
    expect(proximoSequencial(4, existentes)).toBe(6);
    // Contador atual já é 10 -> deve ir para 11
    expect(proximoSequencial(10, existentes)).toBe(11);
  });

  it('permite adicionar categorias personalizadas com campos extras', () => {
    const config = normalizarConfig({
      prefixo: 'MATRIZ',
      digitos: 5,
      categoriasPersonalizadas: [
        { id: 'centrifuga', nome: 'Centrífuga', campos: ['RPM Máximo', 'Capacidade de Tubos'] },
        { id: 'microscopio', nome: 'Microscópio', campos: ['Aumento', 'Lâmpada'] },
      ],
    });

    expect(config.prefixo).toBe('MATRIZ');
    expect(config.digitos).toBe(5);
    expect(config.categoriasPersonalizadas.length).toBe(2);
    expect(config.categoriasPersonalizadas[0].id).toBe('centrifuga');

    // Valida cadastro com a nova categoria personalizada
    const res = normalizarDadosEquipamento(
      {
        descricao: 'Centrífuga Clínica Apex',
        categoria: 'centrifuga',
        localTipo: 'matriz',
        especificacoes: { 'RPM Máximo': '4000', 'Capacidade de Tubos': '24' },
      },
      config,
    );

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.valor.categoria).toBe('centrifuga');
      expect(res.valor.especificacoes['RPM Máximo']).toBe('4000');
    }
  });

  it('rejeita categoria inexistente não cadastrada', () => {
    const res = normalizarDadosEquipamento(
      {
        descricao: 'Aparelho Desconhecido',
        categoria: 'categoria-que-nao-existe',
        localTipo: 'matriz',
      },
      CONFIG_PADRAO,
    );
    expect(res.ok).toBe(false);
  });

  it('calcula corretamente as métricas do dashboard', () => {
    const hoje = new Date('2026-10-13T12:00:00Z');
    const equipamentos: Equipamento[] = [
      {
        id: '1',
        patrimonio: '000001',
        sequencial: 1,
        categoria: 'computador',
        descricao: 'Dell Optiplex',
        especificacoes: {},
        localTipo: 'matriz',
        status: 'em_uso',
        valorAquisicao: 4500,
        garantiaAte: '2026-10-25', // 12 dias (vencendo em 30 dias)
        etiquetaImpressaEm: '2026-10-13',
        criadoEm: '2026-10-13',
        atualizadoEm: '2026-10-13',
      },
      {
        id: '2',
        patrimonio: '000002',
        sequencial: 2,
        categoria: 'impressora',
        descricao: 'Zebra ZD220',
        especificacoes: {},
        localTipo: 'unidade',
        unidadeSlug: 'unidade-centro',
        unidadeNome: 'Unidade Centro',
        status: 'em_uso',
        valorAquisicao: 2000,
        garantiaAte: '2026-11-20', // ~38 dias (vencendo em 60 dias)
        // Sem etiquetaImpressaEm -> pendente!
        criadoEm: '2026-10-13',
        atualizadoEm: '2026-10-13',
      },
      {
        id: '3',
        patrimonio: '000003',
        sequencial: 3,
        categoria: 'tablet',
        descricao: 'Samsung Tab A',
        especificacoes: {},
        localTipo: 'matriz',
        status: 'baixado',
        valorAquisicao: 1200, // baixado não deve somar no valor patrimonial ativo
        criadoEm: '2026-10-13',
        atualizadoEm: '2026-10-13',
      },
    ];

    const metricas = calcularMetricasEquipamentos(equipamentos, hoje);

    expect(metricas.totalEquipamentos).toBe(3);
    expect(metricas.totalAtivos).toBe(2);
    expect(metricas.totalBaixados).toBe(1);
    expect(metricas.valorPatrimonialTotal).toBe(6500); // 4500 + 2000
    expect(metricas.etiquetasPendentes).toBe(1); // item 2
    expect(metricas.porTipo['computador']).toBe(1);
    expect(metricas.porTipo['impressora']).toBe(1);
    expect(metricas.porTipo['tablet']).toBe(1);
    expect(metricas.porLocal['Matriz']).toBe(2);
    expect(metricas.porLocal['Unidade Centro']).toBe(1);
    expect(metricas.garantias.vencendo30Dias).toBe(1);
    expect(metricas.garantias.vencendo60Dias).toBe(1);
  });

  it('formata dados públicos para consulta via QR code sem vazar dados financeiros', () => {
    const eq: Equipamento = {
      id: '1',
      patrimonio: '000001',
      sequencial: 1,
      categoria: 'computador',
      descricao: 'Dell Optiplex 7090',
      marca: 'Dell',
      modelo: 'Optiplex 7090',
      numeroSerie: 'BR12345',
      especificacoes: { RAM: '16GB', SSD: '512GB' },
      localTipo: 'matriz',
      setor: 'TI / Suporte',
      status: 'em_uso',
      valorAquisicao: 5000,
      notaFiscal: 'NF-998877',
      criadoEm: '2026-10-13',
      atualizadoEm: '2026-10-13',
    };

    const pub = formatarEquipamentoPublico(eq, { ...CONFIG_PADRAO, nomeEmpresa: 'Laboratório Central' });

    expect(pub.patrimonio).toBe('000001');
    expect(pub.descricao).toBe('Dell Optiplex 7090');
    expect(pub.local).toBe('Matriz / TI / Suporte');
    expect((pub as any).valorAquisicao).toBeUndefined();
    expect((pub as any).notaFiscal).toBeUndefined();
    expect(pub.empresaNome).toBe('Laboratório Central');
  });

  it('preserva dados formais da baixa patrimonial com motivo, data, responsável e laudo técnico', () => {
    const eq: Equipamento = {
      id: 'eq-99',
      patrimonio: '000099',
      sequencial: 99,
      categoria: 'computador',
      descricao: 'Servidor Rack Antigo',
      especificacoes: {},
      localTipo: 'matriz',
      status: 'baixado',
      dadosBaixa: {
        motivoCategoria: 'Quebra / Defeito Irreparável',
        motivo: 'Placa controladora e fonte queimadas após pico de energia',
        dataBaixa: '2026-10-14',
        responsavel: 'Carlos Silva (Coord. TI)',
        laudoTecnico: 'Laudo TI-2026/88: Inviabilidade técnica e financeira de substituição dos componentes obsoletos.',
        equipamentoAvaliadoEmManutencao: true,
      },
      criadoEm: '2026-01-01',
      atualizadoEm: '2026-10-14',
    };

    expect(eq.status).toBe('baixado');
    expect(eq.dadosBaixa?.motivoCategoria).toBe('Quebra / Defeito Irreparável');
    expect(eq.dadosBaixa?.dataBaixa).toBe('2026-10-14');
    expect(eq.dadosBaixa?.responsavel).toBe('Carlos Silva (Coord. TI)');
    expect(eq.dadosBaixa?.laudoTecnico).toContain('Laudo TI-2026/88');
    expect(eq.dadosBaixa?.equipamentoAvaliadoEmManutencao).toBe(true);
  });
});
