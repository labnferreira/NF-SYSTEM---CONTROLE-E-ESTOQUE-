import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import PainelQualidadeIaGrupos from './PainelQualidadeIaGrupos';
import * as iaGruposService from '../services/iaGruposService';

vi.mock('../services/iaGruposService', () => ({
  obterMetricasIaGrupos: vi.fn(),
}));

describe('PainelQualidadeIaGrupos Component', () => {
  const metricasMock = {
    sucesso: true,
    tenantId: 'matriz-alpha',
    totalMemorizados: 42,
    totalClassificacoes: 100,
    taxaAceitacao: 98.5,
    coberturaAutomatica: 92.0,
    acuraciaEstimada: 99.2,
    distribuicaoCamadas: {
      memoria: 65,
      lexical: 20,
      vetorial: 10,
      llm: 5,
    },
    ultimasAuditorias: [
      {
        id: 'aud-1',
        dataHora: '2026-10-13T10:00:00.000Z',
        descricao: 'SERINGA DESCARTAVEL 5ML LUER LOCK',
        grupoSugeridoNome: 'SERINGAS DESCARTAVEIS',
        grupoFinalNome: 'SERINGAS DESCARTAVEIS',
        confianca: 0.98,
        camada: 'memoria' as const,
        faixa: 'auto' as const,
        status: 'confirmado' as const,
      },
      {
        id: 'aud-2',
        dataHora: '2026-10-13T10:05:00.000Z',
        descricao: 'EQUIPO MACROGOTAS C/ INJETOR LATERAL',
        grupoSugeridoNome: 'EQUIPOS SIMPLES',
        grupoFinalNome: 'EQUIPOS MACROGOTAS',
        confianca: 0.72,
        camada: 'vetorial' as const,
        faixa: 'sugestao' as const,
        status: 'trocado' as const,
      },
    ],
    sugestoesNovosGrupos: [
      {
        nomeSugerido: 'COLETORES PERFUROCORTANTES',
        ocorrencias: 5,
        exemploDescricao: 'COLETOR PERFUROCORTANTE 7 LITROS',
      },
    ],
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renderiza os KPIs principais com dados retornados pelo serviço', async () => {
    vi.mocked(iaGruposService.obterMetricasIaGrupos).mockResolvedValue(metricasMock);

    render(<PainelQualidadeIaGrupos />);

    await waitFor(() => {
      expect(screen.getByText('99.2%')).toBeInTheDocument();
      expect(screen.getByText('92%')).toBeInTheDocument();
      expect(screen.getByText('42')).toBeInTheDocument();
      expect(screen.getByText('98.5%')).toBeInTheDocument();
    });

    expect(screen.getByText('Meta ≥ 98%')).toBeInTheDocument();
    expect(screen.getByText('SERINGA DESCARTAVEL 5ML LUER LOCK')).toBeInTheDocument();
    expect(screen.getByText('EQUIPO MACROGOTAS C/ INJETOR LATERAL')).toBeInTheDocument();
  });

  it('filtra itens da auditoria ao clicar nos botões de filtro', async () => {
    vi.mocked(iaGruposService.obterMetricasIaGrupos).mockResolvedValue(metricasMock);

    render(<PainelQualidadeIaGrupos />);

    await waitFor(() => {
      expect(screen.getByText('SERINGA DESCARTAVEL 5ML LUER LOCK')).toBeInTheDocument();
    });

    const btnAjustados = screen.getByRole('button', { name: /Ajustados/i });
    fireEvent.click(btnAjustados);

    expect(screen.queryByText('SERINGA DESCARTAVEL 5ML LUER LOCK')).not.toBeInTheDocument();
    expect(screen.getByText('EQUIPO MACROGOTAS C/ INJETOR LATERAL')).toBeInTheDocument();
  });

  it('chama onCriarGrupoSugerido ao clicar em "Criar este grupo agora"', async () => {
    vi.mocked(iaGruposService.obterMetricasIaGrupos).mockResolvedValue(metricasMock);
    const criarGrupoMock = vi.fn();

    render(<PainelQualidadeIaGrupos onCriarGrupoSugerido={criarGrupoMock} />);

    await waitFor(() => {
      expect(screen.getByText('COLETORES PERFUROCORTANTES')).toBeInTheDocument();
    });

    const btnCriar = screen.getByRole('button', { name: /Criar este grupo agora/i });
    fireEvent.click(btnCriar);

    expect(criarGrupoMock).toHaveBeenCalledWith('COLETORES PERFUROCORTANTES');
  });
});
