import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import SelectDigitavel from './SelectDigitavel';

describe('SelectDigitavel', () => {
  const options = ['Matriz', 'Filial 01', 'Filial 02 - Juazeiro', 'Depósito Central'];

  it('renderiza o label e o input com o valor inicial', () => {
    const onChange = vi.fn();
    render(
      <SelectDigitavel
        id="teste-unidade"
        label="Unidade"
        value="Matriz"
        onChange={onChange}
        options={options}
      />
    );

    expect(screen.getByLabelText('Unidade')).toBeInTheDocument();
    const input = screen.getByLabelText('Unidade') as HTMLInputElement;
    expect(input.value).toBe('Matriz');
  });

  it('permite digitar livremente e dispara onChange a cada caractere', () => {
    const onChange = vi.fn();
    render(
      <SelectDigitavel
        id="teste-unidade"
        label="Unidade"
        value=""
        onChange={onChange}
        options={options}
      />
    );

    const input = screen.getByLabelText('Unidade');
    fireEvent.change(input, { target: { value: 'Juazeiro' } });

    expect(onChange).toHaveBeenCalledWith('Juazeiro');
  });

  it('abre o dropdown com as opções ao focar ou clicar no botão de expandir', () => {
    const onChange = vi.fn();
    render(
      <SelectDigitavel
        id="teste-unidade"
        label="Unidade"
        value=""
        onChange={onChange}
        options={options}
      />
    );

    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

    const expandBtn = screen.getByLabelText('Expandir opções');
    fireEvent.click(expandBtn);

    expect(screen.getByRole('listbox')).toBeInTheDocument();
    expect(screen.getByText('Matriz')).toBeInTheDocument();
    expect(screen.getByText('Filial 01')).toBeInTheDocument();
  });

  it('filtra as opções conforme a digitação do usuário (insensível a maiúsculas e acentos)', () => {
    const onChange = vi.fn();
    render(
      <SelectDigitavel
        id="teste-unidade"
        label="Unidade"
        value=""
        onChange={onChange}
        options={options}
      />
    );

    const input = screen.getByLabelText('Unidade');
    // Digita "deposito" sem acento
    fireEvent.change(input, { target: { value: 'deposito' } });

    expect(screen.getByRole('listbox')).toBeInTheDocument();
    expect(screen.getByText('Depósito Central')).toBeInTheDocument();
    expect(screen.queryByText('Matriz')).not.toBeInTheDocument();
  });

  it('seleciona uma opção ao clicar nela e fecha o dropdown', () => {
    const onChange = vi.fn();
    render(
      <SelectDigitavel
        id="teste-unidade"
        label="Unidade"
        value=""
        onChange={onChange}
        options={options}
      />
    );

    const expandBtn = screen.getByLabelText('Expandir opções');
    fireEvent.click(expandBtn);

    const opt = screen.getByText('Filial 02 - Juazeiro');
    fireEvent.click(opt);

    expect(onChange).toHaveBeenCalledWith('Filial 02 - Juazeiro');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('limpa o campo ao clicar no botão X', () => {
    const onChange = vi.fn();
    render(
      <SelectDigitavel
        id="teste-unidade"
        label="Unidade"
        value="Matriz"
        onChange={onChange}
        options={options}
      />
    );

    const clearBtn = screen.getByLabelText('Limpar');
    expect(clearBtn).toBeInTheDocument();

    fireEvent.click(clearBtn);
    expect(onChange).toHaveBeenCalledWith('');
  });

  it('permite navegação por teclado (Enter para selecionar opção destacada)', () => {
    const onChange = vi.fn();
    render(
      <SelectDigitavel
        id="teste-unidade"
        label="Unidade"
        value=""
        onChange={onChange}
        options={options}
      />
    );

    const input = screen.getByLabelText('Unidade');
    // Seta para baixo abre o dropdown
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(screen.getByRole('listbox')).toBeInTheDocument();

    // Pressiona Enter para escolher a primeira opção destacada
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith('Matriz');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });
});
