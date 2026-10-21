import React, { useState, useRef, useEffect, useId, useMemo } from 'react';
import { ChevronDown, X, Check } from 'lucide-react';

export interface SelectDigitavelProps {
  id?: string;
  label?: string;
  value: string;
  onChange: (value: string) => void;
  options: string[];
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  className?: string;
}

const normalizar = (str: string): string =>
  str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

export default function SelectDigitavel({
  id: externalId,
  label,
  value,
  onChange,
  options = [],
  placeholder = 'Selecione ou digite...',
  disabled = false,
  required = false,
  className = '',
}: SelectDigitavelProps) {
  const generatedId = useId();
  const id = externalId || `select-digitavel-${generatedId.replace(/:/g, '')}`;

  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState(value || '');
  const [isTyping, setIsTyping] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const prevValueRef = useRef(value);

  // Sincroniza query quando o valor do pai muda externamente (ex: autofill de arquivo ou reset)
  useEffect(() => {
    if (prevValueRef.current !== value) {
      setQuery(value || '');
      prevValueRef.current = value;
    }
  }, [value]);

  // Lista deduplicada e sem vazios
  const uniqueOptions = useMemo(() => {
    const set = new Set<string>();
    const list: string[] = [];
    (options || []).forEach((opt) => {
      const trimmed = String(opt || '').trim();
      if (trimmed && !set.has(trimmed.toLowerCase())) {
        set.add(trimmed.toLowerCase());
        list.push(trimmed);
      }
    });
    return list;
  }, [options]);

  // Filtra opções
  const filteredOptions = useMemo(() => {
    if (!isTyping || !query.trim()) {
      return uniqueOptions;
    }
    const qNorm = normalizar(query);
    return uniqueOptions.filter((opt) => normalizar(opt).includes(qNorm));
  }, [uniqueOptions, isTyping, query]);

  // Fecha dropdown ao clicar fora
  useEffect(() => {
    const handleDocumentClick = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setIsTyping(false);
        setHighlightedIndex(-1);
      }
    };

    document.addEventListener('mousedown', handleDocumentClick);
    return () => {
      document.removeEventListener('mousedown', handleDocumentClick);
    };
  }, []);

  // Mantém item selecionado visível com scroll nas setas
  useEffect(() => {
    if (isOpen && highlightedIndex >= 0 && listRef.current) {
      const items = listRef.current.querySelectorAll('[role="option"]');
      const itemEl = items[highlightedIndex] as HTMLElement | undefined;
      if (itemEl && typeof itemEl.scrollIntoView === 'function') {
        itemEl.scrollIntoView({
          block: 'nearest',
        });
      }
    }
  }, [highlightedIndex, isOpen]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const text = e.target.value;
    prevValueRef.current = text;
    setQuery(text);
    setIsTyping(true);
    setIsOpen(true);
    setHighlightedIndex(0);
    onChange(text);
  };

  const handleSelect = (option: string) => {
    prevValueRef.current = option;
    setQuery(option);
    onChange(option);
    setIsOpen(false);
    setIsTyping(false);
    setHighlightedIndex(-1);
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    prevValueRef.current = '';
    setQuery('');
    onChange('');
    setIsTyping(false);
    setIsOpen(true);
    setHighlightedIndex(-1);
    inputRef.current?.focus();
  };

  const handleInputFocus = () => {
    if (disabled) return;
    setIsTyping(false);
    setIsOpen(true);
  };

  const toggleOpen = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (disabled) return;
    if (isOpen) {
      setIsOpen(false);
      setIsTyping(false);
    } else {
      setIsTyping(false);
      setIsOpen(true);
      inputRef.current?.focus();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setIsTyping(false);
        setHighlightedIndex(0);
      } else {
        setHighlightedIndex((prev) =>
          prev < filteredOptions.length - 1 ? prev + 1 : 0
        );
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setIsTyping(false);
        setHighlightedIndex(filteredOptions.length - 1);
      } else {
        setHighlightedIndex((prev) =>
          prev > 0 ? prev - 1 : filteredOptions.length - 1
        );
      }
    } else if (e.key === 'Enter') {
      if (isOpen && highlightedIndex >= 0 && filteredOptions[highlightedIndex]) {
        e.preventDefault();
        handleSelect(filteredOptions[highlightedIndex]);
      } else if (isOpen) {
        setIsOpen(false);
        setIsTyping(false);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setIsOpen(false);
      setIsTyping(false);
      setHighlightedIndex(-1);
    } else if (e.key === 'Tab') {
      setIsOpen(false);
      setIsTyping(false);
    }
  };

  return (
    <div ref={containerRef} className={`relative space-y-1 ${className}`}>
      {label && (
        <label htmlFor={id} className="text-xs font-medium text-zinc-600 block">
          {label}
        </label>
      )}

      <div className="relative flex items-center">
        <input
          ref={inputRef}
          id={id}
          type="text"
          value={query}
          onChange={handleInputChange}
          onFocus={handleInputFocus}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          disabled={disabled}
          required={required}
          autoComplete="off"
          spellCheck={false}
          className="w-full rounded-lg border border-zinc-300 bg-white pl-3 pr-16 py-2 text-sm text-zinc-900 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all placeholder:text-zinc-400 disabled:bg-zinc-100 disabled:text-zinc-500"
        />

        <div className="absolute right-2 flex items-center gap-0.5 text-zinc-400">
          {query ? (
            <button
              type="button"
              onClick={handleClear}
              disabled={disabled}
              className="p-1 hover:text-zinc-700 hover:bg-zinc-100 rounded-md transition cursor-pointer"
              title="Limpar seleção"
              aria-label="Limpar"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          ) : null}

          <button
            type="button"
            onClick={toggleOpen}
            disabled={disabled}
            className="p-1 hover:text-zinc-700 hover:bg-zinc-100 rounded-md transition cursor-pointer"
            title={isOpen ? 'Fechar opções' : 'Abrir opções'}
            aria-label="Expandir opções"
            tabIndex={-1}
          >
            <ChevronDown
              className={`w-4 h-4 transition-transform duration-200 ${
                isOpen ? 'rotate-180 text-indigo-600' : ''
              }`}
            />
          </button>
        </div>
      </div>

      {/* Dropdown com opções pesquisáveis */}
      {isOpen && !disabled && (
        <div
          ref={listRef}
          className="absolute top-full left-0 right-0 mt-1 z-50 bg-white border border-zinc-200 rounded-xl shadow-xl max-h-60 overflow-y-auto py-1"
          role="listbox"
        >
          {filteredOptions.length > 0 ? (
            filteredOptions.map((opt, idx) => {
              const isSelected = opt.toLowerCase() === (query || '').toLowerCase();
              const isHighlighted = idx === highlightedIndex;

              return (
                <div
                  key={opt}
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => handleSelect(opt)}
                  onMouseEnter={() => setHighlightedIndex(idx)}
                  className={`px-3 py-2 text-sm cursor-pointer transition flex items-center justify-between ${
                    isHighlighted
                      ? 'bg-indigo-50 text-indigo-900 font-medium'
                      : isSelected
                      ? 'bg-zinc-50 text-indigo-900 font-semibold'
                      : 'text-zinc-700 hover:bg-zinc-50'
                  }`}
                >
                  <span className="truncate">{opt}</span>
                  {isSelected && <Check className="w-4 h-4 text-indigo-600 shrink-0 ml-2" />}
                </div>
              );
            })
          ) : (
            <div className="px-3 py-2.5 text-xs text-zinc-500 text-center">
              {query.trim() ? (
                <div>
                  Nenhuma opção cadastrada com &quot;<strong>{query}</strong>&quot;.
                  <div className="mt-1 text-indigo-600 font-medium">
                    (O texto digitado será salvo normalmente)
                  </div>
                </div>
              ) : (
                'Nenhuma opção cadastrada.'
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
