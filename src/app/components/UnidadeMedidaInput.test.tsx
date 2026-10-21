import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import UnidadeMedidaInput from './UnidadeMedidaInput';

describe('UnidadeMedidaInput', () => {
  it('renderiza o input com datalist associado e placeholder correto', () => {
    const onChangeMock = vi.fn();
    render(
      <UnidadeMedidaInput
        value="UN"
        onChange={onChangeMock}
        listId="test-unidades-list"
        placeholder="Ex: UN, CX, ML, L, KG"
      />,
    );

    const input = screen.getByPlaceholderText('Ex: UN, CX, ML, L, KG');
    expect(input).toBeInTheDocument();
    expect(input).toHaveValue('UN');
    expect(input).toHaveAttribute('list', 'test-unidades-list');

    const datalist = document.getElementById('test-unidades-list');
    expect(datalist).toBeInTheDocument();
    expect(datalist?.querySelector('option[value="UN"]')).toBeInTheDocument();
    expect(datalist?.querySelector('option[value="ML"]')).toBeInTheDocument();
    expect(datalist?.querySelector('option[value="KT"]')).toBeInTheDocument();
  });

  it('converte o valor digitado para maiúsculo ao disparar onChange', () => {
    const onChangeMock = vi.fn();
    render(
      <UnidadeMedidaInput
        value=""
        onChange={onChangeMock}
        placeholder="Ex: UN, CX, ML, L, KG"
      />,
    );

    const input = screen.getByPlaceholderText('Ex: UN, CX, ML, L, KG');
    fireEvent.change(input, { target: { value: 'kt' } });

    expect(onChangeMock).toHaveBeenCalledWith('KT');
  });
});
