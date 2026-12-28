import { Navigate, createBrowserRouter, useSearchParams } from 'react-router';
import Login from './pages/Login';
import CadastroUsuario from './pages/CadastroUsuario';
import CadastroSenhaTerceirizado from './pages/CadastroSenhaTerceirizado';
import RedefinirSenhaGestor from './pages/RedefinirSenhaGestor';
import ConsultaEquipamentoPublico from './pages/ConsultaEquipamentoPublico';
import DownloadFichaTecnica from './pages/DownloadFichaTecnica';
import Solicitacoes from './pages/Solicitacoes';
import Separacao from './pages/Separacao';
import NovaSolicitacao from './pages/NovaSolicitacao';
import EstoqueUnidade from './pages/EstoqueUnidade';
import SelecionarUnidade from './pages/SelecionarUnidade';
import EstoqueCentral from './pages/EstoqueCentral';
import RequireRole from './components/RequireRole';
import AppLayout from './pages/app/AppLayout';
import AppHome from './pages/app/AppHome';
import Pacientes from './pages/app/Pacientes';
import Agenda from './pages/app/Agenda';
import Exames from './pages/app/Exames';
import Laudos from './pages/app/Laudos';
import Equipamentos from './pages/app/Equipamentos';
import Equipe from './pages/app/Equipe';
import Relatorios from './pages/app/Relatorios';
import Coleta from './pages/app/Coleta';
import ColetaPublica from './pages/ColetaPublica';
import Amostras from './pages/app/Amostras';
import AmostrasHistorico from './pages/app/AmostrasHistorico';
import FinanceiroHome from './pages/app/FinanceiroHome';
import FinanceiroEntrada from './pages/app/FinanceiroEntrada';
import FinanceiroReceita from './pages/app/FinanceiroReceita';
import FinanceiroFaturamentoUnidades from './pages/app/FinanceiroFaturamentoUnidades';
import FinanceiroFaturamentoPrefeituras from './pages/app/FinanceiroFaturamentoPrefeituras';
import FinanceiroFaturamentoPlanosSaude from './pages/app/FinanceiroFaturamentoPlanosSaude';
import FinanceiroFaturamentoOngsHospitais from './pages/app/FinanceiroFaturamentoOngsHospitais';
import FinanceiroContasPagar from './pages/app/FinanceiroContasPagar';
import FinanceiroContasReceber from './pages/app/FinanceiroContasReceber';
import FinanceiroArquivosDigitaisPagos from './pages/app/FinanceiroArquivosDigitaisPagos';
import FinanceiroListagem from './pages/app/FinanceiroListagem';
import FinanceiroDespesasDashboard from './pages/app/FinanceiroDespesasDashboard';
import FinanceiroDashboard from './pages/app/FinanceiroDashboard';
import FinanceiroConfiguracoes from './pages/app/FinanceiroConfiguracoes';
import ConfiguracoesMatriz from './pages/app/ConfiguracoesMatriz';
import ConfiguracoesEquipe from './pages/app/ConfiguracoesEquipe';
import ConfiguracoesUnidades from './pages/app/ConfiguracoesUnidades';
import Cotacao from './pages/app/Cotacao';
import CotacaoEspecificacoes from './pages/app/CotacaoEspecificacoes';
import CotacaoBibliotecaPdfs from './pages/app/CotacaoBibliotecaPdfs';
import CotacaoConfiguracoes from './pages/app/CotacaoConfiguracoes';
import CotacaoFornecedores from './pages/app/CotacaoFornecedores';
import CotacaoFinal from './pages/app/CotacaoFinal';
import CotacaoGruposHistorico from './pages/app/CotacaoGruposHistorico';
import DashboardUnidade from './pages/DashboardUnidade';
import ReceberMateriaisUnidade from './pages/ReceberMateriaisUnidade';
import HistoricoSolicitacoesUnidade from './pages/HistoricoSolicitacoesUnidade';
import DashboardAdminEntry from './pages/DashboardAdminEntry';
import { OPERATIONAL_ROLES } from './utils/accessControl';
import { getSession } from './utils/session';

function RedirecionarAmostrasHistorico() {
  const [searchParams] = useSearchParams();
  const session = getSession();
  const isUnidade = Boolean(searchParams.get('fromUnidade')) || session?.role === 'unidade';
  if (isUnidade) {
    return <AmostrasHistorico />;
  }
  const search = searchParams.toString();
  return <Navigate to={`/app/coleta${search ? `?${search}` : ''}`} replace />;
}

export const router = createBrowserRouter([
  {
    path: '/',
    element: <Login />,
  },
  {
    path: '/coleta',
    element: <ColetaPublica />,
  },
  {
    path: '/nova-coleta',
    element: <ColetaPublica />,
  },
  {
    path: '/cadastro',
    element: <CadastroUsuario />,
  },
  {
    path: '/cadastro-senha',
    element: <CadastroSenhaTerceirizado />,
  },
  {
    path: '/redefinir-senha-gestor',
    element: <RedefinirSenhaGestor />,
  },
  {
    path: '/consulta-equipamento/:patrimonio',
    element: <ConsultaEquipamentoPublico />,
  },
  {
    path: '/download-ficha-tecnica/:patrimonio',
    element: <DownloadFichaTecnica />,
  },
  {
    path: '/fichas/:patrimonio',
    element: <DownloadFichaTecnica />,
  },
  {
    path: '/dashboard-matriz',
    element: (
      <RequireRole allow={['gestor']}>
        <Navigate to="/app" replace />
      </RequireRole>
    ),
  },
  {
    path: '/dashboard-admin',
    element: <DashboardAdminEntry />,
  },
  {
    path: '/app',
    element: (
      <RequireRole allow={OPERATIONAL_ROLES}>
        <AppLayout />
      </RequireRole>
    ),
    children: [
      {
        index: true,
        element: (
          <RequireRole allow={OPERATIONAL_ROLES} moduleKey="inicio">
            <AppHome />
          </RequireRole>
        ),
      },
      {
        path: 'pacientes',
        element: (
          <RequireRole allow={OPERATIONAL_ROLES} moduleKey="pacientes">
            <Pacientes />
          </RequireRole>
        ),
      },
      {
        path: 'agenda',
        element: (
          <RequireRole allow={OPERATIONAL_ROLES} moduleKey="agenda">
            <Agenda />
          </RequireRole>
        ),
      },
      {
        path: 'solicitacoes',
        element: (
          <RequireRole allow={OPERATIONAL_ROLES} moduleKey="solicitacoes">
            <Solicitacoes />
          </RequireRole>
        ),
      },
      {
        path: 'separacao/:id',
        element: (
          <RequireRole allow={OPERATIONAL_ROLES} moduleKey="solicitacoes">
            <Separacao />
          </RequireRole>
        ),
      },
      {
        path: 'exames',
        element: (
          <RequireRole allow={OPERATIONAL_ROLES} moduleKey="exames">
            <Exames />
          </RequireRole>
        ),
      },
      {
        path: 'laudos',
        element: (
          <RequireRole allow={OPERATIONAL_ROLES} moduleKey="laudos">
            <Laudos />
          </RequireRole>
        ),
      },
      {
        path: 'equipamentos',
        element: (
          <RequireRole allow={OPERATIONAL_ROLES} moduleKey="equipamentos">
            <Equipamentos />
          </RequireRole>
        ),
      },
      {
        path: 'equipe',
        element: (
          <RequireRole allow={OPERATIONAL_ROLES} moduleKey="configuracoes">
            <Navigate to="/app/configuracoes/equipe" replace />
          </RequireRole>
        ),
      },
      {
        path: 'relatorios',
        element: (
          <RequireRole allow={OPERATIONAL_ROLES} moduleKey="relatorios">
            <Relatorios />
          </RequireRole>
        ),
      },
      {
        path: 'coleta',
        element: (
          <RequireRole allow={['gestor', 'auditoria', 'tecnico', 'recepcao']} moduleKey="coleta">
            <Coleta />
          </RequireRole>
        ),
      },
      {
        path: 'financeiro',
        element: (
          <RequireRole allow={OPERATIONAL_ROLES} moduleKey="financeiro">
            <FinanceiroHome />
          </RequireRole>
        ),
      },
      {
        path: 'financeiro/despesas',
        element: (
          <RequireRole allow={OPERATIONAL_ROLES} moduleKey="financeiro">
            <FinanceiroEntrada />
          </RequireRole>
        ),
      },
      {
        path: 'financeiro/receita',
        element: (
          <RequireRole allow={OPERATIONAL_ROLES} moduleKey="financeiro">
            <FinanceiroReceita />
          </RequireRole>
        ),
      },
      {
        path: 'financeiro/receita/dashboard',
        element: (
          <RequireRole allow={OPERATIONAL_ROLES} moduleKey="financeiro">
            <FinanceiroReceita />
          </RequireRole>
        ),
      },
      {
        path: 'financeiro/receita/dashbord',
        element: (
          <RequireRole allow={OPERATIONAL_ROLES} moduleKey="financeiro">
            <Navigate to="/app/financeiro/receita/dashboard" replace />
          </RequireRole>
        ),
      },
      {
        path: 'financeiro/receita/diarios',
        element: (
          <RequireRole allow={OPERATIONAL_ROLES} moduleKey="financeiro">
            <FinanceiroReceita />
          </RequireRole>
        ),
      },
      {
        path: 'financeiro/receita/diários',
        element: (
          <RequireRole allow={OPERATIONAL_ROLES} moduleKey="financeiro">
            <Navigate to="/app/financeiro/receita/diarios" replace />
          </RequireRole>
        ),
      },
      {
        path: 'financeiro/receita/pendentes',
        element: (
          <RequireRole allow={OPERATIONAL_ROLES} moduleKey="financeiro">
            <FinanceiroReceita />
          </RequireRole>
        ),
      },
      {
        path: 'financeiro/receita/caixas-a-serem-resolvidos',
        element: (
          <RequireRole allow={OPERATIONAL_ROLES} moduleKey="financeiro">
            <FinanceiroReceita />
          </RequireRole>
        ),
      },
      {
        path: 'financeiro/receita/caixas-devidos',
        element: (
          <RequireRole allow={OPERATIONAL_ROLES} moduleKey="financeiro">
            <FinanceiroReceita />
          </RequireRole>
        ),
      },
      {
        path: 'financeiro/receitas',
        element: (
          <RequireRole allow={OPERATIONAL_ROLES} moduleKey="financeiro">
            <Navigate to="/app/financeiro/receita" replace />
          </RequireRole>
        ),
      },
      {
        path: 'financeiro/faturamento/unidades',
        element: (
          <RequireRole allow={OPERATIONAL_ROLES} moduleKey="financeiro">
            <FinanceiroFaturamentoUnidades />
          </RequireRole>
        ),
      },
      {
        path: 'financeiro/faturamento-unidades',
        element: (
          <RequireRole allow={OPERATIONAL_ROLES} moduleKey="financeiro">
            <Navigate to="/app/financeiro/faturamento/unidades" replace />
          </RequireRole>
        ),
      },
      {
        path: 'financeiro/faturamento/prefeituras',
        element: (
          <RequireRole allow={OPERATIONAL_ROLES} moduleKey="financeiro">
            <FinanceiroFaturamentoPrefeituras />
          </RequireRole>
        ),
      },
      {
        path: 'financeiro/faturamento-prefeituras',
        element: (
          <RequireRole allow={OPERATIONAL_ROLES} moduleKey="financeiro">
            <FinanceiroFaturamentoPrefeituras />
          </RequireRole>
        ),
      },
      {
        path: 'financeiro/faturamento/planos-saude',
        element: (
          <RequireRole allow={OPERATIONAL_ROLES} moduleKey="financeiro">
            <FinanceiroFaturamentoPlanosSaude />
          </RequireRole>
        ),
      },
      {
        path: 'financeiro/faturamento-planos-saude',
        element: (
          <RequireRole allow={OPERATIONAL_ROLES} moduleKey="financeiro">
            <FinanceiroFaturamentoPlanosSaude />
          </RequireRole>
        ),
      },
      {
        path: 'financeiro/faturamento-planos',
        element: (
          <RequireRole allow={OPERATIONAL_ROLES} moduleKey="financeiro">
            <Navigate to="/app/financeiro/faturamento-planos-saude" replace />
          </RequireRole>
        ),
      },
      {
        path: 'financeiro/faturamento/ongs-hospitais',
        element: (
          <RequireRole allow={OPERATIONAL_ROLES} moduleKey="financeiro">
            <FinanceiroFaturamentoOngsHospitais />
          </RequireRole>
        ),
      },
      {
        path: 'financeiro/faturamento-ongs-hospitais',
        element: (
          <RequireRole allow={OPERATIONAL_ROLES} moduleKey="financeiro">
            <FinanceiroFaturamentoOngsHospitais />
          </RequireRole>
        ),
      },
      {
        path: 'financeiro/contas-a-pagar',
        element: (
          <RequireRole allow={OPERATIONAL_ROLES} moduleKey="financeiro">
            <FinanceiroContasPagar />
          </RequireRole>
        ),
      },
      {
        path: 'financeiro/contas-a-receber',
        element: (
          <RequireRole allow={OPERATIONAL_ROLES} moduleKey="financeiro">
            <FinanceiroContasReceber />
          </RequireRole>
        ),
      },
      {
        path: 'financeiro/contas-receber',
        element: (
          <RequireRole allow={OPERATIONAL_ROLES} moduleKey="financeiro">
            <Navigate to="/app/financeiro/contas-a-receber" replace />
          </RequireRole>
        ),
      },
      {
        path: 'financeiro/arquivos-digitais-pagos',
        element: (
          <RequireRole allow={OPERATIONAL_ROLES} moduleKey="financeiro">
            <Navigate to="/app/financeiro/contas-a-pagar?aba=arquivos_digitais" replace />
          </RequireRole>
        ),
      },
      {
        path: 'financeiro/arquivos-digitais',
        element: (
          <RequireRole allow={OPERATIONAL_ROLES} moduleKey="financeiro">
            <Navigate to="/app/financeiro?visao=contas" replace />
          </RequireRole>
        ),
      },
      {
        path: 'financeiro/contas-pagar',
        element: (
          <RequireRole allow={OPERATIONAL_ROLES} moduleKey="financeiro">
            <Navigate to="/app/financeiro/contas-a-pagar" replace />
          </RequireRole>
        ),
      },
      {
        path: 'financeiro/contas',
        element: (
          <RequireRole allow={OPERATIONAL_ROLES} moduleKey="financeiro">
            <Navigate to="/app/financeiro?visao=contas" replace />
          </RequireRole>
        ),
      },
      {
        path: 'financeiro/entrada',
        element: (
          <RequireRole allow={OPERATIONAL_ROLES} moduleKey="financeiro">
            <Navigate to="/app/financeiro/despesas" replace />
          </RequireRole>
        ),
      },
      {
        path: 'financeiro/despesas/dashboard',
        element: (
          <RequireRole allow={OPERATIONAL_ROLES} moduleKey="financeiro">
            <Navigate to="/app/financeiro/listagem?tab=dashboard" replace />
          </RequireRole>
        ),
      },
      {
        path: 'financeiro/despesas/dashbord',
        element: (
          <RequireRole allow={OPERATIONAL_ROLES} moduleKey="financeiro">
            <Navigate to="/app/financeiro/listagem?tab=dashboard" replace />
          </RequireRole>
        ),
      },
      {
        path: 'financeiro/dashboard',
        element: (
          <RequireRole allow={OPERATIONAL_ROLES} moduleKey="financeiro">
            <FinanceiroDashboard />
          </RequireRole>
        ),
      },
      {
        path: 'financeiro/dashbord',
        element: (
          <RequireRole allow={OPERATIONAL_ROLES} moduleKey="financeiro">
            <Navigate to="/app/financeiro/dashboard" replace />
          </RequireRole>
        ),
      },
      {
        path: 'financeiro/listagem',
        element: (
          <RequireRole allow={OPERATIONAL_ROLES} moduleKey="financeiro">
            <FinanceiroListagem />
          </RequireRole>
        ),
      },
      {
        path: 'financeiro/configuracoes',
        element: (
          <RequireRole allow={OPERATIONAL_ROLES} moduleKey="financeiro">
            <FinanceiroConfiguracoes />
          </RequireRole>
        ),
      },
      {
        path: 'configuracoes',
        element: (
          <RequireRole allow={OPERATIONAL_ROLES} moduleKey="configuracoes">
            <ConfiguracoesMatriz />
          </RequireRole>
        ),
      },
      {
        path: 'configuracoes/equipe',
        element: (
          <RequireRole allow={OPERATIONAL_ROLES} moduleKey="configuracoes">
            <ConfiguracoesEquipe />
          </RequireRole>
        ),
      },
      {
        path: 'configuracoes/unidades',
        element: (
          <RequireRole allow={OPERATIONAL_ROLES} moduleKey="configuracoes">
            <ConfiguracoesUnidades />
          </RequireRole>
        ),
      },
      {
        path: 'estoque',
        element: (
          <RequireRole allow={OPERATIONAL_ROLES} moduleKey="estoque">
            <Navigate to="/estoque-central" replace />
          </RequireRole>
        ),
      },
    ],
  },
  {
    path: '/app/amostras',
    element: (
      <RequireRole allow={OPERATIONAL_ROLES} moduleKey="amostras">
        <Amostras />
      </RequireRole>
    ),
  },
  {
    path: '/app/amostras/historico',
    element: (
      <RequireRole allow={OPERATIONAL_ROLES} moduleKey="amostras">
        <RedirecionarAmostrasHistorico />
      </RequireRole>
    ),
  },
  {
    path: '/app/amostras/unidades',
    element: (
      <RequireRole allow={OPERATIONAL_ROLES} moduleKey="configuracoes">
        <Navigate to="/app/configuracoes/unidades" replace />
      </RequireRole>
    ),
  },
  {
    path: '/app/amostras/usuarios',
    element: (
      <RequireRole allow={OPERATIONAL_ROLES} moduleKey="configuracoes">
        <Navigate to="/app/configuracoes/equipe" replace />
      </RequireRole>
    ),
  },
  {
    path: '/cotacao',
    element: (
      <RequireRole allow={OPERATIONAL_ROLES} moduleKey="cotacao">
        <Cotacao />
      </RequireRole>
    ),
  },
  {
    path: '/cotacao/especificacoes',
    element: (
      <RequireRole allow={OPERATIONAL_ROLES} moduleKey="cotacao">
        <CotacaoEspecificacoes />
      </RequireRole>
    ),
  },
  {
    path: '/cotacao/pdfs',
    element: (
      <RequireRole allow={OPERATIONAL_ROLES} moduleKey="cotacao">
        <CotacaoBibliotecaPdfs />
      </RequireRole>
    ),
  },
  {
    path: '/cotacao/pdfs/:pdfId',
    element: (
      <RequireRole allow={OPERATIONAL_ROLES} moduleKey="cotacao">
        <CotacaoConfiguracoes />
      </RequireRole>
    ),
  },
  {
    path: '/cotacao/fornecedores',
    element: (
      <RequireRole allow={OPERATIONAL_ROLES} moduleKey="cotacao">
        <CotacaoFornecedores />
      </RequireRole>
    ),
  },
  {
    path: '/cotacao/final',
    element: (
      <RequireRole allow={OPERATIONAL_ROLES} moduleKey="cotacao">
        <CotacaoFinal />
      </RequireRole>
    ),
  },
  {
    path: '/cotacao/grupos',
    element: (
      <RequireRole allow={OPERATIONAL_ROLES} moduleKey="cotacao">
        <CotacaoGruposHistorico />
      </RequireRole>
    ),
  },
  {
    path: '/solicitacoes',
    element: <Navigate to="/app/solicitacoes" replace />,
  },
  {
    path: '/separacao/:id',
    element: (
      <RequireRole allow={OPERATIONAL_ROLES} moduleKey="solicitacoes">
        <Separacao />
      </RequireRole>
    ),
  },
  // Unidade routes (com slug dinâmico)
  {
    path: '/unidades',
    element: (
      <RequireRole allow={OPERATIONAL_ROLES} moduleKey="configuracoes">
        <Navigate to="/app/configuracoes/unidades" replace />
      </RequireRole>
    ),
  },
  {
    path: '/selecionar-unidade',
    element: (
      <RequireRole allow={OPERATIONAL_ROLES} moduleKey="configuracoes">
        <Navigate to="/app/configuracoes/unidades" replace />
      </RequireRole>
    ),
  },
  {
    path: '/dashboard-unidade/:slug',
    element: (
      <RequireRole allow={OPERATIONAL_ROLES} enforceUnidadeSlug>
        <DashboardUnidade />
      </RequireRole>
    ),
  },
  {
    path: '/nova-solicitacao/:slug',
    element: (
      <RequireRole allow={OPERATIONAL_ROLES} enforceUnidadeSlug>
        <NovaSolicitacao />
      </RequireRole>
    ),
  },
  {
    path: '/estoque-unidade/:slug',
    element: (
      <RequireRole allow={OPERATIONAL_ROLES} enforceUnidadeSlug>
        <EstoqueUnidade />
      </RequireRole>
    ),
  },
  {
    path: '/receber-materiais/:slug',
    element: (
      <RequireRole allow={OPERATIONAL_ROLES} enforceUnidadeSlug>
        <Navigate to="../historico-unidade" replace />
      </RequireRole>
    ),
  },
  {
    path: '/historico-unidade/:slug',
    element: (
      <RequireRole allow={OPERATIONAL_ROLES} enforceUnidadeSlug>
        <HistoricoSolicitacoesUnidade />
      </RequireRole>
    ),
  },
  // Rotas legadas sem slug (redireciona para selector)
  {
    path: '/dashboard-unidade',
    element: (
      <RequireRole allow={OPERATIONAL_ROLES} moduleKey="configuracoes">
        <SelecionarUnidade />
      </RequireRole>
    ),
  },
  {
    path: '/nova-solicitacao',
    element: (
      <RequireRole allow={OPERATIONAL_ROLES} moduleKey="configuracoes">
        <SelecionarUnidade />
      </RequireRole>
    ),
  },
  {
    path: '/estoque-unidade',
    element: (
      <RequireRole allow={OPERATIONAL_ROLES} moduleKey="configuracoes">
        <SelecionarUnidade />
      </RequireRole>
    ),
  },
  {
    path: '/estoque-central',
    element: (
      <RequireRole allow={OPERATIONAL_ROLES} moduleKey="estoque">
        <EstoqueCentral />
      </RequireRole>
    ),
  },
]);
