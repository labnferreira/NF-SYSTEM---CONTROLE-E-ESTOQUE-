import { useState, useEffect, useMemo } from 'react';
import {
  FileText,
  Search,
  Download,
  Eye,
  CheckCircle2,
  Clock,
  FileCheck,
  X,
  Filter,
  User,
  Calendar,
  Activity,
  Printer,
  ShieldCheck,
  Share2,
} from 'lucide-react';
import { useIsMobile } from '../../components/ui/use-mobile';

export interface Laudo {
  id: string;
  protocolo: string;
  pacienteNome: string;
  pacienteCpf: string;
  exameNome: string;
  dataColeta: string;
  dataLiberacao?: string;
  status: 'liberado' | 'em_analise' | 'assinado';
  biomedicoResponsavel: string;
  crbm: string;
  resultadoResumo: string;
  parametros?: {
    nome: string;
    resultado: string;
    unidade: string;
    referencia: string;
    status: 'normal' | 'alterado';
  }[];
}

const STORAGE_KEY = 'nfsystem-laudos';

const LAUDOS_SEED: Laudo[] = [
  {
    id: 'lau-1',
    protocolo: 'LAU-2026-0891',
    pacienteNome: 'Maria Eduarda Oliveira Santos',
    pacienteCpf: '123.456.789-01',
    exameNome: 'Hemograma Completo',
    dataColeta: '2026-03-24',
    dataLiberacao: '2026-03-24 16:30',
    status: 'assinado',
    biomedicoResponsavel: 'Dra. Fernanda Lins',
    crbm: 'CRBM-SP 14.892',
    resultadoResumo: 'Eritrograma e leucograma dentro dos padrões normais de referência para a faixa etária.',
    parametros: [
      { nome: 'Hemácias', resultado: '4.65', unidade: 'milhões/mm³', referencia: '4.00 a 5.20', status: 'normal' },
      { nome: 'Hemoglobina', resultado: '13.8', unidade: 'g/dL', referencia: '12.0 a 16.0', status: 'normal' },
      { nome: 'Hematócrito', resultado: '41.2', unidade: '%', referencia: '36.0 a 46.0', status: 'normal' },
      { nome: 'Leucócitos Totais', resultado: '6.450', unidade: '/mm³', referencia: '4.000 a 10.000', status: 'normal' },
      { nome: 'Plaquetas', resultado: '245.000', unidade: '/mm³', referencia: '150.000 a 450.000', status: 'normal' },
    ],
  },
  {
    id: 'lau-2',
    protocolo: 'LAU-2026-0892',
    pacienteNome: 'Carlos Eduardo Ferreira da Silva',
    pacienteCpf: '234.567.890-12',
    exameNome: 'Glicemia de Jejum & Hemoglobina Glicada',
    dataColeta: '2026-03-24',
    dataLiberacao: '2026-03-24 14:15',
    status: 'liberado',
    biomedicoResponsavel: 'Dr. Lucas Prado',
    crbm: 'CRBM-SP 18.231',
    resultadoResumo: 'Glicemia basal discreta alteração (tolerância diminuída). Acompanhamento clínico indicado.',
    parametros: [
      { nome: 'Glicose Jejum', resultado: '106', unidade: 'mg/dL', referencia: '70 a 99', status: 'alterado' },
      { nome: 'HbA1c Glicada', resultado: '5.8', unidade: '%', referencia: '< 5.7', status: 'alterado' },
    ],
  },
  {
    id: 'lau-3',
    protocolo: 'LAU-2026-0893',
    pacienteNome: 'Ana Clara Albuquerque',
    pacienteCpf: '345.678.901-23',
    exameNome: 'Perfil Lipídico Completo (Lipidograma)',
    dataColeta: '2026-03-23',
    dataLiberacao: '2026-03-24 11:00',
    status: 'assinado',
    biomedicoResponsavel: 'Dra. Fernanda Lins',
    crbm: 'CRBM-SP 14.892',
    resultadoResumo: 'Colesterol total e frações normais. Triglicérides adequados.',
    parametros: [
      { nome: 'Colesterol Total', resultado: '178', unidade: 'mg/dL', referencia: '< 190', status: 'normal' },
      { nome: 'HDL Colesterol', resultado: '58', unidade: 'mg/dL', referencia: '> 40', status: 'normal' },
      { nome: 'LDL Calculado', resultado: '98', unidade: 'mg/dL', referencia: '< 130', status: 'normal' },
      { nome: 'Triglicérides', resultado: '110', unidade: 'mg/dL', referencia: '< 150', status: 'normal' },
    ],
  },
  {
    id: 'lau-4',
    protocolo: 'LAU-2026-0894',
    pacienteNome: 'Roberto Mendes de Souza',
    pacienteCpf: '456.789.012-34',
    exameNome: 'Função Renal (Ureia e Creatinina)',
    dataColeta: '2026-03-23',
    status: 'em_analise',
    biomedicoResponsavel: 'Dr. Lucas Prado',
    crbm: 'CRBM-SP 18.231',
    resultadoResumo: 'Amostra em processamento técnico na bancada de bioquímica automatizada.',
  },
  {
    id: 'lau-5',
    protocolo: 'LAU-2026-0895',
    pacienteNome: 'Juliana Beatriz Costa Lima',
    pacienteCpf: '567.890.123-45',
    exameNome: 'TSH e T4 Livre (Tireoide)',
    dataColeta: '2026-03-22',
    dataLiberacao: '2026-03-23 17:45',
    status: 'assinado',
    biomedicoResponsavel: 'Dra. Mariana Duarte',
    crbm: 'CRBM-SP 21.045',
    resultadoResumo: 'Hormônios tireoidianos eutireóideos.',
    parametros: [
      { nome: 'TSH Ultra Sensível', resultado: '2.14', unidade: 'µUI/mL', referencia: '0.40 a 4.50', status: 'normal' },
      { nome: 'T4 Livre', resultado: '1.25', unidade: 'ng/dL', referencia: '0.80 a 1.90', status: 'normal' },
    ],
  },
];

const getStatusBadge = (status: Laudo['status']) => {
  switch (status) {
    case 'assinado':
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
          <ShieldCheck className="h-3 w-3" />
          Assinado Digitalmente
        </span>
      );
    case 'liberado':
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
          <CheckCircle2 className="h-3 w-3" />
          Liberado
        </span>
      );
    case 'em_analise':
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200">
          <Clock className="h-3 w-3" />
          Em Análise
        </span>
      );
  }
};

export default function Laudos() {
  const isMobile = useIsMobile();
  const [laudos, setLaudos] = useState<Laudo[]>([]);
  const [busca, setBusca] = useState('');
  const [filtroStatus, setFiltroStatus] = useState<string>('todos');
  const [laudoSelecionado, setLaudoSelecionado] = useState<Laudo | null>(null);
  const [modalVisualizarAberto, setModalVisualizarAberto] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    try {
      const salvo = localStorage.getItem(STORAGE_KEY);
      if (salvo) {
        const dados = JSON.parse(salvo);
        if (Array.isArray(dados) && dados.length > 0) {
          setLaudos(dados);
          return;
        }
      }
      setLaudos(LAUDOS_SEED);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(LAUDOS_SEED));
    } catch {
      setLaudos(LAUDOS_SEED);
    }
  }, []);

  const laudosFiltrados = useMemo(() => {
    return laudos.filter((l) => {
      const termo = busca.toLowerCase().trim();
      const bateuBusca =
        !termo ||
        l.protocolo.toLowerCase().includes(termo) ||
        l.pacienteNome.toLowerCase().includes(termo) ||
        l.pacienteCpf.includes(termo) ||
        l.exameNome.toLowerCase().includes(termo);

      if (!bateuBusca) return false;

      if (filtroStatus === 'liberado') return l.status === 'liberado';
      if (filtroStatus === 'assinado') return l.status === 'assinado';
      if (filtroStatus === 'em_analise') return l.status === 'em_analise';

      return true;
    });
  }, [laudos, busca, filtroStatus]);

  const metricas = useMemo(() => {
    const total = laudos.length;
    const assinados = laudos.filter((l) => l.status === 'assinado').length;
    const liberados = laudos.filter((l) => l.status === 'liberado').length;
    const emAnalise = laudos.filter((l) => l.status === 'em_analise').length;
    return { total, assinados, liberados, emAnalise };
  }, [laudos]);

  const abrirVisualizacao = (laudo: Laudo) => {
    setLaudoSelecionado(laudo);
    setModalVisualizarAberto(true);
  };

  const baixarPdfLaudo = (laudo: Laudo) => {
    // Simulação de geração de PDF com abertura da janela de impressão com estilo oficial
    const janela = window.open('', '_blank');
    if (!janela) {
      alert('Por favor, permita pop-ups para gerar e imprimir o laudo em PDF.');
      return;
    }

    const htmlContent = `
      <!DOCTYPE html>
      <html lang="pt-BR">
      <head>
        <meta charset="utf-8">
        <title>Laudo Técnico - ${laudo.protocolo}</title>
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; margin: 40px; color: #1e293b; }
          .header { border-bottom: 2px solid #1F3C88; padding-bottom: 16px; margin-bottom: 24px; display: flex; justify-content: space-between; align-items: center; }
          .logo { font-size: 24px; font-weight: bold; color: #1F3C88; }
          .protocol { font-family: monospace; font-size: 14px; color: #64748b; }
          .patient-box { background: #f8faff; border: 1px solid #e2e8f0; padding: 16px; border-radius: 8px; margin-bottom: 24px; }
          .exam-title { font-size: 18px; font-weight: bold; margin-bottom: 12px; color: #0f172a; }
          table { width: 100%; border-collapse: collapse; margin-top: 16px; }
          th { background: #f1f5f9; text-align: left; padding: 10px; font-size: 12px; text-transform: uppercase; border-bottom: 1px solid #cbd5e1; }
          td { padding: 10px; border-bottom: 1px solid #e2e8f0; font-size: 13px; }
          .resumo { margin-top: 24px; padding: 14px; background: #fafafa; border-left: 4px solid #1F3C88; font-size: 13px; }
          .footer { margin-top: 50px; text-align: center; border-top: 1px solid #cbd5e1; padding-top: 20px; font-size: 12px; color: #64748b; }
          .signature { margin-top: 40px; display: inline-block; text-align: center; }
          .signature-line { width: 260px; border-top: 1px solid #334155; margin-bottom: 6px; }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <div class="logo">NFSystem — Laboratório Central</div>
            <div style="font-size: 12px; color: #64748b;">Rastreabilidade e Análises Clínicas</div>
          </div>
          <div style="text-align: right;">
            <div class="protocol">${laudo.protocolo}</div>
            <div style="font-size: 12px; color: #64748b;">Data: ${laudo.dataLiberacao || laudo.dataColeta}</div>
          </div>
        </div>

        <div class="patient-box">
          <div style="display: flex; justify-content: space-between;">
            <div><strong>Paciente:</strong> ${laudo.pacienteNome}</div>
            <div><strong>CPF:</strong> ${laudo.pacienteCpf}</div>
          </div>
          <div style="margin-top: 8px; font-size: 13px; color: #475569;">
            <strong>Exame:</strong> ${laudo.exameNome} | <strong>Coleta:</strong> ${laudo.dataColeta}
          </div>
        </div>

        <div class="exam-title">${laudo.exameNome}</div>

        ${
          laudo.parametros && laudo.parametros.length > 0
            ? `
          <table>
            <thead>
              <tr>
                <th>Parâmetro</th>
                <th>Resultado</th>
                <th>Unidade</th>
                <th>Valores de Referência</th>
              </tr>
            </thead>
            <tbody>
              ${laudo.parametros
                .map(
                  (p) => `
                <tr>
                  <td><strong>${p.nome}</strong></td>
                  <td style="color: ${p.status === 'alterado' ? '#dc2626; font-weight: bold;' : '#0f172a;'}">${p.resultado}</td>
                  <td>${p.unidade}</td>
                  <td style="color: #64748b;">${p.referencia}</td>
                </tr>
              `,
                )
                .join('')}
            </tbody>
          </table>
        `
            : `<p style="font-size: 13px; color: #64748b;">${laudo.resultadoResumo}</p>`
        }

        <div class="resumo">
          <strong>Conclusão Técnica / Observações:</strong><br/>
          ${laudo.resultadoResumo}
        </div>

        <div style="text-align: center; margin-top: 60px;">
          <div class="signature">
            <div class="signature-line"></div>
            <strong>${laudo.biomedicoResponsavel}</strong><br/>
            <span style="font-size: 12px; color: #64748b;">${laudo.crbm}</span><br/>
            <span style="font-size: 10px; color: #059669; font-weight: bold;">ASSINATURA DIGITAL VALIDADA (ICP-Brasil)</span>
          </div>
        </div>

        <div class="footer">
          Laudo emitido e autenticado digitalmente pelo NFSystem. Para verificar a autenticidade acesse nfsystem.com.br/validar e insira o código ${laudo.protocolo}.
        </div>

        <script>
          window.onload = function() {
            setTimeout(function() { window.print(); }, 300);
          }
        </script>
      </body>
      </html>
    `;

    janela.document.write(htmlContent);
    janela.document.close();
  };

  return (
    <div className="space-y-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
      {/* Cabeçalho */}
      <div className="bg-white border border-[#E5E8F0] rounded-2xl p-5 sm:p-6 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <div className="h-9 w-9 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600">
              <FileCheck className="h-5 w-5" />
            </div>
            <h1 className="text-gray-900 text-lg sm:text-xl font-bold">Laudos Técnicos</h1>
          </div>
          <p className="text-xs sm:text-sm text-gray-500 mt-1">
            Consulta, visualização clínica, auditoria e download direto de laudos com assinatura digital.
          </p>
        </div>
      </div>

      {/* Cards de Métricas Rápidas */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-white border border-[#E5E8F0] rounded-xl p-4 shadow-xs">
          <div className="text-xs font-medium text-gray-500">Total de Laudos</div>
          <div className="mt-1 text-2xl font-bold text-gray-900">{metricas.total}</div>
        </div>
        <div className="bg-white border border-indigo-100 bg-indigo-50/30 rounded-xl p-4 shadow-xs">
          <div className="text-xs font-medium text-indigo-700">Assinados</div>
          <div className="mt-1 text-2xl font-bold text-indigo-700">{metricas.assinados}</div>
        </div>
        <div className="bg-white border border-emerald-100 bg-emerald-50/30 rounded-xl p-4 shadow-xs">
          <div className="text-xs font-medium text-emerald-700">Liberados</div>
          <div className="mt-1 text-2xl font-bold text-emerald-700">{metricas.liberados}</div>
        </div>
        <div className="bg-white border border-amber-100 bg-amber-50/30 rounded-xl p-4 shadow-xs">
          <div className="text-xs font-medium text-amber-700">Em Análise</div>
          <div className="mt-1 text-2xl font-bold text-amber-700">{metricas.emAnalise}</div>
        </div>
      </div>

      {/* Barra de Filtro e Busca */}
      <div className="bg-white border border-[#E5E8F0] rounded-2xl p-4 shadow-xs space-y-3">
        <div className="relative">
          <Search className="absolute left-3.5 top-3 h-4 w-4 text-gray-400" />
          <input
            type="text"
            placeholder="Buscar por protocolo, paciente, CPF ou exame..."
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            className="w-full pl-10 pr-9 min-h-[44px] text-sm rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 transition"
          />
          {busca && (
            <button
              type="button"
              onClick={() => setBusca('')}
              className="absolute right-3 top-3 text-gray-400 hover:text-gray-600 p-1"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Filtros rápidos em pills horizontais */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pt-1">
          <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider mr-1 shrink-0">
            Status:
          </span>
          {[
            { id: 'todos', label: 'Todos' },
            { id: 'assinado', label: 'Assinados' },
            { id: 'liberado', label: 'Liberados' },
            { id: 'em_analise', label: 'Em Análise' },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFiltroStatus(f.id)}
              className={`min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                filtroStatus === f.id
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              {f.label}
            </button>
          ))}
          <span className="text-xs text-gray-400 ml-auto shrink-0">
            {laudosFiltrados.length} {laudosFiltrados.length === 1 ? 'laudo' : 'laudos'}
          </span>
        </div>
      </div>

      {/* Listagem Responsiva de Laudos */}
      {isMobile ? (
        /* Modo Mobile: Cards verticais touch-friendly */
        <div className="space-y-3">
          {laudosFiltrados.length === 0 ? (
            <div className="p-8 text-center bg-white rounded-2xl border border-gray-200 text-gray-400 text-sm">
              Nenhum laudo encontrado com os filtros aplicados.
            </div>
          ) : (
            laudosFiltrados.map((l) => (
              <div
                key={l.id}
                className="bg-white border border-[#E5E8F0] rounded-2xl p-4 shadow-xs space-y-3"
              >
                {/* Topo do Card */}
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-xs px-2.5 py-1 rounded-lg bg-slate-900 text-white tracking-wider">
                    {l.protocolo}
                  </span>
                  {getStatusBadge(l.status)}
                </div>

                {/* Paciente e Exame */}
                <div>
                  <div className="font-bold text-gray-900 text-sm leading-snug">{l.pacienteNome}</div>
                  <div className="text-xs text-gray-500 font-mono mt-0.5">CPF: {l.pacienteCpf}</div>
                </div>

                <div className="bg-slate-50/80 p-2.5 rounded-xl border border-gray-100 space-y-1.5 text-xs">
                  <div className="font-semibold text-indigo-700 flex items-center gap-1.5">
                    <Activity className="h-3.5 w-3.5 text-indigo-500 shrink-0" />
                    <span>{l.exameNome}</span>
                  </div>

                  <div className="flex items-center justify-between text-gray-500 text-[11px] pt-1 border-t border-gray-200/50">
                    <span className="flex items-center gap-1">
                      <Calendar className="h-3 w-3 text-gray-400" />
                      {l.dataLiberacao || `Coleta: ${l.dataColeta}`}
                    </span>
                    <span className="text-gray-700 font-medium truncate">{l.biomedicoResponsavel}</span>
                  </div>
                </div>

                {/* Botões de Ação Mobile (>= 44px) */}
                <div className="pt-1 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => abrirVisualizacao(l)}
                    className="min-h-[44px] px-3 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-semibold text-xs flex items-center justify-center gap-1.5 transition border border-indigo-200 cursor-pointer"
                  >
                    <Eye className="h-4 w-4" />
                    <span>Visualizar</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => baixarPdfLaudo(l)}
                    className="min-h-[44px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer shadow-xs"
                  >
                    <Download className="h-4 w-4" />
                    <span>Baixar PDF</span>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        /* Modo Desktop: Tabela clássica completa */
        <div className="bg-white border border-[#E5E8F0] rounded-2xl shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm divide-y divide-gray-200">
              <thead className="bg-gray-50/80 text-gray-500 text-xs font-semibold uppercase tracking-wider">
                <tr>
                  <th className="px-6 py-3.5">Protocolo</th>
                  <th className="px-6 py-3.5">Paciente</th>
                  <th className="px-6 py-3.5">Exame</th>
                  <th className="px-6 py-3.5">Data / Liberação</th>
                  <th className="px-6 py-3.5">Status</th>
                  <th className="px-6 py-3.5">Responsável</th>
                  <th className="px-6 py-3.5 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 bg-white">
                {laudosFiltrados.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-6 py-10 text-center text-gray-400">
                      Nenhum laudo encontrado com os filtros aplicados.
                    </td>
                  </tr>
                ) : (
                  laudosFiltrados.map((l) => (
                    <tr key={l.id} className="hover:bg-gray-50/60 transition">
                      <td className="px-6 py-4 font-mono text-xs font-bold text-gray-900">{l.protocolo}</td>
                      <td className="px-6 py-4">
                        <div className="font-semibold text-gray-900 leading-snug">{l.pacienteNome}</div>
                        <div className="text-xs text-gray-400 font-mono">{l.pacienteCpf}</div>
                      </td>
                      <td className="px-6 py-4 font-medium text-gray-800">{l.exameNome}</td>
                      <td className="px-6 py-4 text-xs text-gray-600">
                        {l.dataLiberacao || `Coleta: ${l.dataColeta}`}
                      </td>
                      <td className="px-6 py-4">{getStatusBadge(l.status)}</td>
                      <td className="px-6 py-4 text-xs text-gray-600">
                        <div>{l.biomedicoResponsavel}</div>
                        <div className="text-[11px] text-gray-400">{l.crbm}</div>
                      </td>
                      <td className="px-6 py-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => abrirVisualizacao(l)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-xs font-semibold text-gray-700 transition cursor-pointer"
                          >
                            <Eye className="h-3.5 w-3.5 text-indigo-600" />
                            Visualizar
                          </button>
                          <button
                            type="button"
                            onClick={() => baixarPdfLaudo(l)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-xs font-semibold text-white transition cursor-pointer shadow-xs"
                          >
                            <Download className="h-3.5 w-3.5" />
                            PDF
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal / Drawer de Visualização de Laudo */}
      {modalVisualizarAberto && laudoSelecionado && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-t-3xl sm:rounded-2xl border border-gray-200 shadow-2xl max-w-2xl w-full p-5 sm:p-6 space-y-4 my-0 sm:my-auto max-h-[92dvh] flex flex-col pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-6">
            {/* Topo do Modal */}
            <div className="flex items-center justify-between border-b pb-3 shrink-0">
              <div className="flex items-center gap-2">
                <div className="h-8 w-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <FileText className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-gray-900 leading-snug">Visualização de Laudo</h2>
                  <div className="text-xs text-gray-500 font-mono">{laudoSelecionado.protocolo}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalVisualizarAberto(false)}
                className="text-gray-400 hover:text-gray-600 p-2 rounded-lg"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Conteúdo Clínico */}
            <div className="overflow-y-auto pr-1 flex-1 space-y-4 text-xs sm:text-sm">
              {/* Box de Dados do Paciente */}
              <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3.5 space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                  <div>
                    <span className="text-gray-500 text-xs">Paciente:</span>{' '}
                    <strong className="text-gray-900">{laudoSelecionado.pacienteNome}</strong>
                  </div>
                  <div>
                    <span className="text-gray-500 text-xs">CPF:</span>{' '}
                    <span className="font-mono text-gray-700">{laudoSelecionado.pacienteCpf}</span>
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs text-gray-600 pt-1 border-t border-slate-200/60">
                  <div>
                    <span className="text-gray-400">Exame:</span> <strong>{laudoSelecionado.exameNome}</strong>
                  </div>
                  <div>
                    <span className="text-gray-400">Data Coleta:</span> {laudoSelecionado.dataColeta}
                  </div>
                </div>
              </div>

              {/* Tabela de Parâmetros ou Resumo */}
              <div>
                <h3 className="font-bold text-gray-900 text-sm mb-2 flex items-center gap-1.5">
                  <Activity className="h-4 w-4 text-indigo-600" />
                  Resultados Laboratoriais
                </h3>

                {laudoSelecionado.parametros && laudoSelecionado.parametros.length > 0 ? (
                  <div className="border border-gray-200 rounded-xl overflow-hidden shadow-xs">
                    <table className="w-full text-left text-xs divide-y divide-gray-200">
                      <thead className="bg-gray-50 text-gray-500 font-semibold uppercase">
                        <tr>
                          <th className="px-3 py-2">Parâmetro</th>
                          <th className="px-3 py-2">Resultado</th>
                          <th className="px-3 py-2">Referência</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100 bg-white">
                        {laudoSelecionado.parametros.map((p, idx) => (
                          <tr key={idx} className="hover:bg-gray-50/50">
                            <td className="px-3 py-2 font-medium text-gray-800">{p.nome}</td>
                            <td className="px-3 py-2">
                              <span
                                className={`font-bold ${
                                  p.status === 'alterado' ? 'text-red-600' : 'text-gray-900'
                                }`}
                              >
                                {p.resultado} {p.unidade}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-gray-500">{p.referencia}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="p-4 bg-gray-50 rounded-xl border border-gray-200 text-gray-700 text-xs">
                    {laudoSelecionado.resultadoResumo}
                  </div>
                )}
              </div>

              {/* Observações / Conclusão */}
              <div className="p-3 bg-amber-50/60 border border-amber-200/80 rounded-xl text-xs space-y-1">
                <strong className="text-amber-900">Interpretação Clínica / Parecer:</strong>
                <p className="text-amber-800 leading-relaxed">{laudoSelecionado.resultadoResumo}</p>
              </div>

              {/* Assinatura Eletrônica */}
              <div className="p-3 bg-slate-900 text-white rounded-xl flex items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-bold flex items-center gap-1.5 text-emerald-400">
                    <ShieldCheck className="h-4 w-4" />
                    <span>Assinatura Digital Válida</span>
                  </div>
                  <div className="text-slate-300 mt-0.5">{laudoSelecionado.biomedicoResponsavel}</div>
                  <div className="text-[11px] text-slate-400">{laudoSelecionado.crbm}</div>
                </div>
                <div className="text-right text-[10px] text-slate-400 font-mono">
                  Hash: {laudoSelecionado.id.toUpperCase()}-SEC2026
                </div>
              </div>
            </div>

            {/* Rodapé de Ações do Modal */}
            <div className="pt-3 border-t border-gray-100 flex items-center justify-between gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setModalVisualizarAberto(false)}
                className="min-h-[44px] px-4 rounded-xl text-xs font-semibold text-gray-600 hover:bg-gray-100 transition"
              >
                Fechar
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => baixarPdfLaudo(laudoSelecionado)}
                  className="min-h-[44px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1.5 transition shadow-xs cursor-pointer"
                >
                  <Download className="h-4 w-4" />
                  <span>Baixar PDF</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
