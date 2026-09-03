import { MatrizOneDriveConfig } from '../types/contasPagar';
import {
  obterOneDriveConfigMatriz,
  salvarOneDriveConfigMatriz,
} from '../utils/contasPagarOneDriveApi';

const GRAPH_API_BASE = 'https://graph.microsoft.com/v1.0';
const DEFAULT_TENANT_ID = 'common';
const DEFAULT_SCOPES = ['Files.ReadWrite', 'Files.ReadWrite.All', 'User.Read', 'offline_access'].join(' ');

const PKCE_VERIFIER_KEY = 'msal_pkce_code_verifier';
const PKCE_STATE_KEY = 'msal_pkce_state';

// Utilitários de criptografia para PKCE (RFC 7636) nativo no navegador
function dec2hex(dec: number): string {
  return ('0' + dec.toString(16)).substring(-2);
}

function generateRandomString(length = 64): string {
  const array = new Uint8Array(length);
  window.crypto.getRandomValues(array);
  return Array.from(array, dec2hex).join('');
}

async function sha256(plain: string): Promise<ArrayBuffer> {
  const encoder = new TextEncoder();
  const data = encoder.encode(plain);
  return window.crypto.subtle.digest('SHA-256', data);
}

function base64urlencode(buffer: ArrayBuffer): string {
  let str = '';
  const bytes = new Uint8Array(buffer);
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    str += String.fromCharCode(bytes[i]);
  }
  return btoa(str)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/**
 * Retorna o Client ID configurado na Matriz ou via variável de ambiente Vite
 */
export const obterClientIdMicrosoft = (): string => {
  const config = obterOneDriveConfigMatriz();
  if (config.clientId && config.clientId.trim()) {
    return config.clientId.trim();
  }
  // Variável de ambiente opcional
  const envId = (import.meta as any).env?.VITE_AZURE_CLIENT_ID;
  if (envId && String(envId).trim()) {
    return String(envId).trim();
  }
  return '';
};

/**
 * Inicia o fluxo de autorização OAuth 2.0 PKCE redirecionando para a Microsoft
 */
export const iniciarAutorizacaoMicrosoft = async (customClientId?: string): Promise<void> => {
  const clientId = (customClientId || obterClientIdMicrosoft()).trim();
  if (!clientId) {
    throw new Error('Informe o Client ID da sua aplicação Microsoft Entra / Azure antes de conectar.');
  }

  const tenantId = DEFAULT_TENANT_ID;
  const redirectUri = window.location.origin + window.location.pathname;

  const verifier = generateRandomString(64);
  const hashed = await sha256(verifier);
  const challenge = base64urlencode(hashed);
  const state = generateRandomString(16);

  sessionStorage.setItem(PKCE_VERIFIER_KEY, verifier);
  sessionStorage.setItem(PKCE_STATE_KEY, state);

  // Se passou clientId customizado, persiste previamente na config
  const config = obterOneDriveConfigMatriz();
  salvarOneDriveConfigMatriz({
    ...config,
    clientId,
    tenantId,
  });

  const authUrl = new URL(`https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/authorize`);
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('response_mode', 'query');
  authUrl.searchParams.set('scope', DEFAULT_SCOPES);
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('code_challenge', challenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');
  authUrl.searchParams.set('prompt', 'select_account');

  window.location.href = authUrl.toString();
};

/**
 * Trata o código de autorização retornado pela Microsoft na URL
 */
export const processarRetornoAutorizacaoMicrosoft = async (): Promise<{ sucesso: boolean; mensagem: string } | null> => {
  const params = new URLSearchParams(window.location.search);
  const code = params.get('code');
  const state = params.get('state');
  const error = params.get('error');
  const errorDesc = params.get('error_description');

  if (error) {
    // Limpa a URL
    window.history.replaceState({}, document.title, window.location.pathname);
    throw new Error(`Erro na autorização Microsoft: ${errorDesc || error}`);
  }

  if (!code) return null;

  const savedState = sessionStorage.getItem(PKCE_STATE_KEY);
  const verifier = sessionStorage.getItem(PKCE_VERIFIER_KEY);

  if (!verifier || !savedState || state !== savedState) {
    window.history.replaceState({}, document.title, window.location.pathname);
    throw new Error('Falha na validação de segurança (CSRF State / PKCE Verifier expirado). Tente conectar novamente.');
  }

  // Limpa tokens de sessão temporários
  sessionStorage.removeItem(PKCE_STATE_KEY);
  sessionStorage.removeItem(PKCE_VERIFIER_KEY);

  const config = obterOneDriveConfigMatriz();
  const clientId = config.clientId || obterClientIdMicrosoft();
  const tenantId = config.tenantId || DEFAULT_TENANT_ID;
  const redirectUri = window.location.origin + window.location.pathname;

  // Troca o código pelos tokens de acesso e refresh
  const tokenParams = new URLSearchParams();
  tokenParams.set('client_id', clientId);
  tokenParams.set('grant_type', 'authorization_code');
  tokenParams.set('code', code);
  tokenParams.set('redirect_uri', redirectUri);
  tokenParams.set('code_verifier', verifier);
  tokenParams.set('scope', DEFAULT_SCOPES);

  const response = await fetch(`https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: tokenParams.toString(),
  });

  // Limpa o código da URL para manter a navegação limpa
  window.history.replaceState({}, document.title, window.location.pathname);

  if (!response.ok) {
    const errBody = await response.json().catch(() => ({}));
    throw new Error(errBody.error_description || 'Não foi possível trocar o código pelo token de acesso da Microsoft.');
  }

  const tokenData = await response.json();
  const accessToken = tokenData.access_token;
  const refreshToken = tokenData.refresh_token;
  const tokenExpiraEm = Date.now() + (tokenData.expires_in || 3600) * 1000;

  // Busca dados do usuário e do drive
  const { usuario, drive } = await consultarDadosContaMicrosoft(accessToken);

  const novaConfig: MatrizOneDriveConfig = {
    ...config,
    conectado: true,
    modoAutenticacao: 'microsoft_real',
    accessToken,
    refreshToken,
    tokenExpiraEm,
    contaEmail: usuario.mail || usuario.userPrincipalName || 'Conta Microsoft',
    nomeUsuario: usuario.displayName || '',
    driveId: drive.id || '',
    espacoTotalBytes: drive.quota?.total || 0,
    espacoUsadoBytes: drive.quota?.used || 0,
    ultimaSincronizacao: new Date().toISOString(),
  };

  salvarOneDriveConfigMatriz(novaConfig);
  return {
    sucesso: true,
    mensagem: `OneDrive conectado com sucesso para ${novaConfig.contaEmail}!`,
  };
};

/**
 * Consulta perfil do usuário e espaço do drive
 */
async function consultarDadosContaMicrosoft(accessToken: string): Promise<{ usuario: any; drive: any }> {
  const [userRes, driveRes] = await Promise.all([
    fetch(`${GRAPH_API_BASE}/me`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    }),
    fetch(`${GRAPH_API_BASE}/me/drive`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    }),
  ]);

  if (!userRes.ok || !driveRes.ok) {
    throw new Error('Conectado à Microsoft, mas falhou ao consultar detalhes do OneDrive.');
  }

  const usuario = await userRes.json();
  const drive = await driveRes.json();
  return { usuario, drive };
}

/**
 * Retorna um token de acesso válido, renovando com o refresh_token se necessário
 */
export const obterTokenAcessoValido = async (): Promise<string> => {
  const config = obterOneDriveConfigMatriz();
  if (!config.conectado || !config.accessToken) {
    throw new Error('Nenhuma conta do OneDrive conectada na Matriz.');
  }

  // Se o token ainda tem mais de 2 minutos de validade
  if (config.tokenExpiraEm && config.tokenExpiraEm - Date.now() > 120000) {
    return config.accessToken;
  }

  // Se não temos refresh_token, tenta usar o que tem
  if (!config.refreshToken) {
    return config.accessToken;
  }

  // Renova o token via refresh_token
  const tenantId = config.tenantId || DEFAULT_TENANT_ID;
  const clientId = config.clientId || obterClientIdMicrosoft();

  const body = new URLSearchParams();
  body.set('client_id', clientId);
  body.set('grant_type', 'refresh_token');
  body.set('refresh_token', config.refreshToken);
  body.set('scope', DEFAULT_SCOPES);

  const response = await fetch(`https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  if (!response.ok) {
    throw new Error('Sessão do OneDrive expirada. Por favor, conecte novamente sua conta Microsoft.');
  }

  const data = await response.json();
  const novoAccessToken = data.access_token;
  const novoRefreshToken = data.refresh_token || config.refreshToken;
  const novoExpiraEm = Date.now() + (data.expires_in || 3600) * 1000;

  salvarOneDriveConfigMatriz({
    ...config,
    accessToken: novoAccessToken,
    refreshToken: novoRefreshToken,
    tokenExpiraEm: novoExpiraEm,
    ultimaSincronizacao: new Date().toISOString(),
  });

  return novoAccessToken;
};

export type RespostaUploadOneDrive = {
  id: string;
  name: string;
  size: number;
  webUrl: string;
  caminhoCompleto: string;
};

/**
 * Faz o upload real dos bytes de um arquivo para o OneDrive na pasta indicada
 */
export const uploadArquivoRealOneDrive = async (params: {
  caminhoPasta: string; // Ex.: "Depósito para pagamento/09 - Setembro"
  nomeArquivo: string;
  arquivo: File | Blob;
}): Promise<RespostaUploadOneDrive> => {
  const token = await obterTokenAcessoValido();
  const pastaFormatada = params.caminhoPasta.replace(/^\/+|\/+$/g, '');
  const caminhoCodificado = encodeURIComponent(`${pastaFormatada}/${params.nomeArquivo}`);

  const uploadUrl = `${GRAPH_API_BASE}/me/drive/root:/${caminhoCodificado}:/content`;

  const response = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': params.arquivo.type || 'application/octet-stream',
    },
    body: params.arquivo,
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.error?.message || `Erro ao salvar arquivo no OneDrive: ${response.statusText}`);
  }

  const data = await response.json();
  return {
    id: data.id,
    name: data.name,
    size: data.size,
    webUrl: data.webUrl,
    caminhoCompleto: `${pastaFormatada}/${params.nomeArquivo}`,
  };
};

/**
 * Move e renomeia um arquivo no OneDrive para uma nova pasta de destino
 */
export const moverArquivoRealOneDrive = async (params: {
  itemId: string;
  novoCaminhoPasta: string; // Ex.: "Arquivos Digitais 2026/08 - Agosto/UNIDADE PATOS/ENERGIA"
  novoNomeArquivo?: string;
}): Promise<{ id: string; webUrl: string; name: string }> => {
  const token = await obterTokenAcessoValido();

  // Primeiro garante que a pasta de destino existe criando ou acessando
  const pastaDestinoLimpa = params.novoCaminhoPasta.replace(/^\/+|\/+$/g, '');
  const pastaUrl = `${GRAPH_API_BASE}/me/drive/root:/${encodeURIComponent(pastaDestinoLimpa)}`;

  // Garante a existência da pasta de destino criando item de diretório se necessário
  let parentFolderId = '';
  const folderCheck = await fetch(pastaUrl, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (folderCheck.ok) {
    const folderData = await folderCheck.json();
    parentFolderId = folderData.id;
  } else {
    // Se a pasta não foi encontrada, cria a estrutura recursivamente via criação de item
    const partes = pastaDestinoLimpa.split('/');
    let atualPath = '';
    for (const parte of partes) {
      const parentPath = atualPath ? `root:/${encodeURIComponent(atualPath)}:` : 'root';
      const createRes = await fetch(`${GRAPH_API_BASE}/me/drive/${parentPath}/children`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: parte,
          folder: {},
          '@microsoft.graph.conflictBehavior': 'replace',
        }),
      });

      if (createRes.ok) {
        const created = await createRes.json();
        parentFolderId = created.id;
      }
      atualPath = atualPath ? `${atualPath}/${parte}` : parte;
    }
  }

  // Faz o PATCH para mover o arquivo
  const patchBody: any = {};
  if (parentFolderId) {
    patchBody.parentReference = { id: parentFolderId };
  } else {
    patchBody.parentReference = { path: `/drive/root:/${pastaDestinoLimpa}` };
  }
  if (params.novoNomeArquivo) {
    patchBody.name = params.novoNomeArquivo;
  }

  const patchRes = await fetch(`${GRAPH_API_BASE}/me/drive/items/${params.itemId}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(patchBody),
  });

  if (!patchRes.ok) {
    const err = await patchRes.json().catch(() => ({}));
    throw new Error(err.error?.message || 'Não foi possível mover o arquivo no OneDrive.');
  }

  const result = await patchRes.json();
  return {
    id: result.id,
    name: result.name,
    webUrl: result.webUrl,
  };
};

/**
 * Desconecta a conta da Microsoft removendo os tokens locais
 */
export const desconectarContaOneDrive = (): void => {
  const config = obterOneDriveConfigMatriz();
  salvarOneDriveConfigMatriz({
    ...config,
    conectado: false,
    modoAutenticacao: undefined,
    accessToken: undefined,
    refreshToken: undefined,
    tokenExpiraEm: undefined,
    contaEmail: undefined,
    nomeUsuario: undefined,
    driveId: undefined,
    espacoTotalBytes: undefined,
    espacoUsadoBytes: undefined,
    ultimaSincronizacao: new Date().toISOString(),
  });
};

/**
 * Testa a conexão atual com o OneDrive e atualiza os dados de quota
 */
export const testarConexaoOneDriveReal = async (): Promise<{
  ok: boolean;
  email: string;
  nome: string;
  espacoUsado: number;
  espacoTotal: number;
}> => {
  const token = await obterTokenAcessoValido();
  const { usuario, drive } = await consultarDadosContaMicrosoft(token);

  const config = obterOneDriveConfigMatriz();
  salvarOneDriveConfigMatriz({
    ...config,
    conectado: true,
    contaEmail: usuario.mail || usuario.userPrincipalName || config.contaEmail,
    nomeUsuario: usuario.displayName || config.nomeUsuario,
    espacoTotalBytes: drive.quota?.total || config.espacoTotalBytes,
    espacoUsadoBytes: drive.quota?.used || config.espacoUsadoBytes,
    ultimaSincronizacao: new Date().toISOString(),
  });

  return {
    ok: true,
    email: usuario.mail || usuario.userPrincipalName,
    nome: usuario.displayName,
    espacoUsado: drive.quota?.used || 0,
    espacoTotal: drive.quota?.total || 0,
  };
};
