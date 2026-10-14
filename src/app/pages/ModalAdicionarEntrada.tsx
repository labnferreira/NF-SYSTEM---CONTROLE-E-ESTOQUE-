// @ts-nocheck
import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import {
  Tooltip, TooltipContent, TooltipTrigger,
} from '../components/ui/tooltip';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogTrigger, DialogClose,
} from '../components/ui/dialog';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '../components/ui/select';
import {
  Table, TableBody, TableCaption, TableCell, TableFooter, TableHead, TableHeader, TableRow,
} from '../components/ui/table';
import {
  Tabs, TabsContent, TabsList, TabsTrigger,
} from '../components/ui/tabs';
import { extrairValidadeELoteDoTexto } from '../utils/validade';
import {
  isApresentacaoUnitariaDireta,
  calcularTotalConsolidadoItens,
  calcularTotalItemConsolidado as calcularTotalItemConsolidadoUtil,
  normalizarUnidadeConteudo as normalizarUnidadeConteudoUtil,
} from '../utils/conteudo';
import {
  matchGrupoComPalavrasChave,
  normalizarPalavrasChave,
} from '../utils/estoqueConfiguracoesApi';
import { useSugestaoGrupos } from '../hooks/useSugestaoGrupos';
import GrupoIaBadge from '../components/GrupoIaBadge';

const ComboboxGrupoLinhaTabela = React.memo(function ComboboxGrupoLinhaTabela({
  grupoId,
  onChange,
  grupos,
  isError,
  abrirCriacaoGrupo,
  iaSugestao,
  onAceitarIa,
}: {
  grupoId?: string;
  onChange: (novoGrupoId: string) => void;
  grupos: any[];
  isError?: boolean;
  abrirCriacaoGrupo?: () => void;
  iaSugestao?: any;
  onAceitarIa?: () => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [termoBusca, setTermoBusca] = useState('');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const grupoAtual = useMemo(() => {
    return (grupos || []).find((g: any) => String(g?.id || '') === String(grupoId || '')) || null;
  }, [grupos, grupoId]);

  useEffect(() => {
    if (!aberto) {
      setTermoBusca(grupoAtual ? String(grupoAtual.nome || '') : '');
    }
  }, [grupoAtual, aberto]);

  useEffect(() => {
    const handleClickFora = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setAberto(false);
        setTermoBusca(grupoAtual ? String(grupoAtual.nome || '') : '');
      }
    };
    if (aberto) {
      document.addEventListener('mousedown', handleClickFora);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickFora);
    };
  }, [aberto, grupoAtual]);

  const normalizarBusca = (texto: string) =>
    String(texto || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();

  const gruposFiltrados = useMemo(() => {
    const termo = normalizarBusca(termoBusca);
    if (!termo) return grupos || [];
    return (grupos || []).filter((g: any) => matchGrupoComPalavrasChave(g, termoBusca));
  }, [grupos, termoBusca]);

  const selecionar = (novoId: string) => {
    onChange(novoId);
    const grp = (grupos || []).find((g: any) => String(g?.id || '') === String(novoId));
    setTermoBusca(grp ? String(grp.nome || '') : '');
    setAberto(false);
  };

  const limpar = () => {
    onChange('');
    setTermoBusca('');
    setAberto(false);
  };

  const clsErrBase = 'border-red-300 bg-red-50 focus:border-red-500 focus:ring-red-300/60';

  return (
    <div ref={containerRef} className="relative w-44 min-w-[170px]">
      <div className="relative flex items-center">
        <input
          ref={inputRef}
          type="text"
          value={termoBusca}
          onChange={(e) => {
            setTermoBusca(e.target.value);
            setAberto(true);
            if (!e.target.value.trim() && grupoId) {
              onChange('');
            }
          }}
          onFocus={() => {
            setAberto(true);
            inputRef.current?.select();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setAberto(false);
              setTermoBusca(grupoAtual ? String(grupoAtual.nome || '') : '');
            } else if (e.key === 'Enter') {
              e.preventDefault();
              if (gruposFiltrados.length === 1) {
                selecionar(gruposFiltrados[0].id);
              }
            }
          }}
          placeholder="Pesquisar grupo..."
          className={`w-full rounded border px-2.5 py-1 text-xs outline-none pr-6 ${
            isError
              ? `${clsErrBase} text-red-800`
              : 'border-[#E5E8F0] bg-white text-gray-900 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1]'
          }`}
        />

        <div className="absolute right-1 flex items-center">
          {grupoId || termoBusca ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                limpar();
              }}
              className="p-0.5 text-gray-400 hover:text-gray-600 rounded"
              title="Limpar grupo"
            >
              <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setAberto((v) => !v);
                if (!aberto) inputRef.current?.focus();
              }}
              className="p-0.5 text-gray-400 hover:text-gray-600 rounded"
              title="Ver opções"
            >
              <svg className={`w-3 h-3 transition-transform ${aberto ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </button>
          )}
        </div>
      </div>

      <GrupoIaBadge
        sugestao={iaSugestao}
        onAceitar={onAceitarIa}
        jaConfirmado={Boolean(grupoId)}
      />

      {aberto && (
        <div className="absolute left-0 z-50 mt-1 min-w-[260px] max-w-[320px] max-h-56 overflow-y-auto rounded-xl border border-[#CBD5E1] bg-white shadow-xl py-1 text-xs divide-y divide-gray-100">
          {iaSugestao?.top3?.length > 0 && (
            <div className="px-2.5 py-1.5 bg-blue-50/70 border-b border-blue-100">
              <div className="text-[10px] font-semibold text-blue-800 flex items-center gap-1 mb-1">
                <span className="inline-flex items-center gap-1.5">
                  <svg className="w-3 h-3 text-blue-600 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
                  </svg>
                  Sugestões da IA:
                </span>
              </div>
              <div className="space-y-1">
                {iaSugestao.top3.map((cand: any) => (
                  <button
                    key={cand.grupoId}
                    type="button"
                    onClick={() => selecionar(cand.grupoId)}
                    className="w-full text-left px-2 py-1 rounded bg-white hover:bg-blue-100/70 text-blue-900 text-[11px] font-medium flex items-center justify-between border border-blue-200 transition"
                  >
                    <span className="truncate">{cand.nome}</span>
                    <span className="text-[10px] text-blue-600 font-mono shrink-0 ml-1">
                      {Math.round(cand.confianca * 100)}%
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={limpar}
            className={`w-full text-left px-3 py-1.5 flex items-center justify-between transition ${
              !grupoId ? 'bg-[#EEF2FF] text-[#2563EB] font-semibold' : 'text-gray-500 hover:bg-gray-50'
            }`}
          >
            <span>— Sem grupo (Nenhum) —</span>
            {!grupoId && (
              <svg className="w-3.5 h-3.5 text-[#2563EB]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
              </svg>
            )}
          </button>

          {gruposFiltrados.length > 0 ? (
            gruposFiltrados.map((g: any) => {
              const isSelected = String(grupoId || '') === String(g.id);
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => selecionar(g.id)}
                  className={`w-full text-left px-3 py-1.5 flex items-center justify-between gap-2 transition ${
                    isSelected
                      ? 'bg-[#EEF2FF] text-[#2563EB] font-semibold'
                      : 'text-gray-800 hover:bg-[#F8FAFC]'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-xs text-gray-900">{g.nome}</p>
                    {normalizarPalavrasChave(g.palavrasChave).length > 0 ? (
                      <p className="text-[10px] text-blue-600 truncate">
                        <svg className="w-2.5 h-2.5 text-blue-500 shrink-0 inline-block mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" /></svg>{normalizarPalavrasChave(g.palavrasChave).join(', ')}
                      </p>
                    ) : g.descricao ? (
                      <p className="text-[10px] text-gray-400 truncate">{g.descricao}</p>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {g.classificacao ? (
                      <span className="text-[9px] font-medium px-1.5 py-0.5 rounded border border-blue-200 bg-blue-50 text-blue-700">
                        {g.classificacao}
                      </span>
                    ) : (
                      <span className="text-[9px] font-medium px-1.5 py-0.5 rounded border border-amber-200 bg-amber-50 text-amber-700">
                        Sem classif.
                      </span>
                    )}
                    {isSelected && (
                      <svg className="w-3.5 h-3.5 text-[#2563EB]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                      </svg>
                    )}
                  </div>
                </button>
              );
            })
          ) : (
            <div className="px-3 py-3 text-center text-xs text-gray-500">
              <p>Nenhum grupo encontrado com &quot;{termoBusca}&quot;</p>
              {typeof abrirCriacaoGrupo === 'function' && (
                <button
                  type="button"
                  onClick={() => {
                    setAberto(false);
                    abrirCriacaoGrupo();
                  }}
                  className="mt-1.5 inline-flex items-center gap-1 text-[#2563EB] hover:underline font-semibold"
                >
                  + Criar novo grupo
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
});

// Funções utilitárias puras no nível superior para não gastar CPU nos renders
function formatarNumeroCompacto(n: any) {
  const v = Number(n) || 0;
  const abs = Math.abs(v);
  if (abs < 1000) return String(Math.round(v * 100) / 100);
  if (abs < 1_000_000) return (v / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
  return (v / 1_000_000).toFixed(1).replace(/\.0$/, '') + 'M';
}

function formatarMoeda(v: any) {
  const n = Number(v) || 0;
  try {
    return 'R$ ' + n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  } catch (e) {
    return 'R$ ' + n.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }
}

function isValidadeVencida(d: any) {
  if (!d) return false;
  const dt = d instanceof Date ? d : new Date(String(d).length === 10 ? d + 'T23:59:59' : d);
  if (isNaN(dt.getTime())) return false;
  const hj = new Date();
  hj.setHours(0, 0, 0, 0);
  return dt.getTime() < hj.getTime();
}

function isValidadeProxima(d: any, dias = 60) {
  if (!d) return false;
  const dt = d instanceof Date ? d : new Date(String(d).length === 10 ? d + 'T00:00:00' : d);
  if (isNaN(dt.getTime())) return false;
  const hj = new Date();
  hj.setHours(0, 0, 0, 0);
  const diffMs = dt.getTime() - hj.getTime();
  const diffDias = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
  return diffDias >= 0 && diffDias <= Number(dias || 60);
}

function formatarValorUnitario4Decimais(valor: number | null | undefined | string, comPrefixo = false): string {
  if (valor === null || valor === undefined || valor === '') return '';
  const num = typeof valor === 'string'
    ? parseFloat(valor.replace(/\./g, '').replace(',', '.'))
    : Number(valor);
  if (!Number.isFinite(num) || isNaN(num) || num <= 0) return '';
  
  const partesStr = num.toString().split('.');
  const casasSignificativas = partesStr[1] ? partesStr[1].length : 2;
  const casas = Math.min(4, Math.max(2, casasSignificativas));
  
  const partes = num.toFixed(casas).split('.');
  const inteiro = partes[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const decimal = partes[1] || '00';
  const fmt = `${inteiro},${decimal}`;
  return comPrefixo ? `R$ ${fmt}` : fmt;
}

function tratarInputValorUnitario4Decimais(raw: string): { textoFormatado: string; valorNumerico: number | undefined } {
  if (!raw) return { textoFormatado: '', valorNumerico: undefined };

  let s = raw.replace(/R\$/gi, '').replace(/\s+/g, '');
  s = s.replace(/[^0-9,\.]/g, '');

  if (!s) return { textoFormatado: '', valorNumerico: undefined };

  if (s.includes(',') && s.includes('.')) {
    s = s.replace(/\./g, '');
  } else if (s.includes('.')) {
    s = s.replace('.', ',');
  }

  const partes = s.split(',');
  let inteiro = partes[0] || '';
  let decimal = partes.length > 1 ? partes.slice(1).join('') : null;

  if (inteiro === '' && decimal !== null) {
    inteiro = '0';
  }

  if (decimal !== null) {
    decimal = decimal.slice(0, 4);
  }

  if (inteiro.length > 1 && inteiro.startsWith('0')) {
    inteiro = inteiro.replace(/^0+/, '') || '0';
  }

  const textoFormatado = decimal !== null ? `${inteiro},${decimal}` : inteiro;
  const numParsed = parseFloat(`${inteiro || '0'}.${decimal !== null ? decimal : '0'}`);
  const valorNumerico = Number.isFinite(numParsed) && numParsed > 0 ? numParsed : undefined;

  return { textoFormatado, valorNumerico };
}

// Componente memoizado para renderizar cada linha da tabela da Etapa 3
const LinhaTabelaProdutoEtapa3 = React.memo(function LinhaTabelaProdutoEtapa3({
  idx,
  p,
  gruposDisponiveisParaSelecao,
  iaSugestao,
  isErroGeralAtivo,
  obterEstadoClassificacaoGrupo,
  formatarValidadeInput,
  abrirModalEditarGrupoPorId,
  abrirCriacaoGrupo,
  abrirProdutoDetalhe,
  removerProdutoLeitura,
  onAtualizarProduto,
  atualizarGrupoProdutoLeitura,
  calcularTotalItemConsolidado,
  normalizarUnidadeConteudo,
}: {
  idx: number;
  p: any;
  gruposDisponiveisParaSelecao: any[];
  iaSugestao?: any;
  isErroGeralAtivo: boolean;
  obterEstadoClassificacaoGrupo?: any;
  formatarValidadeInput?: (v: string) => string;
  abrirModalEditarGrupoPorId?: (id: string) => void;
  abrirCriacaoGrupo?: () => void;
  abrirProdutoDetalhe?: (idx: number, p: any) => void;
  removerProdutoLeitura?: (idx: number) => void;
  onAtualizarProduto: (idx: number, patchOuFuncao: any) => void;
  atualizarGrupoProdutoLeitura?: (idx: number, p: any, grupoId: string) => void;
  calcularTotalItemConsolidado: (qtd: number, por: number, unidPor?: string, unid?: string) => number;
  normalizarUnidadeConteudo: (u?: string) => string;
}) {
  const estadoGrupoLinha = useMemo(() => {
    if (!p.grupoId) return null;
    if (typeof obterEstadoClassificacaoGrupo === 'function') {
      return obterEstadoClassificacaoGrupo(gruposDisponiveisParaSelecao, p.grupoId);
    }
    return null;
  }, [p.grupoId, gruposDisponiveisParaSelecao, obterEstadoClassificacaoGrupo]);

  const qtd = Number(p.quantidade || p.qCom || 0) || 0;
  const por = Number(p.qtdPorApresentacao || 0) || 0;
  const tot = calcularTotalItemConsolidado(qtd, por, p.unidadesPorConteudo, p.unidade ?? p.uCom);
  const uniNorm = normalizarUnidadeConteudo(p.unidadesPorConteudo);
  const uni = uniNorm === 'ML' ? ' mL' : p.unidadesPorConteudo ? ` ${p.unidadesPorConteudo}` : '';
  const fmtTot = !tot ? '—' : (Number.isInteger(tot) ? String(tot) : tot.toFixed(2).replace('.', ',')) + uni;
  const valorUnit = Number(p.valorUnitario ?? p.vUnCom ?? 0) || 0;
  const valorTot = valorUnit > 0 && qtd > 0 ? Math.round(qtd * valorUnit * 100) / 100 : (Number(p.valorTotal ?? p.vProd ?? 0) || 0);
  const validade = p.validade || p.dVal || '';
  const validadeCls = validade && isValidadeProxima(validade)
    ? (isValidadeVencida(validade) ? 'text-red-600' : 'text-amber-600')
    : 'text-emerald-600';
  const semVal = Boolean(p.semValidade);

  const classifErr = isErroGeralAtivo && (!p.grupoId || (p.grupoId && !p.classificacao && Boolean(estadoGrupoLinha?.alerta)));
  const grupoErr = isErroGeralAtivo && !p.grupoId;
  const qtdErr = isErroGeralAtivo && qtd < 1;
  const qtdPorErr = isErroGeralAtivo && !(por > 0);
  const unidPorErr = isErroGeralAtivo && !(p.unidadesPorConteudo || 'UN');
  const loteErr = isErroGeralAtivo && !(p.lote || p.nLote || '').trim();
  const valErr = isErroGeralAtivo && !semVal && !validade.trim();
  const vuErr = isErroGeralAtivo && !(valorUnit > 0);

  const clsErrBase = 'border-red-300 bg-red-50 focus:border-red-500 focus:ring-red-300/60';

  return (
    <tr className="hover:bg-[#F8F9FC]">
      {/* 1. Código */}
      <td className="px-2.5 py-2">
        <input
          type="text"
          value={p.codigo ?? p.cProd ?? ''}
          onChange={(e) => {
            const cod = e.target.value;
            onAtualizarProduto(idx, { codigo: cod, cProd: cod });
          }}
          placeholder="Código / GTIN"
          className="w-28 border border-[#E5E8F0] bg-white rounded px-2 py-1 text-xs font-mono outline-none focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1]"
        />
      </td>

      {/* 2. Nome */}
      <td className="px-2.5 py-2 min-w-[320px] align-top">
        <input
          type="text"
          value={p.nome ?? p.xProd ?? ''}
          onChange={(e) => {
            const nome = e.target.value;
            onAtualizarProduto(idx, (prod: any) => {
              const extracao = (!prod.validade || !prod.lote) ? extrairValidadeELoteDoTexto(nome) : null;
              const validadeSugerida = (!prod.validade && !prod.semValidade && extracao?.validade) ? extracao.validade : prod.validade;
              const loteSugerido = (!prod.lote && extracao?.lote) ? extracao.lote : prod.lote;
              return {
                ...prod,
                nome,
                xProd: nome,
                ...(validadeSugerida ? { validade: validadeSugerida, dVal: validadeSugerida } : {}),
                ...(loteSugerido ? { lote: loteSugerido, nLote: loteSugerido } : {}),
              };
            });
          }}
          placeholder="Nome do produto"
          className="w-full border border-[#E5E8F0] bg-white rounded px-2.5 py-1 text-xs font-medium text-gray-900 outline-none focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1]"
        />
      </td>

      {/* 3. Classificação */}
      <td className="px-2.5 py-2 align-top">
        <div className="space-y-1">
          <input
            type="text"
            value={p.classificacao || ''}
            readOnly
            disabled
            placeholder={p.grupoId ? 'Sem classificação' : '—'}
            className={`w-28 border rounded px-2 py-1 text-xs outline-none disabled:opacity-100 ${classifErr ? `${clsErrBase} text-red-800` : 'border-[#E5E8F0] bg-[#F8FAFC] text-gray-600'}`}
          />
          {estadoGrupoLinha?.alerta ? (
            <button
              type="button"
              onClick={() => { if (typeof abrirModalEditarGrupoPorId === 'function') abrirModalEditarGrupoPorId(p.grupoId); }}
              className="inline-flex items-center gap-1 max-w-32 rounded-md border border-red-200 bg-red-50 hover:bg-red-100 text-[10px] leading-4 font-semibold text-red-700 px-1.5 py-1 transition"
              title="Clique para abrir a edição deste grupo no Configurações de Estoque e vincular uma classificação."
            >
              <svg className="w-3 h-3 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
              </svg>
              <span className="truncate">{estadoGrupoLinha.alerta}</span>
            </button>
          ) : null}
        </div>
      </td>

      {/* 4. Grupo */}
      <td className="px-2.5 py-2">
        <ComboboxGrupoLinhaTabela
          grupoId={p.grupoId || ''}
          onChange={(novoId) => {
            if (typeof atualizarGrupoProdutoLeitura === 'function') {
              atualizarGrupoProdutoLeitura(idx, p, novoId);
            } else {
              onAtualizarProduto(idx, { grupoId: novoId });
            }
          }}
          grupos={gruposDisponiveisParaSelecao}
          isError={Boolean(grupoErr)}
          abrirCriacaoGrupo={abrirCriacaoGrupo}
          iaSugestao={iaSugestao}
          onAceitarIa={() => {
            if (iaSugestao?.grupoId) {
              if (typeof atualizarGrupoProdutoLeitura === 'function') {
                atualizarGrupoProdutoLeitura(idx, p, iaSugestao.grupoId);
              } else {
                onAtualizarProduto(idx, { grupoId: iaSugestao.grupoId });
              }
            }
          }}
        />
      </td>

      {/* 5. Unidade */}
      <td className="px-2.5 py-2">
        <input
          type="text"
          value={p.unidade ?? p.uCom ?? ''}
          onChange={(e) => {
            const unid = e.target.value;
            onAtualizarProduto(idx, { unidade: unid, uCom: unid });
          }}
          placeholder="UN, CX..."
          className="w-20 border border-[#E5E8F0] bg-white rounded px-2 py-1 text-xs text-center uppercase outline-none focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1]"
        />
      </td>

      {/* 6. Quantidade */}
      <td className="px-2.5 py-2">
        <input
          type="number" min={1}
          value={qtd || 1}
          onChange={(e) => {
            const val = parseInt(e.target.value);
            const novaQtd = Number.isFinite(val) && val > 0 ? val : 1;
            onAtualizarProduto(idx, (prod: any) => {
              const vu = Number(prod.valorUnitario ?? prod.vUnCom ?? 0) || 0;
              const novoTot = vu > 0 ? Math.round(novaQtd * vu * 100) / 100 : prod.valorTotal;
              return {
                ...prod,
                quantidade: novaQtd,
                qCom: novaQtd,
                ...(vu > 0 ? { valorTotal: novoTot, vProd: novoTot } : {}),
              };
            });
          }}
          className={`w-16 border rounded px-2 py-1 text-xs text-center outline-none ${qtdErr ? `${clsErrBase}` : 'border-[#E5E8F0] bg-white focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1]'}`}
        />
      </td>

      {/* 7. Qtd por Apresentação */}
      <td className="px-2.5 py-2">
        <input
          type="number" min={0} step="any"
          value={Number.isFinite(p.qtdPorApresentacao as any) ? String(p.qtdPorApresentacao) : ''}
          onChange={(e) => {
            const t = e.target.value;
            onAtualizarProduto(idx, { qtdPorApresentacao: t === '' ? undefined : parseFloat(t) || 0 });
          }}
          className={`w-20 border rounded px-2 py-1 text-xs text-center outline-none ${qtdPorErr ? `${clsErrBase}` : 'border-[#E5E8F0] bg-white focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1]'}`}
        />
      </td>

      {/* 8. Unid por Conteúdo */}
      <td className="px-2.5 py-2">
        <select
          value={p.unidadesPorConteudo || 'UN'}
          onChange={(e) => {
            const v = e.target.value;
            onAtualizarProduto(idx, { unidadesPorConteudo: v || 'UN' });
          }}
          className="w-24 border border-[#E5E8F0] bg-white rounded px-2 py-1 text-xs text-center outline-none focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] font-medium"
        >
          <option value="UN">Unidade (UN)</option>
        </select>
      </td>

      {/* 9. Total Consolidado */}
      <td className="px-2.5 py-2 text-xs text-gray-700 whitespace-nowrap font-medium">{fmtTot}</td>

      {/* 10. Lote */}
      <td className="px-2.5 py-2">
        <input
          type="text"
          value={p.lote || p.nLote || ''}
          onChange={(e) => {
            const lote = e.target.value;
            onAtualizarProduto(idx, { lote, nLote: lote });
          }}
          placeholder="Lote"
          className={`w-24 border rounded px-2 py-1 text-xs outline-none ${loteErr ? `${clsErrBase}` : 'border-[#E5E8F0] bg-white focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1]'}`}
        />
      </td>

      {/* 11. Validade */}
      <td className="px-2.5 py-2">
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={semVal ? '' : (validade || '')}
            disabled={semVal}
            onChange={(e) => {
              const val = typeof formatarValidadeInput === 'function' ? formatarValidadeInput(e.target.value) : e.target.value;
              onAtualizarProduto(idx, { validade: val, dVal: val });
            }}
            placeholder="DD·MM·AAAA"
            className={`w-28 border rounded px-2 py-1 text-xs outline-none disabled:bg-[#F5F7FB] disabled:text-gray-400 disabled:border-[#E5E8F0] ${valErr ? `${clsErrBase}` : `border-[#E5E8F0] bg-white focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] ${semVal ? '' : validadeCls}`}`}
          />
          <button
            type="button"
            onClick={() => {
              onAtualizarProduto(idx, (prod: any) => {
                const novoSemVal = !Boolean(prod.semValidade);
                return {
                  ...prod,
                  semValidade: novoSemVal,
                  ...(novoSemVal ? { validade: '', dVal: '' } : {}),
                };
              });
            }}
            title={semVal ? 'Clique para exigir validade novamente' : 'Clique para marcar sem validade'}
            className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[10px] font-semibold border whitespace-nowrap transition ${
              semVal
                ? 'border-amber-400 bg-amber-50 text-amber-800 hover:bg-amber-100'
                : 'border-[#E5E8F0] bg-white text-gray-600 hover:bg-gray-50'
            }`}
          >
            {semVal ? 'Sem validade ✓' : 'Sem validade'}
          </button>
        </div>
      </td>

      {/* 12. Valor Unitário */}
      <td className="px-2.5 py-2">
        <div className="relative">
          <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[10px] text-gray-400 font-medium pointer-events-none">R$</span>
          <input
            type="text"
            inputMode="decimal"
            value={p.valorUnitarioTexto !== undefined ? p.valorUnitarioTexto : (valorUnit > 0 ? formatarValorUnitario4Decimais(valorUnit) : '')}
            onChange={(e) => {
              const { textoFormatado, valorNumerico } = tratarInputValorUnitario4Decimais(e.target.value);
              onAtualizarProduto(idx, (prod: any) => {
                const q = Number(prod.quantidade || prod.qCom || 0) || 1;
                const novoTot = valorNumerico !== undefined && valorNumerico > 0 ? Math.round(valorNumerico * q * 100) / 100 : undefined;
                return {
                  ...prod,
                  valorUnitarioTexto: textoFormatado,
                  valorUnitario: valorNumerico,
                  vUnCom: valorNumerico,
                  valorTotal: novoTot,
                  vProd: novoTot,
                };
              });
            }}
            onBlur={() => {
              onAtualizarProduto(idx, (prod: any) => {
                const vu = Number(prod.valorUnitario ?? prod.vUnCom ?? 0) || 0;
                return {
                  ...prod,
                  valorUnitarioTexto: vu > 0 ? formatarValorUnitario4Decimais(vu) : '',
                };
              });
            }}
            placeholder="0,0000"
            className={`w-28 border rounded pl-6 pr-2 py-1 text-xs text-right outline-none font-medium tabular-nums ${vuErr ? `${clsErrBase}` : 'border-[#E5E8F0] bg-white focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1]'}`}
          />
        </div>
      </td>

      {/* 13. Valor Total */}
      <td className="px-2.5 py-2 text-right text-xs font-semibold text-gray-900 tabular-nums">{valorTot > 0 ? formatarMoeda(valorTot) : '—'}</td>

      {/* 14. Ações */}
      <td className="px-2.5 py-2 text-right">
        <div className="flex items-center justify-end gap-1">
          <button
            onClick={() => { if (typeof abrirProdutoDetalhe === 'function') abrirProdutoDetalhe(idx, p); }}
            className="w-7 h-7 inline-flex items-center justify-center rounded-lg border border-[#E5E8F0] text-gray-500 hover:bg-[#F8FAFC] hover:border-[#CBD5E1] hover:text-gray-700 transition"
            title="Mais ações"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 5v.01M12 12v.01M12 19v.01M12 6a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2z" />
            </svg>
          </button>
          <button
            onClick={() => { if (typeof removerProdutoLeitura === 'function') removerProdutoLeitura(idx); }}
            className="w-7 h-7 inline-flex items-center justify-center rounded-lg border border-[#FECACA] bg-white text-red-500 hover:bg-red-50 hover:border-red-300 hover:text-red-600 transition"
            title="Remover"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
          </button>
        </div>
      </td>
    </tr>
  );
});

export default function ModalAdicionarEntrada(vars: any) {
  const {
  BarcodeScanner,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  abrirCriacaoClassificacao,
  abrirCriacaoGrupo,
  abrirInspecaoRecebimento,
  adicionarProdutoManual,
  atualizarGrupoFormManual,
  atualizarGrupoProdutoLeitura,
  atualizarVariosGruposProdutosLeitura,
  calcularTotalItemConsolidado: propCalcularTotalItemConsolidado,
  calcularTotalPorApresentacao,
  canManageStock,
  classificacao,
  conferenciaPedidoSelecionado,
  emitenteAtual,
  errosManual,
  estadoGrupoManual,
  etapaModalAdicionarProduto,
  finalizarEntrada,
  processandoEntrada,
  statusProcessamentoEntrada,
  formManual: formManualProp,
  formatarValidadeInput,
  gruposPersonalizadosDisponiveis,
  handleProdutoEncontrado,
  handleVariosProdutosEncontrados,
  id,
  idx,
  labelApresentacao,
  mostrarFormManual,
  normalizarUnidadeConteudo: propNormalizarUnidadeConteudo,
  obterEstadoClassificacaoGrupo,
  pedidoRecebimentoSelecionado,
  pedidoRecebimentoSelecionadoId,
  pedidosRecebimentoDisponiveis,
  pedidosRecebimentoPendentes,
  abrirModalEditarGrupoPorId,
  prod,
  produto,
  produtos,
  produtosLeitura: produtosLeituraProp,
  removerProdutoLeitura,
  setErrosManual,
  setEtapaModalAdicionarProduto,
  setFormManual,
  setModal,
  setMostrarFormManual,
  setPedidoRecebimentoSelecionadoId,
  setProdutosLeitura,
  target,
  trocarAba,
  type,
  valorUnitario,
  tabelaRecolhida,
  setTabelaRecolhida,
  etapa1MensagemErro,
  setEtapa1MensagemErro,
  etapa3MensagemErro,
  setEtapa3MensagemErro,
} = vars;
  const calcularTotalItemConsolidado = typeof propCalcularTotalItemConsolidado === 'function' ? propCalcularTotalItemConsolidado : calcularTotalItemConsolidadoUtil;
  const normalizarUnidadeConteudo = typeof propNormalizarUnidadeConteudo === 'function' ? propNormalizarUnidadeConteudo : normalizarUnidadeConteudoUtil;
  const produtosLeitura = Array.isArray(produtosLeituraProp) ? produtosLeituraProp : [];
  const formManual = formManualProp || {};
  const totalItensMovimento = Number(vars.totalItensMovimento) || 0;
  const itensMovimentoInvalidos = Array.isArray(vars.itensMovimentoInvalidos) ? vars.itensMovimentoInvalidos : [];
  const itensComGrupoSemClassificacao = Array.isArray(vars.itensComGrupoSemClassificacao) ? vars.itensComGrupoSemClassificacao : [];

  const produtosLeituraRef = useRef(produtosLeitura);
  produtosLeituraRef.current = produtosLeitura;

  const handleAtualizarGrupoProdutoIa = useCallback((i: number, grupoId: string) => {
    const p = produtosLeituraRef.current[i];
    if (p && typeof atualizarGrupoProdutoLeitura === 'function') {
      atualizarGrupoProdutoLeitura(i, p, grupoId);
    }
  }, [atualizarGrupoProdutoLeitura]);

  const handleAtualizarVariosGruposIa = useCallback((mapa: Record<number, string>) => {
    if (typeof atualizarVariosGruposProdutosLeitura === 'function') {
      atualizarVariosGruposProdutosLeitura(mapa);
    } else {
      for (const [idxStr, gId] of Object.entries(mapa)) {
        const i = Number(idxStr);
        const p = produtosLeituraRef.current[i];
        if (p && typeof atualizarGrupoProdutoLeitura === 'function') {
          atualizarGrupoProdutoLeitura(i, p, gId);
        }
      }
    }
  }, [atualizarVariosGruposProdutosLeitura, atualizarGrupoProdutoLeitura]);

  const handleAtualizarProdutoLeitura = useCallback((index: number, patchOuFuncao: any) => {
    setProdutosLeitura((prev: any[]) => {
      if (!Array.isArray(prev)) return prev;
      const itemAtual = prev[index];
      if (!itemAtual) return prev;
      const itemAtualizado = typeof patchOuFuncao === 'function' ? patchOuFuncao(itemAtual) : { ...itemAtual, ...patchOuFuncao };
      return prev.map((item, i) => (i === index ? itemAtualizado : item));
    });
  }, [setProdutosLeitura]);

  const {
    carregando: iaCarregando,
    sugestoes: iaSugestoes,
    qtdItensVerdes,
    qtdItensAmarelos,
    aceitarTodasVerdes,
    despacharFeedbacksFinais,
  } = useSugestaoGrupos({
    produtos: produtosLeitura,
    grupos: gruposPersonalizadosDisponiveis || [],
    ativo: etapaModalAdicionarProduto === 3,
    onAtualizarGrupoProduto: handleAtualizarGrupoProdutoIa,
    onAtualizarVariosGruposProdutos: handleAtualizarVariosGruposIa,
  });
  function abrirProdutoDetalhe(prod) {
    try { console.log('[DEBUG] abrirProdutoDetalhe (placeholder):', prod && (prod.id || prod.codigo || prod.nome || prod)); } catch (e) {}
  }
  function obterErrosProdutoEtapa3(p: any, idx: number, obterEstadoClassificacaoGrupo: any, gruposPersonalizadosDisponiveis: any[]): string[] {
    const erros: string[] = [];
    const qtd = Number(p && (p.quantidade || p.qCom || 0)) || 0;
    const qtdPor = Number(p && (p.qtdPorApresentacao || 0)) || 0;
    const unidPor = (p && (p.unidadesPorConteudo || 'UN')) || 'UN';
    const grupoId = (p && (p.grupoId || '')) || '';
    const classificacao = (p && (p.classificacao || '')) || '';
    const lote = (p && (p.lote || p.nLote || '')) || '';
    const validade = (p && (p.validade || p.dVal || '')) || '';
    const semValidade = Boolean(p && p.semValidade);
    const valorUnit = Number(p && (p.valorUnitario ?? p.vUnCom ?? 0)) || 0;
    const nome = (p && (p.nome || p.xProd || p.codigo || `Item ${idx + 1}`)) || `Item ${idx + 1}`;
    if (qtd < 1) erros.push(`${nome}: Quantidade deve ser ≥ 1`);
    if (!(qtdPor > 0)) erros.push(`${nome}: Qtd. por Apres. deve ser preenchida`);
    if (!unidPor) erros.push(`${nome}: Unid. por Apres. deve ser selecionada`);
    if (!grupoId) erros.push(`${nome}: Grupo (GP) deve ser selecionado`);
    if (grupoId && !classificacao) {
      try {
        const estado = typeof obterEstadoClassificacaoGrupo === 'function' ? obterEstadoClassificacaoGrupo(gruposPersonalizadosDisponiveis, grupoId) : null;
        if (estado && estado.alerta) erros.push(`${nome}: ${estado.alerta}`);
        else erros.push(`${nome}: Classificação não vinculada ao grupo`);
      } catch (e) {
        erros.push(`${nome}: Classificação não vinculada ao grupo`);
      }
    }
    if (!lote.trim()) erros.push(`${nome}: Lote deve ser preenchido`);
    if (!semValidade && !validade.trim()) erros.push(`${nome}: Validade deve ser preenchida ou marcar "Sem validade"`);
    if (!(valorUnit > 0)) erros.push(`${nome}: Valor Unit. deve ser maior que zero`);
    return erros;
  }
  function verificarEtapa1PodeAvancar(): string {
    try {
      if (!pedidoRecebimentoSelecionadoId) return 'Selecione 1 pedido na etapa 1 antes de continuar.';
      return '';
    } catch (e) { return ''; }
  }
  function verificarEtapa3PodeAvancar(obterEstadoClassificacaoGrupo: any, gruposPersonalizadosDisponiveis: any[]): string {
    if (!produtosLeitura || produtosLeitura.length === 0) return 'Adicione pelo menos 1 produto na etapa 3 antes de continuar (importe XML ou use "Adicionar Manualmente").';
    const totalPendencias: number[] = [];
    const itensComErro = new Set<number>();
    produtosLeitura.forEach((p, idx) => {
      const er = obterErrosProdutoEtapa3(p, idx, obterEstadoClassificacaoGrupo, gruposPersonalizadosDisponiveis);
      if (er.length > 0) {
        itensComErro.add(idx);
        for (let k = 0; k < er.length; k++) totalPendencias.push(idx);
      }
    });
    if (itensComErro.size === 0) return '';
    const numItens = itensComErro.size;
    const numPend = totalPendencias.length;
    return `${numItens} ${numItens === 1 ? 'item está' : 'itens estão'} com ${numPend} ${numPend === 1 ? 'pendência' : 'pendências'} de campos obrigatórios. Verifique os campos destacados em vermelho nas linhas abaixo e corrija antes de continuar.`;
  }
  function isCampoVazioEtapa3(p: any, field: string, obterEstadoClassificacaoGrupo: any, gruposPersonalizadosDisponiveis: any[]): boolean {
    if (!etapa3MensagemErro) return false;
    switch (field) {
      case 'grupo': return !p?.grupoId;
      case 'classif': {
        if (!p?.grupoId) return true;
        if (p?.classificacao) return false;
        try {
          const estado = typeof obterEstadoClassificacaoGrupo === 'function' ? obterEstadoClassificacaoGrupo(gruposPersonalizadosDisponiveis, p.grupoId) : null;
          return Boolean(estado?.alerta);
        } catch (e) { return true; }
      }
      case 'qtd': {
        const qtd = Number(p && (p.quantidade || p.qCom || 0)) || 0;
        return qtd < 1;
      }
      case 'qtdPor': {
        const qtdPor = Number(p && (p.qtdPorApresentacao || 0)) || 0;
        return !(qtdPor > 0);
      }
      case 'unidPor': return false;
      case 'lote': return !String((p?.lote || p?.nLote) || '').trim();
      case 'validade': {
        if (Boolean(p?.semValidade)) return false;
        return !String((p?.validade || p?.dVal) || '').trim();
      }
      case 'valorUnit': {
        const v = Number(p && (p.valorUnitario ?? p.vUnCom ?? 0)) || 0;
        return !(v > 0);
      }
      default: return false;
    }
  }
  const gruposDisponiveisParaSelecao = Array.isArray(gruposPersonalizadosDisponiveis) ? gruposPersonalizadosDisponiveis : [];

  const [termoBuscaGrupoManual, setTermoBuscaGrupoManual] = useState('');
  const [dropdownGrupoManualAberto, setDropdownGrupoManualAberto] = useState(false);
  const grupoComboboxRef = useRef<HTMLDivElement | null>(null);

  const grupoSelecionadoAtual = useMemo(() => {
    const grupos = Array.isArray(gruposPersonalizadosDisponiveis) ? gruposPersonalizadosDisponiveis : [];
    return grupos.find((g: any) => String(g?.id || '') === String(formManual?.grupoId || '')) || null;
  }, [gruposPersonalizadosDisponiveis, formManual?.grupoId]);

  useEffect(() => {
    if (!dropdownGrupoManualAberto) {
      if (grupoSelecionadoAtual) {
        setTermoBuscaGrupoManual(grupoSelecionadoAtual.nome || '');
      } else if (!formManual?.grupoId) {
        setTermoBuscaGrupoManual('');
      }
    }
  }, [formManual?.grupoId, grupoSelecionadoAtual, dropdownGrupoManualAberto]);

  useEffect(() => {
    const handleClickFora = (event: MouseEvent) => {
      if (grupoComboboxRef.current && !grupoComboboxRef.current.contains(event.target as Node)) {
        setDropdownGrupoManualAberto(false);
        if (grupoSelecionadoAtual) {
          setTermoBuscaGrupoManual(grupoSelecionadoAtual.nome || '');
        } else {
          setTermoBuscaGrupoManual('');
        }
      }
    };
    document.addEventListener('mousedown', handleClickFora);
    return () => document.removeEventListener('mousedown', handleClickFora);
  }, [grupoSelecionadoAtual]);

  const normalizarBuscaTexto = (texto: string) =>
    String(texto || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();

  const gruposFiltradosPorBusca = useMemo(() => {
    const termo = normalizarBuscaTexto(termoBuscaGrupoManual);
    if (!termo) return gruposDisponiveisParaSelecao;
    return gruposDisponiveisParaSelecao.filter((g: any) => matchGrupoComPalavrasChave(g, termoBuscaGrupoManual));
  }, [gruposDisponiveisParaSelecao, termoBuscaGrupoManual]);

  const selecionarGrupoManual = (grupoId: string) => {
    setFormManual?.((prev: any) => ({ ...prev, grupoId }));
    if (typeof atualizarGrupoFormManual === 'function') {
      atualizarGrupoFormManual(grupoId);
    }
    const grp = gruposDisponiveisParaSelecao.find((g: any) => String(g?.id || '') === String(grupoId));
    setTermoBuscaGrupoManual(grp ? grp.nome : '');
    setDropdownGrupoManualAberto(false);
  };

  const limparGrupoManual = () => {
    setFormManual?.((prev: any) => ({ ...prev, grupoId: '', classificacao: '' }));
    if (typeof atualizarGrupoFormManual === 'function') {
      atualizarGrupoFormManual('');
    }
    setTermoBuscaGrupoManual('');
    setDropdownGrupoManualAberto(false);
  };

  const formatarValorUnitario4Decimais = (valor: number | null | undefined | string, comPrefixo = false): string => {
    if (valor === null || valor === undefined || valor === '') return '';
    const num = typeof valor === 'string'
      ? parseFloat(valor.replace(/\./g, '').replace(',', '.'))
      : Number(valor);
    if (!Number.isFinite(num) || isNaN(num) || num <= 0) return '';
    
    // Determinar casas decimais: mínimo 2, máximo 4
    const partesStr = num.toString().split('.');
    const casasSignificativas = partesStr[1] ? partesStr[1].length : 2;
    const casas = Math.min(4, Math.max(2, casasSignificativas));
    
    const partes = num.toFixed(casas).split('.');
    const inteiro = partes[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    const decimal = partes[1] || '00';
    const fmt = `${inteiro},${decimal}`;
    return comPrefixo ? `R$ ${fmt}` : fmt;
  };

  const tratarInputValorUnitario4Decimais = (raw: string): { textoFormatado: string; valorNumerico: number | undefined } => {
    if (!raw) return { textoFormatado: '', valorNumerico: undefined };

    let s = raw.replace(/R\$/gi, '').replace(/\s+/g, '');
    s = s.replace(/[^0-9,\.]/g, '');

    if (!s) return { textoFormatado: '', valorNumerico: undefined };

    if (s.includes(',') && s.includes('.')) {
      s = s.replace(/\./g, '');
    } else if (s.includes('.')) {
      s = s.replace('.', ',');
    }

    const partes = s.split(',');
    let inteiro = partes[0] || '';
    let decimal = partes.length > 1 ? partes.slice(1).join('') : null;

    if (inteiro === '' && decimal !== null) {
      inteiro = '0';
    }

    if (decimal !== null) {
      decimal = decimal.slice(0, 4);
    }

    if (inteiro.length > 1 && inteiro.startsWith('0')) {
      inteiro = inteiro.replace(/^0+/, '') || '0';
    }

    const textoFormatado = decimal !== null ? `${inteiro},${decimal}` : inteiro;
    const numParsed = parseFloat(`${inteiro || '0'}.${decimal !== null ? decimal : '0'}`);
    const valorNumerico = Number.isFinite(numParsed) && numParsed > 0 ? numParsed : undefined;

    return { textoFormatado, valorNumerico };
  };
  const validarETrocarEtapa = (novaEtapa: 1 | 2 | 3 | 4 | 5) => {
    const atual = etapaModalAdicionarProduto;
    if (novaEtapa === atual) return;
    if (novaEtapa < atual) {
      if (typeof setEtapa1MensagemErro === 'function') setEtapa1MensagemErro('');
      if (typeof setEtapa3MensagemErro === 'function') setEtapa3MensagemErro('');
      setEtapaModalAdicionarProduto(novaEtapa);
      return;
    }
    for (let proxEtapa = ((atual + 1) as 1 | 2 | 3 | 4 | 5); proxEtapa <= novaEtapa; proxEtapa = ((proxEtapa + 1) as 1 | 2 | 3 | 4 | 5)) {
      const saindo = ((proxEtapa - 1) as 1 | 2 | 3 | 4 | 5);
      if (saindo === 1) {
        if (typeof setEtapa1MensagemErro === 'function') setEtapa1MensagemErro('');
        if (typeof setEtapa3MensagemErro === 'function') setEtapa3MensagemErro('');
      }
      if (saindo === 2) {
        if (typeof setEtapa3MensagemErro === 'function') setEtapa3MensagemErro('');
      }
      if (saindo === 3) {
        const msg = verificarEtapa3PodeAvancar(
          typeof obterEstadoClassificacaoGrupo !== 'undefined' ? obterEstadoClassificacaoGrupo : null,
          typeof gruposPersonalizadosDisponiveis !== 'undefined' ? gruposPersonalizadosDisponiveis : []
        );
        if (msg) {
          if (typeof setEtapa3MensagemErro === 'function') setEtapa3MensagemErro(msg);
          return;
        }
        if (typeof setEtapa3MensagemErro === 'function') setEtapa3MensagemErro('');
      }
      setEtapaModalAdicionarProduto(proxEtapa);
    }
  };
  const podeIrParaEtapa = (destino: number): { permitido: boolean; motivo?: string } => {
    const atual = etapaModalAdicionarProduto;
    if (destino <= atual) return { permitido: true };
    if (destino > 5) return { permitido: false, motivo: 'Etapa indisponível' };
    for (let saindo = atual; saindo < destino; saindo++) {
      if (saindo === 3) {
        const msg = verificarEtapa3PodeAvancar(
          typeof obterEstadoClassificacaoGrupo !== 'undefined' ? obterEstadoClassificacaoGrupo : null,
          typeof gruposPersonalizadosDisponiveis !== 'undefined' ? gruposPersonalizadosDisponiveis : []
        );
        if (msg) return { permitido: false, motivo: msg };
      }
    }
    return { permitido: true };
  };
  return (
        <div className="fixed inset-0 bg-black/30 backdrop-blur-sm z-50 flex items-center justify-center p-2 sm:p-4">
          <div
            className="bg-white rounded-2xl w-full max-w-[99vw] shadow-2xl flex flex-col"
            style={{ maxHeight: '98vh', width: 'min(1800px, 99vw)', height: 'min(98vh, 1200px)' }}
          >
            
            <div className="px-5 py-3.5 sm:px-6 sm:py-4 border-b border-[#E5E8F0] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#EEF2FF] border border-[#C7D2FE] flex items-center justify-center text-[#3558C8] shrink-0">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                  </svg>
                </div>
                <div>
                  <h2 className="text-gray-900 text-base sm:text-lg font-semibold">Adicionar Entrada</h2>
                  <p className="text-xs text-gray-400 mt-0.5">
                    Importe uma NF-e ou XML e confira os itens para entrada no estoque.
                  </p>
                </div>
              </div>
              <button
                onClick={() => {
                  setModal(null);
                  setTimeout(() => setEtapaModalAdicionarProduto(1), 120);
                }}
                className="inline-flex items-center gap-2 rounded-lg border border-[#E5E8F0] bg-white px-2.5 py-1.5 text-sm font-medium text-gray-600 hover:bg-gray-50 transition"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
                <span className="hidden sm:inline">Fechar</span>
              </button>
            </div>

            
            <div className="px-5 sm:px-8 py-3.5 border-b border-[#E5E8F0] shrink-0 bg-[#FCFCFF]">
              <div className="grid grid-cols-5 gap-2 sm:gap-4 max-w-[1100px] mx-auto">
                {[
                  { n: 1, label: 'Pedido', hint: 'Vincular pedido' },
                  { n: 2, label: 'XML', hint: 'Importar arquivo' },
                  { n: 3, label: 'Produtos', hint: 'Conferir itens' },
                  { n: 4, label: 'Conferência', hint: 'Validar e ajustar' },
                  { n: 5, label: 'Finalizar', hint: 'Concluir entrada' },
                ].map((step, idx, arr) => {
                  const ativo = etapaModalAdicionarProduto === step.n;
                  const concluido = etapaModalAdicionarProduto > step.n;
                  const disp = podeIrParaEtapa(step.n);
                  const bloqueado = !disp.permitido;
                  return (
                    <div key={step.n} className="flex items-center gap-2 sm:gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => {
                          if (bloqueado) {
                            if (typeof setEtapa3MensagemErro === 'function' && disp.motivo) setEtapa3MensagemErro(disp.motivo);
                            return;
                          }
                          validarETrocarEtapa(step.n as 1 | 2 | 3 | 4 | 5);
                        }}
                        title={bloqueado ? (disp.motivo || 'Conclua as etapas anteriores antes de avançar') : (ativo ? 'Etapa atual' : concluido ? `Voltar para etapa ${step.n} — ${step.label}` : `Ir para etapa ${step.n} — ${step.label}`)}
                        className={`shrink-0 inline-flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-full border-2 text-sm font-semibold transition ${
                          concluido
                            ? 'bg-[#2563EB] border-[#2563EB] text-white shadow-sm'
                            : ativo
                            ? 'bg-[#2563EB] border-[#2563EB] text-white shadow-[0_0_0_4px_#DBEAFE]'
                            : bloqueado
                            ? 'bg-[#F3F4F6] border-[#E5E7EB] text-gray-400 opacity-60 cursor-not-allowed'
                            : 'bg-white border-[#D1D5DB] text-gray-500 hover:border-[#9CA3AF] hover:bg-gray-50 cursor-pointer'
                        }`}
                      >
                        {concluido ? (
                          <svg className="w-4 h-4 sm:w-4.5 sm:h-4.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                          </svg>
                        ) : (
                          String(step.n)
                        )}
                      </button>
                      <div className="flex-1 min-w-0">
                        <p
                          className={`text-xs sm:text-sm font-semibold truncate ${
                            ativo || concluido ? 'text-gray-900' : 'text-gray-400'
                          }`}
                        >
                          {step.label}
                        </p>
                        <p className="text-[10px] sm:text-xs text-gray-400 truncate">{step.hint}</p>
                      </div>
                      {idx < arr.length - 1 ? (
                        <div
                          className={`hidden sm:block w-full h-[2px] rounded-full ${
                            concluido ? 'bg-[#2563EB]' : 'bg-[#E5E7EB]'
                          }`}
                          style={{ minWidth: 16, width: '100%', marginInline: '-8px' }}
                        />
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>

            
            <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-0">
              
              <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 lg:px-8 py-5 lg:py-6 bg-[#FAFBFF]">
                {etapaModalAdicionarProduto <= 4 && (
                  <div className="space-y-4 max-w-[1200px] mx-auto">
                    
                    {etapaModalAdicionarProduto === 1 && (
                      <>
                        
                        {etapa1MensagemErro && (
                          <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800">
                            <p className="font-semibold">Selecione um pedido para continuar</p>
                            <p className="mt-0.5 leading-5 break-words">{etapa1MensagemErro}</p>
                          </div>
                        )}

                        <div className="rounded-2xl border border-[#D9E2FF] bg-white p-4 sm:p-5 space-y-4">
                          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                            <div className="flex items-center gap-3">
                              <div className="w-9 h-9 rounded-xl bg-[#EEF2FF] border border-[#C7D2FE] flex items-center justify-center text-[#3558C8] shrink-0">
                                <svg className="w-4.5 h-4.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                                </svg>
                              </div>
                              <div>
                                <h3 className="text-sm font-semibold text-gray-900">
                                  1. Pedido Vinculado
                                </h3>
                                <p className="text-xs text-gray-500 mt-0.5">
                                  Selecione o pedido para vincular esta entrada.
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => setPedidoRecebimentoSelecionadoId('')}
                              className="text-xs font-medium text-[#3558C8] hover:text-[#2447B8]"
                            >
                              Limpar seleção
                            </button>
                          </div>

                          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(320px,0.5fr)] gap-4">
                            <div className="space-y-1.5">
                              <label className="block text-xs font-medium text-gray-600">Pedido</label>
                              <select
                                value={pedidoRecebimentoSelecionadoId}
                                onChange={(e) => setPedidoRecebimentoSelecionadoId(e.target.value)}
                                className="w-full rounded-xl border border-[#C7D2FE] bg-white px-3 py-2.5 text-sm text-gray-700 outline-none transition focus:border-[#2563EB] focus:ring-2 focus:ring-[#DBEAFE]"
                              >
                                <option value="">Selecione um pedido...</option>
                                {pedidosRecebimentoDisponiveis.map((pedido) => (
                                  <option key={pedido.id} value={pedido.id}>
                                    {pedido.nome} • {pedido.fornecedorNome || 'Fornecedor não informado'}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="rounded-xl border border-[#C7D2FE] bg-[#F8FAFF] px-3 py-3 space-y-1.5">
                              <label className="flex items-start gap-2 cursor-pointer select-none">
                                <input
                                  type="checkbox"
                                  checked
                                  readOnly
                                  className="mt-0.5 w-4 h-4 rounded border-[#C7D2FE] text-[#2563EB] focus:ring-[#DBEAFE]"
                                />
                                <div className="flex-1 min-w-0">
                                  <p className="text-xs font-semibold text-gray-800">
                                    Conferir automaticamente
                                  </p>
                                  <p className="text-[11px] text-gray-500 mt-0.5">
                                    Ativar conferência automática dos itens recebidos.
                                  </p>
                                </div>
                              </label>
                            </div>
                          </div>

                          {pedidoRecebimentoSelecionado ? (
                            <>
                              <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                                <div className="rounded-xl border border-[#E5E8F0] bg-white px-3 py-2.5">
                                  <p className="text-[11px] uppercase tracking-[0.12em] text-gray-400">Itens esperados</p>
                                  <p className="mt-1 text-base font-semibold text-gray-900">
                                    {pedidoRecebimentoSelecionado.itensEsperados.length}
                                  </p>
                                </div>
                                <div className="rounded-xl border border-green-200 bg-green-50 px-3 py-2.5">
                                  <p className="text-[11px] uppercase tracking-[0.12em] text-green-700">Conferidos</p>
                                  <p className="mt-1 text-base font-semibold text-green-800">
                                    {conferenciaPedidoSelecionado?.itensEncontrados.length || 0}
                                  </p>
                                </div>
                                <div
                                  className={`rounded-xl px-3 py-2.5 border ${
                                    conferenciaPedidoSelecionado?.itensFaltantes.length
                                      ? 'border-red-200 bg-red-50'
                                      : 'border-green-200 bg-green-50'
                                  }`}
                                >
                                  <p
                                    className={`text-[11px] uppercase tracking-[0.12em] ${
                                      conferenciaPedidoSelecionado?.itensFaltantes.length
                                        ? 'text-red-600'
                                        : 'text-green-700'
                                    }`}
                                  >
                                    Status do pedido
                                  </p>
                                  <p
                                    className={`mt-1 text-sm font-semibold ${
                                      conferenciaPedidoSelecionado?.itensFaltantes.length
                                        ? 'text-red-700'
                                        : 'text-green-800'
                                    }`}
                                  >
                                    {conferenciaPedidoSelecionado?.itensFaltantes.length
                                      ? `${conferenciaPedidoSelecionado.itensFaltantes.length} item(ns) ainda faltam`
                                      : 'Todos os itens do pedido foram localizados'}
                                  </p>
                                </div>
                              </div>

                              {conferenciaPedidoSelecionado?.itensFaltantes.length ? (
                                <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-3">
                                  <p className="text-sm font-semibold text-red-700">
                                    Itens pendentes de conferência
                                  </p>
                                  <p className="text-xs text-red-600 mt-1">
                                    Se finalizar agora, o sistema cria automaticamente um novo pedido apenas com estes itens faltantes.
                                  </p>
                                  <div className="mt-2 flex flex-wrap gap-2">
                                    {(conferenciaPedidoSelecionado?.itensFaltantes ?? []).map((registro) => {
                                      const motivos: string[] = [];
                                      if (!registro.encontrado) motivos.push('GP ausente');
                                      if (registro.quantidadeFaltante > 0) motivos.push('Qtd. menor');
                                      if (registro.divergenciaValorUnitario) motivos.push('Vlr. unitário divergente');
                                      if (registro.divergenciaValorTotal) motivos.push('Vlr. total divergente');
                                      return (
                                        <div
                                          key={registro.item.id}
                                          className="flex flex-wrap items-center gap-1.5 rounded-full border border-red-200 bg-white px-3 py-1 text-xs font-medium text-red-700"
                                        >
                                          <span>{registro.item.grupo || registro.item.nomeProduto}</span>
                                          {motivos.length > 0 ? (
                                            <span className="rounded-full bg-red-100 text-red-700 px-1.5 py-0.5 text-[10px]">
                                              {motivos.join(' • ')}
                                            </span>
                                          ) : null}
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              ) : null}
                            </>
                          ) : (
                            <div className="rounded-xl border border-dashed border-[#C7D2FE] bg-white px-4 py-4 text-sm text-gray-500">
                              Selecione um pedido pendente para ativar a conferência automática dos itens recebidos.
                            </div>
                          )}
                        </div>
                      </>
                    )}
                        
                    {etapaModalAdicionarProduto === 2 && (
                        <div className="rounded-2xl border border-[#E5E8F0] bg-white p-4 sm:p-5 space-y-4">
                          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                            <div className="flex items-center gap-3">
                              <div className="w-9 h-9 rounded-xl bg-[#EEF2FF] border border-[#C7D2FE] flex items-center justify-center text-[#3558C8] shrink-0">
                                <svg className="w-4.5 h-4.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                                </svg>
                              </div>
                              <div>
                                <h3 className="text-sm font-semibold text-gray-900">2. Importação da NF-e (XML)</h3>
                                <p className="text-xs text-gray-500 mt-0.5">
                                  Importe o arquivo XML da NF-e ou informe a chave de acesso.
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={abrirCriacaoGrupo}
                              className="inline-flex items-center gap-2 rounded-xl border border-[#C7D2FE] bg-[#EEF2FF] px-3 py-1.5 text-sm font-medium text-[#3558C8] hover:bg-[#E0E7FF] transition"
                            >
                              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                              </svg>
                              <span>Configurações de Estoque</span>
                            </button>
                          </div>

                          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-5 items-stretch">
                            
                            <div className="rounded-2xl border-2 border-dashed border-[#C7D2FE] bg-gradient-to-br from-[#F8FAFF] to-[#EEF2FF66] p-0 overflow-hidden">
                              <BarcodeScanner
                                layoutMode="upload-only"
                                onProdutoEncontrado={handleProdutoEncontrado}
                                onVariosProdutosEncontrados={handleVariosProdutosEncontrados}
                              />
                            </div>

                            
                            <div className="hidden lg:flex flex-col items-center justify-center py-2">
                              <div className="w-8 h-8 rounded-full border border-[#E5E8F0] bg-white flex items-center justify-center text-xs font-semibold text-gray-500 shadow-sm">
                                ou
                              </div>
                            </div>
                            <div className="flex lg:hidden items-center justify-center">
                              <div className="flex items-center gap-3 w-full">
                                <div className="h-px bg-[#E5E8F0] flex-1" />
                                <span className="text-xs font-semibold text-gray-500 px-2">ou</span>
                                <div className="h-px bg-[#E5E8F0] flex-1" />
                              </div>
                            </div>

                            <div className="p-0">
                              <BarcodeScanner
                                layoutMode="chave-only"
                                onProdutoEncontrado={handleProdutoEncontrado}
                                onVariosProdutosEncontrados={handleVariosProdutosEncontrados}
                              />
                            </div>
                            
                            
                          </div>

                          <div className="flex items-start gap-2 rounded-xl border border-[#C7D2FE] bg-[#EFF6FF] px-3 py-2.5">
                            <svg className="w-4 h-4 text-[#2563EB] mt-0.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                            </svg>
                            <p className="text-xs text-[#1E40AF] leading-5">
                              O XML retornado pela API será importado diretamente no estoque, mantendo o mesmo fluxo de importação.
                            </p>
                          </div>
                        </div>
                    )}
                        
                    
                    {etapaModalAdicionarProduto === 3 && (
                      <div className="space-y-4">
                        {/* === Adicionar Manualmente === */}
                        <div className="rounded-2xl border border-green-200 bg-green-50 p-4 sm:p-5 space-y-4">
                          <div className="flex items-center justify-between gap-3">
                            <div>
                              <h3 className="text-sm font-semibold text-gray-900">Adicionar Manualmente</h3>
                              <p className="mt-1 text-xs text-gray-500">
                                Use quando o recebimento vier por recibo ou sem XML.
                              </p>
                            </div>
                            <button
                              onClick={() => setMostrarFormManual(!mostrarFormManual)}
                              className="flex items-center gap-2 px-3 py-1.5 bg-white border border-green-200 rounded-lg text-xs font-medium text-green-700 hover:bg-green-100 transition"
                            >
                              {mostrarFormManual ? (
                                <>
                                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 12H4" />
                                  </svg>
                                  Fechar
                                </>
                              ) : (
                                <>
                                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                                  </svg>
                                  Abrir Formulário
                                </>
                              )}
                            </button>
                          </div>
                          {mostrarFormManual ? (
                            <div className="space-y-4 border border-green-200 rounded-xl bg-white p-4">
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                <div>
                                  <label className="block text-xs font-medium text-gray-600 mb-1">Nome do produto</label>
                                  <input
                                    type="text"
                                    value={formManual.nome || ''}
                                    onChange={(e) => {
                                      const nome = e.target.value;
                                      setFormManual((prev: any) => {
                                        const extracao = (!prev.validade || !prev.lote) ? extrairValidadeELoteDoTexto(nome) : null;
                                        return {
                                          ...prev,
                                          nome,
                                          ...(!prev.validade && extracao?.validade ? { validade: extracao.validade } : {}),
                                          ...(!prev.lote && extracao?.lote ? { lote: extracao.lote } : {}),
                                        };
                                      });
                                    }}
                                    placeholder="Ex: Álcool 70%"
                                    className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm outline-none focus:border-[#4169E1] focus:ring-2 focus:ring-[#4169E133]"
                                  />
                                </div>
                                <div>
                                  <label className="block text-xs font-medium text-gray-600 mb-1">Código</label>
                                  <input
                                    type="text"
                                    value={formManual.codigo || ''}
                                    onChange={(e) => setFormManual((prev: any) => ({ ...prev, codigo: e.target.value }))}
                                    placeholder="Código interno / GTIN"
                                    className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm outline-none focus:border-[#4169E1] focus:ring-2 focus:ring-[#4169E133]"
                                  />
                                </div>
                                <div>
                                  <label className="block text-xs font-medium text-gray-600 mb-1 flex items-center justify-between">
                                    <span className="flex items-center gap-1.5">
                                      Grupo
                                      <button
                                        type="button"
                                        onClick={abrirCriacaoGrupo}
                                        className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-[#C7D2FE] bg-white text-[11px] font-semibold text-[#3558C8] hover:bg-[#EEF2FF] transition"
                                        title="Criar novo grupo"
                                      >+</button>
                                    </span>
                                    {formManual.grupoId && (
                                      <button
                                        type="button"
                                        onClick={limparGrupoManual}
                                        className="text-[11px] font-medium text-gray-400 hover:text-red-600 transition"
                                      >
                                        Limpar
                                      </button>
                                    )}
                                  </label>

                                  <div ref={grupoComboboxRef} className="relative">
                                    <div className="relative">
                                      <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-gray-400">
                                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                                        </svg>
                                      </div>

                                      <input
                                        type="text"
                                        value={termoBuscaGrupoManual}
                                        onChange={(e) => {
                                          setTermoBuscaGrupoManual(e.target.value);
                                          setDropdownGrupoManualAberto(true);
                                          if (!e.target.value.trim() && formManual.grupoId) {
                                            limparGrupoManual();
                                          }
                                        }}
                                        onFocus={() => setDropdownGrupoManualAberto(true)}
                                        onKeyDown={(e) => {
                                          if (e.key === 'Escape') {
                                            setDropdownGrupoManualAberto(false);
                                          } else if (e.key === 'Enter') {
                                            e.preventDefault();
                                            if (gruposFiltradosPorBusca.length === 1) {
                                              selecionarGrupoManual(gruposFiltradosPorBusca[0].id);
                                            }
                                          }
                                        }}
                                        placeholder="Pesquisar grupo ou palavras-chave..."
                                        className="w-full rounded-lg border border-[#CBD5E1] pl-9 pr-8 py-2 text-sm outline-none focus:border-[#4169E1] focus:ring-2 focus:ring-[#4169E133] bg-white transition"
                                      />

                                      <div className="absolute inset-y-0 right-0 flex items-center pr-2">
                                        {formManual.grupoId || termoBuscaGrupoManual ? (
                                          <button
                                            type="button"
                                            onClick={limparGrupoManual}
                                            className="p-1 text-gray-400 hover:text-gray-600 rounded"
                                            title="Limpar seleção"
                                          >
                                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                                            </svg>
                                          </button>
                                        ) : (
                                          <button
                                            type="button"
                                            onClick={() => setDropdownGrupoManualAberto((prev) => !prev)}
                                            className="p-1 text-gray-400 hover:text-gray-600 rounded"
                                            title="Ver todos os grupos"
                                          >
                                            <svg className={`w-4 h-4 transition-transform ${dropdownGrupoManualAberto ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                                            </svg>
                                          </button>
                                        )}
                                      </div>
                                    </div>

                                    {dropdownGrupoManualAberto && (
                                      <div className="absolute z-50 mt-1 w-full rounded-xl border border-[#CBD5E1] bg-white shadow-xl max-h-60 overflow-y-auto py-1 text-sm divide-y divide-gray-100">
                                        <button
                                          type="button"
                                          onClick={limparGrupoManual}
                                          className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between transition ${
                                            !formManual.grupoId ? 'bg-[#EEF2FF] text-[#2563EB] font-semibold' : 'text-gray-500 hover:bg-gray-50'
                                          }`}
                                        >
                                          <span>— Sem grupo (Nenhum) —</span>
                                          {!formManual.grupoId && (
                                            <svg className="w-3.5 h-3.5 text-[#2563EB]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                                            </svg>
                                          )}
                                        </button>

                                        {gruposFiltradosPorBusca.length > 0 ? (
                                          gruposFiltradosPorBusca.map((g: any) => {
                                            const isSelected = String(formManual.grupoId || '') === String(g.id);
                                            return (
                                              <button
                                                key={g.id}
                                                type="button"
                                                onClick={() => selecionarGrupoManual(g.id)}
                                                className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2 transition ${
                                                  isSelected
                                                    ? 'bg-[#EEF2FF] text-[#2563EB] font-semibold'
                                                    : 'text-gray-800 hover:bg-[#F8FAFC]'
                                                }`}
                                              >
                                                <div className="min-w-0 flex-1">
                                                  <p className="truncate text-sm">{g.nome}</p>
                                                  {normalizarPalavrasChave(g.palavrasChave).length > 0 ? (
                                                    <p className="text-[11px] text-blue-600 truncate">
                                                      <svg className="w-2.5 h-2.5 text-blue-500 shrink-0 inline-block mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" /></svg>{normalizarPalavrasChave(g.palavrasChave).join(', ')}
                                                    </p>
                                                  ) : g.descricao ? (
                                                    <p className="text-[11px] text-gray-400 truncate">{g.descricao}</p>
                                                  ) : null}
                                                </div>
                                                <div className="flex items-center gap-1.5 shrink-0">
                                                  {g.classificacao ? (
                                                    <span className="text-[10px] font-medium px-1.5 py-0.5 rounded border border-blue-200 bg-blue-50 text-blue-700">
                                                      {g.classificacao}
                                                    </span>
                                                  ) : (
                                                    <span className="text-[10px] font-medium px-1.5 py-0.5 rounded border border-amber-200 bg-amber-50 text-amber-700">
                                                      Sem classif.
                                                    </span>
                                                  )}
                                                  {isSelected && (
                                                    <svg className="w-4 h-4 text-[#2563EB]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                                                    </svg>
                                                  )}
                                                </div>
                                              </button>
                                            );
                                          })
                                        ) : (
                                          <div className="px-3 py-3 text-center text-xs text-gray-500">
                                            <p>Nenhum grupo encontrado com &quot;{termoBuscaGrupoManual}&quot;</p>
                                            <button
                                              type="button"
                                              onClick={abrirCriacaoGrupo}
                                              className="mt-1.5 inline-flex items-center gap-1 text-[#2563EB] hover:underline font-semibold"
                                            >
                                              + Criar novo grupo
                                            </button>
                                          </div>
                                        )}
                                      </div>
                                    )}

                                    {estadoGrupoManual?.alerta ? (
                                      <button
                                        type="button"
                                        onClick={() => { if (typeof abrirModalEditarGrupoPorId === 'function') abrirModalEditarGrupoPorId(formManual.grupoId); }}
                                        className="mt-1 inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-[11px] leading-4 font-semibold text-red-700 px-2 py-1 transition"
                                        title="Clique para abrir a edição deste grupo no Configurações de Estoque e vincular uma classificação."
                                      >
                                        <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                                        </svg>
                                        {estadoGrupoManual.alerta}
                                      </button>
                                    ) : null}
                                  </div>
                                </div>
                                <div>
                                  <label className="block text-xs font-medium text-gray-600 mb-1 flex items-center gap-1.5">
                                    Classificação
                                    <button
                                      type="button"
                                      onClick={abrirCriacaoClassificacao}
                                      className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-[#C7D2FE] bg-white text-[11px] font-semibold text-[#3558C8] hover:bg-[#EEF2FF] transition"
                                      title="Criar classificação"
                                    >+</button>
                                  </label>
                                  {(() => {
                                    const grupoSelecionado = (() => {
                                      const grupos = Array.isArray(gruposPersonalizadosDisponiveis) ? gruposPersonalizadosDisponiveis : [];
                                      return grupos.find((g) => String(g?.id || '') === String(formManual.grupoId || ''));
                                    })();
                                    const classifValor = formManual.classificacao || grupoSelecionado?.classificacao || '';
                                    const semClassificacaoMasTemGrupo = !classifValor && Boolean(formManual.grupoId);
                                    if (semClassificacaoMasTemGrupo) {
                                      return (
                                        <button
                                          type="button"
                                          onClick={() => { if (typeof abrirModalEditarGrupoPorId === 'function') abrirModalEditarGrupoPorId(formManual.grupoId); }}
                                          className="group w-full inline-flex items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 px-3 py-2 text-sm font-semibold text-amber-800 transition shadow-sm"
                                          title={`Clique para abrir o modal de edição do grupo "${grupoSelecionado?.nome || 'selecionado'}" no Configurações de Estoque e vincular uma classificação.`}
                                        >
                                          <span className="flex items-center gap-2 min-w-0">
                                            <svg className="w-4 h-4 shrink-0 text-amber-700" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M4.93 19h14.14a2 2 0 001.8-2.68L14.1 4.5a2 2 0 00-3.58 0L3.14 16.32A2 2 0 004.93 19z" />
                                            </svg>
                                            <span className="truncate text-left">Sem classificação vinculada</span>
                                          </span>
                                          <span className="inline-flex items-center gap-1 shrink-0 rounded-lg bg-white/80 group-hover:bg-white border border-amber-300 text-[11px] font-bold text-amber-900 px-2 py-1 transition">
                                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                                            </svg>
                                            Editar grupo
                                          </span>
                                        </button>
                                      );
                                    }
                                    return (
                                      <input
                                        type="text"
                                        value={classifValor || ''}
                                        readOnly
                                        disabled
                                        placeholder={formManual.grupoId ? 'Sem classificação' : '— Selecione um grupo acima —'}
                                        className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm bg-[#F8FAFC] text-gray-600 outline-none disabled:opacity-100"
                                      />
                                    );
                                  })()}
                                </div>
                                <div>
                                  <label className="block text-xs font-medium text-gray-600 mb-1">Apresentação / Unidade</label>
                                  <input
                                    type="text"
                                    value={formManual.unidade || ''}
                                    onChange={(e) => setFormManual((prev: any) => ({ ...prev, unidade: e.target.value }))}
                                    placeholder="Ex: UN, CX, PCT, KG, mL"
                                    className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm outline-none focus:border-[#4169E1] focus:ring-2 focus:ring-[#4169E133]"
                                  />
                                </div>
                                <div className="grid grid-cols-2 gap-2">
                                  <div>
                                    <label className="block text-xs font-medium text-gray-600 mb-1">Quantidade</label>
                                    <input
                                      type="number"
                                      min={1}
                                      value={formManual.quantidade !== undefined && formManual.quantidade !== null ? formManual.quantidade : 1}
                                      onChange={(e) => setFormManual((prev: any) => ({ ...prev, quantidade: e.target.value === '' ? '' : parseInt(e.target.value) || 1 }))}
                                      placeholder="1"
                                      className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm outline-none focus:border-[#4169E1] focus:ring-2 focus:ring-[#4169E133]"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-xs font-medium text-gray-600 mb-1">Qtd. por Apres.</label>
                                    <input
                                      type="number"
                                      min={0} step="any"
                                      value={Number.isFinite(formManual.qtdPorApresentacao as any) ? String(formManual.qtdPorApresentacao) : ''}
                                      onChange={(e) => {
                                        const v = e.target.value;
                                        setFormManual((prev: any) => ({ ...prev, qtdPorApresentacao: v === '' ? undefined : parseFloat(v) || 0 }));
                                      }}
                                      placeholder="Ex: 10"
                                      className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm outline-none focus:border-[#4169E1] focus:ring-2 focus:ring-[#4169E133]"
                                    />
                                  </div>
                                </div>
                                <div>
                                  <label className="block text-xs font-medium text-gray-600 mb-1">Unid. por Apres.</label>
                                  <select
                                    value="UN"
                                    onChange={(e) => setFormManual((prev: any) => ({ ...prev, unidadesPorConteudo: 'UN' }))}
                                    className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm outline-none focus:border-[#4169E1] focus:ring-2 focus:ring-[#4169E133] bg-white font-medium"
                                  >
                                    <option value="UN">Unidade (UN)</option>
                                  </select>
                                </div>
                                <div>
                                  <label className="block text-xs font-medium text-gray-600 mb-1">
                                    Valor Unitário (R$) <span className="text-[11px] text-gray-400 font-normal">(até 4 casas decimais)</span>
                                  </label>
                                  <div className="relative">
                                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-medium text-gray-400 pointer-events-none">R$</span>
                                    <input
                                      type="text"
                                      inputMode="decimal"
                                      value={formManual.precoUnitario !== undefined && formManual.precoUnitario !== '' ? formManual.precoUnitario : (formManual.valorUnitario ? formatarValorUnitario4Decimais(formManual.valorUnitario) : '')}
                                      onChange={(e) => {
                                        const { textoFormatado, valorNumerico } = tratarInputValorUnitario4Decimais(e.target.value);
                                        setFormManual((prev: any) => ({
                                          ...prev,
                                          precoUnitario: textoFormatado,
                                          valorUnitario: valorNumerico,
                                        }));
                                      }}
                                      onBlur={() => {
                                        if (formManual.valorUnitario && formManual.valorUnitario > 0) {
                                          const finalFmt = formatarValorUnitario4Decimais(formManual.valorUnitario);
                                          setFormManual((prev: any) => ({
                                            ...prev,
                                            precoUnitario: finalFmt,
                                          }));
                                        }
                                      }}
                                      placeholder="0,0000"
                                      className="w-full rounded-lg border border-[#CBD5E1] pl-9 pr-3 py-2 text-sm outline-none focus:border-[#4169E1] focus:ring-2 focus:ring-[#4169E133] font-medium tabular-nums"
                                    />
                                  </div>
                                </div>
                                <div>
                                  <label className="block text-xs font-medium text-gray-600 mb-1">Lote</label>
                                  <input
                                    type="text"
                                    value={formManual.lote || ''}
                                    onChange={(e) => setFormManual((prev: any) => ({ ...prev, lote: e.target.value }))}
                                    placeholder="Nº do lote (opcional)"
                                    className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm outline-none focus:border-[#4169E1] focus:ring-2 focus:ring-[#4169E133]"
                                  />
                                </div>
                                <div>
                                  <label className="block text-xs font-medium text-gray-600 mb-1">Validade</label>
                                  <input
                                    type="text"
                                    value={formManual.validade || ''}
                                    onChange={(e) => setFormManual((prev: any) => ({ ...prev, validade: formatarValidadeInput(e.target.value) }))}
                                    placeholder="DD·MM·AAAA (opcional)"
                                    className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm outline-none focus:border-[#4169E1] focus:ring-2 focus:ring-[#4169E133]"
                                  />
                                </div>
                              </div>
                              {(() => {
                                const listaErros = Array.isArray(errosManual) ? errosManual : Object.values(errosManual || {});
                                if (!listaErros.length) return null;
                                return (
                                  <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 space-y-1">
                                    {listaErros.map((msg: any, i: number) => (
                                      <p key={i} className="text-xs text-red-700">• {String(msg)}</p>
                                    ))}
                                  </div>
                                );
                              })()}
                              <div className="flex justify-end">
                                <button
                                  type="button"
                                  onClick={adicionarProdutoManual}
                                  disabled={!canManageStock}
                                  className="flex items-center gap-2 px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg text-sm font-medium transition disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                                  </svg>
                                  Adicionar à Lista
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="rounded-xl border border-dashed border-green-300 bg-[#FFFFFFCC] px-4 py-6 text-sm text-gray-600">
                              Abra este bloco quando precisar incluir item manual, lote ou validade sem depender do XML.
                            </div>
                          )}
                        </div>

                        {/* === KPIs: Validação movimento + grupo/classificação === */}
                        {produtosLeitura.length > 0 && (
                          <div className="space-y-3">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                              <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5 border border-[#E5E8F0]">
                                <p className="text-xs text-gray-400">Total consolidado (Qtd × Qtd. por Apres.)</p>
                                <p className="text-sm font-semibold text-[#7C3AED] mt-1">
                                  {Number.isInteger(totalItensMovimento)
                                    ? String(totalItensMovimento)
                                    : totalItensMovimento.toFixed(2).replace('.', ',')}
                                </p>
                                <p className="text-xs text-gray-500 mt-1">Referência usada no resumo da entrada.</p>
                              </div>
                              <div
                                className={`rounded-lg px-3 py-2.5 border ${
                                  itensMovimentoInvalidos.length
                                    ? 'bg-red-50 border-red-200'
                                    : 'bg-green-50 border-green-200'
                                }`}
                              >
                                <p className={`text-xs ${
                                  itensMovimentoInvalidos.length ? 'text-red-500' : 'text-green-600'
                                }`}>Validação do movimento</p>
                                <p className={`text-sm font-semibold mt-1 ${
                                  itensMovimentoInvalidos.length ? 'text-red-700' : 'text-green-700'
                                }`}>
                                  {itensMovimentoInvalidos.length
                                    ? `${itensMovimentoInvalidos.length} item(ns) com total individual inválido`
                                    : 'Todos os itens possuem total individual válido'}
                                </p>
                              </div>
                            </div>
                            {itensComGrupoSemClassificacao.length > 0 ? (
                              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
                                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                                  <div>
                                    <p className="font-semibold">Grupo sem classificação vinculada</p>
                                    <p className="mt-1">
                                      {itensComGrupoSemClassificacao.length} item(ns) vinculados a grupo sem classificação cadastrada. Clique no grupo abaixo para abrir a edição e vincular uma classificação.
                                    </p>
                                  </div>
                                  <div className="flex flex-wrap gap-1.5 shrink-0">
                                    {(() => {
                                      const vistos = new Set<string>();
                                      const unicos: Array<{ id: string; nome: string }> = [];
                                      const grupos = Array.isArray(gruposPersonalizadosDisponiveis) ? gruposPersonalizadosDisponiveis : [];
                                      for (const p of itensComGrupoSemClassificacao) {
                                        const gid = String(p?.grupoId || '').trim();
                                        if (!gid || vistos.has(gid)) continue;
                                        vistos.add(gid);
                                        const grupo = grupos.find((g) => String(g?.id || '') === gid);
                                        unicos.push({ id: gid, nome: grupo?.nome ? String(grupo.nome) : 'Grupo' });
                                      }
                                      return unicos.map((g) => (
                                        <button
                                          key={g.id}
                                          type="button"
                                          onClick={() => { if (typeof abrirModalEditarGrupoPorId === 'function') abrirModalEditarGrupoPorId(g.id); }}
                                          className="inline-flex items-center gap-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 disabled:opacity-60 border border-amber-300 text-amber-900 text-xs font-semibold px-3 py-1.5 transition"
                                        >
                                          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                                          </svg>
                                          Editar: {g.nome}
                                        </button>
                                      ));
                                    })()}
                                  </div>
                                </div>
                              </div>
                            ) : null}

                            {etapa3MensagemErro && (
                              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800">
                                <p className="font-semibold">Pendências para continuar</p>
                                <p className="mt-0.5 leading-5 break-words">{etapa3MensagemErro}</p>
                              </div>
                            )}

                            {/* === TABELA UNIFICADA: Produtos da Entrada === */}
                            <div className="rounded-2xl border border-[#E5E8F0] bg-white overflow-hidden">
                              <div className="px-4 sm:px-5 py-3.5 border-b border-[#E5E8F0] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <h3 className="text-sm font-semibold text-gray-900">3. Produtos da Entrada</h3>
                                  <span className="inline-flex items-center rounded-full border border-[#C7D2FE] bg-[#EEF2FF] px-2 py-0.5 text-[11px] font-semibold text-[#3558C8]">
                                    {produtosLeitura.length} itens
                                  </span>

                                  {/* Ações e status da Inteligência Artificial */}
                                  {produtosLeitura.length > 0 && (
                                    <div className="flex items-center gap-2 ml-1 sm:ml-3 flex-wrap">
                                      {iaCarregando ? (
                                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 animate-pulse">
                                          <svg className="w-3.5 h-3.5 animate-spin text-blue-600" viewBox="0 0 24 24" fill="none">
                                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                                          </svg>
                                          Analisando com IA...
                                        </span>
                                      ) : (
                                        <>
                                          {qtdItensVerdes > 0 && (
                                            <button
                                              type="button"
                                              onClick={aceitarTodasVerdes}
                                              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold text-white bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 shadow-xs shadow-emerald-200 transition cursor-pointer"
                                              title="Confirma os vínculos identificados com alta confiança pela IA (Decisão 1 e 7)"
                                            >
                                              <svg className="w-3.5 h-3.5 text-emerald-100 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" />
                                              </svg>
                                              <span>Aceitar analise de {qtdItensVerdes} {qtdItensVerdes === 1 ? 'Item' : 'Itens'}</span>
                                            </button>
                                          )}

                                          {qtdItensVerdes > 0 || qtdItensAmarelos > 0 ? (
                                            <span className="text-[11px] text-gray-500 font-medium hidden md:inline">
                                              Analise completa de <strong>{qtdItensVerdes}</strong> {qtdItensVerdes === 1 ? 'grupo' : 'grupos'}
                                              {qtdItensAmarelos > 0 ? ` • ${qtdItensAmarelos} sugestões` : ''}
                                            </span>
                                          ) : null}
                                        </>
                                      )}
                                    </div>
                                  )}
                                </div>
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setTabelaRecolhida((v) => !v)}
                                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E8F0] bg-white px-2.5 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50 transition"
                                  >
                                    <svg className={`w-3.5 h-3.5 transition-transform ${tabelaRecolhida ? '' : 'rotate-180'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" />
                                    </svg>
                                    {tabelaRecolhida ? 'Expandir tabela' : 'Recolher tabela'}
                                  </button>
                                </div>
                              </div>
                              {!tabelaRecolhida && (
                                <div className="overflow-auto max-h-[52vh]">
                                  <table className="w-full min-w-[1660px] text-sm">
                                    <thead className="sticky top-0 z-10 bg-[#F5F7FB] shadow-[0_1px_0_0_#E5E8F0]">
                                      <tr>
                                        <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase">Código</th>
                                        <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase">Produto</th>
                                        <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase">
                                          <span className="inline-flex items-center gap-1.5">
                                            Classif.
                                            <button
                                              type="button"
                                              onClick={abrirCriacaoClassificacao}
                                              className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-[#C7D2FE] bg-white text-[11px] font-semibold text-[#3558C8] hover:bg-[#EEF2FF] transition"
                                              title="Criar nova classificação sem sair da tela"
                                            >+</button>
                                          </span>
                                        </th>
                                        <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase">
                                          <span className="inline-flex items-center gap-1.5">
                                            GP
                                            <button
                                              type="button"
                                              onClick={abrirCriacaoGrupo}
                                              className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-[#C7D2FE] bg-white text-[11px] font-semibold text-[#3558C8] hover:bg-[#EEF2FF] transition"
                                              title="Criar novo grupo sem sair da tela"
                                            >+</button>
                                          </span>
                                        </th>
                                        <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase">Apres.</th>
                                        <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase">Qtd</th>
                                        <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase">Qtd. por Apres.</th>
                                        <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase">Unid. por Apres.</th>
                                        <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase">Total</th>
                                        <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase">Lote</th>
                                        <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase">Validade</th>
                                        <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase">Valor Unit.</th>
                                        <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase">Valor Total</th>
                                        <th className="px-3 py-2 text-right text-xs font-medium text-gray-400 uppercase">Ações</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-[#F1F3F9]">
                                      {produtosLeitura.map((p, idx) => (
                                        <LinhaTabelaProdutoEtapa3
                                          key={idx}
                                          idx={idx}
                                          p={p}
                                          gruposDisponiveisParaSelecao={gruposDisponiveisParaSelecao}
                                          iaSugestao={iaSugestoes[idx]}
                                          isErroGeralAtivo={Boolean(etapa3MensagemErro)}
                                          obterEstadoClassificacaoGrupo={obterEstadoClassificacaoGrupo}
                                          formatarValidadeInput={formatarValidadeInput}
                                          abrirModalEditarGrupoPorId={abrirModalEditarGrupoPorId}
                                          abrirCriacaoGrupo={abrirCriacaoGrupo}
                                          abrirProdutoDetalhe={abrirProdutoDetalhe}
                                          removerProdutoLeitura={removerProdutoLeitura}
                                          onAtualizarProduto={handleAtualizarProdutoLeitura}
                                          atualizarGrupoProdutoLeitura={atualizarGrupoProdutoLeitura}
                                          calcularTotalItemConsolidado={calcularTotalItemConsolidado}
                                          normalizarUnidadeConteudo={normalizarUnidadeConteudo}
                                        />
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              )}
                              {produtosLeitura.length === 0 && (
                                <div className="px-4 py-10 text-center text-sm text-gray-400 border-t border-[#F1F5F9]">
                                  Nenhum produto adicionado. Importe um XML ou use o formulário acima.
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                        {produtosLeitura.length === 0 && (
                          <div className="rounded-2xl border-2 border-dashed border-[#C7D2FE] bg-gradient-to-br from-[#F8FAFF] to-[#EEF2FF66] p-8 flex flex-col items-center justify-center text-center">
                            <div className="w-14 h-14 rounded-2xl bg-white border border-[#C7D2FE] shadow-[0_4px_12px_-4px_#C7D2FE] flex items-center justify-center text-[#3558C8] mb-3">
                              <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                              </svg>
                            </div>
                            <p className="text-sm font-semibold text-gray-900">Nenhum produto listado</p>
                            <p className="text-xs text-gray-500 mt-1 max-w-md">Volte à etapa 2 para importar o XML da NF-e, ou abra o formulário "Adicionar Manualmente" acima para lançar os itens um a um.</p>
                          </div>
                        )}
                      </div>
                    )}

                    {etapaModalAdicionarProduto === 4 && (
                      <div className="rounded-2xl border border-[#E5E8F0] bg-white">
                        <div className="border-b border-[#E5E8F0] px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                          <div>
                            <p className="text-sm font-semibold text-gray-900">4. Resumo da conferência</p>
                            <p className="mt-0.5 text-xs text-gray-500">
                              Conferência por GP + quantidade + valores (unitário e total). Atualizada ao trocar pedido ou importar XML.
                            </p>
                          </div>
                        </div>
                        <div className="max-h-60 divide-y divide-[#F1F3F9] overflow-y-auto">
                          {((conferenciaPedidoSelecionado && conferenciaPedidoSelecionado.itensConferidos) ?? []).length > 0 ? (
                            ((conferenciaPedidoSelecionado && conferenciaPedidoSelecionado.itensConferidos) ?? []).map((registro) => {
                              const statusText = registro.conferenciaOk ? 'Conferido' : 'Faltando';
                              const statusCls = registro.conferenciaOk
                                ? 'border-green-200 bg-green-50 text-green-700'
                                : 'border-red-200 bg-red-50 text-red-700';
                              const fmt = (v) =>
                                Number.isFinite(v) && v !== 0
                                  ? formatarMoeda(v)
                                  : '-';
                              return (
                                <div key={registro.item?.id || registro.item?.gp || Math.random()} className="px-4 sm:px-5 py-3">
                                  <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
                                    <div className="min-w-0 space-y-1">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <p className="truncate text-sm font-semibold text-gray-900">
                                          {registro.item?.grupo || registro.item?.nomeProduto || 'Item sem nome'}
                                        </p>
                                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold border ${statusCls}`}>
                                          {statusText}
                                        </span>
                                        {registro.divergenciaValorUnitario ? (
                                          <span className="rounded-full border border-orange-200 bg-orange-50 px-2 py-0.5 text-[11px] font-semibold text-orange-700">Vlr. unitário divergente</span>
                                        ) : null}
                                        {registro.divergenciaValorTotal ? (
                                          <span className="rounded-full border border-orange-200 bg-orange-50 px-2 py-0.5 text-[11px] font-semibold text-orange-700">Vlr. total divergente</span>
                                        ) : null}
                                      </div>
                                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-500">
                                        <span>Qtd. esperada: <b className="text-gray-700">{registro.quantidadeEsperada || registro.item?.quantidade || '-'}</b> {registro.item?.unidade || ''}</span>
                                        <span>Qtd. recebida: <b className="text-gray-700">{registro.quantidadeRecebida || 0}</b> {registro.item?.unidade || ''}</span>
                                        {registro.valorUnitarioEsperado > 0 || registro.valorUnitarioRecebido > 0 ? (
                                          <span>Vlr. un. esp.: <b className="text-gray-700">{fmt(registro.valorUnitarioEsperado)}</b> • rec.: <b className={registro.divergenciaValorUnitario ? 'text-orange-700 font-semibold' : 'text-gray-700'}>{fmt(registro.valorUnitarioRecebido)}</b></span>
                                        ) : null}
                                        {registro.valorTotalEsperado > 0 || registro.valorTotalRecebido > 0 ? (
                                          <span>Vlr. tot. esp.: <b className="text-gray-700">{fmt(registro.valorTotalEsperado)}</b> • rec.: <b className={registro.divergenciaValorTotal ? 'text-orange-700 font-semibold' : 'text-gray-700'}>{fmt(registro.valorTotalRecebido)}</b></span>
                                        ) : null}
                                      </div>
                                      {registro.quantidadeFaltante > 0 ? (
                                        <p className="text-xs font-medium text-red-600">Faltam {registro.quantidadeFaltante} {registro.item?.unidade || ''}</p>
                                      ) : null}
                                    </div>
                                    <div className="text-xs text-gray-500 lg:text-right">
                                      {(registro.produtosRelacionados || []).length
                                        ? `${(registro.produtosRelacionados || []).length} produto(s) neste GP`
                                        : 'GP não localizado nos produtos adicionados'}
                                    </div>
                                  </div>
                                </div>
                              );
                            })
                          ) : (
                            <div className="px-4 sm:px-5 py-10 text-center text-sm text-gray-400">
                              Vincule um pedido na etapa 1 para visualizar a conferência automática por GP.
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              <div className="space-y-4 max-w-[1200px] mx-auto">
                    {etapaModalAdicionarProduto === 5 && (
                      <div className="rounded-2xl border border-[#E5E8F0] bg-white overflow-hidden">
                        <div className="border-b border-[#E5E8F0] px-4 sm:px-6 py-4">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500 to-emerald-600 shadow-sm flex items-center justify-center text-white shrink-0">
                              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M5 13l4 4L19 7" />
                              </svg>
                            </div>
                            <div>
                              <h3 className="text-base font-semibold text-gray-900">5. Resumo simplificado da entrada</h3>
                              <p className="text-xs text-gray-500 mt-0.5">Confira os dados da entrada antes de concluir o lançamento no estoque.</p>
                            </div>
                          </div>
                        </div>

                        {produtosLeitura.length === 0 ? (
                          <div className="px-6 py-14 text-center text-sm text-gray-400">
                            Nenhum produto foi adicionado à entrada.
                          </div>
                        ) : (
                          <>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-px bg-[#E5E8F0]">
                              <div className="bg-white px-4 sm:px-5 py-3.5">
                                <p className="text-[11px] uppercase tracking-[0.12em] text-gray-400 font-semibold">Itens</p>
                                <p className="mt-1 text-lg font-semibold text-gray-900">{produtosLeitura.length} produtos</p>
                              </div>
                              <div className="bg-white px-4 sm:px-5 py-3.5">
                                <p className="text-[11px] uppercase tracking-[0.12em] text-gray-400 font-semibold">Valor Total</p>
                                <p className="mt-1 text-lg font-bold text-emerald-700">
                                  {formatarMoeda(
                                    produtosLeitura.reduce(
                                      (s, p) => {
                                        const q = Number(p.quantidade || p.qCom || 0) || 0;
                                        const vu = Number(p.valorUnitario ?? p.vUnCom ?? 0) || 0;
                                        const vt = vu > 0 && q > 0 ? Math.round(q * vu * 100) / 100 : (Number(p.valorTotal ?? p.vProd ?? 0) || 0);
                                        return s + vt;
                                      },
                                      0,
                                    ),
                                  )}
                                </p>
                              </div>
                              <div className="bg-white px-4 sm:px-5 py-3.5">
                                <p className="text-[11px] uppercase tracking-[0.12em] text-gray-400 font-semibold">Fornecedor</p>
                                <p className="mt-1 text-sm font-semibold text-gray-800 line-clamp-2">
                                  {emitenteAtual?.xNome ||
                                    emitenteAtual?.xFant ||
                                    pedidoRecebimentoSelecionado?.fornecedorNome ||
                                    'Não informado'}
                                </p>
                              </div>
                              <div className="bg-white px-4 sm:px-5 py-3.5">
                                <p className="text-[11px] uppercase tracking-[0.12em] text-gray-400 font-semibold">Pedido vinculado</p>
                                <p className="mt-1 text-sm font-semibold text-gray-800 line-clamp-2">
                                  {pedidoRecebimentoSelecionado?.nome || 'Nenhum pedido vinculado'}
                                </p>
                              </div>
                              <div className="bg-white px-4 sm:px-5 py-3.5 md:col-span-2">
                                <p className="text-[11px] uppercase tracking-[0.12em] text-gray-400 font-semibold">Lotes diferentes</p>
                                <p className="mt-1 text-lg font-semibold text-gray-900">
                                  {new Set(produtosLeitura.map((p) => p.lote || p.nLote).filter(Boolean)).size || 0}
                                </p>
                              </div>
                            </div>

                            <div className="border-t border-[#E5E8F0] bg-[#F8FAFC] px-4 sm:px-6 py-4">
                              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">Produtos ({produtosLeitura.length})</p>
                              <div className="space-y-1.5 max-h-[40vh] overflow-y-auto pr-1">
                                {produtosLeitura.map((p, i) => {
                                  const q = Number(p.quantidade || p.qCom || 0) || 0;
                                  const por = Number(p.qtdPorApresentacao || 0) || 0;
                                  const unApres = p.unidade ?? p.uCom;
                                  const totalUnid = calcularTotalItemConsolidado(q, por, p.unidadesPorConteudo, unApres);
                                  const isDireto = isApresentacaoUnitariaDireta(unApres) && normalizarUnidadeConteudo(p.unidadesPorConteudo) !== 'ML';
                                  const vUnit = Number(p.valorUnitario ?? p.vUnCom ?? 0) || 0;
                                  const vTot = vUnit > 0 && q > 0 ? Math.round(q * vUnit * 100) / 100 : (Number(p.valorTotal ?? p.vProd ?? 0) || 0);
                                  return (
                                    <div key={i} className="grid grid-cols-[minmax(0,1fr)_auto_auto_auto] items-center gap-3 px-3 py-2 rounded-lg hover:bg-white transition-colors">
                                      <div className="min-w-0">
                                        <p className="text-sm font-medium text-gray-900 truncate">{p.nome || p.xProd || 'Produto sem nome'}</p>
                                        <p className="text-[11px] text-gray-500 truncate">
                                          {[
                                            p.codigo || p.cProd ? `Cód. ${p.codigo || p.cProd}` : null,
                                            p.grupoId || p.grupo ? `GP: ${gruposPersonalizadosDisponiveis.find(g => g.id === (p.grupoId || p.grupo))?.nome || (p.grupoId || p.grupo)}` : null,
                                            p.lote || p.nLote ? `Lote ${p.lote || p.nLote}` : null,
                                            p.validade || p.dVal ? `Val. ${p.validade || p.dVal}` : null,
                                          ].filter(Boolean).join(' • ')}
                                        </p>
                                      </div>
                                      <div className="text-right text-xs text-gray-600 whitespace-nowrap">
                                        {isDireto ? (
                                          <div>{q} {unApres || 'UN'} = <b className="text-gray-800">{Number.isInteger(totalUnid) ? totalUnid : totalUnid.toFixed(2).replace('.', ',')}</b></div>
                                        ) : (
                                          <div>{q} × {por || 1} = <b className="text-gray-800">{Number.isInteger(totalUnid) ? totalUnid : totalUnid.toFixed(2).replace('.', ',')}</b></div>
                                        )}
                                      </div>
                                      <div className="text-right text-xs text-gray-600 whitespace-nowrap min-w-[84px]">
                                        {vUnit > 0 ? formatarValorUnitario4Decimais(vUnit, true) + ' un' : '—'}
                                      </div>
                                      <div className="text-right text-sm font-semibold text-gray-900 whitespace-nowrap min-w-[110px]">
                                        {vTot > 0 ? formatarMoeda(vTot) : '—'}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          </>
                        )}
                      </div>
                    )}
              </div>
              </div>

                <aside className="w-full lg:w-[360px] shrink-0 border-t lg:border-t-0 lg:border-l border-[#E5E8F0] bg-white p-4 sm:p-5 space-y-5 overflow-y-auto">
                  
                                    <section className="space-y-3">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-lg bg-[#EEF2FF] border border-[#C7D2FE] flex items-center justify-center text-[#3558C8]">
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 17V7m0 10a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2h2a2 2 0 012 2m0 10a2 2 0 002 2h2a2 2 0 002-2M9 7a2 2 0 012-2h2a2 2 0 012 2m0 10V7m0 10a2 2 0 002 2h2a2 2 0 002-2V7a2 2 0 00-2-2h-2a2 2 0 00-2 2" />
                        </svg>
                      </div>
                      <h3 className="text-sm font-semibold text-gray-900">Resumo da Entrada</h3>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-xl border border-[#E5E8F0] bg-[#F8FAFF] px-3 py-3 col-span-2">
                        <p className="text-[11px] uppercase tracking-[0.12em] text-gray-400 font-semibold">Itens</p>
                        <p className="mt-1 text-lg font-semibold text-gray-900">{produtosLeitura.length}</p>
                        <p className="text-[10px] text-gray-500 mt-0.5">{produtosLeitura.length === 1 ? 'produto adicionado' : 'produtos adicionados'}</p>
                      </div>
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-3 col-span-2">
                        <p className="text-[11px] uppercase tracking-[0.12em] text-emerald-700">Valor Total</p>
                        <p className="mt-1 text-lg font-bold text-emerald-700">
                          {formatarMoeda(
                            produtosLeitura.reduce(
                              (s, p) => {
                                const q = Number(p.quantidade || p.qCom || 0) || 0;
                                const vu = Number(p.valorUnitario ?? p.vUnCom ?? 0) || 0;
                                const vt = vu > 0 && q > 0 ? Math.round(q * vu * 100) / 100 : (Number(p.valorTotal ?? p.vProd ?? 0) || 0);
                                return s + vt;
                              },
                              0,
                            ),
                          )}
                        </p>
                      </div>
                      <div className="rounded-xl border border-[#E5E8F0] bg-[#F8FAFF] px-3 py-3 col-span-2 grid grid-cols-2 gap-3">
                        <div>
                          <p className="text-[11px] uppercase tracking-[0.12em] text-gray-400 flex items-center gap-1.5">
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                            </svg>
                            Fornecedor
                          </p>
                          <p className="mt-1 text-sm font-semibold text-gray-800 line-clamp-2">
                            {emitenteAtual?.xNome ||
                              emitenteAtual?.xFant ||
                              pedidoRecebimentoSelecionado?.fornecedorNome ||
                              'Não informado'}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] uppercase tracking-[0.12em] text-gray-400">NF-e</p>
                          <p className="mt-1 text-sm font-semibold text-gray-800">
                            {(() => {
                              const nf = produtosLeitura[0]?.notaFiscal || emitenteAtual ? String(produtosLeitura[0]?.notaFiscal || '') : '';
                              if (nf) return nf;
                              return pedidoRecebimentoSelecionado?.numeroPedido || 'Não importada';
                            })()}
                            {produtosLeitura[0]?.serieNotaFiscal ? (
                              <span className="block text-[11px] text-gray-500 font-medium mt-0.5">
                                Série {produtosLeitura[0]?.serieNotaFiscal}
                              </span>
                            ) : null}
                          </p>
                        </div>
                      </div>
                    </div>
                  </section>


                  
                  

                  
                  <section className="space-y-3">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-lg bg-[#FFFBEB] border border-amber-200 flex items-center justify-center text-amber-600">
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                      </div>
                      <h3 className="text-sm font-semibold text-gray-900">Status da Importação</h3>
                    </div>
                    <div
                      className={`rounded-xl border px-3 py-3 space-y-1 ${
                        produtosLeitura.length > 0
                          ? 'border-emerald-200 bg-emerald-50'
                          : 'border-amber-200 bg-amber-50'
                      }`}
                    >
                      {produtosLeitura.length > 0 ? (
                        <>
                          <p className="text-xs font-semibold text-emerald-800 flex items-center gap-1.5">
                            <span className="inline-flex w-2 h-2 rounded-full bg-emerald-500" />
                            XML importado com sucesso
                          </p>
                          <p className="text-[11px] text-emerald-700 leading-5">
                            {produtosLeitura.length} itens foram carregados. Revise as quantidades, lotes e validades antes de prosseguir.
                          </p>
                        </>
                      ) : (
                        <>
                          <p className="text-xs font-semibold text-amber-800 flex items-center gap-1.5">
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                            </svg>
                            Aguardando importação do XML
                          </p>
                          <p className="text-[11px] text-amber-700 leading-5">
                            Selecione um arquivo ou busque por chave de acesso para iniciar.
                          </p>
                        </>
                      )}
                    </div>
                  </section>
                </aside>
              </div>

            
            <div className="px-4 sm:px-6 py-3.5 border-t border-[#E5E8F0] shrink-0 bg-white flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <button
                onClick={() => {
                  setModal(null);
                  setTimeout(() => setEtapaModalAdicionarProduto(1), 120);
                }}
                className="inline-flex items-center justify-center gap-2 py-2.5 px-4 bg-[#F5F7FB] border border-[#E5E8F0] text-gray-600 rounded-lg text-sm font-medium hover:bg-gray-100 transition sm:w-auto"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
                Cancelar
              </button>
              <div className="flex items-center gap-2 flex-1 sm:flex-none sm:justify-end">
                <button
                  type="button"
                  onClick={() =>
                    setEtapaModalAdicionarProduto((prev) => (prev > 1 ? ((prev - 1) as 1 | 2 | 3 | 4 | 5) : prev))
                  }
                  disabled={etapaModalAdicionarProduto === 1}
                  className="inline-flex items-center gap-2 py-2.5 px-4 rounded-lg border border-[#E5E8F0] bg-white text-sm font-medium text-gray-700 hover:bg-gray-50 transition disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                  </svg>
                  Voltar
                </button>
                {etapaModalAdicionarProduto < 5 ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (etapaModalAdicionarProduto === 3 && typeof despacharFeedbacksFinais === 'function') {
                        despacharFeedbacksFinais();
                      }
                      validarETrocarEtapa(((etapaModalAdicionarProduto + 1) as 1 | 2 | 3 | 4 | 5));
                    }}
                    className="inline-flex items-center gap-2 py-2.5 px-5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] active:bg-[#1E40AF] text-sm font-semibold text-white transition shadow-sm sm:min-w-[260px] sm:justify-center"
                  >
                    {etapaModalAdicionarProduto === 1 && <>Continuar para importação do XML</>}
                    {etapaModalAdicionarProduto === 2 && <>Continuar para Produtos</>}
                    {etapaModalAdicionarProduto === 3 && <>Continuar para Conferência</>}
                    {etapaModalAdicionarProduto === 4 && <>Continuar para Finalizar</>}
                    <svg className="w-4.5 h-4.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7l5 5m0 0l-5 5m5-5H6" />
                    </svg>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={finalizarEntrada}
                    disabled={
                      processandoEntrada ||
                      !canManageStock ||
                      produtosLeitura.length === 0 ||
                      itensMovimentoInvalidos.length > 0 ||
                      itensComGrupoSemClassificacao.length > 0 ||
                      (() => {
                        try {
                          const msg = verificarEtapa3PodeAvancar(
                            typeof obterEstadoClassificacaoGrupo !== 'undefined' ? obterEstadoClassificacaoGrupo : null,
                            typeof gruposPersonalizadosDisponiveis !== 'undefined' ? gruposPersonalizadosDisponiveis : []
                          );
                          return Boolean(msg);
                        } catch (e) { return true; }
                      })()
                    }
                    className="inline-flex items-center gap-2 py-2.5 px-6 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] active:bg-[#1E40AF] disabled:opacity-50 text-white text-sm font-semibold transition shadow-sm sm:min-w-[260px] sm:justify-center cursor-pointer disabled:cursor-not-allowed"
                  >
                    {processandoEntrada ? (
                      <>
                        <div className="w-4.5 h-4.5 border-2 border-white border-t-transparent rounded-full animate-spin shrink-0" />
                        <span>Processando entrada...</span>
                      </>
                    ) : (
                      <>
                        <svg className="w-4.5 h-4.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                        </svg>
                        <span>Concluir Entrada no Estoque</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>  );
}
