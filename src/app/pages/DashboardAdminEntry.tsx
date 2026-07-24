import { Navigate, useSearchParams } from 'react-router';
import DashboardAdmin from './DashboardAdmin';
import CadastroLaboratorio from './CadastroLaboratorio';
import { getSession } from '../utils/session';

export default function DashboardAdminEntry() {
  const [searchParams] = useSearchParams();
  const convite = String(searchParams.get('convite') || '').trim();
  const tab = String(searchParams.get('tab') || '').trim();

  if (tab === 'criar' && convite) {
    return <CadastroLaboratorio />;
  }

  const session = getSession();
  if (!session) return <Navigate to="/" replace />;

  if (session.role !== 'admin') {
    return <Navigate to="/app" replace />;
  }

  return <DashboardAdmin />;
}
