import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import { buildAuthHeaders as buildHeadersAutenticacao } from '../../components/AutenticacaoProvider';

export const FUNCTIONS_SLUG = 'server';

export const API_BASE = `https://${projectId}.supabase.co/functions/v1/${FUNCTIONS_SLUG}`;
export const ANON_KEY = publicAnonKey;

export const montarAuthHeaders = () => ({
  Authorization: `Bearer ${ANON_KEY}`,
  ...buildHeadersAutenticacao(),
});

export const montarAuthHeadersBasic = () => ({
  Authorization: `Bearer ${ANON_KEY}`,
});
