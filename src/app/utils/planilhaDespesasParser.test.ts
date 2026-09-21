import { describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  formatarDataExcel,
  parsearMoedaExcel,
  processarPlanilhaDespesas,
  filtrarDespesasImportacao,
} from './planilhaDespesasParser';

describe('planilhaDespesasParser', () => {
  it('converte valores monetários corretamente', () => {
    expect(parsearMoedaExcel(350)).toBe(350);
    expect(parsearMoedaExcel('350')).toBe(350);
    expect(parsearMoedaExcel('R$ 440,00')).toBe(440);
    expect(parsearMoedaExcel('R$ 1.250,50')).toBe(1250.5);
    expect(parsearMoedaExcel(' 49,90 ')).toBe(49.9);
    expect(parsearMoedaExcel('')).toBeNull();
    expect(parsearMoedaExcel(null)).toBeNull();
  });

  it('formata datas seriais e strings do Excel para YYYY-MM-DD', () => {
    // 45672 = 15/01/2025
    expect(formatarDataExcel(45672)).toBe('2025-01-15');
    // String DD/MM/YYYY
    expect(formatarDataExcel('15/03/2024')).toBe('2024-03-15');
    // Erro de digitação comum no modelo
    expect(formatarDataExcel('14/102025')).toBe('2025-10-14');
    // Fallback se inválido
    expect(formatarDataExcel('texto_invalido', 4, 2024)).toBe('2024-05-15');
  });

  it('processa a planilha modelo TABELA DE DESPESAS.xlsx com sucesso', () => {
    const caminhoModelo = 'C:\\Users\\Usuário\\Downloads\\NFSYSTEM\\MODELO DESPESAS\\TABELA DE DESPESAS.xlsx';
    if (!fs.existsSync(caminhoModelo)) {
      console.warn('Arquivo modelo não encontrado no caminho local, pulando teste do arquivo real.');
      return;
    }

    const buffer = fs.readFileSync(caminhoModelo);
    const resultado = processarPlanilhaDespesas(buffer);

    expect(resultado.todasDespesas.length).toBeGreaterThan(150);
    expect(resultado.formatoDetectado).toBe('matriz_semestral');
    expect(resultado.tiposDisponiveis).toContain('ALUGUEL');
    expect(resultado.tiposDisponiveis).toContain('ENERGIA');
    expect(resultado.tiposDisponiveis).toContain('INTERNET');

    // Verifica unidades canônicas detectadas
    expect(resultado.unidadesDisponiveis.some((u) => u.toLowerCase().includes('cacimba'))).toBe(true);
    expect(resultado.unidadesDisponiveis.some((u) => u.toLowerCase().includes('matriz'))).toBe(true);
    expect(resultado.unidadesDisponiveis.some((u) => u.toLowerCase().includes('condado'))).toBe(true);

    // Valida propriedades de uma despesa extraída
    const primeira = resultado.todasDespesas[0];
    expect(primeira).toHaveProperty('idTemporario');
    expect(primeira).toHaveProperty('tipo');
    expect(primeira).toHaveProperty('unidade');
    expect(primeira).toHaveProperty('valor');
    expect(primeira.valor).toBeGreaterThan(0);
    expect(primeira.data_transacao).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(primeira.competencia).toMatch(/^\d{4}-\d{2}$/);
  });

  it('filtra corretamente pelas 3 etapas (Datas, Unidades e Tipos)', () => {
    const mockDespesas = [
      {
        idTemporario: '1',
        tipo: 'ALUGUEL',
        unidade: 'Matriz',
        valor: 1000,
        data_transacao: '2024-01-10',
        descricao: 'Aluguel Matriz Jan',
      },
      {
        idTemporario: '2',
        tipo: 'ALUGUEL',
        unidade: 'Condado',
        valor: 500,
        data_transacao: '2024-02-15',
        descricao: 'Aluguel Condado Fev',
      },
      {
        idTemporario: '3',
        tipo: 'ENERGIA',
        unidade: 'Matriz',
        valor: 300,
        data_transacao: '2024-03-20',
        descricao: 'Energia Matriz Mar',
      },
      {
        idTemporario: '4',
        tipo: 'INTERNET',
        unidade: 'Catingueira',
        valor: 100,
        data_transacao: '2024-07-05',
        descricao: 'Internet Catingueira Jul',
      },
    ];

    // 1. Filtrar por período (Etapa 1)
    const porPeriodo = filtrarDespesasImportacao(mockDespesas, {
      dataInicio: '2024-01-01',
      dataFim: '2024-03-31',
    });
    expect(porPeriodo.map((d) => d.idTemporario)).toEqual(['1', '2', '3']);

    // 2. Filtrar por período + unidades (Etapa 2)
    const porUnidades = filtrarDespesasImportacao(mockDespesas, {
      dataInicio: '2024-01-01',
      dataFim: '2024-03-31',
      unidades: ['Matriz'],
    });
    expect(porUnidades.map((d) => d.idTemporario)).toEqual(['1', '3']);

    // 3. Filtrar por período + unidades + tipos (Etapa 3)
    const porTipos = filtrarDespesasImportacao(mockDespesas, {
      dataInicio: '2024-01-01',
      dataFim: '2024-03-31',
      unidades: ['Matriz'],
      tipos: ['ENERGIA'],
    });
    expect(porTipos.map((d) => d.idTemporario)).toEqual(['3']);
  });
});
