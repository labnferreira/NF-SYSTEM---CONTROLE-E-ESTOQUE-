import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import EstoqueGrupoPalavrasChaveInput from './EstoqueGrupoPalavrasChaveInput';

describe('EstoqueGrupoPalavrasChaveInput', () => {
  it('renderiza as tags existentes e permite adicionar novas tags pressionando Enter ou vírgula', () => {
    const onChangeMock = vi.fn();

    render(
      <EstoqueGrupoPalavrasChaveInput
        palavrasChave={['luva', 'nitrílica']}
        onChange={onChangeMock}
      />,
    );

    // Deve exibir as tags
    expect(screen.getByText('luva')).toBeInTheDocument();
    expect(screen.getByText('nitrílica')).toBeInTheDocument();

    const input = screen.getByPlaceholderText('Adicionar mais...');

    // Digita e aperta Enter
    fireEvent.change(input, { target: { value: 'descartável' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(onChangeMock).toHaveBeenCalledWith(['luva', 'nitrílica', 'descartável']);

    // Digita com vírgula
    fireEvent.change(input, { target: { value: 'proteção, biológica' } });
    expect(onChangeMock).toHaveBeenCalledWith(['luva', 'nitrílica', 'proteção', 'biológica']);
  });

  it('permite remover uma tag clicando no botão de fechar', () => {
    const onChangeMock = vi.fn();

    render(
      <EstoqueGrupoPalavrasChaveInput
        palavrasChave={['álcool 70%', 'antisséptico']}
        onChange={onChangeMock}
      />,
    );

    const removeBtn = screen.getByLabelText('Remover palavra-chave álcool 70%');
    fireEvent.click(removeBtn);

    expect(onChangeMock).toHaveBeenCalledWith(['antisséptico']);
  });

  it('não adiciona palavras-chave duplicadas ignorando acentos', () => {
    const onChangeMock = vi.fn();

    render(
      <EstoqueGrupoPalavrasChaveInput
        palavrasChave={['álcool 70%']}
        onChange={onChangeMock}
      />,
    );

    const input = screen.getByPlaceholderText('Adicionar mais...');
    fireEvent.change(input, { target: { value: 'Alcool 70%' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    // Não deve chamar onChange pois é duplicado
    expect(onChangeMock).not.toHaveBeenCalled();
  });
});
