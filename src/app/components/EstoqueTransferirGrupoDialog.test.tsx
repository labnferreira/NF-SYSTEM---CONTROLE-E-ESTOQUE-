import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import EstoqueTransferirGrupoDialog from './EstoqueTransferirGrupoDialog';
import type { EstoqueGrupo, EstoqueConfiguracaoItem } from '../utils/estoqueConfiguracoesApi';

describe('EstoqueTransferirGrupoDialog', () => {
  const grupoOrigem: EstoqueGrupo = {
    id: 'grp-origem-1',
    nome: 'Agulhas 25x7',
    descricao: 'Agulhas descartáveis padrão',
    classificacao: 'Descartáveis',
    estoqueMinimo: 50,
    palavrasChave: ['agulha', '25x7', 'descartavel'],
  };

  const grupoDestino1: EstoqueGrupo = {
    id: 'grp-destino-1',
    nome: 'Seringas e Agulhas',
    descricao: 'Linha completa de aplicação',
    classificacao: 'Descartáveis',
    estoqueMinimo: 100,
    palavrasChave: ['seringa'],
  };

  const grupoDestino2: EstoqueGrupo = {
    id: 'grp-destino-2',
    nome: 'Tubos Vacutainer',
    descricao: 'Tubos de coleta a vácuo',
    classificacao: 'Coleta',
    estoqueMinimo: 80,
    palavrasChave: [],
  };

  const itensCatalogo: EstoqueConfiguracaoItem[] = [
    {
      id: 'item-1',
      codigo: 'AG-01',
      produto: 'Agulha Hipodérmica 25x7',
      apresentacao: 'CX',
      qtdPorApresentacao: 100,
      unidadesPorConteudo: 'UN',
      grupoId: 'grp-origem-1',
    },
    {
      id: 'item-2',
      codigo: 'TB-01',
      produto: 'Tubo Tampa Roxa',
      apresentacao: 'CX',
      qtdPorApresentacao: 100,
      unidadesPorConteudo: 'UN',
      grupoId: 'grp-destino-2',
    },
  ];

  const produtosBase = [
    {
      id: 'prod-1',
      codigo: 'AG-01',
      nome: 'Agulha Hipodérmica 25x7',
      classificacao: 'Descartáveis',
      unidade: 'CX',
      categoria: 'Materiais',
      fornecedor: 'BD',
      localizacao: 'A-1',
      qtdDisponivel: 10,
      grupoId: 'grp-origem-1',
    },
  ];

  it('renderiza o diálogo com o grupo de origem, itens vinculados e opções de destino', () => {
    render(
      <EstoqueTransferirGrupoDialog
        open={true}
        onOpenChange={vi.fn()}
        grupoOrigem={grupoOrigem}
        grupos={[grupoOrigem, grupoDestino1, grupoDestino2]}
        itensCatalogo={itensCatalogo}
        produtosBase={produtosBase}
        canManageStock={true}
        onConfirmarTransferencia={vi.fn()}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Unificar grupo' })).toBeInTheDocument();
    expect(screen.getByText('Agulhas 25x7')).toBeInTheDocument();
    expect(screen.getByText(/2 itens vinculados/i)).toBeInTheDocument();

    const select = screen.getByRole('combobox');
    expect(select).toBeInTheDocument();
    // Não deve conter o próprio grupo de origem nas opções
    expect(screen.queryByRole('option', { name: /^Agulhas 25x7/ })).not.toBeInTheDocument();
    expect(screen.getByRole('option', { name: /Seringas e Agulhas/ })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /Tubos Vacutainer/ })).toBeInTheDocument();
  });

  it('permite selecionar grupo destino e confirmar unificação com mesclagem de palavras-chave', async () => {
    const onConfirmarTransferenciaMock = vi.fn().mockResolvedValue(undefined);
    const onOpenChangeMock = vi.fn();

    render(
      <EstoqueTransferirGrupoDialog
        open={true}
        onOpenChange={onOpenChangeMock}
        grupoOrigem={grupoOrigem}
        grupos={[grupoOrigem, grupoDestino1, grupoDestino2]}
        itensCatalogo={itensCatalogo}
        produtosBase={produtosBase}
        canManageStock={true}
        onConfirmarTransferencia={onConfirmarTransferenciaMock}
      />,
    );

    const select = screen.getByRole('combobox');
    fireEvent.change(select, { target: { value: 'grp-destino-1' } });

    // Verifica se exibiu o quadro informativo de impacto
    expect(screen.getByText(/Como funcionará a unificação/i)).toBeInTheDocument();
    expect(screen.getByText(/excluído permanentemente/i)).toBeInTheDocument();

    const btnConfirmar = screen.getByRole('button', { name: 'Confirmar unificação' });
    expect(btnConfirmar).not.toBeDisabled();
    fireEvent.click(btnConfirmar);

    expect(onConfirmarTransferenciaMock).toHaveBeenCalledWith({
      grupoOrigemId: 'grp-origem-1',
      grupoDestinoId: 'grp-destino-1',
      mesclarPalavrasChave: true,
    });
  });

  it('permite desmarcar a incorporação de palavras-chave antes de confirmar', async () => {
    const onConfirmarTransferenciaMock = vi.fn().mockResolvedValue(undefined);

    render(
      <EstoqueTransferirGrupoDialog
        open={true}
        onOpenChange={vi.fn()}
        grupoOrigem={grupoOrigem}
        grupos={[grupoOrigem, grupoDestino1, grupoDestino2]}
        itensCatalogo={itensCatalogo}
        produtosBase={produtosBase}
        canManageStock={true}
        onConfirmarTransferencia={onConfirmarTransferenciaMock}
      />,
    );

    const select = screen.getByRole('combobox');
    fireEvent.change(select, { target: { value: 'grp-destino-1' } });

    const checkboxPalavras = screen.getByRole('checkbox');
    expect(checkboxPalavras).toBeChecked();
    fireEvent.click(checkboxPalavras);
    expect(checkboxPalavras).not.toBeChecked();

    const btnConfirmar = screen.getByRole('button', { name: 'Confirmar unificação' });
    fireEvent.click(btnConfirmar);

    expect(onConfirmarTransferenciaMock).toHaveBeenCalledWith({
      grupoOrigemId: 'grp-origem-1',
      grupoDestinoId: 'grp-destino-1',
      mesclarPalavrasChave: false,
    });
  });
});
