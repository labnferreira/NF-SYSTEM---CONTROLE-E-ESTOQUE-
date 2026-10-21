import React, { useId } from 'react';
import { UNIDADES_MEDIDA_OPCOES, obterNomeUnidadeMedida } from '../utils/estoqueConfiguracoesApi';

export interface UnidadeMedidaInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'> {
  value: string;
  onChange: (value: string) => void;
  listId?: string;
  opcoesCustomizadas?: Array<{ sigla: string; nome: string }>;
}

/**
 * Componente padronizado de seleção e digitação de Unidade de Medida.
 * Utiliza input com datalist nativo para fornecer o dropdown rico com sigla em destaque
 * e nome explicativo entre parênteses, além de permitir digitação livre em maiúsculas.
 */
export default function UnidadeMedidaInput({
  value,
  onChange,
  disabled,
  placeholder = 'Ex: UN, CX, ML, L, KG',
  className = 'w-full px-3 py-2 border border-[#E5E8F0] rounded-xl bg-white text-sm font-semibold text-[#1D2939] focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:text-gray-500',
  listId,
  opcoesCustomizadas,
  ...props
}: UnidadeMedidaInputProps) {
  const generatedId = useId();
  const datalistId = listId || `unidades-medida-lista-${generatedId.replace(/:/g, '')}`;

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    onChange(e.target.value.toUpperCase());
  };

  // Garante que o valor atual digitado pelo usuário também esteja mapeado se não fizer parte do padrão
  const valorAtualUpper = String(value || '').trim().toUpperCase();
  const temValorAtualNaLista =
    !valorAtualUpper ||
    UNIDADES_MEDIDA_OPCOES.some((op) => op.sigla === valorAtualUpper) ||
    opcoesCustomizadas?.some((op) => op.sigla === valorAtualUpper);

  return (
    <>
      <input
        type="text"
        list={datalistId}
        value={value}
        onChange={handleChange}
        disabled={disabled}
        placeholder={placeholder}
        className={className}
        autoComplete="off"
        spellCheck={false}
        {...props}
      />
      <datalist id={datalistId}>
        {UNIDADES_MEDIDA_OPCOES.map((op) => (
          <option key={op.sigla} value={op.sigla}>
            {op.nome} ({op.sigla})
          </option>
        ))}
        {opcoesCustomizadas?.map((op) => (
          <option key={op.sigla} value={op.sigla}>
            {op.nome} ({op.sigla})
          </option>
        ))}
        {!temValorAtualNaLista && valorAtualUpper && (
          <option key={valorAtualUpper} value={valorAtualUpper}>
            {obterNomeUnidadeMedida(valorAtualUpper) || valorAtualUpper} ({valorAtualUpper})
          </option>
        )}
      </datalist>
    </>
  );
}
