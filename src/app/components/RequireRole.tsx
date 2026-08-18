import type { ReactElement } from 'react';
import { Navigate, useParams } from 'react-router';
import { getSession, UserRole } from '../utils/session';
import { hasModuleAccess } from '../utils/accessControl';

type Props = {
  allow: UserRole[];
  enforceUnidadeSlug?: boolean;
  moduleKey?: string;
  action?: 'read' | 'write' | 'delete';
  children: ReactElement;
};

export default function RequireRole({ allow, enforceUnidadeSlug, moduleKey, action = 'read', children }: Props) {
  const session = getSession();
  const params = useParams<{ slug?: string }>();

  if (!session) return <Navigate to="/" replace />;

  const roleAllowed = allow.includes(session.role);
  const moduleAllowed = moduleKey ? hasModuleAccess(session, moduleKey, action) : false;

  if (!roleAllowed && !moduleAllowed) {
    if (session.role === 'admin') {
      return <Navigate to="/dashboard-admin" replace />;
    }
    return <Navigate to="/app" replace />;
  }

  if (enforceUnidadeSlug && session.role === 'unidade') {
    const slug = params.slug;
    if (slug && session.unidadeSlug && slug !== session.unidadeSlug) {
      return <Navigate to="/app" replace />;
    }
  }

  return children;
}
