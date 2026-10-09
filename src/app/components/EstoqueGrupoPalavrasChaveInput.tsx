import React, { useEffect, useState } from 'react';
import { normalizarPalavrasChave, quebrarFraseEmPalavrasChave } from '../utils/estoqueConfiguracoesApi';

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
  const [separarAutomaticamente, setSepararAutomaticamente] = useState(false);
  const tags = normalizarPalavrasChave(palavrasChave);

  const temFrasesCadastradas = tags.some((t) => t.trim().includes(' '));

  const mesclarNovasTags = (novas: string[]) => {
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
  };

  const flushPending = (): string[] => {
    if (!textoAtual.trim()) return tags;
    const novas = separarAutomaticamente
      ? quebrarFraseEmPalavrasChave(textoAtual)
      : normalizarPalavrasChave(textoAtual);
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

  const adicionarComoFrase = (texto: string) => {
    if (!texto.trim()) return;
    const novas = normalizarPalavrasChave(texto);
    mesclarNovasTags(novas);
    setTextoAtual('');
  };

  const adicionarSeparadoEmPalavras = (texto: string) => {
    if (!texto.trim()) return;
    const palavrasSeparadas = quebrarFraseEmPalavrasChave(texto);
    mesclarNovasTags(palavrasSeparadas);
    setTextoAtual('');
  };

  const separarTodasFrasesCadastradas = () => {
    if (disabled || tags.length === 0) return;
    const todasPalavras = quebrarFraseEmPalavrasChave(tags);
    onChange(todasPalavras);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === 'Tab') {
      if (textoAtual.trim()) {
        e.preventDefault();
        if (separarAutomaticamente) {
          adicionarSeparadoEmPalavras(textoAtual);
        } else {
          adicionarComoFrase(textoAtual);
        }
      }
    } else if (e.key === ',') {
      if (textoAtual.trim()) {
        e.preventDefault();
        adicionarComoFrase(textoAtual);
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

  const textoTemVariasPalavras = textoAtual.trim().includes(' ');

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <label htmlFor="input-palavras-chave-grupo" className="block text-sm font-medium text-gray-700 flex items-center gap-1.5 flex-wrap">
          <span>Palavras-chave do grupo</span>
          <span className="text-[11px] font-semibold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-full border border-blue-200">
            Estoque • Adicionar Produto • Saída
          </span>
        </label>
        <div className="flex items-center gap-2">
          {temFrasesCadastradas && !disabled && (
            <button
              type="button"
              onClick={separarTodasFrasesCadastradas}
              className="text-[11px] text-[#4169E1] hover:text-[#3558C8] font-semibold bg-blue-50/70 hover:bg-blue-100/70 px-2 py-0.5 rounded-md border border-blue-200 transition cursor-pointer flex items-center gap-1"
              title="Dividir frases já salvas em palavras-chave individuais"
            >
              <span>✂️</span> Separar frases em palavras
            </button>
          )}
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
              if (separarAutomaticamente) {
                adicionarSeparadoEmPalavras(val);
              } else {
                adicionarComoFrase(val);
              }
            } else {
              setTextoAtual(val);
            }
          }}
          onKeyDown={handleKeyDown}
          onBlur={() => {
            if (textoAtual.trim()) {
              if (separarAutomaticamente) {
                adicionarSeparadoEmPalavras(textoAtual);
              } else {
                adicionarComoFrase(textoAtual);
              }
            }
          }}
          disabled={disabled}
          placeholder={
            tags.length === 0
              ? 'Digite frases completas ou palavras (Ex: frasco para coleta de urina ou citrato, azul)...'
              : 'Adicionar mais...'
          }
          className="flex-1 min-w-[180px] bg-transparent text-sm text-[#1D2939] placeholder-gray-400 outline-none disabled:bg-transparent"
        />

        {textoAtual.trim() && !disabled && (
          <div className="flex items-center gap-1.5 shrink-0">
            {textoTemVariasPalavras ? (
              <>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    adicionarComoFrase(textoAtual);
                  }}
                  className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-[#4169E1] text-white hover:bg-[#3558C8] cursor-pointer transition shadow-2xs"
                  title="Adicionar a frase inteira como uma palavra-chave única"
                >
                  + Frase completa
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    adicionarSeparadoEmPalavras(textoAtual);
                  }}
                  className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 cursor-pointer transition shadow-2xs flex items-center gap-1"
                  title="Separar esta frase em várias palavras-chave individuais"
                >
                  <span>✂️</span> Separar em palavras
                </button>
              </>
            ) : (
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  adicionarComoFrase(textoAtual);
                }}
                className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-[#4169E1] text-white hover:bg-[#3558C8] cursor-pointer transition shadow-2xs"
                title="Adicionar palavra-chave"
              >
                + Adicionar
              </button>
            )}
          </div>
        )}
      </div>

      <div className="flex items-center justify-between text-[11px] text-gray-500 gap-2 flex-wrap">
        <p className="leading-relaxed">
          Você pode cadastrar <strong>frases completas</strong> ou clicar em <strong>Separar em palavras</strong>. A busca localiza por qualquer palavra da frase.
        </p>
        <label className="inline-flex items-center gap-1.5 cursor-pointer select-none text-gray-600 hover:text-gray-900 transition shrink-0">
          <input
            type="checkbox"
            checked={separarAutomaticamente}
            onChange={(e) => setSepararAutomaticamente(e.target.checked)}
            className="rounded border-gray-300 text-[#4169E1] focus:ring-[#4169E1]/30 cursor-pointer"
          />
          <span>Separar automaticamente frases por espaço</span>
        </label>
      </div>
    </div>
  );
}
