import React from 'react';
import { Printer } from 'lucide-react';
import {
  DadosEtiquetaLote,
  formatarDataEtiqueta,
  formatarHoraEtiqueta,
} from '../utils/etiquetaLoteImpressao';

type Props = {
  dados: DadosEtiquetaLote;
  onImprimir?: () => void;
  className?: string;
  mostrarBotao?: boolean;
};

export const EtiquetaLote50x25Preview: React.FC<Props> = ({
  dados,
  onImprimir,
  className = '',
  mostrarBotao = true,
}) => {
  const dataFormatada = formatarDataEtiqueta(dados.dataEnvio);
  const horaFormatada = formatarHoraEtiqueta(dados.horaEnvio);
  const isEnviado = dados.boxStatusEnvio === 'sent';
  const qtdCaixas = Math.max(1, Number(dados.boxQuantity) || 1);
  const loteId = dados.loteId || `LOTE-${dados.dataEnvio.replace(/\D/g, '')}`;

  let statusCaixaTexto = 'CAIXA: NÃO ENVIADO';
  let datasRefTexto = '';

  if (isEnviado) {
    statusCaixaTexto = `CAIXA: ENVIADO (${qtdCaixas} cx)`;
    if (Array.isArray(dados.boxRefDates) && dados.boxRefDates.length > 0) {
      const datasRef = dados.boxRefDates.map((d) => {
        const f = formatarDataEtiqueta(d);
        const partes = f.split('/');
        return partes.length >= 2 ? `${partes[0]}/${partes[1]}` : f;
      });
      datasRefTexto = `Ref: ${datasRef.join(', ')}`;
    }
  }

  return (
    <div className={`space-y-3 ${className}`}>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
            Etiqueta Térmica 50x25mm
          </span>
          <span className="text-xs text-zinc-500">Impressora de etiqueta</span>
        </div>
        {mostrarBotao && onImprimir ? (
          <button
            type="button"
            onClick={onImprimir}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-300 bg-white hover:bg-zinc-50 text-xs font-semibold text-zinc-700 transition shadow-2xs cursor-pointer"
            title="Imprimir esta etiqueta agora"
          >
            <Printer className="w-3.5 h-3.5 text-zinc-600" />
            <span>Imprimir Etiqueta</span>
          </button>
        ) : null}
      </div>

      {/* Caixa de visualização simulando a etiqueta física 50x25 (proporção 2:1) */}
      <div className="mx-auto w-full max-w-[280px] bg-white rounded-lg border-2 border-dashed border-zinc-400 p-2.5 shadow-sm font-sans select-none">
        <div className="flex flex-col justify-between h-[115px] text-black">
          {/* Topo: Unidade + Data do Envio */}
          <div className="flex items-center justify-between border-b border-black pb-0.5 gap-1.5">
            <span className="font-extrabold text-[11px] uppercase tracking-tight flex-1 min-w-0 truncate" title={dados.unidadeNome}>
              {dados.unidadeNome || 'UNIDADE'}
            </span>
            <span className="font-bold text-[10px] shrink-0 text-black">
              {dataFormatada}
            </span>
          </div>

          {/* Linha Principal: Amostras + Horário */}
          <div className="flex items-center justify-between pt-0.5">
            <span className="font-extrabold text-[11.5px] tracking-tight text-black">
              AMOSTRAS: {Math.max(0, dados.qtdAmostras)} UN
            </span>
            <span className="font-bold text-[10px] text-zinc-900">
              {horaFormatada}
            </span>
          </div>

          {/* Linha dos Caixas (enviados ou não) */}
          <div className="pt-0.5">
            <div className="font-bold text-[10.5px] tracking-tight text-black">
              {statusCaixaTexto}
            </div>
            {datasRefTexto ? (
              <div className="text-[9px] font-semibold text-zinc-700 truncate">
                {datasRefTexto}
              </div>
            ) : null}
          </div>

          {/* Rodapé: Código do Lote */}
          <div className="flex items-center justify-between border-t border-black pt-0.5 text-[8px] font-semibold text-zinc-800">
            <span className="font-mono truncate max-w-[170px]">{loteId}</span>
            <span className="uppercase text-[7.5px] font-bold tracking-wider shrink-0">ENVIO DE LOTE</span>
          </div>
        </div>
      </div>
    </div>
  );
};
