import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ConfiguracoesMatriz from './ConfiguracoesMatriz';

const buscarMinhaMatrizConfiguracaoMock = vi.fn();
const salvarMinhaMatrizConfiguracaoMock = vi.fn();
const atualizarMinhaSenhaMock = vi.fn();
const getSessionMock = vi.fn();
const setSessionMock = vi.fn();
const hasModuleAccessMock = vi.fn();

vi.mock('../../components/ConfiguracoesTabsNav', () => ({
  default: () => <div>Tabs Nav Mock</div>,
}));

vi.mock('../../components/ConfiguracoesAcessoRestrito', () => ({
  default: ({ descricao }: { descricao: string }) => <div>{descricao}</div>,
}));

vi.mock('../../components/ui/dialog', () => ({
  Dialog: ({ open, children }: { open: boolean; children: React.ReactNode }) => (open ? <div>{children}</div> : null),
  DialogContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogDescription: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogFooter: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogHeader: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogTitle: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock('../../components/ui/tabs', () => ({
  Tabs: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  TabsList: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  TabsTrigger: ({ children, value, className }: { children: React.ReactNode; value: string; className?: string }) => (
    <button type="button" data-value={value} className={className}>
      {children}
    </button>
  ),
  TabsContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock('../../utils/matrizConfiguracoesApi', () => ({
  buscarMinhaMatrizConfiguracao: (...args: unknown[]) => buscarMinhaMatrizConfiguracaoMock(...args),
  salvarMinhaMatrizConfiguracao: (...args: unknown[]) => salvarMinhaMatrizConfiguracaoMock(...args),
  atualizarMinhaSenha: (...args: unknown[]) => atualizarMinhaSenhaMock(...args),
  obterLogoMatrizSalvaLocal: () => '',
  salvarLogoMatrizSalvaLocal: () => {},
}));

vi.mock('../../utils/session', () => ({
  getSession: () => getSessionMock(),
  setSession: (...args: unknown[]) => setSessionMock(...args),
}));

vi.mock('../../utils/accessControl', () => ({
  hasModuleAccess: (...args: unknown[]) => hasModuleAccessMock(...args),
}));

describe('ConfiguracoesMatriz', () => {
  beforeEach(() => {
    localStorage.clear();
    buscarMinhaMatrizConfiguracaoMock.mockReset();
    salvarMinhaMatrizConfiguracaoMock.mockReset();
    atualizarMinhaSenhaMock.mockReset();
    getSessionMock.mockReset();
    setSessionMock.mockReset();
    hasModuleAccessMock.mockReset();
    hasModuleAccessMock.mockImplementation((session, moduleKey, action) => {
      if (!session || moduleKey !== 'configuracoes') return false;
      if (session.role === 'gestor') return true;
      const permission = session.permissions?.rights?.configuracoes || {};
      if (action === 'write') return Boolean(permission.write);
      if (action === 'delete') return Boolean(permission.delete);
      return Boolean(permission.read || permission.write || permission.delete);
    });
  });

  it('carrega os dados da matriz e salva atualizando a sessão atual', async () => {
    getSessionMock.mockReturnValue({
      role: 'gestor',
      nome: 'Angelica',
      email: 'angelica@lab.com',
      matrizNome: 'NF Antigo',
      matrizGestorNome: 'Angelica',
    });
    buscarMinhaMatrizConfiguracaoMock.mockResolvedValue({
      nome: 'Laboratório NF',
      cidade: 'Patos',
      cnpj: '00.000.000/0001-00',
      gestorNome: 'Rafael',
      slug: 'laboratorio-nf',
      codigo: '0001',
      gestorEmail: 'rafael@lab.com',
      createdAt: '2026-07-28T10:00:00Z',
      organizationalLevels: ['Diretoria', 'Coordenação'],
    });
    salvarMinhaMatrizConfiguracaoMock.mockResolvedValue({
      nome: 'Laboratório NF Atualizado',
      cidade: 'Patos',
      cnpj: '00.000.000/0001-00',
      gestorNome: 'Rafael Souza',
      slug: 'laboratorio-nf',
      codigo: '0001',
      gestorEmail: 'rafael@lab.com',
      createdAt: '2026-07-28T10:00:00Z',
      organizationalLevels: ['Diretoria', 'Coordenação'],
    });

    render(<ConfiguracoesMatriz />);

    expect(await screen.findByDisplayValue('Laboratório NF')).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('Nome principal do laboratório'), {
      target: { value: 'Laboratório NF Atualizado' },
    });
    fireEvent.change(screen.getByPlaceholderText('Nome do gestor responsável'), {
      target: { value: 'Rafael Souza' },
    });
    fireEvent.click(screen.getByText('Salvar alterações'));

    await waitFor(() => {
      expect(salvarMinhaMatrizConfiguracaoMock).toHaveBeenCalledWith({
        nome: 'Laboratório NF Atualizado',
        cidade: 'Patos',
        cnpj: '00.000.000/0001-00',
        gestorNome: 'Rafael Souza',
        logoUrl: '',
        organizationalLevels: ['Diretoria', 'Coordenação'],
      });
      expect(setSessionMock).toHaveBeenCalledWith(
        expect.objectContaining({
          nome: 'Rafael Souza',
          matrizNome: 'Laboratório NF Atualizado',
          matrizGestorNome: 'Rafael Souza',
        }),
      );
    });

    expect(screen.getByText('Configurações da matriz atualizadas com sucesso.')).toBeInTheDocument();
  });

  it('permite adicionar e excluir um nível organizacional com confirmação e salvamento automático', async () => {
    getSessionMock.mockReturnValue({ role: 'gestor', nome: 'Angelica' });
    buscarMinhaMatrizConfiguracaoMock.mockResolvedValue({
      nome: 'Laboratório NF',
      cidade: 'Patos',
      cnpj: '00.000.000/0001-00',
      gestorNome: 'Rafael',
      organizationalLevels: ['Diretoria'],
    });
    salvarMinhaMatrizConfiguracaoMock.mockImplementation(async (payload) => ({
      ...payload,
      id: '1',
      slug: 'lab-nf',
      codigo: '8188',
      gestorEmail: 'gestor@lab.com',
    }));

    render(<ConfiguracoesMatriz />);

    await screen.findByDisplayValue('Laboratório NF');

    fireEvent.change(screen.getByPlaceholderText('Adicionar novo nível...'), {
      target: { value: 'Operacional' },
    });
    fireEvent.click(screen.getByText('Adicionar'));
    fireEvent.click(screen.getByText('Salvar Classificação e Permissões'));
    await screen.findByText('Operacional');

    fireEvent.click(screen.getAllByText('Excluir').find((node) => node.closest('button')) as HTMLElement);
    expect(screen.getByText('Excluir nível organizacional')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Excluir Nível'));

    await waitFor(() => {
      expect(screen.queryByText('Diretoria')).not.toBeInTheDocument();
    });
  });

  it('valida a troca de senha e envia a alteração quando os requisitos são atendidos', async () => {
    getSessionMock.mockReturnValue({ role: 'gestor', nome: 'Angelica', email: 'angelica@lab.com' });
    buscarMinhaMatrizConfiguracaoMock.mockResolvedValue({
      nome: 'Laboratório NF',
      cidade: 'Patos',
      cnpj: '00.000.000/0001-00',
      gestorNome: 'Rafael',
      organizationalLevels: ['Diretoria'],
    });
    atualizarMinhaSenhaMock.mockResolvedValue({ ok: true });

    render(<ConfiguracoesMatriz />);

    await screen.findByDisplayValue('Laboratório NF');

    fireEvent.click(screen.getByText('Salvar nova senha'));
    expect(screen.getByText('Informe a senha atual.')).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('Digite sua senha atual'), { target: { value: 'Atual@123' } });
    fireEvent.change(screen.getByPlaceholderText('Digite a nova senha'), { target: { value: 'NovaSenha@123' } });
    fireEvent.change(screen.getByPlaceholderText('Repita a nova senha'), { target: { value: 'NovaSenha@123' } });
    fireEvent.click(screen.getByText('Salvar nova senha'));

    await waitFor(() => {
      expect(atualizarMinhaSenhaMock).toHaveBeenCalledWith({
        senhaAtual: 'Atual@123',
        novaSenha: 'NovaSenha@123',
      });
    });

    expect(screen.getByText('Sua senha foi atualizada com sucesso.')).toBeInTheDocument();
  });

  it('permite que usuário não-gestor com permissão de configurações carregue os dados da matriz', async () => {
    getSessionMock.mockReturnValue({
      role: 'tecnico',
      nome: 'Paulo',
      email: 'paulo@lab.com',
      permissions: {
        rights: {
          configuracoes: { read: true, write: true },
        },
      },
    });
    buscarMinhaMatrizConfiguracaoMock.mockResolvedValue({
      nome: 'Laboratório NF',
      cidade: 'Patos',
      cnpj: '00.000.000/0001-00',
      gestorNome: 'Rafael',
      organizationalLevels: ['Diretoria'],
    });

    render(<ConfiguracoesMatriz />);

    expect(await screen.findByDisplayValue('Laboratório NF')).toBeInTheDocument();
    expect(
      screen.queryByText(
        'O seu perfil atual não possui permissão para consultar os dados principais do laboratório, como nome da matriz, cidade, CNPJ e responsável principal.',
      ),
    ).not.toBeInTheDocument();
  });

  it('mostra modo somente leitura quando o usuário não tem permissão de edição', async () => {
    getSessionMock.mockReturnValue({
      role: 'auditoria',
      nome: 'Carla',
      email: 'carla@lab.com',
      permissions: {
        rights: {
          configuracoes: { read: true },
        },
      },
    });
    buscarMinhaMatrizConfiguracaoMock.mockResolvedValue({
      nome: 'Laboratório NF',
      cidade: 'Patos',
      cnpj: '00.000.000/0001-00',
      gestorNome: 'Rafael',
      organizationalLevels: ['Diretoria'],
    });

    render(<ConfiguracoesMatriz />);

    expect(await screen.findByDisplayValue('Laboratório NF')).toBeInTheDocument();
    expect(screen.getByText('Seu perfil pode consultar os dados da matriz, mas está em modo somente leitura para esta área.')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Nome principal do laboratório')).toBeDisabled();
    expect(screen.getByText('Salvar alterações')).toBeDisabled();
  });

  it('mostra acesso restrito para perfis sem permissão de gestor', () => {
    getSessionMock.mockReturnValue({ role: 'unidade', nome: 'Paloma' });

    render(<ConfiguracoesMatriz />);

    expect(
      screen.getByText(
        'O seu perfil atual não possui permissão para consultar os dados principais do laboratório, como nome da matriz, cidade, CNPJ e responsável principal.',
      ),
    ).toBeInTheDocument();
  });

  it('exibe o módulo de Coleta no modal de Permissões da Classificação Organizacional', async () => {
    getSessionMock.mockReturnValue({ role: 'gestor', nome: 'Angelica' });
    buscarMinhaMatrizConfiguracaoMock.mockResolvedValue({
      nome: 'Laboratório NF',
      cidade: 'Patos',
      cnpj: '00.000.000/0001-00',
      gestorNome: 'Rafael',
      organizationalLevels: ['Coordenador do Setor Técnico'],
    });

    render(<ConfiguracoesMatriz />);

    await screen.findByDisplayValue('Laboratório NF');

    const btnPermissoes = screen.getByRole('button', { name: 'Permissões' });
    fireEvent.click(btnPermissoes);

    expect(screen.getByText('Permissões da Classificação Organizacional')).toBeInTheDocument();
    expect(screen.getByText('Coleta')).toBeInTheDocument();
  });

  it('permite marcar e salvar a opção Unicamente de uma unidade no modal de Permissões da Classificação Organizacional', async () => {
    getSessionMock.mockReturnValue({ role: 'gestor', nome: 'Angelica' });
    buscarMinhaMatrizConfiguracaoMock.mockResolvedValue({
      nome: 'Laboratório NF',
      cidade: 'Patos',
      cnpj: '00.000.000/0001-00',
      gestorNome: 'Rafael',
      organizationalLevels: ['Técnico de Lab / Aux. Laboratório'],
    });
    salvarMinhaMatrizConfiguracaoMock.mockImplementation(async (payload) => ({
      ...payload,
      id: '1',
      slug: 'lab-nf',
      codigo: '8188',
      gestorEmail: 'gestor@lab.com',
    }));

    render(<ConfiguracoesMatriz />);

    await screen.findByDisplayValue('Laboratório NF');

    fireEvent.click(screen.getByRole('button', { name: 'Permissões' }));

    expect(screen.getByText('Permissões da Classificação Organizacional')).toBeInTheDocument();
    const toggleUnitOnly = screen.getByLabelText('Unicamente de uma unidade') as HTMLInputElement;
    expect(toggleUnitOnly.checked).toBe(false);
    expect(screen.getByText('Matriz ou unidade')).toBeInTheDocument();

    fireEvent.click(toggleUnitOnly);
    expect(toggleUnitOnly.checked).toBe(true);
    expect(screen.getByText('Unidade obrigatória')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Salvar Classificação e Permissões' }));

    await waitFor(() => {
      expect(salvarMinhaMatrizConfiguracaoMock).toHaveBeenCalledWith(
        expect.objectContaining({
          organizationalLevels: ['Técnico de Lab / Aux. Laboratório'],
          organizationalLevelRules: {
            'técnico de lab / aux. laboratório': { unitOnly: true },
          },
        }),
      );
    });

    expect(await screen.findByText('Unicamente de uma unidade')).toBeInTheDocument();
  });
});
