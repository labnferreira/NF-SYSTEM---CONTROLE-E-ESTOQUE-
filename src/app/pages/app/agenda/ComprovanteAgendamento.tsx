import React, { useEffect, useState } from 'react';
import {
  Printer,
  X,
  Share2,
  MapPin,
  Clock,
  Phone,
  User,
  FlaskConical,
  AlertTriangle,
  QrCode,
  CheckCircle,
  Building2,
} from 'lucide-react';
import QRCode from 'qrcode';
import type { AgendamentoColetaDomiciliar } from '../../../types/agendaColeta';

interface ComprovanteAgendamentoProps {
  agendamento: AgendamentoColetaDomiciliar | null;
  onFechar: () => void;
}

export const ComprovanteAgendamento: React.FC<ComprovanteAgendamentoProps> = ({
  agendamento,
  onFechar,
}) => {
  const [qrCodeUrl, setQrCodeUrl] = useState<string>('');

  useEffect(() => {
    if (agendamento) {
      const linkGps =
        agendamento.endereco.linkGoogleMaps ||
        `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
          `${agendamento.endereco.logradouro}, ${agendamento.endereco.numero}, ${agendamento.endereco.bairro}, ${agendamento.endereco.cidade}`
        )}`;

      QRCode.toDataURL(linkGps, { width: 160, margin: 1 })
        .then(setQrCodeUrl)
        .catch(() => {});
    }
  }, [agendamento]);

  if (!agendamento) return null;

  const [ano, mes, dia] = agendamento.data.split('-');
  const dataFormatada = `${dia}/${mes}/${ano}`;

  const tituloModalidade =
    agendamento.categoria === 'citologia'
      ? 'CITOLOGIA (PREVENTIVO)'
      : agendamento.categoria === 'eletrocardiograma'
        ? 'ELETROCARDIOGRAMA (ECG)'
        : 'COLETA DOMICILIAR';

  const rotuloProfissional =
    agendamento.categoria === 'citologia'
      ? 'Responsável'
      : agendamento.categoria === 'eletrocardiograma'
        ? 'Responsável'
        : 'Coletador(a)';

  // Enviar WhatsApp para Paciente
  const handleEnviarWhatsappPaciente = () => {
    let msg = `🏥 *LABORATÓRIO NF - COMPROVANTE DE ${tituloModalidade}*\n`;
    msg += `Olá, *${agendamento.paciente.nome}*! Seu agendamento de *${tituloModalidade}* foi confirmado com sucesso:\n\n`;
    msg += `📅 *Data:* ${dataFormatada} às ${agendamento.horario}\n`;
    if (agendamento.categoria === 'citologia' || agendamento.categoria === 'eletrocardiograma') {
      msg += `📍 *Local:* Atendimento Presencial — Laboratório Matriz (Sede)\n`;
    } else {
      msg += `📍 *Endereço:* ${agendamento.endereco.logradouro}, ${agendamento.endereco.numero} - ${agendamento.endereco.bairro}\n`;
      if (agendamento.endereco.pontoReferencia) {
        msg += `📌 *Ponto de Ref:* ${agendamento.endereco.pontoReferencia}\n`;
      }
    }
    msg += `🧪 *Procedimentos/Exames:* ${agendamento.exames.map((e) => e.nome).join(', ')}\n`;
    msg += `⚠️ *Preparo:* ${agendamento.instrucoesPreparo || 'Orientações padrão'}\n`;
    msg += `👩‍⚕️ *${rotuloProfissional}:* ${agendamento.coletadorResponsavel.nome}\n`;
    msg += `💰 *Valor Total:* R$ ${agendamento.valorTotal.toFixed(2)}\n\n`;
    if (agendamento.categoria === 'citologia' || agendamento.categoria === 'eletrocardiograma') {
      msg += `Aguardamos você na Matriz no horário agendado! Em caso de dúvidas, responda esta mensagem.`;
    } else {
      msg += `Aguarde nosso profissional no horário agendado! Em caso de dúvidas, responda esta mensagem.`;
    }

    const foneLimpo = agendamento.paciente.celular.replace(/\D/g, '');
    const foneCompleto = foneLimpo.startsWith('55') ? foneLimpo : `55${foneLimpo}`;
    window.open(`https://api.whatsapp.com/send?phone=${foneCompleto}&text=${encodeURIComponent(msg)}`, '_blank');
  };

  // Enviar WhatsApp para Coletador / Responsável
  const handleEnviarWhatsappColetador = () => {
    let msg = `🚨 *NOVO AGENDAMENTO ATRIBUÍDO A VOCÊ (${tituloModalidade})*\n`;
    msg += `👩‍⚕️ *${rotuloProfissional}:* ${agendamento.coletadorResponsavel.nome}\n`;
    msg += `📅 *Data:* ${dataFormatada} às *${agendamento.horario}*\n`;
    msg += `👤 *Paciente:* ${agendamento.paciente.nome}\n`;
    msg += `📞 *Tel Paciente:* ${agendamento.paciente.celular}\n`;
    if (agendamento.categoria === 'citologia' || agendamento.categoria === 'eletrocardiograma') {
      msg += `📍 *Local:* Atendimento Presencial — Laboratório Matriz (Sede)\n`;
    } else {
      msg += `📍 *Endereço:* ${agendamento.endereco.logradouro}, ${agendamento.endereco.numero} - ${agendamento.endereco.bairro}\n`;
      if (agendamento.endereco.pontoReferencia) {
        msg += `📌 *Ref:* ${agendamento.endereco.pontoReferencia}\n`;
      }
      if (agendamento.endereco.linkGoogleMaps) {
        msg += `🗺️ *Link GPS:* ${agendamento.endereco.linkGoogleMaps}\n`;
      }
    }
    msg += `🧪 *Procedimentos/Exames (${agendamento.exames.length}):* ${agendamento.exames.map((e) => e.nome).join(', ')}\n`;
    msg += `⚠️ *Jejum:* ${agendamento.jejumObrigatorio ? 'SIM (Jejum obrigatório)' : 'NÃO'}\n`;

    const foneLimpo = agendamento.coletadorResponsavel.celular.replace(/\D/g, '');
    const foneCompleto = foneLimpo.startsWith('55') ? foneLimpo : `55${foneLimpo}`;
    window.open(`https://api.whatsapp.com/send?phone=${foneCompleto}&text=${encodeURIComponent(msg)}`, '_blank');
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

      <div className="bg-white rounded-3xl border border-gray-200 shadow-2xl w-full max-w-2xl overflow-hidden my-auto flex flex-col max-h-[92vh]">
        {/* Barra Superior (Ações) */}
        <div className="no-print flex items-center justify-between px-6 py-4 border-b border-gray-100 bg-gray-50/90">
          <div className="flex items-center gap-2">
            <Printer className="w-5 h-5 text-[#2952F3]" />
            <h3 className="text-sm font-black text-gray-900">
              Print / Comprovante do Agendamento
            </h3>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleImprimir}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#2952F3] hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition shadow-xs cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Imprimir
            </button>

            <button
              type="button"
              onClick={onFechar}
              className="p-1.5 text-gray-400 hover:text-gray-700 hover:bg-gray-200 rounded-xl transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Voucher Imprimível */}
        <div className="p-6 overflow-y-auto">
          <div
            id="area-print-comprovante"
            className="border-2 border-gray-800 rounded-2xl p-6 bg-white flex flex-col gap-5 text-gray-900 font-sans"
          >
            {/* Cabeçalho do Laboratório */}
            <div className="flex items-start justify-between border-b-2 border-gray-800 pb-4">
              <div>
                <span className="text-[11px] font-black uppercase tracking-widest text-[#2952F3]">
                  SISTEMA DE GESTÃO LABORATORIAL
                </span>
                <h1 className="text-xl font-black text-gray-900 uppercase">
                  Laboratório NF - Matriz Central
                </h1>
                <p className="text-xs text-gray-600 font-medium">
                  CNPJ: 00.000.000/0001-00 • Patos - PB • Tel: (83) 3421-0000
                </p>
                <div className="inline-block px-2 py-0.5 mt-2 bg-gray-900 text-white text-[11px] font-black uppercase rounded-md tracking-wider">
                  {agendamento.categoria === 'citologia'
                    ? 'Comprovante de Agendamento - Citologia (Preventivo)'
                    : agendamento.categoria === 'eletrocardiograma'
                      ? 'Comprovante de Agendamento - Eletrocardiograma (ECG)'
                      : 'Comprovante de Agendamento Domiciliar'}
                </div>
              </div>

              {qrCodeUrl && (
                <div className="flex flex-col items-center">
                  <img src={qrCodeUrl} alt="QR Code Localização GPS" className="w-20 h-20" />
                  <span className="text-[9px] font-bold text-gray-500 mt-0.5">
                    GPS / Waze
                  </span>
                </div>
              )}
            </div>

            {/* Protocolo e Horário */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-gray-50 p-3 rounded-xl border border-gray-200 text-xs">
              <div>
                <span className="text-gray-500 font-bold block text-[10px] uppercase">
                  Protocolo
                </span>
                <span className="font-black text-gray-900">{agendamento.protocolo}</span>
              </div>
              <div>
                <span className="text-gray-500 font-bold block text-[10px] uppercase">
                  Data da Coleta
                </span>
                <span className="font-black text-gray-900">{dataFormatada}</span>
              </div>
              <div>
                <span className="text-gray-500 font-bold block text-[10px] uppercase">
                  Horário Previsto
                </span>
                <span className="font-black text-[#2952F3] text-sm">
                  {agendamento.horario} às {agendamento.horarioFim}
                </span>
              </div>
              <div>
                <span className="text-gray-500 font-bold block text-[10px] uppercase">
                  Status
                </span>
                <span className="font-black text-emerald-800 uppercase">
                  {agendamento.status}
                </span>
              </div>
            </div>

            {/* Dados do Paciente */}
            <div className="flex flex-col gap-1 border-b border-gray-200 pb-3 text-xs">
              <span className="text-[10px] font-black uppercase text-gray-500 tracking-wider">
                Dados do Paciente
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <span className="font-bold text-gray-700">Nome: </span>
                  <span className="font-black text-gray-900 text-sm">
                    {agendamento.paciente.nome}
                  </span>
                </div>
                <div>
                  <span className="font-bold text-gray-700">Celular / WhatsApp: </span>
                  <span className="font-black text-gray-900">
                    {agendamento.paciente.celular}
                  </span>
                </div>
                {agendamento.paciente.cpfOuRg && (
                  <div>
                    <span className="font-bold text-gray-700">CPF: </span>
                    <span className="font-semibold text-gray-800">
                      {agendamento.paciente.cpfOuRg}
                    </span>
                  </div>
                )}
                {agendamento.paciente.fichario && (
                  <div>
                    <span className="font-bold text-gray-700">Fichário Worklab: </span>
                    <span className="font-semibold text-gray-800">
                      {agendamento.paciente.fichario}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Local da Coleta / Atendimento Presencial */}
            {agendamento.categoria === 'citologia' || agendamento.categoria === 'eletrocardiograma' ? (
              <div className="flex flex-col gap-1 border-b border-gray-200 pb-3 text-xs bg-purple-50/70 p-3 rounded-xl border border-purple-200/70">
                <span className="text-[10px] font-black uppercase text-purple-900 tracking-wider flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-purple-700" />
                  Local de Atendimento Presencial
                </span>
                <p className="font-black text-purple-950 text-sm">
                  Laboratório Matriz (Sede)
                </p>
                <p className="text-[11px] text-purple-800 font-medium">
                  Procedimento realizado presencialmente nas instalações da Matriz.
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-1 border-b border-gray-200 pb-3 text-xs">
                <span className="text-[10px] font-black uppercase text-gray-500 tracking-wider">
                  Endereço de Atendimento Domiciliar
                </span>
                <p className="font-black text-gray-900 text-sm">
                  {agendamento.endereco.logradouro}, Nº {agendamento.endereco.numero}
                  {agendamento.endereco.complemento ? ` (${agendamento.endereco.complemento})` : ''} -{' '}
                  {agendamento.endereco.bairro}, {agendamento.endereco.cidade}
                </p>

                {agendamento.endereco.pontoReferencia && (
                  <div className="mt-1 p-2 bg-amber-50 rounded-lg border border-amber-300 text-xs font-bold text-amber-900">
                    <span className="uppercase text-[10px] text-amber-700 block">
                      Ponto de Referência / Instruções de Acesso:
                    </span>
                    {agendamento.endereco.pontoReferencia}
                  </div>
                )}
              </div>
            )}

            {/* Exames Solicitados */}
            <div className="flex flex-col gap-1.5 border-b border-gray-200 pb-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase text-gray-500 tracking-wider">
                  {agendamento.categoria === 'citologia'
                    ? 'Procedimento / Citologia'
                    : agendamento.categoria === 'eletrocardiograma'
                      ? 'Procedimento / Eletrocardiograma'
                      : 'Exames a Coletar'}{' '}
                  ({agendamento.exames.length})
                </span>
                {agendamento.jejumObrigatorio ? (
                  <span className="px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 font-black text-[10px] border border-rose-300">
                    ⚠️ JEJUM OBRIGATÓRIO (8 a 12 HORAS)
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 font-bold text-[10px] border border-emerald-300">
                    ✓ NÃO EXIGE JEJUM
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-40 overflow-y-auto pt-1">
                {agendamento.exames.map((ex, idx) => (
                  <div
                    key={idx}
                    className="p-1.5 bg-gray-50 rounded-lg border border-gray-200 text-[11px] font-bold text-gray-800 truncate"
                  >
                    {ex.codigo && (
                      <span className="text-[#2952F3] font-black mr-1">{ex.codigo}:</span>
                    )}
                    {ex.nome}
                  </div>
                ))}
              </div>

              {agendamento.instrucoesPreparo && (
                <p className="text-[11px] text-gray-600 font-medium mt-1">
                  <strong>Orientações:</strong> {agendamento.instrucoesPreparo}
                </p>
              )}
            </div>

            {/* Profissional Coletador & Valores */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs border-b border-gray-200 pb-3">
              <div>
                <span className="text-[10px] font-black uppercase text-gray-500 tracking-wider block">
                  Profissional Responsável
                </span>
                <span className="font-black text-gray-900 text-sm">
                  {agendamento.coletadorResponsavel.nome}
                </span>
                <span className="text-gray-600 block text-[11px]">
                  {agendamento.coletadorResponsavel.cargo || 'Técnico de Coleta'} • Contato:{' '}
                  {agendamento.coletadorResponsavel.celular}
                </span>
              </div>

              <div className="sm:text-right">
                <span className="text-[10px] font-black uppercase text-gray-500 tracking-wider block">
                  Valor Total / Pagamento
                </span>
                <span className="font-black text-emerald-800 text-base">
                  R$ {agendamento.valorTotal.toFixed(2)}
                </span>
                <span className="text-gray-500 block text-[10px]">
                  {agendamento.categoria === 'coleta_domiciliar'
                    ? '(Taxa de deslocamento inclusa)'
                    : '(Atendimento Presencial na Matriz)'}
                </span>
              </div>
            </div>

            {/* Termo de Ciência e Assinaturas */}
            <div className="pt-2 flex flex-col gap-6 text-[10px] text-gray-500">
              <p className="text-center italic">
                Declaro estar ciente das orientações de preparo e autorizo a realização da coleta
                domiciliar das amostras biológicas acima relacionadas.
              </p>

              <div className="grid grid-cols-2 gap-8 text-center pt-4">
                <div className="border-t border-gray-400 pt-1">
                  <span className="font-bold text-gray-800 block text-[11px]">
                    Assinatura do Paciente / Responsável
                  </span>
                </div>
                <div className="border-t border-gray-400 pt-1">
                  <span className="font-bold text-gray-800 block text-[11px]">
                    {agendamento.coletadorResponsavel.nome}
                  </span>
                  <span className="text-[9px]">Coletador(a) Responsável</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Barra Inferior com Envio para WhatsApp */}
        <div className="no-print flex flex-col sm:flex-row items-center justify-between gap-3 px-6 py-4 border-t border-gray-100 bg-gray-50/90">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleEnviarWhatsappPaciente}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition shadow-xs cursor-pointer"
            >
              <Share2 className="w-4 h-4" />
              Enviar no WhatsApp do Paciente
            </button>

            <button
              type="button"
              onClick={handleEnviarWhatsappColetador}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition shadow-xs cursor-pointer"
            >
              <Share2 className="w-4 h-4" />
              Enviar para o Coletador
            </button>
          </div>

          <button
            type="button"
            onClick={onFechar}
            className="px-4 py-2 text-xs font-bold text-gray-600 hover:text-gray-900 rounded-xl transition cursor-pointer"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};
