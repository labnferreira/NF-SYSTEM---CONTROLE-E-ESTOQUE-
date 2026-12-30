import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import Equipe from './Equipe';
import * as equipeApi from '../../utils/equipeApi';
import * as unidadesApi from '../../utils/unidadesApi';
import * as matrizConfigApi from '../../utils/matrizConfiguracoesApi';
import * as sessionUtil from '../../utils/session';

vi.mock('../../utils/equipeApi', async () => {
  const actual = await vi.importActual<typeof equipeApi>('../../utils/equipeApi');
  return {
    ...actual,
    listarUsuariosEquipe: vi.fn(),
    criarUsuarioUnidade: vi.fn(),
    excluirUsuarioEquipe: vi.fn(),
  };
});

vi.mock('../../utils/unidadesApi', () => ({
  listarUnidades: vi.fn(),
}));

vi.mock('../../utils/matrizConfiguracoesApi', () => ({
  buscarMinhaMatrizConfiguracao: vi.fn(),
}));

vi.mock('../../utils/session', () => ({
  getSession: vi.fn(),
}));

describe('Equipe', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    vi.mocked(sessionUtil.getSession).mockReturnValue({
      role: 'gestor',
      nome: 'Gestor Teste',
      email: 'gestor@lab.com',
      permissions: {
        rights: {
          configuracoes: { read: true, write: true, delete: true },
        },
      },
    } as any);

    vi.mocked(unidadesApi.listarUnidades).mockResolvedValue([
      { id: '1', slug: 'brejinho', nome: 'Brejinho', cidade: 'Brejinho', estado: 'RN' },
      { id: '2', slug: 'vista-serrana', nome: 'Vista Serrana', cidade: 'Vista Serrana', estado: 'PB' },
    ]);

    vi.mocked(equipeApi.listarUsuariosEquipe).mockResolvedValue([]);
    vi.mocked(matrizConfigApi.buscarMinhaMatrizConfiguracao).mockResolvedValue({
      organizationalLevels: [
        'Direção / Sócios-Diretores',
        'Técnico de Unidade/Aux. Laboratório',
        'Recepcionista',
      ],
    } as any);
  });

  afterEach(() => {
    cleanup();
  });

  it('ao selecionar Técnico de Unidade, remove a opção Matriz e vincula o usuário à unidade selecionada', async () => {
    vi.mocked(equipeApi.criarUsuarioUnidade).mockResolvedValue({
      login: '0001',
      usuario: 'Carlos',
      nome: 'Carlos Lima',
      unidadeSlug: 'brejinho',
    });

    render(
      <MemoryRouter>
        <Equipe />
      </MemoryRouter>
    );

    expect(await screen.findByText('Equipe')).toBeInTheDocument();

    // Clica na aba "Criar usuário"
    const tabCriar = screen.getByRole('tab', { name: /Criar usuário/i });
    fireEvent.pointerDown(tabCriar);
    fireEvent.click(tabCriar);

    // Localiza os campos do formulário manual
    const inputNome = await screen.findByLabelText(/^Usuário$/i);
    const inputEmail = screen.getByLabelText(/E-mail válido/i);
    const selectNivel = screen.getByLabelText(/^Nível$/i);
    const selectUnidade = screen.getByLabelText(/^Unidade$/i);
    const inputSenha = screen.getByLabelText(/^Senha$/i);
    const inputConfirmar = screen.getByLabelText(/^Confirmar senha$/i);

    // Preenche nome e e-mail
    fireEvent.change(inputNome, { target: { value: 'Carlos Lima' } });
    fireEvent.change(inputEmail, { target: { value: 'carlos@lab.com' } });

    // Seleciona "Técnico de Unidade/Aux. Laboratório"
    fireEvent.change(selectNivel, { target: { value: 'Técnico de Unidade/Aux. Laboratório' } });

    // Verifica que o alerta de exigência de unidade e o aviso de vínculo com dashboard aparecem
    expect(
      screen.getByText(/Este nível exige vínculo com uma unidade \(não a Matriz\)/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/O usuário estará vinculado ao dashboard da unidade selecionada/i)
    ).toBeInTheDocument();

    // Verifica que a Matriz não está presente nas opções do select de unidade para esse nível
    const options = Array.from(selectUnidade.querySelectorAll('option')).map((o) => o.value);
    expect(options).not.toContain(equipeApi.MATRIZ_UNIDADE_VALUE);
    expect(options).toContain('brejinho');
    expect(options).toContain('vista-serrana');

    // Seleciona a unidade Brejinho
    fireEvent.change(selectUnidade, { target: { value: 'brejinho' } });

    // Preenche a senha válida
    fireEvent.change(inputSenha, { target: { value: 'SenhaForte@123' } });
    fireEvent.change(inputConfirmar, { target: { value: 'SenhaForte@123' } });

    // Submete o formulário
    fireEvent.click(screen.getByRole('button', { name: /Criar usuário/i }));

    await waitFor(() => {
      expect(equipeApi.criarUsuarioUnidade).toHaveBeenCalledWith({
        unidadeSlug: 'brejinho',
        nome: 'Carlos Lima',
        email: 'carlos@lab.com',
        senha: 'SenhaForte@123',
        role: 'unidade',
        organizationalLevel: 'Técnico de Unidade/Aux. Laboratório',
      });
    });
  });

  it('permite configurar e salvar a permissão de envio de caixa no mesmo dia para um colaborador', async () => {
    const atualizarPermissoesSpy = vi.spyOn(equipeApi, 'atualizarPermissoesUsuario').mockResolvedValue({
      nome: 'Ana Souza',
      email: 'ana@lab.com',
      role: 'unidade',
      unidadeSlug: 'brejinho',
      permissions: {
        canSendSameDayBox: true,
        rights: {},
      },
    });

    vi.mocked(equipeApi.listarUsuariosEquipe).mockResolvedValue([
      {
        nome: 'Ana Souza',
        email: 'ana@lab.com',
        role: 'unidade',
        unidadeSlug: 'brejinho',
        permissions: {
          canSendSameDayBox: false,
          rights: {},
        },
      },
    ]);

    render(
      <MemoryRouter>
        <Equipe />
      </MemoryRouter>
    );

    expect(await screen.findByText('Ana Souza')).toBeInTheDocument();

    // Clica no botão Configurar do usuário para carregar suas configurações
    const btnConfigurar = screen.getByRole('button', { name: /Configurar/i });
    fireEvent.click(btnConfigurar);

    // Clica em "Abrir permissões"
    const btnAbrirPermissoes = await screen.findByRole('button', { name: /Abrir permissões/i });
    fireEvent.click(btnAbrirPermissoes);

    // Modal de permissões deve abrir
    expect(await screen.findByText('Permissões do Colaborador')).toBeInTheDocument();
    expect(screen.getByText('Triagem de Coletas')).toBeInTheDocument();
    expect(screen.getByText('Permitir envio de caixa do mesmo dia')).toBeInTheDocument();
    expect(screen.getByText('Restrito a dias anteriores')).toBeInTheDocument();

    // Ativa a permissão de envio no mesmo dia
    const toggleMesmoDia = screen.getByLabelText(/Permitir envio de caixa do mesmo dia/i);
    fireEvent.click(toggleMesmoDia);

    expect(screen.getByText('Liberado')).toBeInTheDocument();

    // Salva as permissões
    fireEvent.click(screen.getByRole('button', { name: /Salvar Permissões/i }));

    await waitFor(() => {
      expect(atualizarPermissoesSpy).toHaveBeenCalledWith(
        'ana@lab.com',
        expect.objectContaining({
          canSendSameDayBox: true,
        })
      );
    });
  });

  it('permite cadastrar e salvar o celular/WhatsApp de um colaborador na tela de configuração', async () => {
    const atualizarPermissoesSpy = vi.spyOn(equipeApi, 'atualizarPermissoesUsuario').mockResolvedValue({
      nome: 'Angelica',
      email: 'angelica@lab.com',
      celular: '(83) 99988-7766',
      role: 'tecnico',
      organizationalLevel: 'Técnico de Lab / Aux. Laboratório',
      permissions: { rights: {} },
    });

    vi.mocked(equipeApi.listarUsuariosEquipe).mockResolvedValue([
      {
        nome: 'Angelica',
        email: 'angelica@lab.com',
        role: 'tecnico',
        organizationalLevel: 'Técnico de Lab / Aux. Laboratório',
        permissions: { rights: {} },
      },
    ]);

    render(
      <MemoryRouter>
        <Equipe />
      </MemoryRouter>
    );

    expect(await screen.findByText('Angelica')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Configurar/i }));

    const inputCelular = await screen.findByLabelText(/Celular \/ WhatsApp do colaborador/i);
    fireEvent.change(inputCelular, { target: { value: '(83) 99988-7766' } });

    fireEvent.click(screen.getByRole('button', { name: /Salvar celular e dados/i }));

    await waitFor(() => {
      expect(atualizarPermissoesSpy).toHaveBeenCalledWith(
        'angelica@lab.com',
        expect.objectContaining({
          celular: '(83) 99988-7766',
        })
      );
      expect(
        screen.getByText('Dados e permissões do colaborador salvos com sucesso.')
      ).toBeInTheDocument();
    });
  });

  it('exibe e permite marcar Triagem de Coletas dentro de Permissões do Colaborador', async () => {
    const atualizarPermissoesSpy = vi.spyOn(equipeApi, 'atualizarPermissoesUsuario').mockResolvedValue({
      nome: 'Bruno',
      email: 'bruno@lab.com',
      role: 'recepcao',
      organizationalLevel: 'Recepcionista',
      permissions: { rights: {} },
    });

    vi.mocked(equipeApi.listarUsuariosEquipe).mockResolvedValue([
      {
        nome: 'Bruno',
        email: 'bruno@lab.com',
        role: 'recepcao',
        organizationalLevel: 'Recepcionista',
        permissions: { rights: {} },
      },
    ]);

    render(
      <MemoryRouter>
        <Equipe />
      </MemoryRouter>
    );

    expect(await screen.findByText('Bruno')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Configurar/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Abrir permissões/i }));

    expect(await screen.findByText('Permissões do Colaborador')).toBeInTheDocument();
    const rowTriagem = screen.getByText('Triagem de Coletas').closest('tr');
    expect(rowTriagem).not.toBeNull();

    const checkboxes = rowTriagem!.querySelectorAll('input[type="checkbox"]');
    expect(checkboxes).toHaveLength(3);
    fireEvent.click(checkboxes[0]);

    fireEvent.click(screen.getByRole('button', { name: /Salvar Permissões/i }));

    await waitFor(() => {
      expect(atualizarPermissoesSpy).toHaveBeenCalledWith(
        'bruno@lab.com',
        expect.objectContaining({
          rights: expect.objectContaining({
            'triagem-coletas': expect.objectContaining({ read: true }),
          }),
        })
      );
    });
  });

  it('permite cadastrar Técnico de Lab / Aux. Laboratório vinculado à Matriz por padrão', async () => {
    vi.mocked(matrizConfigApi.buscarMinhaMatrizConfiguracao).mockResolvedValue({
      organizationalLevels: [
        'Direção / Sócios-Diretores',
        'Técnico de Lab / Aux. Laboratório',
        'Recepcionista',
      ],
    } as any);

    vi.mocked(equipeApi.criarUsuarioUnidade).mockResolvedValue({
      login: '0001',
      usuario: 'juliana',
      nome: 'Juliana Silva',
      unidadeSlug: undefined,
    });

    render(
      <MemoryRouter>
        <Equipe />
      </MemoryRouter>
    );

    expect(await screen.findByText('Equipe')).toBeInTheDocument();

    const tabCriar = screen.getByRole('tab', { name: /Criar usuário/i });
    fireEvent.pointerDown(tabCriar);
    fireEvent.click(tabCriar);

    const inputNome = await screen.findByLabelText(/^Usuário$/i);
    const inputEmail = screen.getByLabelText(/E-mail válido/i);
    const selectNivel = screen.getByLabelText(/^Nível$/i);
    const selectUnidade = screen.getByLabelText(/^Unidade$/i);
    const inputSenha = screen.getByLabelText(/^Senha$/i);
    const inputConfirmar = screen.getByLabelText(/^Confirmar senha$/i);

    fireEvent.change(inputNome, { target: { value: 'Juliana Silva' } });
    fireEvent.change(inputEmail, { target: { value: 'juliana@lab.com' } });
    fireEvent.change(selectNivel, { target: { value: 'Técnico de Lab / Aux. Laboratório' } });

    expect(
      screen.queryByText(/Este nível exige vínculo com uma unidade \(não a Matriz\)/i)
    ).not.toBeInTheDocument();

    const options = Array.from(selectUnidade.querySelectorAll('option')).map((o) => o.value);
    expect(options).toContain(equipeApi.MATRIZ_UNIDADE_VALUE);

    fireEvent.change(selectUnidade, { target: { value: equipeApi.MATRIZ_UNIDADE_VALUE } });
    fireEvent.change(inputSenha, { target: { value: 'SenhaForte@123' } });
    fireEvent.change(inputConfirmar, { target: { value: 'SenhaForte@123' } });

    fireEvent.click(screen.getByRole('button', { name: /Criar usuário/i }));

    await waitFor(() => {
      expect(equipeApi.criarUsuarioUnidade).toHaveBeenCalledWith({
        unidadeSlug: equipeApi.MATRIZ_UNIDADE_VALUE,
        nome: 'Juliana Silva',
        email: 'juliana@lab.com',
        senha: 'SenhaForte@123',
        role: 'tecnico',
        organizationalLevel: 'Técnico de Lab / Aux. Laboratório',
      });
    });
  });

  it('exige unidade e remove Matriz quando Técnico de Lab / Aux. Laboratório está marcado como unicamente de uma unidade', async () => {
    vi.mocked(matrizConfigApi.buscarMinhaMatrizConfiguracao).mockResolvedValue({
      organizationalLevels: ['Técnico de Lab / Aux. Laboratório'],
      organizationalLevelRules: {
        'técnico de lab / aux. laboratório': { unitOnly: true },
      },
    } as any);

    render(
      <MemoryRouter>
        <Equipe />
      </MemoryRouter>
    );

    expect(await screen.findByText('Equipe')).toBeInTheDocument();

    const tabCriar = screen.getByRole('tab', { name: /Criar usuário/i });
    fireEvent.pointerDown(tabCriar);
    fireEvent.click(tabCriar);

    const selectNivel = await screen.findByLabelText(/^Nível$/i);
    const selectUnidade = screen.getByLabelText(/^Unidade$/i);

    fireEvent.change(selectNivel, { target: { value: 'Técnico de Lab / Aux. Laboratório' } });

    expect(
      screen.getByText(/Este nível exige vínculo com uma unidade \(não a Matriz\)/i)
    ).toBeInTheDocument();

    const options = Array.from(selectUnidade.querySelectorAll('option')).map((o) => o.value);
    expect(options).not.toContain(equipeApi.MATRIZ_UNIDADE_VALUE);
    expect(options).toContain('brejinho');
  });
});
