import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  obterClientIdMicrosoft,
  iniciarAutorizacaoMicrosoft,
  uploadArquivoRealOneDrive,
  moverArquivoRealOneDrive,
  desconectarContaOneDrive,
  testarConexaoOneDriveReal,
} from './oneDriveRealService';
import {
  obterOneDriveConfigMatriz,
  salvarOneDriveConfigMatriz,
} from '../utils/contasPagarOneDriveApi';

describe('oneDriveRealService', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it('salva e recupera o Client ID configurado na Matriz', () => {
    salvarOneDriveConfigMatriz({
      conectado: false,
      clientId: 'teste-client-id-12345',
      pastaRaizDeposito: 'Depósito para pagamento',
      pastaRaizArquivosDigitais: 'Arquivos Digitais',
    });

    const clientId = obterClientIdMicrosoft();
    expect(clientId).toBe('teste-client-id-12345');
  });

  it('inicia fluxo de autorização gerando PKCE e salvando o state e verifier', async () => {
    // Mock do window.location
    const assignMock = vi.fn();
    delete (window as any).location;
    window.location = {
      origin: 'http://localhost:5173',
      pathname: '/app/financeiro/contas-pagar',
      href: '',
      search: '',
    } as any;

    await iniciarAutorizacaoMicrosoft('client-id-ms-teste');

    // Verifica se salvou o verifier e state na sessão
    expect(sessionStorage.getItem('msal_pkce_code_verifier')).toBeTruthy();
    expect(sessionStorage.getItem('msal_pkce_state')).toBeTruthy();

    // Verifica se a URL gerada aponta para o endpoint do Microsoft login
    expect(window.location.href).toContain('login.microsoftonline.com/common/oauth2/v2.0/authorize');
    expect(window.location.href).toContain('client_id=client-id-ms-teste');
    expect(window.location.href).toContain('code_challenge=');
    expect(window.location.href).toContain('code_challenge_method=S256');
  });

  it('realiza upload real de arquivo na pasta especificada do OneDrive via Microsoft Graph API', async () => {
    salvarOneDriveConfigMatriz({
      conectado: true,
      accessToken: 'token-ms-valido-123',
      tokenExpiraEm: Date.now() + 3600000,
      pastaRaizDeposito: 'Depósito para pagamento',
      pastaRaizArquivosDigitais: 'Arquivos Digitais',
    });

    const mockGraphResponse = {
      id: 'item-onedrive-9988',
      name: '09.15 - ENERGIA - PATOS - R$ 450,00.pdf',
      size: 1024,
      webUrl: 'https://onedrive.live.com/view?id=9988',
    };

    vi.spyOn(global, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => mockGraphResponse,
    } as any);

    const arquivoFake = new Blob(['conteudo do boleto'], { type: 'application/pdf' });
    const res = await uploadArquivoRealOneDrive({
      caminhoPasta: 'Depósito para pagamento/09 - Setembro',
      nomeArquivo: '09.15 - ENERGIA - PATOS - R$ 450,00.pdf',
      arquivo: arquivoFake,
    });

    expect(res.id).toBe('item-onedrive-9988');
    expect(res.webUrl).toBe('https://onedrive.live.com/view?id=9988');
    expect(res.name).toBe('09.15 - ENERGIA - PATOS - R$ 450,00.pdf');
  });

  it('desconecta a conta e limpa tokens de acesso', () => {
    salvarOneDriveConfigMatriz({
      conectado: true,
      accessToken: 'token-ativo',
      contaEmail: 'financeiro@empresa.com.br',
      pastaRaizDeposito: 'Depósito para pagamento',
      pastaRaizArquivosDigitais: 'Arquivos Digitais',
    });

    desconectarContaOneDrive();

    const config = obterOneDriveConfigMatriz();
    expect(config.conectado).toBe(false);
    expect(config.accessToken).toBeUndefined();
    expect(config.contaEmail).toBeUndefined();
  });

  it('testa a conexão e atualiza dados de quota e e-mail do titular', async () => {
    salvarOneDriveConfigMatriz({
      conectado: true,
      accessToken: 'token-valido-teste',
      tokenExpiraEm: Date.now() + 3600000,
      pastaRaizDeposito: 'Depósito para pagamento',
      pastaRaizArquivosDigitais: 'Arquivos Digitais',
    });

    // Mock das chamadas /me e /me/drive
    vi.spyOn(global, 'fetch')
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          displayName: 'Dra. Ana Financeiro',
          mail: 'ana.financeiro@laboratorio.com.br',
        }),
      } as any)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          id: 'drive-corporativo-1',
          quota: {
            total: 1073741824000, // 1 TB
            used: 53687091200, // 50 GB
          },
        }),
      } as any);

    const resultado = await testarConexaoOneDriveReal();

    expect(resultado.ok).toBe(true);
    expect(resultado.email).toBe('ana.financeiro@laboratorio.com.br');
    expect(resultado.nome).toBe('Dra. Ana Financeiro');
    expect(resultado.espacoTotal).toBe(1073741824000);
    expect(resultado.espacoUsado).toBe(53687091200);

    const configSalva = obterOneDriveConfigMatriz();
    expect(configSalva.contaEmail).toBe('ana.financeiro@laboratorio.com.br');
    expect(configSalva.nomeUsuario).toBe('Dra. Ana Financeiro');
  });
});
