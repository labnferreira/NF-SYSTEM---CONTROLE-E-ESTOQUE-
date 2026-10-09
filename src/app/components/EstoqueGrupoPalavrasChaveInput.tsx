import React, { useEffect, useState } from 'react';
import { normalizarPalavrasChave } from '../utils/estoqueConfiguracoesApi';

type EstoqueGrupoPalavrasChaveInputProps = {
  palavrasChave?: string[] | string;
  onChange: (palavras: string[]) => void;
  disabled?: boolean;
  onFlushRef?: { current: (() => string[]) | null };
};

export default function EstoqueGrupoPalavrasChaveInput({
  palavrasChave,
  onChange,
  disabled = false,
  onFlushRef,
}: EstoqueGrupoPalavrasChaveInputProps) {
  const [textoAtual, setTextoAtual] = useState('');
  const tags = normalizarPalavrasChave(palavrasChave);

  const flushPending = (): string[] => {
    if (!textoAtual.trim()) return tags;
    const novas = normalizarPalavrasChave(textoAtual);
    if (novas.length === 0) return tags;

    const mapaExistentes = new Set(
      tags.map((t) =>
        t
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase(),
      ),
    );

    const atualizadas = [...tags];
    for (const nova of novas) {
      const chave = nova
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
      if (!mapaExistentes.has(chave)) {
        mapaExistentes.add(chave);
        atualizadas.push(nova);
      }
    }

    setTextoAtual('');
    if (atualizadas.length > tags.length) {
      onChange(atualizadas);
    }
    return atualizadas;
  };

  useEffect(() => {
    if (onFlushRef) {
      onFlushRef.current = flushPending;
    }
  });

  const adicionarPalavras = (texto: string) => {
    if (!texto.trim()) return;
    const novas = normalizarPalavrasChave(texto);
    if (novas.length === 0) return;

    const mapaExistentes = new Set(
      tags.map((t) =>
        t
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase(),
      ),
    );

    const atualizadas = [...tags];
    for (const nova of novas) {
      const chave = nova
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
      if (!mapaExistentes.has(chave)) {
        mapaExistentes.add(chave);
        atualizadas.push(nova);
      }
    }

    if (atualizadas.length > tags.length) {
      onChange(atualizadas);
    }
    setTextoAtual('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',' || e.key === 'Tab') {
      if (textoAtual.trim()) {
        e.preventDefault();
        adicionarPalavras(textoAtual);
      }
    } else if (e.key === 'Backspace' && !textoAtual && tags.length > 0) {
      e.preventDefault();
      const novasTags = tags.slice(0, -1);
      onChange(novasTags);
    }
  };

  const removerTag = (tagParaRemover: string) => {
    if (disabled) return;
    const chaveRemover = tagParaRemover
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
    const novasTags = tags.filter(
      (t) =>
        t
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase() !== chaveRemover,
    );
    onChange(novasTags);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label htmlFor="input-palavras-chave-grupo" className="block text-sm font-medium text-gray-700 flex items-center gap-1.5 flex-wrap">
          <span>Palavras-chave do grupo</span>
          <span className="text-[11px] font-semibold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-full border border-blue-200">
            Estoque • Adicionar Produto • Saída
          </span>
        </label>
        {tags.length > 0 && !disabled && (
          <button
            type="button"
            onClick={() => onChange([])}
            className="text-[11px] text-gray-400 hover:text-red-600 transition cursor-pointer"
            title="Limpar todas as palavras-chave"
          >
            Limpar todas
          </button>
        )}
      </div>

      <div
        className={`w-full p-2 border border-[#E5E8F0] rounded-xl bg-white text-sm focus-within:ring-2 focus-within:ring-[#4169E1]/30 focus-within:border-[#4169E1] transition flex flex-wrap items-center gap-1.5 min-h-[44px] ${
          disabled ? 'bg-gray-100 opacity-70' : ''
        }`}
      >
        {tags.map((tag) => (
          <span
            key={tag}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-blue-50 text-blue-800 border border-blue-200 shadow-2xs group max-w-full"
          >
            <span className="break-all">{tag}</span>
            {!disabled && (
              <button
                type="button"
                onClick={() => removerTag(tag)}
                className="text-blue-400 hover:text-blue-800 font-bold focus:outline-hidden cursor-pointer leading-none text-sm shrink-0"
                aria-label={`Remover palavra-chave ${tag}`}
              >
                ×
              </button>
            )}
          </span>
        ))}

        <input
          id="input-palavras-chave-grupo"
          type="text"
          value={textoAtual}
          onChange={(e) => {
            const val = e.target.value;
            if (val.includes(',')) {
              adicionarPalavras(val);
            } else {
              setTextoAtual(val);
            }
          }}
          onKeyDown={handleKeyDown}
          onBlur={() => {
            if (textoAtual.trim()) {
              adicionarPalavras(textoAtual);
            }
          }}
          disabled={disabled}
          placeholder={tags.length === 0 ? 'Ex: citrato, azul, coagulação, tubo (pressione Enter ou vírgula)' : 'Adicionar mais...'}
          className="flex-1 min-w-[160px] bg-transparent text-sm text-[#1D2939] placeholder-gray-400 outline-none disabled:bg-transparent"
        />

        {textoAtual.trim() && !disabled && (
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              adicionarPalavras(textoAtual);
            }}
            className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-[#4169E1] text-white hover:bg-[#3558C8] cursor-pointer transition shadow-2xs"
            title="Adicionar palavra-chave"
          >
            + Adicionar
          </button>
        )}
      </div>

      <p className="text-[11px] text-gray-500 leading-relaxed">
        Digite palavras ou sinônimos que facilitem localizar os produtos deste grupo ao pesquisar no <strong>Estoque</strong>, na tela de <strong>Adicionar Produto</strong> e ao registrar <strong>Saída</strong>.
      </p>
    </div>
  );
}
