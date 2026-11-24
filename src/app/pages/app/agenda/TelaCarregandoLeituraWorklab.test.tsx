import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { TelaCarregandoLeituraWorklab } from './TelaCarregandoLeituraWorklab';

describe('TelaCarregandoLeituraWorklab', () => {
  afterEach(() => {
    vi.clearAllTimers();
  });
  it('não renderiza nada quando visivel=false', () => {
    const { container } = render(<TelaCarregandoLeituraWorklab visivel={false} />);
    expect(container.firstChild).toBeNull();
  });

  it('renderiza o overlay de carregamento quando visivel=true com texto de scanner e etapas', () => {
    render(
      <TelaCarregandoLeituraWorklab
        visivel={true}
        imagemPreviewUrl="blob:http://localhost/test-print.png"
        nomeArquivo="print_worklab_teste.png"
      />
    );

    expect(screen.getByText('Lendo Dados do Worklab via IA')).toBeInTheDocument();
    expect(screen.getByText('Ctrl + V Detectado com Sucesso')).toBeInTheDocument();
    expect(screen.getByText('1. Captura do print do computador')).toBeInTheDocument();
    expect(screen.getByText('2. Extração de Paciente, Fichário, CPF e Exames')).toBeInTheDocument();
    expect(screen.getByText('3. Mapeamento de Endereço e Rotas GPS (Waze/Maps)')).toBeInTheDocument();
    expect(screen.getByAltText('Print Worklab em Análise')).toBeInTheDocument();
    expect(screen.getByText('print_worklab_teste.png')).toBeInTheDocument();
  });
});
