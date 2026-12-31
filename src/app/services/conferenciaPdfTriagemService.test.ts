import { describe, expect, it } from 'vitest';
import {
  consolidarEtiquetasExtraidas,
  dividirPaginasEmLotes,
  executarComparacaoSequencialPura,
  gerarCsvRelatorioPendencias,
  normalizarAtendimentoId,
  type EtiquetaWorklabExtraida,
} from './conferenciaPdfTriagemService';

describe('conferenciaPdfTriagemService', () => {
  it('normaliza atendimento_id de 6 dígitos a partir de códigos internos e de apoio com zero à esquerda', () => {
    expect(normalizarAtendimentoId('0158171', 'REC.R.1')).toBe('158171');
    expect(normalizarAtendimentoId('', '15817437')).toBe('158174');
    expect(normalizarAtendimentoId('158174', '15817437')).toBe('158174');
  });

  it('divide páginas em lotes de 40 a 50 páginas (padrão 45)', () => {
    const paginas = Array.from({ length: 130 }, (_, i) => ({
      pagina: i + 1,
      texto: `Página ${i + 1}`,
    }));
    const lotes = dividirPaginasEmLotes(paginas, 45);
    expect(lotes).toHaveLength(3);
    expect(lotes[0]).toHaveLength(45);
    expect(lotes[1]).toHaveLength(45);
    expect(lotes[2]).toHaveLength(40);
  });

  it('aplica herança de unidade para etiquetas de apoio sem Uni: via atendimento_id e via paciente', () => {
    const consolidadas = consolidarEtiquetasExtraidas([
      {
        codigo_etiqueta: '15817124',
        atendimento_id: '158171',
        paciente: 'MARIA SILVA',
        data_nascimento: '10/05/1988',
        unidade_sigla: 'Uni: BRE',
        material: 'roxo',
        exames: ['HEM'],
        quantidade_tubos: 1,
      },
      {
        // Padrão 2 Apoio sem Uni:, apenas atendimento_id com 0 à esquerda
        codigo_etiqueta: '998877665544',
        atendimento_id: '0158171',
        paciente: 'MARIA SILVA',
        data_nascimento: '',
        unidade_sigla: '',
        material: 'amarelo/soro',
        exames: ['VITD'],
        quantidade_tubos: 1,
      },
      {
        // Padrão 2 Apoio sem atendimento_id compatível, herdando pelo nome do paciente
        codigo_etiqueta: 'ALP.R.1-551',
        atendimento_id: '',
        paciente: 'MARIA SILVA',
        data_nascimento: '',
        unidade_sigla: '',
        material: 'apoio',
        exames: ['PTH'],
        quantidade_tubos: 1,
      },
    ]);

    expect(consolidadas).toHaveLength(3);
    for (const et of consolidadas) {
      expect(et.unidade_sigla).toBe('BRE');
    }
    const apoioPorAtendimento = consolidadas.find((e) => e.codigo_etiqueta === '998877665544');
    expect(apoioPorAtendimento?.atendimento_id).toBe('158171');
    expect(apoioPorAtendimento?.data_nascimento).toBe('10/05/1988');
  });

  it('deduplica etiquetas repetidas com o mesmo código de barras somando quantidade_tubos e unindo exames', () => {
    const consolidadas = consolidarEtiquetasExtraidas([
      {
        codigo_etiqueta: '15817437',
        atendimento_id: '158174',
        paciente: 'JOAO PEREIRA',
        data_nascimento: '01/02/1990',
        unidade_sigla: 'CON',
        material: 'azul',
        exames: ['COA'],
        quantidade_tubos: 1,
      },
      {
        codigo_etiqueta: '15817437',
        atendimento_id: '158174',
        paciente: 'JOAO PEREIRA',
        data_nascimento: '01/02/1990',
        unidade_sigla: 'CON',
        material: 'azul',
        exames: ['COA', 'TAP'],
        quantidade_tubos: 1,
      },
      {
        codigo_etiqueta: '15817437',
        atendimento_id: '158174',
        paciente: 'JOAO PEREIRA',
        data_nascimento: '01/02/1990',
        unidade_sigla: 'CON',
        material: 'azul',
        exames: ['COA'],
        quantidade_tubos: 1,
      },
    ]);

    expect(consolidadas).toHaveLength(1);
    expect(consolidadas[0].quantidade_tubos).toBe(3);
    expect(consolidadas[0].exames).toEqual(['COA', 'TAP']);
  });

  it('executa comparação sequencial unidade após unidade e respeita o filtro MTZ', () => {
    const etiquetas: EtiquetaWorklabExtraida[] = [
      {
        codigo_etiqueta: '15817437',
        atendimento_id: '158174',
        paciente: 'ANA BREJINHO',
        data_nascimento: '12/03/1995',
        unidade_sigla: 'BRE',
        material: 'roxo',
        exames: ['GSA'],
        quantidade_tubos: 1,
      },
      {
        codigo_etiqueta: '15817438',
        atendimento_id: '158174',
        paciente: 'ANA BREJINHO',
        data_nascimento: '12/03/1995',
        unidade_sigla: 'BRE',
        material: 'cinza',
        exames: ['GLI'],
        quantidade_tubos: 2,
      },
      {
        codigo_etiqueta: '15820011',
        atendimento_id: '158200',
        paciente: 'CARLOS CONDADO',
        data_nascimento: '20/07/1980',
        unidade_sigla: 'CON',
        material: 'amarelo/soro',
        exames: ['TSH'],
        quantidade_tubos: 1,
      },
      {
        codigo_etiqueta: '15830099',
        atendimento_id: '158300',
        paciente: 'PACIENTE MATRIZ',
        data_nascimento: '05/05/1975',
        unidade_sigla: 'MTZ',
        material: 'roxo',
        exames: ['HEM'],
        quantidade_tubos: 1,
      },
    ];

    // Apenas 15817437 (BRE) e 15820011 (CON) foram cadastradas em Amostras no dia
    const codigosCadastrados = new Set(['15817437', '15820011']);

    const relSemMtz = executarComparacaoSequencialPura({
      etiquetas,
      codigosCadastradosAmostras: codigosCadastrados,
      dataReferenciaIso: '2026-12-31',
      ignorarMatriz: true,
    });

    expect(relSemMtz.total_etiquetas_pdf).toBe(4);
    expect(relSemMtz.total_etiquetas_matriz).toBe(1);
    expect(relSemMtz.total_etiquetas_consideradas).toBe(3);
    expect(relSemMtz.total_cadastradas).toBe(2);
    expect(relSemMtz.total_pendentes).toBe(1);
    expect(relSemMtz.total_tubos_pendentes).toBe(2);
    expect(relSemMtz.unidades).toHaveLength(2);
    // Unidade com pendência vem primeiro
    expect(relSemMtz.unidades[0].unidade_sigla).toBe('BRE');
    expect(relSemMtz.unidades[0].unidade_nome).toBe('Brejinho');
    expect(relSemMtz.unidades[0].etiquetas_pendentes.map((e) => e.codigo_etiqueta)).toEqual(['15817438']);
    expect(relSemMtz.unidades[1].unidade_sigla).toBe('CON');
    expect(relSemMtz.unidades[1].total_pendentes).toBe(0);

    // Com ignorarMatriz = false, MTZ entra na fila
    const relComMtz = executarComparacaoSequencialPura({
      etiquetas,
      codigosCadastradosAmostras: codigosCadastrados,
      dataReferenciaIso: '2026-12-31',
      ignorarMatriz: false,
    });
    expect(relComMtz.unidades).toHaveLength(3);
    expect(relComMtz.total_pendentes).toBe(2);

    // Exportação CSV contém os dados da etiqueta pendente
    const csv = gerarCsvRelatorioPendencias(relSemMtz);
    expect(csv).toContain('15817438');
    expect(csv).toContain('ANA BREJINHO');
    expect(csv).toContain('Brejinho');
  });

  it('suporta intervalo de datas (De — Até), ordena datas invertidas e formata no relatório e CSV', () => {
    const etiquetas: EtiquetaWorklabExtraida[] = [
      {
        codigo_etiqueta: '15817499',
        atendimento_id: '158174',
        paciente: 'MARIA INTERVALO',
        data_nascimento: '01/01/1990',
        unidade_sigla: 'BRE',
        material: 'roxo',
        exames: ['HEM'],
        quantidade_tubos: 1,
      },
    ];

    const rel = executarComparacaoSequencialPura({
      etiquetas,
      codigosCadastradosAmostras: new Set(),
      dataReferenciaIso: '2026-12-31',
      dataFimIso: '2026-12-28',
      ignorarMatriz: true,
    });

    expect(rel.data_inicio).toBe('2026-12-28');
    expect(rel.data_fim).toBe('2026-12-31');
    expect(rel.data_referencia).toBe('2026-12-28 a 2026-12-31');

    const csv = gerarCsvRelatorioPendencias(rel);
    expect(csv).toContain('28/12/2026 a 31/12/2026');
  });

  it('contabiliza total real de etiquetas/tubos e detecta pendência parcial quando faltam tubos do mesmo código', () => {
    const etiquetas: EtiquetaWorklabExtraida[] = [
      {
        codigo_etiqueta: '15820101',
        atendimento_id: '158201',
        paciente: 'DANIEL ALVES',
        data_nascimento: '08/06/1992',
        unidade_sigla: 'MTZ',
        material: 'amarelo/soro',
        exames: ['TROP', 'PCR'],
        quantidade_tubos: 2,
      },
      {
        codigo_etiqueta: '15820137',
        atendimento_id: '158201',
        paciente: 'DANIEL ALVES',
        data_nascimento: '08/06/1992',
        unidade_sigla: 'MTZ',
        material: 'roxo',
        exames: ['HG'],
        quantidade_tubos: 1,
      },
    ];

    // 15820101 teve apenas 1 de 2 tubos cadastrado; 15820137 teve 1 de 1 cadastrado
    const rel = executarComparacaoSequencialPura({
      etiquetas,
      codigosCadastradosAmostras: new Map([
        ['15820101', 1],
        ['15820137', 1],
      ]),
      dataReferenciaIso: '2026-12-31',
      ignorarMatriz: false,
    });

    expect(rel.total_tubos_considerados).toBe(3);
    expect(rel.total_etiquetas_consideradas).toBe(2);
    expect(rel.total_tubos_cadastrados).toBe(2);
    expect(rel.total_tubos_pendentes).toBe(1);
    expect(rel.unidades[0].etiquetas_pendentes[0].codigo_etiqueta).toBe('15820101');
    expect(rel.unidades[0].etiquetas_pendentes[0].quantidade_tubos).toBe(1);
  });

  it('rejeita siglas de material como SANTOT no campo paciente e herda o nome completo pelo atendimento_id', () => {
    const consolidadas = consolidarEtiquetasExtraidas([
      {
        codigo_etiqueta: '145427375903',
        atendimento_id: '158199',
        paciente: 'SANTOT',
        data_nascimento: '01/07/1956',
        unidade_sigla: '',
        material: 'SANTOT',
        exames: ['FRHEM', 'HEMA1'],
        quantidade_tubos: 1,
      },
      {
        codigo_etiqueta: '15819901',
        atendimento_id: '158199',
        paciente: 'JOSE CARLOS DA SILVA',
        data_nascimento: '01/07/1956',
        unidade_sigla: 'MTZ',
        material: 'amarelo/soro',
        exames: ['TSH'],
        quantidade_tubos: 1,
      },
    ]);

    const apoio = consolidadas.find((e) => e.codigo_etiqueta === '145427375903');
    expect(apoio?.paciente).toBe('JOSE CARLOS DA SILVA');
    expect(apoio?.unidade_sigla).toBe('MTZ');
  });

  it('identifica a unidade de etiquetas apenas terceirizadas (sem Uni:) pela vizinhança de páginas ou unidade única do PDF', () => {
    const consolidadas = consolidarEtiquetasExtraidas([
      {
        pagina: 10,
        codigo_etiqueta: '15820101',
        atendimento_id: '158201',
        paciente: 'DANIEL ALVES',
        data_nascimento: '08/06/1992',
        unidade_sigla: 'BRE',
        material: 'amarelo/soro',
        exames: ['TROP'],
        quantidade_tubos: 1,
      },
      {
        pagina: 11,
        codigo_etiqueta: '145427401301',
        atendimento_id: '158202',
        paciente: '',
        data_nascimento: '',
        unidade_sigla: '',
        material: 'FRHEM',
        exames: ['HEMA1'],
        quantidade_tubos: 1,
      },
      {
        pagina: 12,
        codigo_etiqueta: '15820301',
        atendimento_id: '158203',
        paciente: 'MARIA BREJINHO',
        data_nascimento: '01/01/1980',
        unidade_sigla: 'BRE',
        material: 'roxo',
        exames: ['HEM'],
        quantidade_tubos: 1,
      },
      {
        pagina: 30,
        codigo_etiqueta: '15825001',
        atendimento_id: '158250',
        paciente: 'CARLOS CONDADO',
        data_nascimento: '02/02/1985',
        unidade_sigla: 'CON',
        material: 'roxo',
        exames: ['HEM'],
        quantidade_tubos: 1,
      },
    ]);

    const terceirizada = consolidadas.find((e) => e.codigo_etiqueta === '145427401301');
    expect(terceirizada?.unidade_sigla).toBe('BRE');
  });

  it('rejeita códigos de apoio como U113 no campo unidade_sigla e herda a unidade real do PDF', () => {
    const consolidadas = consolidarEtiquetasExtraidas([
      {
        pagina: 1,
        codigo_etiqueta: '15817901',
        atendimento_id: '158179',
        paciente: 'DIEGO NOBREGA FERREIRA',
        data_nascimento: '09/11/1993',
        unidade_sigla: 'MTZ',
        material: 'amarelo/soro',
        exames: ['TSH'],
        quantidade_tubos: 1,
      },
      {
        pagina: 2,
        codigo_etiqueta: '145422611401',
        atendimento_id: '158181',
        paciente: 'MARIA DE LOURDES',
        data_nascimento: '',
        unidade_sigla: 'U113',
        material: 'U113',
        exames: ['BIOP'],
        quantidade_tubos: 1,
      },
    ]);

    const apoio = consolidadas.find((e) => e.codigo_etiqueta === '145422611401');
    expect(apoio?.unidade_sigla).toBe('MTZ');
  });
});
