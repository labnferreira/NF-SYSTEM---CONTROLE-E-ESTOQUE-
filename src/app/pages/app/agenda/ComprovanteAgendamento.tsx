import React from 'react';
import {
  Printer,
  X,
  Share2,
  MapPin,
  Clock,
  Phone,
  User,
  FlaskConical,
  Building2,
  Calendar,
} from 'lucide-react';
import { LAB_INFO } from '../../../data/labInfo';
import type {
  AgendamentoColetaDomiciliar,
  ColetadorResponsavel,
} from '../../../types/agendaColeta';
import { isMesmoColetador } from '../../../services/agendaColetaService';

interface ComprovanteAgendamentoProps {
  agendamento: AgendamentoColetaDomiciliar | null;
  coletadores?: ColetadorResponsavel[];
  onFechar: () => void;
}

export const ComprovanteAgendamento: React.FC<ComprovanteAgendamentoProps> = ({
  agendamento,
  coletadores = [],
  onFechar,
}) => {
  if (!agendamento) return null;

  const [ano, mes, dia] = agendamento.data.split('-');
  const dataFormatada = `${dia}/${mes}/${ano}`;

  const isPresencial =
    agendamento.categoria === 'citologia' || agendamento.categoria === 'eletrocardiograma';

  const tituloModalidade =
    agendamento.categoria === 'citologia'
      ? 'Citologia (Preventivo)'
      : agendamento.categoria === 'eletrocardiograma'
        ? 'Eletrocardiograma (ECG)'
        : 'Coleta Domiciliar';

  const rotuloProfissional = isPresencial ? 'Responsável' : 'Coletador(a)';

  const formatarExame = (ex: { codigo?: string; nome: string }) =>
    ex.codigo ? `${ex.codigo} - ${ex.nome}` : ex.nome;

  const enderecoFormatado = [
    agendamento.endereco.logradouro,
    agendamento.endereco.numero && agendamento.endereco.numero !== 'S/N'
      ? `Nº ${agendamento.endereco.numero}`
      : agendamento.endereco.numero || '',
  ]
    .filter(Boolean)
    .join(', ');

  const bairroCidade = [agendamento.endereco.bairro, agendamento.endereco.cidade]
    .filter(Boolean)
    .join(' - ');

  // Enviar WhatsApp para Paciente
  const handleEnviarWhatsappPaciente = () => {
    const listaExamesTexto =
      agendamento.exames.length > 0
        ? agendamento.exames.map((e) => `• ${formatarExame(e)}`).join('\n')
        : '• A confirmar';

    let msg = `🏥 *${LAB_INFO.nome} — Comprovante de Agendamento*\n`;
    msg += `*Modalidade:* ${tituloModalidade}\n\n`;
    msg += `👤 *Paciente:* ${agendamento.paciente.nome}\n`;
    msg += `📅 *Data:* ${dataFormatada} às ${agendamento.horario}\n`;
    if (isPresencial) {
      msg += `📍 *Local:* Laboratório Matriz (Atendimento Presencial)\n`;
    } else {
      msg += `📍 *Endereço:* ${enderecoFormatado}${bairroCidade ? ` (${bairroCidade})` : ''}\n`;
      if (agendamento.endereco.pontoReferencia) {
        msg += `📌 *Referência:* ${agendamento.endereco.pontoReferencia}\n`;
      }
    }
    msg += `\n🧪 *Exames:*\n${listaExamesTexto}\n`;
    if (agendamento.instrucoesPreparo) {
      msg += `\n⚠️ *Preparo:* ${agendamento.instrucoesPreparo}\n`;
    }
    msg += `👩‍⚕️ *${rotuloProfissional}:* ${agendamento.coletadorResponsavel.nome}\n`;
    if (agendamento.valorTotal > 0) {
      msg += `💰 *Valor Total:* R$ ${agendamento.valorTotal.toFixed(2)}\n`;
    }

    const foneLimpo = (agendamento.paciente.celular || '').replace(/\D/g, '');
    if (!foneLimpo) {
      alert('Celular do paciente não cadastrado.');
      return;
    }
    const foneCompleto = foneLimpo.startsWith('55') ? foneLimpo : `55${foneLimpo}`;
    window.open(
      `https://api.whatsapp.com/send?phone=${foneCompleto}&text=${encodeURIComponent(msg)}`,
      '_blank'
    );
  };

  // Enviar WhatsApp para Coletador / Responsável
  const handleEnviarWhatsappColetador = () => {
    const coletadorEquipe = coletadores.find((c) =>
      isMesmoColetador(c, agendamento.coletadorResponsavel)
    );
    const celularColetador =
      String(coletadorEquipe?.celular || '').trim() ||
      String(agendamento.coletadorResponsavel.celular || '').trim();

    if (!celularColetador) {
      alert(
        `Celular do coletador (${agendamento.coletadorResponsavel.nome}) não cadastrado. Cadastre o WhatsApp em Configurações > Equipe > Configurar.`
      );
      return;
    }

    const listaExamesTexto =
      agendamento.exames.length > 0
        ? agendamento.exames.map((e) => `• ${formatarExame(e)}`).join('\n')
        : '• Nenhum exame informado';

    let msg = `🚨 *AGENDAMENTO (${tituloModalidade.toUpperCase()})*\n`;
    msg += `👩‍⚕️ *${rotuloProfissional}:* ${agendamento.coletadorResponsavel.nome}\n`;
    msg += `📅 *Data:* ${dataFormatada} às *${agendamento.horario}*\n`;
    msg += `👤 *Paciente:* ${agendamento.paciente.nome}\n`;
    if (agendamento.paciente.cpfOuRg) {
      msg += `🪪 *CPF:* ${agendamento.paciente.cpfOuRg}\n`;
    }
    if (agendamento.paciente.celular) {
      msg += `📞 *Tel:* ${agendamento.paciente.celular}\n`;
    }
    if (isPresencial) {
      msg += `📍 *Local:* Laboratório Matriz (Atendimento Presencial)\n`;
    } else {
      msg += `📍 *Endereço:* ${enderecoFormatado}${bairroCidade ? ` (${bairroCidade})` : ''}\n`;
      if (agendamento.endereco.pontoReferencia) {
        msg += `📌 *Ref:* ${agendamento.endereco.pontoReferencia}\n`;
      }
      if (agendamento.endereco.linkGoogleMaps) {
        msg += `🗺️ *GPS:* ${agendamento.endereco.linkGoogleMaps}\n`;
      }
    }
    msg += `\n🧪 *Exames (${agendamento.exames.length}):*\n${listaExamesTexto}\n`;
    msg += `⚠️ *Jejum:* ${agendamento.jejumObrigatorio ? 'SIM (Obrigatório)' : 'NÃO'}\n`;

    const foneLimpo = celularColetador.replace(/\D/g, '');
    const foneCompleto = foneLimpo.startsWith('55') ? foneLimpo : `55${foneLimpo}`;
    window.open(
      `https://api.whatsapp.com/send?phone=${foneCompleto}&text=${encodeURIComponent(msg)}`,
      '_blank'
    );
  };

  const handleImprimir = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
      {/* Estilo para Impressão */}
      <style>{`
        @media print {
          body * {
            visibility: hidden;
          }
          #area-print-comprovante, #area-print-comprovante * {
            visibility: visible;
          }
          #area-print-comprovante {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            margin: 0;
            padding: 20px;
            box-shadow: none !important;
            border: none !important;
          }
          .no-print {
            display: none !important;
          }
        }
      `}</style>

      <div className="bg-white rounded-3xl border border-gray-200 shadow-2xl w-full max-w-lg overflow-hidden my-auto flex flex-col max-h-[92vh]">
        {/* Barra Superior (Ações) */}
        <div className="no-print flex items-center justify-between px-5 py-3.5 border-b border-gray-100 bg-gray-50/90">
          <div className="flex items-center gap-2 min-w-0">
            <Printer className="w-4 h-4 text-[#2952F3] shrink-0" />
            <h3 className="text-sm font-black text-gray-900 truncate">
              Print / Comprovante do Agendamento
            </h3>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleImprimir}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#2952F3] hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition shadow-xs cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Imprimir
            </button>

            <button
              type="button"
              onClick={onFechar}
              aria-label="Fechar comprovante"
              className="p-1.5 text-gray-400 hover:text-gray-700 hover:bg-gray-200 rounded-xl transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Comprovante Simplificado (ideal para Print / WhatsApp / Impressão) */}
        <div className="p-4 sm:p-5 overflow-y-auto">
          <div
            id="area-print-comprovante"
            className="border border-slate-200 rounded-2xl p-4 sm:p-5 bg-white flex flex-col gap-4 text-slate-900 font-sans shadow-2xs"
          >
            {/* Cabeçalho Limpo */}
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3.5">
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#2952F3]">
                  {LAB_INFO.nome}
                </p>
                <h1 className="text-base sm:text-lg font-black text-slate-900 leading-tight mt-0.5">
                  Comprovante de Agendamento
                </h1>
                <span
                  className={`inline-block mt-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                    agendamento.categoria === 'citologia'
                      ? 'bg-purple-100 text-purple-800'
                      : agendamento.categoria === 'eletrocardiograma'
                        ? 'bg-rose-100 text-rose-800'
                        : 'bg-blue-50 text-[#2952F3]'
                  }`}
                >
                  {tituloModalidade}
                </span>
              </div>

              <div className="text-right shrink-0 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
                <div className="flex items-center justify-end gap-1 text-[11px] font-bold text-slate-500">
                  <Calendar className="w-3 h-3 text-[#2952F3]" />
                  <span>{dataFormatada}</span>
                </div>
                <div className="flex items-center justify-end gap-1 text-sm font-black text-[#2952F3] mt-0.5">
                  <Clock className="w-3.5 h-3.5" />
                  <span>
                    {agendamento.horario} às {agendamento.horarioFim}
                  </span>
                </div>
              </div>
            </div>

            {/* Dados Simplificados do Paciente */}
            <div className="flex flex-col gap-2.5 border-b border-slate-200 pb-3.5 text-xs">
              <div className="flex items-start gap-2.5">
                <User className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block leading-none">
                    Paciente
                  </span>
                  <span className="text-sm font-black text-slate-900 break-words block mt-0.5">
                    {agendamento.paciente.nome}
                  </span>
                </div>
              </div>

              {(agendamento.paciente.cpfOuRg || agendamento.paciente.celular) && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pl-6">
                  {agendamento.paciente.cpfOuRg && (
                    <div className="min-w-0">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1.5">
                        CPF:
                      </span>
                      <span className="text-xs font-bold text-slate-800">
                        {agendamento.paciente.cpfOuRg}
                      </span>
                    </div>
                  )}
                  {agendamento.paciente.celular && (
                    <div className="inline-flex items-center gap-1.5 min-w-0">
                      <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Telefone:
                      </span>
                      <span className="text-xs font-bold text-slate-800">
                        {agendamento.paciente.celular}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {isPresencial ? (
                <div className="flex items-start gap-2.5 bg-purple-50/70 border border-purple-200/70 rounded-xl p-2.5">
                  <Building2 className="w-4 h-4 text-purple-600 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-purple-700 block leading-none">
                      Local de Atendimento
                    </span>
                    <span className="text-xs font-bold text-purple-950 block mt-0.5">
                      Laboratório Matriz (Atendimento Presencial)
                    </span>
                  </div>
                </div>
              ) : (
                <div className="flex items-start gap-2.5 bg-slate-50 border border-slate-200/80 rounded-xl p-2.5">
                  <MapPin className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block leading-none">
                      Endereço
                    </span>
                    <span className="text-xs font-bold text-slate-900 break-words block mt-0.5">
                      {enderecoFormatado}
                      {agendamento.endereco.complemento
                        ? ` (${agendamento.endereco.complemento})`
                        : ''}
                      {bairroCidade ? ` — ${bairroCidade}` : ''}
                    </span>
                    {agendamento.endereco.pontoReferencia && (
                      <span className="text-[11px] font-semibold text-amber-900 block mt-1">
                        Ref: {agendamento.endereco.pontoReferencia}
                      </span>
                    )}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pt-0.5 text-xs">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1.5">
                    {rotuloProfissional}:
                  </span>
                  <span className="font-bold text-slate-800">
                    {agendamento.coletadorResponsavel.nome}
                  </span>
                </div>
                {agendamento.valorTotal > 0 && (
                  <span className="font-black text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2 py-0.5 text-xs shrink-0">
                    R$ {agendamento.valorTotal.toFixed(2)}
                  </span>
                )}
              </div>
            </div>

            {/* Lista Completa e Exata de Exames (sem cortes / sem truncate) */}
            <div className="flex flex-col gap-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                  <FlaskConical className="w-3.5 h-3.5 text-[#2952F3]" />
                  {agendamento.categoria === 'citologia'
                    ? 'Procedimento'
                    : agendamento.categoria === 'eletrocardiograma'
                      ? 'Procedimento'
                      : 'Exames'}{' '}
                  ({agendamento.exames.length})
                </span>
                {agendamento.jejumObrigatorio ? (
                  <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 font-bold text-[10px] border border-rose-200">
                    Jejum obrigatório (8 a 12h)
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold text-[10px] border border-emerald-200">
                    Não exige jejum
                  </span>
                )}
              </div>

              {agendamento.exames.length === 0 ? (
                <p className="text-xs text-slate-500 italic py-1">Nenhum exame informado.</p>
              ) : (
                <ul className="flex flex-col gap-1.5">
                  {agendamento.exames.map((ex, idx) => (
                    <li
                      key={`${ex.codigo || 'ex'}-${idx}`}
                      className="flex items-start gap-2 px-3 py-2 bg-slate-50 rounded-xl border border-slate-200/80 text-xs font-semibold text-slate-800 leading-snug"
                    >
                      <span className="text-[11px] font-black text-[#2952F3] shrink-0">
                        {idx + 1}.
                      </span>
                      <span className="whitespace-normal break-words">
                        {ex.codigo && (
                          <span className="font-black text-slate-900 mr-1">{ex.codigo} -</span>
                        )}
                        {ex.nome}
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              {agendamento.instrucoesPreparo && (
                <p className="text-[11px] text-slate-600 font-medium pt-1 leading-relaxed">
                  <strong className="text-slate-800">Preparo:</strong>{' '}
                  {agendamento.instrucoesPreparo}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Barra Inferior com Envio para WhatsApp */}
        <div className="no-print flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 px-5 py-3.5 border-t border-gray-100 bg-gray-50/90">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleEnviarWhatsappPaciente}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition shadow-xs cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5" />
              WhatsApp Paciente
            </button>

            <button
              type="button"
              onClick={handleEnviarWhatsappColetador}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition shadow-xs cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5" />
              WhatsApp Coletador
            </button>
          </div>

          <button
            type="button"
            onClick={onFechar}
            className="px-4 py-2 min-h-[40px] text-xs font-bold text-gray-600 hover:text-gray-900 rounded-xl transition cursor-pointer"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};
