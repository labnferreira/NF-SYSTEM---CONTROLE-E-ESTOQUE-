import { Navigate, useParams } from 'react-router';

export default function LegacyDashboardUnidadeRedirect() {
  const params = useParams<{ slug?: string }>();
  const slug = params.slug;
  if (!slug) return <Navigate to="/app" replace />;
  return <Navigate to={`/app`} replace />;
}

