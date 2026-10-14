// =============================================================================
//  Componente GrupoIaBadge — Indicador Visual de Confiança da IA
// =============================================================================

import React from 'react';
import type { SugestaoGrupoItem } from '../services/iaGruposService';

export default function GrupoIaBadge({
  sugestao,
  onAceitar,
  onCriarGrupo,
  jaConfirmado,
}: {
  sugestao?: SugestaoGrupoItem;
  onAceitar?: () => void;
  onCriarGrupo?: (novoGrupo: { nome: string; palavrasChave: string[] }) => void;
  jaConfirmado?: boolean;
}) {
  if (!sugestao) return null;

  const pct = Math.round(sugestao.confianca * 100);

  // 1. Faixa Alta Confiança (Verde / Auto)
  if (sugestao.faixa === 'auto' && sugestao.grupoId) {
    return (
      <div className="flex items-center gap-1.5 mt-0.5">
        <span
          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold border transition shadow-2xs ${
            jaConfirmado
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-emerald-50/90 text-emerald-800 border-emerald-300 animate-pulse'
          }`}
          title={`IA: ${pct}% de confiança.\n${sugestao.justificativa}`}
        >
          <svg className="w-2.5 h-2.5 text-emerald-600 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" />
          </svg>
          <span>IA {pct}%</span>
        </span>
        <span className="text-[10px] text-gray-400 truncate max-w-[130px]" title={sugestao.justificativa}>
          {sugestao.camada === 'memoria' ? 'Histórico' : 'Atributos OK'}
        </span>
      </div>
    );
  }

  // 2. Faixa Média Confiança (Amarela / Sugestão provável)
  if (sugestao.faixa === 'sugestao' && sugestao.grupoId) {
    return (
      <div className="flex items-center gap-1.5 mt-0.5">
        <span
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-300 shadow-2xs cursor-pointer hover:bg-amber-100 transition"
          title={`Sugestão provável da IA (${pct}%).\n${sugestao.justificativa}\nClique para confirmar.`}
          onClick={onAceitar}
        >
          <svg className="w-2.5 h-2.5 text-amber-600 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
          </svg>
          <span>Sugerido {pct}%</span>
        </span>
        {!jaConfirmado && onAceitar && (
          <button
            type="button"
            onClick={onAceitar}
            className="text-[10px] text-[#2563EB] hover:text-[#1D4ED8] font-medium underline underline-offset-2 transition"
            title="Confirmar este grupo sugerido"
          >
            Confirmar
          </button>
        )}
      </div>
    );
  }

  // 3. Faixa Atenção / Fora de Catálogo (Revisão)
  if (sugestao.faixa === 'revisao') {
    return (
      <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
        <span
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-medium bg-gray-50 text-gray-600 border border-gray-200"
          title={sugestao.justificativa}
        >
          <svg className="w-2.5 h-2.5 text-gray-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <span>Sem grupo exato</span>
        </span>
        {sugestao.novoGrupoSugerido && onCriarGrupo && (
          <button
            type="button"
            onClick={() => onCriarGrupo(sugestao.novoGrupoSugerido!)}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 transition"
            title={`Criar novo grupo sugerido pela IA: "${sugestao.novoGrupoSugerido.nome}"`}
          >
            <svg className="w-2.5 h-2.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 4v16m8-8H4" />
            </svg>
            Criar grupo sugerido
          </button>
        )}
      </div>
    );
  }

  return null;
}
