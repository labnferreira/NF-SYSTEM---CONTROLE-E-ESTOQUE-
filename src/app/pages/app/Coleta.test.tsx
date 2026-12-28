import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router';
import Coleta from './Coleta';
import ColetaPublica from '../ColetaPublica';
import {
  limparConfiguracaoColetaLocal,
  limparTodasColetas,
  salvarColetas,
  salvarNovoAtendimento,
} from '../../services/coletaService';

vi.mock('../../utils/session', () => ({
  getSession: () => ({
    role: 'gestor',
    nome: 'Coletadora Juliana',
    matrizSlug: 'laboratorio-teste',
    unidadeSlug: 'MTZ',
  }),
}));

vi.mock('../../utils/equipeApi', () => ({
  listarUsuariosEquipe: vi.fn(async () => [
    {
      nome: 'Coletadora Juliana',
      email: 'juliana@lab.com',
      role: 'unidade',
      organizationalLevel: 'Técnico de Lab / Aux. Laboratório',
    },
    {
      nome: 'Dr. Carlos Mendes',
      email: 'carlos@lab.com',
      role: 'tecnico',
      organizationalLevel: 'Coordenador do Setor Técnico',
    },
    {
      nome: 'Dra. Fernanda Rocha',
      email: 'fernanda@lab.com',
      role: 'tecnico',
      organizationalLevel: 'Analista de Nível Superior',
    },
    {
      nome: 'Marcos Unidade',
      email: 'marcos@lab.com',
      role: 'unidade',
      organizationalLevel: 'Técnico de Unidade/Aux. Laboratório',
    },
    {
      nome: 'Roberto Financeiro',
      email: 'roberto@lab.com',
      role: 'auditoria',
      organizationalLevel: 'Tesoureiro',
    },
    {
      nome: 'Paula Recepção',
      email: 'paula@lab.com',
      role: 'recepcao',
      organizationalLevel: 'Recepcionista',
    },
  ]),
}));

const dataHojeTeste = (() => {
  const hoje = new Date();
  const dia = String(hoje.getDate()).padStart(2, '0');
  const mes = String(hoje.getMonth() + 1).padStart(2, '0');
  const ano = hoje.getFullYear();
  return `${dia}/${mes}/${ano}`;
})();

describe('Módulo de Coleta e Rastreabilidade (Página Pública /coleta e Rastreabilidade /app/coleta)', () => {
  beforeEach(() => {
    localStorage.clear();
    limparTodasColetas();
    limparConfiguracaoColetaLocal();
  });

  afterEach(() => {
    cleanup();
  });

  it('em /app/coleta exibe apenas a Triagem de Coleta iniciando zerada com contadores em 0', () => {
    render(
      <MemoryRouter>
        <Coleta />
      </MemoryRouter>
    );

    // Título e KPIs da tela de Triagem de Coleta
    expect(screen.getByText('Triagem de Coleta')).toBeInTheDocument();
    expect(screen.getByText('Total Comandas')).toBeInTheDocument();

    // Não possui mais modal de Nova Coleta embutido, mas sim link para abrir a aba separada /coleta
    expect(screen.getByRole('link', { name: /cadastrar nova coleta/i })).toHaveAttribute('href', '/coleta');

    // Colunas e filtros da tabela (sem Nome / Nome Social)
    expect(screen.getByText('Código')).toBeInTheDocument();
    expect(screen.getByText('Data')).toBeInTheDocument();
    expect(screen.getByText('Etiquetas')).toBeInTheDocument();
    expect(screen.getByText('Unidade')).toBeInTheDocument();
    expect(screen.getByText('Status')).toBeInTheDocument();
    expect(screen.getByText('Coletadora')).toBeInTheDocument();
    expect(screen.queryByText('Nome / Nome Social')).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText('Etiquetas / Código de barras')).toBeInTheDocument();

    // Contadores em 0 (Total Comandas, Confirmadas, Pendentes — sem Faltantes)
    expect(screen.queryByText('Faltantes')).not.toBeInTheDocument();
    const zeros = screen.getAllByText('0');
    expect(zeros.length).toBeGreaterThanOrEqual(3);

    // Mensagem de tabela vazia
    expect(screen.getByText('Nenhum registro de coleta no momento.')).toBeInTheDocument();
  });

  it('na página separada sem login (/coleta), exibe Novo Atendimento / Coleta e filtra Responsável pela Coleta apenas com os cargos permitidos', async () => {
    render(
      <MemoryRouter>
        <ColetaPublica />
      </MemoryRouter>
    );

    expect(screen.getByText('Novo Atendimento / Coleta')).toBeInTheDocument();
    expect(screen.getByLabelText(/número da comanda/i)).toBeInTheDocument();

    const campoData = screen.getByLabelText('Data da Coleta') as HTMLInputElement;
    expect(campoData).toBeInTheDocument();
    expect(campoData).toBeDisabled();
    expect(campoData.value).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);

    const selectResponsavel = screen.getByLabelText(/responsável pela coleta/i) as HTMLSelectElement;
    expect(selectResponsavel.tagName).toBe('SELECT');

    await waitFor(() => {
      expect(
        screen.getByRole('option', {
          name: /Coletadora Juliana \(Técnico de Lab \/ Aux\. Laboratório\)/i,
        })
      ).toBeInTheDocument();
      expect(
        screen.getByRole('option', {
          name: /Dr\. Carlos Mendes \(Coordenador do Setor Técnico\)/i,
        })
      ).toBeInTheDocument();
      expect(
        screen.getByRole('option', {
          name: /Dra\. Fernanda Rocha \(Analista de Nível Superior\)/i,
        })
      ).toBeInTheDocument();
    });

    // Cargos fora da regra (Técnico de Unidade, Tesoureiro, Recepcionista) NÃO devem aparecer na seleção
    expect(screen.queryByRole('option', { name: /Marcos Unidade/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Roberto Financeiro/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Paula Recepção/i })).not.toBeInTheDocument();

    // NÃO deve ter nome do paciente nem observações
    expect(screen.queryByLabelText(/nome \/ nome social/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/observações/i)).not.toBeInTheDocument();
  });

  it('as informações coletadas na página separada de Novo Atendimento / Coleta (/coleta) aparecem automaticamente na tabela de Rastreabilidade (/app/coleta)', async () => {
    render(
      <MemoryRouter>
        <ColetaPublica />
        <Coleta />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(
        screen.getByRole('option', { name: /Dra\. Fernanda Rocha/i })
      ).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/responsável pela coleta/i), {
      target: { value: 'Dra. Fernanda Rocha' },
    });

    // Primeiro tenta bipar códigos fora do padrão -> deve bloquear e exigir padrão Local (8 dígitos) ou Terceirizado (12 dígitos)
    fireEvent.change(screen.getByLabelText(/bipar etiquetas dos tubos e frascos/i), {
      target: { value: '1\n0138940-1' },
    });
    fireEvent.click(screen.getByRole('button', { name: /confirmar coleta/i }));
    expect(
      screen.getByText(/Código fora do padrão \(local: 8 dígitos \| terceirizado: 12 dígitos\)\. Bipe novamente: 1, 0138940-1/i)
    ).toBeInTheDocument();

    // Bipar as etiquetas válidas no padrão local (8 dígitos)
    fireEvent.change(screen.getByLabelText(/bipar etiquetas dos tubos e frascos/i), {
      target: { value: '13894001\n13894002\n13894003' },
    });

    // 1º clique em Confirmar Coleta abre a tela de confirmação das etiquetas
    fireEvent.click(screen.getByRole('button', { name: /confirmar coleta/i }));
    expect(
      screen.getByRole('dialog', { name: /confirmação das etiquetas da coleta/i })
    ).toBeInTheDocument();

    // 2º clique em Salvar Coleta (na confirmação) salva de fato
    fireEvent.click(screen.getByRole('button', { name: /salvar coleta/i }));

    await waitFor(() => {
      expect(screen.getByText('138940')).toBeInTheDocument();
      expect(screen.getByText('Dra. Fernanda Rocha')).toBeInTheDocument();
      expect(screen.getAllByText('Pendente').length).toBeGreaterThan(0);
      expect(screen.getByText('(0/3 etiquetas)')).toBeInTheDocument();
    });
  });

  it('realiza a 2ª bipagem e confirma todas as etiquetas da comanda', async () => {
    // Cadastrar comanda prévia
    salvarNovoAtendimento({
      codigo: '0138941',
      data: dataHojeTeste,
      coletadora: 'Mariana Almeida',
      codigosBarras: ['0138941-1', '0138941-2'],
    });

    render(
      <MemoryRouter>
        <Coleta />
      </MemoryRouter>
    );

    expect(screen.getByText('0138941')).toBeInTheDocument();
    expect(screen.getAllByText('Pendente').length).toBeGreaterThan(0);

    // 2ª Bipagem via leitor rápido
    const barcodeInput = screen.getByPlaceholderText('Bipe a etiqueta física...');
    const btnBipar = screen.getByRole('button', { name: /^bipar$/i });

    // Bipa a 1ª etiqueta
    fireEvent.change(barcodeInput, { target: { value: '0138941-1' } });
    fireEvent.click(btnBipar);

    await waitFor(() => {
      expect(screen.getByText('(1/2 etiquetas)')).toBeInTheDocument();
    });

    // Bipa a 2ª etiqueta
    fireEvent.change(barcodeInput, { target: { value: '0138941-2' } });
    fireEvent.click(btnBipar);

    await waitFor(() => {
      expect(screen.getByText('(2/2 etiquetas)')).toBeInTheDocument();
      expect(screen.getByText('Confirmado')).toBeInTheDocument();
    });
  });

  it('não exibe card nem opções de etiquetas faltantes no painel ou no modal de conferência', async () => {
    salvarNovoAtendimento({
      codigo: '0138930',
      data: dataHojeTeste,
      coletadora: 'Não informado',
      codigosBarras: ['0138930-1', '0138930-2'],
    });

    render(
      <MemoryRouter>
        <Coleta />
      </MemoryRouter>
    );

    expect(screen.queryByText('Faltantes')).not.toBeInTheDocument();
    expect(screen.queryByText('Em Alerta Vermelho')).not.toBeInTheDocument();

    // Abrir conferência
    fireEvent.click(screen.getByTitle('2ª Bipagem / Conferir Amostras'));

    expect(screen.queryByRole('button', { name: /marcar falta/i })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /confirmar bip/i })).toHaveLength(2);
  });

  it('padrão 8 dígitos (Exame Local): extrai automaticamente os 6 primeiros dígitos como Número da Comanda e os 2 últimos como Tipo de Exame (ex: 13901201 -> comanda 139012, exame 01)', async () => {
    render(
      <MemoryRouter>
        <ColetaPublica />
        <Coleta />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('option', { name: /Dra\. Fernanda Rocha/i })).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/responsável pela coleta/i), {
      target: { value: 'Dra. Fernanda Rocha' },
    });

    // Bipa etiqueta local de 8 dígitos sem digitar a comanda manualmente
    fireEvent.change(screen.getByLabelText(/bipar etiquetas dos tubos e frascos/i), {
      target: { value: '13901201\n13901202' },
    });

    const inputComanda = screen.getByLabelText(/número da comanda/i) as HTMLInputElement;
    expect(inputComanda.value).toBe('139012');
    expect(inputComanda).toHaveAttribute('readonly');
    expect(screen.getByText(/Comanda 139012 • Exame 01/i)).toBeInTheDocument();
    expect(screen.getByText(/Comanda 139012 • Exame 02/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /confirmar coleta/i }));
    fireEvent.click(screen.getByRole('button', { name: /salvar coleta/i }));

    await waitFor(() => {
      expect(screen.getByText('139012')).toBeInTheDocument();
      expect(screen.getByText('(0/2 etiquetas)')).toBeInTheDocument();
      expect(screen.getByText('Local • Ex.01')).toBeInTheDocument();
      expect(screen.getByText('Local • Ex.02')).toBeInTheDocument();
    });
  });

  it('coleta mista (8 dígitos Local + 12 dígitos Terceirizado): usa automaticamente a comanda do exame local e vincula também os exames terceirizados', async () => {
    render(
      <MemoryRouter>
        <ColetaPublica />
        <Coleta />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('option', { name: /Coletadora Juliana/i })).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/responsável pela coleta/i), {
      target: { value: 'Coletadora Juliana' },
    });

    fireEvent.change(screen.getByLabelText(/bipar etiquetas dos tubos e frascos/i), {
      target: { value: '13901201\n789123456789' },
    });

    const inputComanda = screen.getByLabelText(/número da comanda/i) as HTMLInputElement;
    expect(inputComanda.value).toBe('139012');
    expect(screen.getByText(/Exame Terceirizado \(12 díg\.\)/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /confirmar coleta/i }));
    fireEvent.click(screen.getByRole('button', { name: /salvar coleta/i }));

    await waitFor(() => {
      expect(screen.getByText('139012')).toBeInTheDocument();
      expect(screen.getByText('(0/2 etiquetas)')).toBeInTheDocument();
      expect(screen.getByText('Local • Ex.01')).toBeInTheDocument();
      expect(screen.getByText('Terceirizado')).toBeInTheDocument();
    });
  });

  it('somente etiquetas de 12 dígitos (Exames Terceirizados): exige que o Número da Comanda seja colocado manualmente', async () => {
    render(
      <MemoryRouter>
        <ColetaPublica />
        <Coleta />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('option', { name: /Dr\. Carlos Mendes/i })).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/responsável pela coleta/i), {
      target: { value: 'Dr. Carlos Mendes' },
    });

    // Bipa apenas etiquetas de 12 dígitos (terceirizadas)
    fireEvent.change(screen.getByLabelText(/bipar etiquetas dos tubos e frascos/i), {
      target: { value: '789123456789\n789987654321' },
    });

    const inputComanda = screen.getByLabelText(/número da comanda/i) as HTMLInputElement;
    expect(inputComanda.value).toBe('');
    expect(inputComanda).not.toHaveAttribute('readonly');
    expect(screen.getByText(/Preenchimento manual obrigatório \(só 12 dígitos\)/i)).toBeInTheDocument();

    // Tenta confirmar sem digitar a comanda -> deve bloquear e pedir comanda manual
    fireEvent.click(screen.getByRole('button', { name: /confirmar coleta/i }));
    expect(
      screen.getByText(/somente etiquetas de 12 dígitos \(exames terceirizados\), informe o número da comanda manualmente/i)
    ).toBeInTheDocument();

    // Agora digita o Número da Comanda manualmente, abre confirmação e salva
    fireEvent.change(inputComanda, { target: { value: '139500' } });
    fireEvent.click(screen.getByRole('button', { name: /confirmar coleta/i }));
    fireEvent.click(screen.getByRole('button', { name: /salvar coleta/i }));

    await waitFor(() => {
      expect(screen.getByText('139500')).toBeInTheDocument();
      expect(screen.getByText('(0/2 etiquetas)')).toBeInTheDocument();
      expect(screen.getAllByText('Terceirizado').length).toBe(2);
    });
  });

  it('antes de salvar em /coleta exibe confirmação com botões Coletado (verde) e Não coletado (vermelho) em cada etiqueta, salvando tanto as coletadas quanto as não coletadas', async () => {
    render(
      <MemoryRouter>
        <ColetaPublica />
        <Coleta />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('option', { name: /Coletadora Juliana/i })).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/responsável pela coleta/i), {
      target: { value: 'Coletadora Juliana' },
    });

    fireEvent.change(screen.getByLabelText(/bipar etiquetas dos tubos e frascos/i), {
      target: { value: '13901201\n13901202\n789123456789' },
    });

    // Clica em Confirmar Coleta -> ainda NÃO salvou, abriu modal de confirmação
    fireEvent.click(screen.getByRole('button', { name: /confirmar coleta/i }));

    expect(screen.getByText('Nenhum registro de coleta no momento.')).toBeInTheDocument();
    expect(
      screen.getByRole('dialog', { name: /confirmação das etiquetas da coleta/i })
    ).toBeInTheDocument();

    // Verifica que cada uma das 3 etiquetas possui os botões Coletado (verde) e Não coletado (vermelho)
    const botoesColetado = screen.getAllByRole('button', { name: /^coletado$/i });
    const botoesNaoColetado = screen.getAllByRole('button', { name: /^não coletado$/i });
    expect(botoesColetado).toHaveLength(3);
    expect(botoesNaoColetado).toHaveLength(3);

    expect(botoesColetado[0].className).toContain('emerald');
    expect(botoesNaoColetado[0].className).toContain('red');

    // Marca a 2ª etiqueta (13901202) como Não coletado e mantém a 1ª e a 3ª como Coletado
    fireEvent.click(botoesNaoColetado[1]);

    expect(screen.getByText('2 Coletado(s)')).toBeInTheDocument();
    expect(screen.getByText('1 Não coletado(s)')).toBeInTheDocument();

    // Agora clica em Salvar Coleta dentro da confirmação
    fireEvent.click(screen.getByRole('button', { name: /salvar coleta/i }));

    await waitFor(() => {
      // Todas as 3 etiquetas (2 coletadas + 1 não coletada) foram salvas na rastreabilidade
      expect(screen.getByText('139012')).toBeInTheDocument();
      expect(screen.getByText('(0/3 etiquetas)')).toBeInTheDocument();
      expect(screen.getByText('13901201')).toBeInTheDocument();
      expect(screen.getByText('13901202')).toBeInTheDocument();
      expect(screen.getByText('789123456789')).toBeInTheDocument();
      expect(screen.getAllByText('Pendente').length).toBeGreaterThanOrEqual(2);
      expect(screen.getAllByText('Não coletado').length).toBe(1);
    });
  });

  it('bloqueia o salvamento se forem bipadas etiquetas locais (8 dígitos) de comandas diferentes na mesma coleta', async () => {
    render(
      <MemoryRouter>
        <ColetaPublica />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('option', { name: /Coletadora Juliana/i })).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/bipar etiquetas dos tubos e frascos/i), {
      target: { value: '13901201\n14088802' },
    });

    expect(screen.getByText(/números de comanda diferentes/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /confirmar coleta/i }));

    expect(
      screen.getByText(/etiquetas locais \(8 dígitos\) de comandas diferentes na mesma coleta: 139012, 140888/i)
    ).toBeInTheDocument();
  });

  it('exibe uma nova coleta de 6 dígitos (ex: 139012) no topo da Triagem de Coleta mesmo quando já existem comandas antigas com 9 dígitos', async () => {
    salvarColetas([
      {
        id: 'col-antiga-9dig',
        codigo: '745512145',
        data: '05/11/2026',
        pacienteNome: 'Comanda #745512145',
        unidade: 'MTZ',
        coletadora: 'Angelica',
        status: 'pendente',
        totalAmostras: 1,
        amostrasConfirmadas: 0,
        criadoEm: '2026-11-05T10:00:00.000Z',
        atualizadoEm: '2026-11-05T10:00:00.000Z',
        amostras: [
          {
            id: 'am-antiga-1',
            coletaId: 'col-antiga-9dig',
            codigoBarrasEtiqueta: '789000111222',
            tipoOrigem: 'terceirizado',
            situacaoColeta: 'coletado',
            bipadoRegistro: true,
            dataHoraRegistro: '2026-11-05T10:00:00.000Z',
            bipadoConfirmacao: false,
            statusItem: 'pendente',
          },
        ],
      },
    ]);

    render(
      <MemoryRouter>
        <ColetaPublica />
        <Coleta />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('option', { name: /Coletadora Juliana/i })).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/responsável pela coleta/i), {
      target: { value: 'Coletadora Juliana' },
    });
    fireEvent.change(screen.getByLabelText(/bipar etiquetas dos tubos e frascos/i), {
      target: { value: '13901201' },
    });

    fireEvent.click(screen.getByRole('button', { name: /confirmar coleta/i }));
    fireEvent.click(screen.getByRole('button', { name: /salvar coleta/i }));

    // Por padrão exibe apenas a de hoje (139012); ao clicar em "Todos os dias", exibe 139012 no topo e 745512145 abaixo
    await waitFor(() => {
      const celulasHoje = document.querySelectorAll('tbody tr td:first-child');
      expect(celulasHoje.length).toBe(1);
      expect(celulasHoje[0]?.textContent?.trim()).toBe('139012');
    });

    fireEvent.click(screen.getByRole('button', { name: /todos os dias/i }));

    await waitFor(() => {
      const celulasCodigo = document.querySelectorAll('tbody tr td:first-child');
      expect(celulasCodigo.length).toBe(2);
      expect(celulasCodigo[0]?.textContent?.trim()).toBe('139012');
      expect(celulasCodigo[1]?.textContent?.trim()).toBe('745512145');
    });
  });

  it('continua salvando e exibindo em Triagem de Coleta mesmo quando o localStorage do navegador atinge o limite (QuotaExceededError)', async () => {
    const origSetItem = Storage.prototype.setItem;
    const spySetItem = vi
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(function (this: Storage, key: string, value: string) {
        if (this === window.localStorage && key === 'labstock.coletas.v2') {
          throw new DOMException('QuotaExceededError', 'QuotaExceededError');
        }
        return origSetItem.call(this, key, value);
      });

    try {
      render(
        <MemoryRouter>
          <ColetaPublica />
          <Coleta />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByRole('option', { name: /Coletadora Juliana/i })).toBeInTheDocument();
      });

      fireEvent.change(screen.getByLabelText(/responsável pela coleta/i), {
        target: { value: 'Coletadora Juliana' },
      });
      fireEvent.change(screen.getByLabelText(/bipar etiquetas dos tubos e frascos/i), {
        target: { value: '13901201\n13901202' },
      });

      fireEvent.click(screen.getByRole('button', { name: /confirmar coleta/i }));
      fireEvent.click(screen.getByRole('button', { name: /salvar coleta/i }));

      await waitFor(() => {
        expect(screen.getByText('139012')).toBeInTheDocument();
        expect(screen.getByText('(0/2 etiquetas)')).toBeInTheDocument();
      });
    } finally {
      spySetItem.mockRestore();
    }
  });

  it('Leitor Rápido - 2ª Bipagem: permite bipar muitas etiquetas de uma só vez e confirmar múltiplas comandas simultaneamente', async () => {
    salvarNovoAtendimento({
      codigo: '139012',
      data: dataHojeTeste,
      coletadora: 'Angelica',
      codigosBarras: ['13901201', '13901202'],
    });
    salvarNovoAtendimento({
      codigo: '140500',
      data: dataHojeTeste,
      coletadora: 'Wellyson',
      codigosBarras: ['14050001', '789123456789'],
    });

    render(
      <MemoryRouter>
        <Coleta />
      </MemoryRouter>
    );

    const barcodeTextarea = screen.getByPlaceholderText('Bipe a etiqueta física...');
    fireEvent.change(barcodeTextarea, {
      target: { value: '13901201\n13901202\n14050001\n789123456789' },
    });

    expect(screen.getByText(/4 etiqueta\(s\) na fila para confirmar/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^bipar$/i }));

    await waitFor(() => {
      expect(screen.getAllByText('(2/2 etiquetas)')).toHaveLength(2);
      expect(screen.getAllByText('Confirmado')).toHaveLength(2);
    });
  });

  it('Leitor Rápido - 2ª Bipagem com etiqueta Não coletado: confirma apenas as Coletadas e abre modal com opções Alicotar (verde) e Descarte (vermelho)', async () => {
    salvarNovoAtendimento({
      codigo: '139012',
      data: dataHojeTeste,
      coletadora: 'Angelica',
      codigosBarras: ['13901201', '13901202', '13901203'],
      statusColetaPorCodigo: {
        '13901201': 'coletado',
        '13901202': 'nao_coletado',
        '13901203': 'nao_coletado',
      },
    });

    render(
      <MemoryRouter>
        <Coleta />
      </MemoryRouter>
    );

    // Bipa as 3 etiquetas de uma vez (1 coletada + 2 não coletadas)
    const barcodeTextarea = screen.getByPlaceholderText('Bipe a etiqueta física...');
    fireEvent.change(barcodeTextarea, {
      target: { value: '13901201\n13901202\n13901203' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^bipar$/i }));

    // A etiqueta marcada como Coletado (13901201) já foi confirmada (1/3 etiquetas),
    // enquanto as Não coletadas NÃO foram marcadas como coletadas e abriram o modal
    await waitFor(() => {
      expect(screen.getByText('(1/3 etiquetas)')).toBeInTheDocument();
      expect(
        screen.getByRole('dialog', { name: /amostras marcadas como não coletado/i })
      ).toBeInTheDocument();
    });

    const btnsAlicotar = screen.getAllByRole('button', { name: /^alicotar$/i });
    const btnsDescarte = screen.getAllByRole('button', { name: /^descarte$/i });
    expect(btnsAlicotar).toHaveLength(2);
    expect(btnsDescarte).toHaveLength(2);

    // Verifica cores verde (emerald) para Alicotar e vermelho (red) para Descarte
    expect(btnsAlicotar[0].className).toContain('emerald');
    expect(btnsDescarte[0].className).toContain('red');

    // Escolhe Alicotar na 1ª não coletada (13901202) e Descarte na 2ª não coletada (13901203)
    fireEvent.click(btnsAlicotar[0]);
    fireEvent.click(btnsDescarte[1]);

    fireEvent.click(screen.getByRole('button', { name: /confirmar decisão/i }));

    await waitFor(() => {
      expect(
        screen.queryByRole('dialog', { name: /amostras marcadas como não coletado/i })
      ).not.toBeInTheDocument();
      // 13901201 (coletado) + 13901202 (alicotar) = 2/3 etiquetas confirmadas; 13901203 = Descarte
      expect(screen.getByText('(2/3 etiquetas)')).toBeInTheDocument();
      expect(screen.getByText('Alicotar')).toBeInTheDocument();
      expect(screen.getByText('Descarte')).toBeInTheDocument();
      expect(screen.getByText('Confirmado')).toBeInTheDocument();
    });
  });

  it('compacta comandas com muitas etiquetas (+N etiquetas) e permite expandir/recolher e filtrar para alto volume diário', async () => {
    salvarNovoAtendimento({
      codigo: '139099',
      data: dataHojeTeste,
      coletadora: 'Angelica',
      codigosBarras: [
        '13909901',
        '13909902',
        '13909903',
        '13909904',
        '13909905',
        '13909906',
      ],
    });

    render(
      <MemoryRouter>
        <Coleta />
      </MemoryRouter>
    );

    expect(screen.getByText('(0/6 etiquetas)')).toBeInTheDocument();

    // Exibe as 4 primeiras etiquetas e o botão "+2 etiqueta(s)" para não poluir a tabela
    expect(screen.getByText('13909901')).toBeInTheDocument();
    expect(screen.getByText('13909904')).toBeInTheDocument();
    expect(screen.queryByText('13909906')).not.toBeInTheDocument();

    const btnExpandir = screen.getByRole('button', { name: /\+2 etiqueta\(s\)/i });
    fireEvent.click(btnExpandir);

    expect(screen.getByText('13909905')).toBeInTheDocument();
    expect(screen.getByText('13909906')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /recolher/i }));
    expect(screen.queryByText('13909906')).not.toBeInTheDocument();
  });

  it('exige a mesma quantidade de bips em /app/coleta conforme a quantidade de tubos informada em /coleta', async () => {
    render(<ColetaPublica />);

    fireEvent.change(screen.getByPlaceholderText(/escaneie ou digite as etiquetas/i), {
      target: { value: '12452101' },
    });
    const selectResp = await screen.findByLabelText(/responsável pela coleta/i);
    await waitFor(() => {
      expect(screen.getByRole('option', { name: /Coletadora Juliana/i })).toBeInTheDocument();
    });
    fireEvent.change(selectResp, {
      target: { value: 'Coletadora Juliana' },
    });

    fireEvent.click(screen.getByRole('button', { name: /confirmar coleta/i }));
    expect(await screen.findByText('Confirmar Etiquetas da Comanda #124521')).toBeInTheDocument();

    const inputTubos = screen.getByLabelText('Quantidade de tubos da etiqueta 12452101') as HTMLInputElement;
    fireEvent.change(inputTubos, { target: { value: '3' } });

    fireEvent.click(screen.getByRole('button', { name: /salvar coleta/i }));
    expect(await screen.findByText(/Comanda #124521.*registrada com sucesso/i)).toBeInTheDocument();

    render(
      <MemoryRouter>
        <Coleta />
      </MemoryRouter>
    );

    expect(screen.getByText('0/3 tubos')).toBeInTheDocument();
    expect(screen.getByText('(0/3 etiquetas)')).toBeInTheDocument();

    const inputBip = screen.getByPlaceholderText('Bipe a etiqueta física...');
    // 1º bip -> 1/3 tubos (ainda pendente)
    fireEvent.change(inputBip, { target: { value: '12452101' } });
    fireEvent.click(screen.getByRole('button', { name: /^bipar$/i }));
    expect(await screen.findByText(/1\/3 tubos.*faltam 2 bip/i)).toBeInTheDocument();
    expect(screen.getByText('1/3 tubos')).toBeInTheDocument();
    expect(screen.getByText('(1/3 etiquetas)')).toBeInTheDocument();

    // 2º e 3º bips juntos na fila -> completa 3/3 tubos e confirma a etiqueta como Triado (verde)
    fireEvent.change(inputBip, { target: { value: '12452101\n12452101' } });
    fireEvent.click(screen.getByRole('button', { name: /^bipar$/i }));
    expect(await screen.findByText('3/3 tubos')).toBeInTheDocument();
    expect(screen.getByText('(3/3 etiquetas)')).toBeInTheDocument();
    expect(screen.getByText('Confirmado')).toBeInTheDocument();
    expect(screen.getByText('Triado')).toBeInTheDocument();
  });

  it('exibe amostra não bipada em amarelo como Pendente, após conferência em verde como Triado, e após 1 dia sem conferência em vermelho como Pendente', async () => {
    const hoje = new Date();
    const doisDiasAtras = new Date(hoje.getTime() - 2 * 86_400_000);
    const fmtBr = (d: Date) =>
      `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;

    salvarNovoAtendimento({
      codigo: '139090',
      data: fmtBr(hoje),
      coletadora: 'Angelica',
      unidade: 'MTZ',
      codigosBarras: ['13909001'],
    });

    salvarNovoAtendimento({
      codigo: '139091',
      data: fmtBr(doisDiasAtras),
      coletadora: 'Angelica',
      unidade: 'MTZ',
      codigosBarras: ['13909101'],
    });

    render(
      <MemoryRouter initialEntries={['/app/coleta']}>
        <Coleta />
      </MemoryRouter>
    );

    // Exibe todas as datas para enxergar a coleta atrasada (> 1 dia)
    fireEvent.click(screen.getByRole('button', { name: /Todos os dias/i }));

    const chipHoje = (await screen.findByText('13909001')).parentElement;
    const chipAtrasada = (await screen.findByText('13909101')).parentElement;
    expect(chipHoje?.className).toContain('bg-amber-50');
    expect(chipAtrasada?.className).toContain('bg-red-50');

    // Confirma a coleta de hoje -> deve mudar para Triado em verde
    const inputBip = screen.getByPlaceholderText('Bipe a etiqueta física...');
    fireEvent.change(inputBip, { target: { value: '13909001' } });
    fireEvent.click(screen.getByRole('button', { name: /^bipar$/i }));

    await waitFor(() => {
      const chipAtualizado = screen.getByText('13909001').parentElement;
      expect(chipAtualizado?.className).toContain('bg-emerald-50');
      expect(screen.getByText('Triado')).toBeInTheDocument();
    });
  });

  it('ao bipar amostra não encontrada em /app/coleta abre seleção e classificação para informar origem e coletadora e registra como Triado', async () => {
    render(
      <MemoryRouter initialEntries={['/app/coleta']}>
        <Coleta />
      </MemoryRouter>
    );

    const inputBip = screen.getByPlaceholderText('Bipe a etiqueta física...');

    // Código fora do padrão (ex: 5 dígitos) não deve abrir o modal de Amostra(s) Não Encontrada(s)
    fireEvent.change(inputBip, { target: { value: '12345' } });
    fireEvent.click(screen.getByRole('button', { name: /^bipar$/i }));
    expect(
      await screen.findByText(/Código fora do padrão \(local: 8 dígitos \| terceirizado: 12 dígitos\)\. Bipe novamente: 12345/i)
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('dialog', { name: /Classificar Amostra Não Encontrada/i })
    ).not.toBeInTheDocument();

    // Código válido de 8 dígitos abre o modal normalmente
    fireEvent.change(inputBip, { target: { value: '14998801' } });
    fireEvent.click(screen.getByRole('button', { name: /^bipar$/i }));

    // Abre o modal de classificação para amostra não encontrada
    expect(
      await screen.findByRole('dialog', { name: /Classificar Amostra Não Encontrada/i })
    ).toBeInTheDocument();

    // Seleciona origem (Matriz) e coletadora
    fireEvent.change(screen.getByLabelText('Origem da amostra 14998801'), {
      target: { value: 'MTZ' },
    });

    await waitFor(() => {
      expect(
        screen.getByRole('option', { name: /Coletadora Juliana/i })
      ).toBeInTheDocument();
    });
    fireEvent.change(screen.getByLabelText('Coletadora da amostra 14998801'), {
      target: { value: 'Coletadora Juliana' },
    });

    // Comanda já é extraída automaticamente para etiqueta de 8 dígitos (149988)
    const inputComanda = screen.getByLabelText('Número da comanda da amostra 14998801') as HTMLInputElement;
    expect(inputComanda.value).toBe('149988');

    fireEvent.click(screen.getByRole('button', { name: /Registrar e Triar Amostra/i }));

    await waitFor(() => {
      expect(screen.getByText('149988')).toBeInTheDocument();
      expect(screen.getByText('14998801')).toBeInTheDocument();
      expect(screen.getByText('Coletadora Juliana')).toBeInTheDocument();
      expect(screen.getByText('Triado')).toBeInTheDocument();
    });
  });

  it('permite configurar em /app/coleta os prefixos iniciais para 8 e 12 caracteres e aplica em /coleta e na triagem', async () => {
    render(
      <MemoryRouter>
        <Coleta />
        <ColetaPublica />
      </MemoryRouter>
    );

    // Abre o modal de Configuração de Coleta pelo cabeçalho de /app/coleta
    fireEvent.click(screen.getByRole('button', { name: /Configuração de Coleta/i }));
    const modal = await screen.findByRole('dialog', { name: /Configuração de Coleta/i });

    // Adiciona prefixo '13' para Exame Local (8 dígitos)
    const inputPrefixoLocal = within(modal).getByLabelText('Novo prefixo para Exame Local');
    fireEvent.change(inputPrefixoLocal, { target: { value: '13' } });
    fireEvent.keyDown(inputPrefixoLocal, { key: 'Enter' });
    expect(within(modal).getByText('Começa com 13')).toBeInTheDocument();

    // Adiciona múltiplos prefixos ('789, 500') para Exame Terceirizado (12 dígitos)
    const inputPrefixoTerc = within(modal).getByLabelText('Novo prefixo para Exame Terceirizado');
    fireEvent.change(inputPrefixoTerc, { target: { value: '789, 500' } });
    fireEvent.keyDown(inputPrefixoTerc, { key: 'Enter' });
    expect(within(modal).getByText('Começa com 789')).toBeInTheDocument();
    expect(within(modal).getByText('Começa com 500')).toBeInTheDocument();

    // Testa o simulador em tempo real dentro do modal
    const inputTeste = within(modal).getByLabelText('Testar código de barras');
    fireEvent.change(inputTeste, { target: { value: '12901201' } });
    expect(within(modal).getByText(/Rejeitado — não atende nenhuma regra ativa/i)).toBeInTheDocument();

    fireEvent.change(inputTeste, { target: { value: '500123456789' } });
    expect(within(modal).getByText(/Aceito como/i)).toBeInTheDocument();

    // Salva a configuração
    fireEvent.click(within(modal).getByRole('button', { name: /Salvar Configuração/i }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /Configuração de Coleta/i })).not.toBeInTheDocument();
    });

    // Em /coleta (ColetaPublica), um código de 8 dígitos iniciando com '12' deve ser rejeitado
    const textareaPublica = screen.getByLabelText(/Bipar Etiquetas dos Tubos e Frascos/i);
    fireEvent.change(textareaPublica, { target: { value: '12901201\n999123456789' } });
    expect(screen.getAllByText(/início: 13/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/início: 789, 500/i).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: /Confirmar Coleta/i }));
    expect(
      screen.getByText(/Código fora do padrão .*início: 13.*Bipe novamente: 12901201, 999123456789/i)
    ).toBeInTheDocument();

    // Em /coleta, códigos válidos (8 dígitos iniciando com 13 e 12 dígitos iniciando com 500) são aceitos
    await waitFor(() => {
      expect(screen.getByRole('option', { name: /Dra\. Fernanda Rocha/i })).toBeInTheDocument();
    });
    fireEvent.change(screen.getByLabelText(/responsável pela coleta/i), {
      target: { value: 'Dra. Fernanda Rocha' },
    });
    fireEvent.change(textareaPublica, { target: { value: '13901201\n500123456789' } });
    fireEvent.click(screen.getByRole('button', { name: /Confirmar Coleta/i }));

    expect(
      await screen.findByRole('dialog', { name: /Confirmação das Etiquetas da Coleta/i })
    ).toBeInTheDocument();

    // Fecha o modal de conferência e testa que a triagem de /app/coleta também rejeita '12901201'
    fireEvent.click(screen.getByRole('button', { name: /^Voltar$/i }));
    const inputBipTriagem = screen.getByPlaceholderText('Bipe a etiqueta física...');
    fireEvent.change(inputBipTriagem, { target: { value: '12901201' } });
    fireEvent.click(screen.getByRole('button', { name: /^bipar$/i }));
    expect(
      await screen.findByText(/Código fora do padrão .*início: 13.*Bipe novamente: 12901201/i)
    ).toBeInTheDocument();
  });
});
