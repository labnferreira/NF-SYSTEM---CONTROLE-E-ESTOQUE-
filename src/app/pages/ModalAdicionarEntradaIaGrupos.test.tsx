import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import ModalAdicionarEntrada from './ModalAdicionarEntrada';
import * as iaGruposService from '../services/iaGruposService';

vi.mock('../services/iaGruposService', () => ({
  sugerirGruposParaItens: vi.fn().mockResolvedValue({ sucesso: true, itens: [] }),
  enviarFeedbackGrupos: vi.fn().mockResolvedValue(true),
  checarDuplicidadeGrupo: vi.fn().mockResolvedValue({ temSimilar: false, similaridade: 0 }),
}));

describe('ModalAdicionarEntrada - Vínculo Automático com IA', () => {
  const gruposMock = [
    { id: 'grupo-padrao-agulha-23g', nome: 'Agulha 23G', classificacao: 'MAT' },
    { id: 'grupo-padrao-dextrose', nome: 'Dextrose', classificacao: 'REA' },
    { id: 'grupo-padrao-seringa-5-ml', nome: 'Seringa 5 ml', classificacao: 'MAT' },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('exibe o botão "Aceitar todas da IA" e preenche os grupos automaticamente ao clicar', async () => {
    vi.mocked(iaGruposService.sugerirGruposParaItens).mockResolvedValue({
      sucesso: true,
      itens: [
        {
          idx: 0,
          grupoId: 'grupo-padrao-agulha-23g',
          nomeGrupo: 'Agulha 23G',
          confianca: 0.95,
          faixa: 'auto',
          camada: 'lexical',
          top3: [],
          justificativa: 'Calibre 23G compatível',
        },
      ],
    });

    const atualizarGrupoMock = vi.fn();
    const produtosMock = [
      {
        codigo: '3340000314',
        cProd: '3340000314',
        nome: 'AGULHA HIP 25X0.6 23GX1 C/100 MEDIX',
        xProd: 'AGULHA HIP 25X0.6 23GX1 C/100 MEDIX',
        quantidade: 5,
        unidade: 'CX',
        grupoId: '',
      },
    ];

    render(
      <ModalAdicionarEntrada
        etapaModalAdicionarProduto={3}
        produtosLeitura={produtosMock}
        gruposPersonalizadosDisponiveis={gruposMock}
        atualizarGrupoProdutoLeitura={atualizarGrupoMock}
        canManageStock={true}
        setEtapaModalAdicionarProduto={vi.fn()}
      />
    );

    // Aguarda carregar as sugestões da IA
    await waitFor(() => {
      expect(screen.getByText(/Aceitar analise de/i)).toBeInTheDocument();
    });

    const botaoAceitar = screen.getByText(/Aceitar analise de/i);
    fireEvent.click(botaoAceitar);

    // Deve ter chamado a atualização com o grupo sugerido
    expect(atualizarGrupoMock).toHaveBeenCalledWith(
      0,
      expect.objectContaining({ cProd: '3340000314' }),
      'grupo-padrao-agulha-23g'
    );
  });
});
