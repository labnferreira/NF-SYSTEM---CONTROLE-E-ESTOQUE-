import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Login from './Login';

const navigateMock = vi.fn();
const setSessionMock = vi.fn();
const loginUsuarioRegistradoMock = vi.fn();

vi.mock('react-router', async () => {
  const actual = await vi.importActual<typeof import('react-router')>('react-router');
  return {
    ...actual,
    useNavigate: () => navigateMock,
  };
});

vi.mock('../utils/session', () => ({
  setSession: (...args: unknown[]) => setSessionMock(...args),
}));

vi.mock('../utils/usuarioCadastro', () => ({
  loginUsuarioRegistrado: (...args: unknown[]) => loginUsuarioRegistradoMock(...args),
}));

const renderLogin = () =>
  render(
    <MemoryRouter>
      <Login />
    </MemoryRouter>,
  );

const getIdInput = () => screen.getByPlaceholderText('0000');
const getUsuarioInput = () => screen.getByPlaceholderText('Primeiro nome ou usuário');
const getSenhaInput = () => screen.getByPlaceholderText('••••••••');

describe('Login', () => {
  beforeEach(() => {
    navigateMock.mockReset();
    setSessionMock.mockReset();
    loginUsuarioRegistradoMock.mockReset();
  });

  it('sanitiza o ID para manter apenas 4 dígitos', () => {
    renderLogin();

    const idInput = getIdInput();
    fireEvent.change(idInput, { target: { value: '12a34b56' } });

    expect(idInput).toHaveValue('1234');
  });

  it('abre e fecha o modal de esqueci minha senha', () => {
    renderLogin();

    fireEvent.click(screen.getByText('Esqueci minha senha'));
    expect(screen.getByText('Redefinir senha')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Fechar'));
    expect(screen.queryByText('Redefinir senha')).not.toBeInTheDocument();
  });

  it('realiza login administrativo local e navega para o dashboard admin', async () => {
    renderLogin();

    fireEvent.change(getIdInput(), { target: { value: '0000' } });
    fireEvent.change(getUsuarioInput(), { target: { value: 'Admin' } });
    fireEvent.change(getSenhaInput(), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    await waitFor(() => {
      expect(setSessionMock).toHaveBeenCalledWith({
        role: 'admin',
        nome: 'Administrador',
        email: 'admin@lab.com',
        permissions: { manageStock: false },
      });
      expect(navigateMock).toHaveBeenCalledWith('/dashboard-admin');
    });
  });

  it('bloqueia login local quando o primeiro nome não corresponde ao perfil informado', async () => {
    renderLogin();

    fireEvent.change(getIdInput(), { target: { value: '0001' } });
    fireEvent.change(getUsuarioInput(), { target: { value: 'Carlos' } });
    fireEvent.change(getSenhaInput(), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    await waitFor(() => {
      expect(screen.getByText('ID, nome ou senha incorretos.')).toBeInTheDocument();
    });
    expect(setSessionMock).not.toHaveBeenCalled();
    expect(navigateMock).not.toHaveBeenCalled();
  });

  it('realiza login remoto de unidade e navega para o dashboard da unidade', async () => {
    loginUsuarioRegistradoMock.mockResolvedValueOnce({
      nome: 'Paloma',
      email: 'paloma@lab.com',
      role: 'unidade',
      unidadeSlug: 'vista-serrana',
      matrizId: 'm1',
      matrizSlug: 'matriz-central',
      matrizNome: 'Laboratório NF',
      matrizGestorNome: 'Rafael',
      matrizCodigo: '0001',
      permissions: { rights: { amostras: { read: true } } },
    });

    renderLogin();

    fireEvent.change(getIdInput(), { target: { value: '1234' } });
    fireEvent.change(getUsuarioInput(), { target: { value: 'Paloma Souza' } });
    fireEvent.change(getSenhaInput(), { target: { value: 'Senha@123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    await waitFor(() => {
      expect(loginUsuarioRegistradoMock).toHaveBeenCalledWith({
        login: '1234',
        nome: 'Paloma',
        senha: 'Senha@123',
      });
      expect(setSessionMock).toHaveBeenCalledWith({
        role: 'unidade',
        nome: 'Paloma',
        email: 'paloma@lab.com',
        unidadeSlug: 'vista-serrana',
        matrizId: 'm1',
        matrizSlug: 'matriz-central',
        matrizNome: 'Laboratório NF',
        matrizGestorNome: 'Rafael',
        matrizCodigo: '0001',
        permissions: { rights: { amostras: { read: true } } },
      });
      expect(navigateMock).toHaveBeenCalledWith('/dashboard-unidade/vista-serrana');
    });
  });

  it('realiza login de técnico de unidade vinculado a brejinho e navega para /dashboard-unidade/brejinho', async () => {
    loginUsuarioRegistradoMock.mockResolvedValueOnce({
      nome: 'Carlos',
      email: 'carlos@lab.com',
      role: 'unidade',
      unidadeSlug: 'brejinho',
      matrizId: 'm1',
      matrizSlug: 'matriz-central',
      matrizNome: 'Laboratório NF',
      matrizGestorNome: 'Rafael',
      matrizCodigo: '0001',
      organizationalLevel: 'Técnico de Unidade/Aux. Laboratório',
      permissions: { rights: { exames: { read: true, write: true, delete: false } } },
    });

    renderLogin();

    fireEvent.change(getIdInput(), { target: { value: '0001' } });
    fireEvent.change(getUsuarioInput(), { target: { value: 'Carlos' } });
    fireEvent.change(getSenhaInput(), { target: { value: 'Senha@123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    await waitFor(() => {
      expect(navigateMock).toHaveBeenCalledWith('/dashboard-unidade/brejinho');
    });
  });

  it('mostra erro amigável quando a autenticação remota falha por exceção', async () => {
    loginUsuarioRegistradoMock.mockRejectedValueOnce(new Error('offline'));

    renderLogin();

    fireEvent.change(getIdInput(), { target: { value: '1234' } });
    fireEvent.change(getUsuarioInput(), { target: { value: 'Paloma' } });
    fireEvent.change(getSenhaInput(), { target: { value: 'Senha@123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    await waitFor(() => {
      expect(screen.getByText('Não foi possível acessar o servidor de autenticação. Tente novamente.')).toBeInTheDocument();
    });
  });
});
