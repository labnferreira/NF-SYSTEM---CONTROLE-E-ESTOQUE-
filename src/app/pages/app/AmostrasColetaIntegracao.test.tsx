import { describe, expect, it, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import Coleta from './Coleta';
import {
  obterColetas,
  limparTodasColetas,
  registrarLoteAmostrasParaColeta,
  confirmarBipagemLote,
  obterColetaPorCodigo,
  gerarCodigoLoteColeta,
  mesclarListasColetas,
} from '../../services/coletaService';
import { setSession } from '../../utils/session';

describe('Integração de Fluxo: Amostras das Unidades -> Triagem de Coletas na Matriz', () => {
  beforeEach(() => {
    limparTodasColetas();
    localStorage.clear();
    setSession(null);
  });

  it('gera o código do lote no padrão unidade + DDMM (ex: Brejinho 11/11 -> bre1111)', () => {
    expect(gerarCodigoLoteColeta('Brejinho', '2026-11-11')).toBe('bre1111');
    expect(gerarCodigoLoteColeta('Patos', '11/11/2026')).toBe('pat1111');
    expect(gerarCodigoLoteColeta('Cacimba de Areia', '2026-08-05')).toBe('cac0508');
    expect(gerarCodigoLoteColeta('São José do Egito', '2026-11-11')).toBe('sao1111');
    expect(gerarCodigoLoteColeta('PM Brejinho', '2026-11-11')).toBe('pmb1111');
  });

  it('converte lote enviado pela unidade em lote pendente com o código do lote', async () => {
    const lote = {
      batchId: 'lote_patos_2026-11-11',
      unidadeNome: 'Patos',
      unidadeId: 'u-patos',
      usuarioNome: 'Enfermeira Maria',
      dataEnvio: '2026-11-11',
      codigosBarras: ['12452101', '12452102', '12452103'],
    };

    const criados = await registrarLoteAmostrasParaColeta(lote);

    expect(criados).toHaveLength(1);
    const atendimento = criados[0];
    expect(atendimento.codigo).toBe('pat1111');
    expect(atendimento.pacienteNome).toBe('Lote PAT1111 - Patos');
    expect(atendimento.unidade).toBe('Patos');
    expect(atendimento.coletadora).toBe('Enfermeira Maria');
    expect(atendimento.data).toBe('11/11/2026');
    expect(atendimento.status).toBe('pendente');
    expect(atendimento.totalAmostras).toBe(3);
    expect(atendimento.amostrasConfirmadas).toBe(0);

    // Amostras individuais
    expect(atendimento.amostras).toHaveLength(3);
    atendimento.amostras.forEach((amostra) => {
      expect(amostra.bipadoRegistro).toBe(true);
      expect(amostra.bipadoConfirmacao).toBe(false);
      expect(amostra.statusItem).toBe('pendente');
      expect(amostra.tipoOrigem).toBe('local');
    });

    // Também deve estar persistido na listagem de coletas da Triagem
    const todas = obterColetas();
    expect(todas).toHaveLength(1);
    expect(todas[0].codigo).toBe('pat1111');
  });

  it('consolida vários pacientes do mesmo envio em um único lote da unidade', async () => {
    const loteMultiplo = {
      batchId: 'lote_serra_negra_2026-11-11',
      unidadeNome: 'Serra Negra',
      unidadeId: 'u-serra',
      usuarioNome: 'João Silva',
      dataEnvio: '2026-11-11',
      codigosBarras: [
        '12452101',
        '12452102',
        '13905001',
        '13905002',
        '13905003',
      ],
    };

    const criados = await registrarLoteAmostrasParaColeta(loteMultiplo);

    expect(criados).toHaveLength(1);
    expect(criados[0].codigo).toBe('ser1111');
    expect(criados[0].unidade).toBe('Serra Negra');
    expect(criados[0].totalAmostras).toBe(5);
    expect(criados[0].status).toBe('pendente');
  });

  it('lida com tubos terceirizados (12 dígitos) e códigos avulsos agrupando no lote', async () => {
    const loteTerceirizado = {
      batchId: 'lote_matriz_2026-11-11',
      unidadeNome: 'Matriz',
      unidadeId: 'u-mtz',
      usuarioNome: 'Carlos',
      dataEnvio: '2026-11-11',
      codigosBarras: ['987654321012', '987654321013'],
    };

    const criados = await registrarLoteAmostrasParaColeta(loteTerceirizado);

    expect(criados).toHaveLength(1);
    expect(criados[0].codigo).toBe('mat1111');
    expect(criados[0].unidade).toBe('Matriz');
    expect(criados[0].status).toBe('pendente');
    expect(criados[0].totalAmostras).toBe(2);
  });

  it('permite que o técnico da matriz bipe os tubos em Triagem de Coletas (/app/coleta) e confirme o lote', async () => {
    // 1. Unidade envia o lote de 2 tubos
    await registrarLoteAmostrasParaColeta({
      batchId: 'lote_patos_01',
      unidadeNome: 'Patos',
      usuarioNome: 'Enfermeira Ana',
      dataEnvio: '11/11/2026',
      codigosBarras: ['12452101', '12452102'],
    });

    const antes = obterColetaPorCodigo('pat1111');
    expect(antes?.status).toBe('pendente');
    expect(antes?.amostrasConfirmadas).toBe(0);

    // 2. Técnico na Matriz bipa o 1º tubo na barra "TRIAGEM DE AMOSTRAS"
    const resultadoBip1 = confirmarBipagemLote('12452101', 'Técnico Roberto');
    expect(resultadoBip1.sucesso).toBe(true);
    expect(resultadoBip1.confirmadosAgora).toHaveLength(1);

    const apos1 = obterColetaPorCodigo('pat1111');
    expect(apos1?.status).toBe('pendente'); // Ainda falta 1 tubo
    expect(apos1?.amostrasConfirmadas).toBe(1);

    // 3. Técnico na Matriz bipa o 2º tubo
    const resultadoBip2 = confirmarBipagemLote('12452102', 'Técnico Roberto');
    expect(resultadoBip2.sucesso).toBe(true);
    expect(resultadoBip2.confirmadosAgora).toHaveLength(1);

    const apos2 = obterColetaPorCodigo('pat1111');
    // Agora todos os tubos foram bipados fisicamente na Matriz!
    expect(apos2?.status).toBe('confirmado');
    expect(apos2?.amostrasConfirmadas).toBe(2);
    expect(apos2?.totalAmostras).toBe(2);
  });

  it('permite envio complementar da mesma unidade no mesmo dia sem duplicar tubos no lote', async () => {
    // 1º envio: 1 tubo
    await registrarLoteAmostrasParaColeta({
      batchId: 'lote_1',
      unidadeNome: 'Patos',
      codigosBarras: ['12452101'],
    });

    // 2º envio: mesmo tubo + 1 tubo novo
    await registrarLoteAmostrasParaColeta({
      batchId: 'lote_2',
      unidadeNome: 'Patos',
      codigosBarras: ['12452101', '12452102'],
    });

    const comanda = obterColetaPorCodigo(gerarCodigoLoteColeta('Patos'));
    expect(comanda).toBeDefined();
    expect(comanda?.totalAmostras).toBe(2);
    expect(comanda?.amostras.map((a) => a.codigoBarrasEtiqueta)).toEqual(['12452101', '12452102']);
  });

  it('exibe lote vindo de unidade em Triagem (/app/coleta) com badge "Pendente de confirmação" e permite confirmar lote completo pelo modal', async () => {
    // Registra lote de unidade
    await registrarLoteAmostrasParaColeta({
      batchId: 'lote_catole_01',
      unidadeNome: 'Catolé do Rocha',
      usuarioNome: 'Enfermeira Beatriz',
      dataEnvio: '2026-11-11',
      codigosBarras: ['987654321001', '987654321002'],
    });

    render(
      <MemoryRouter initialEntries={['/app/coleta?data=2026-11-11']}>
        <Coleta />
      </MemoryRouter>
    );

    // Deve exibir o lote na tabela de Triagem de Coleta
    await waitFor(() => {
      expect(screen.getByText('Catolé do Rocha')).toBeInTheDocument();
      expect(screen.getByText('(0/2 etiquetas)')).toBeInTheDocument();
      expect(screen.getAllByText('Pendente de confirmação').length).toBeGreaterThan(0);
    });

    // Clica no botão "Conferir" do lote para abrir o modal de conferência
    const btnConferir = screen.getByRole('button', { name: /Conferir/i });
    fireEvent.click(btnConferir);

    // Modal de 2ª bipagem / conferência aberto
    await waitFor(() => {
      expect(screen.getByRole('dialog', { name: /2ª Bipagem - Conferência e Recebimento/i })).toBeInTheDocument();
      expect(screen.getByText('Confirmar Lote Completo')).toBeInTheDocument();
    });

    // Clica em "Confirmar Lote Completo"
    const btnConfirmarLote = screen.getByText('Confirmar Lote Completo');
    fireEvent.click(btnConfirmarLote);

    // Agora todas as amostras do lote foram confirmadas
    await waitFor(() => {
      expect(screen.getByText(/Lote confirmado com sucesso!/i)).toBeInTheDocument();
    });

    // Fecha o modal
    const fecharBotoes = screen.getAllByRole('button');
    const fecharBtn = fecharBotoes.find((b) => b.getAttribute('aria-label') === 'Fechar' || b.textContent === 'Fechar');
    if (fecharBtn) fireEvent.click(fecharBtn);

    // Na tabela de Triagem agora exibe (2/2 etiquetas) e 100% Confirmado
    await waitFor(() => {
      expect(screen.getByText('(2/2 etiquetas)')).toBeInTheDocument();
      expect(screen.getByText('100% Confirmado')).toBeInTheDocument();
    });
  });

  it('bloqueia o Responsável pela Confirmação ao usuário logado no modal de 2ª bipagem sem permitir edição', async () => {
    setSession({ role: 'tecnico', nome: 'Mariah Silva', email: 'mariah@lab.com' });

    await registrarLoteAmostrasParaColeta({
      batchId: 'lote_catole_lock',
      unidadeNome: 'Catolé do Rocha',
      usuarioNome: 'Enfermeira Beatriz',
      dataEnvio: '2026-11-11',
      codigosBarras: ['987654321001'],
    });

    render(
      <MemoryRouter initialEntries={['/app/coleta?data=2026-11-11']}>
        <Coleta />
      </MemoryRouter>
    );

    fireEvent.click(await screen.findByRole('button', { name: /Conferir/i }));

    expect(await screen.findByText('Responsável pela Confirmação:')).toBeInTheDocument();
    expect(screen.getByTestId('conferente-logado-nome')).toHaveTextContent('Mariah Silva');
    expect(screen.queryByPlaceholderText('Nome do conferente')).not.toBeInTheDocument();
  });

  it('permite confirmar amostras individualmente pelo botão Confirmar Bip no modal', async () => {
    await registrarLoteAmostrasParaColeta({
      batchId: 'lote_serra_01',
      unidadeNome: 'Serra Negra',
      usuarioNome: 'Enfermeiro Carlos',
      dataEnvio: '2026-11-11',
      codigosBarras: ['13905001', '13905002'],
    });

    render(
      <MemoryRouter initialEntries={['/app/coleta?data=2026-11-11']}>
        <Coleta />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Serra Negra')).toBeInTheDocument();
      expect(screen.getByText('(0/2 etiquetas)')).toBeInTheDocument();
    });

    // Abre conferência
    fireEvent.click(screen.getByRole('button', { name: /Conferir/i }));

    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: /Confirmar Bip/i })).toHaveLength(2);
    });

    // Confirma a 1ª amostra individualmente
    const botoesBip = screen.getAllByRole('button', { name: /Confirmar Bip/i });
    fireEvent.click(botoesBip[0]);

    await waitFor(() => {
      expect(screen.getByText(/Etiqueta "13905001" confirmada manualmente/i)).toBeInTheDocument();
    });
  });

  it('exige a mesma quantidade de bips na matriz quando a unidade envia múltiplos tubos com o mesmo código e reflete o total real de etiquetas', async () => {
    const hoje = new Date();
    const dataIsoHoje = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`;

    await registrarLoteAmostrasParaColeta({
      unidadeNome: 'Jatobá',
      unidadeId: 'u-jatoba',
      usuarioNome: 'Juliane',
      dataEnvio: dataIsoHoje,
      codigosBarras: ['15758801', '15758801', '15758801', '15758802'],
    });

    render(
      <MemoryRouter initialEntries={['/app/coleta']}>
        <Coleta />
      </MemoryRouter>
    );

    // 3 tubos de 15758801 + 1 tubo de 15758802 = 4 etiquetas no total
    expect(await screen.findByText('Jatobá')).toBeInTheDocument();
    expect(screen.getByText('(0/4 etiquetas)')).toBeInTheDocument();
    expect(screen.getByText('0/3 tubos')).toBeInTheDocument();

    const inputBip = screen.getByPlaceholderText('Bipe a etiqueta física...');

    // 1º bip no código repetido -> 1/3 tubos e (1/4 etiquetas), ainda pendente
    fireEvent.change(inputBip, { target: { value: '15758801' } });
    fireEvent.click(screen.getByRole('button', { name: /^bipar$/i }));
    expect(await screen.findByText('1/3 tubos')).toBeInTheDocument();
    expect(screen.getByText('(1/4 etiquetas)')).toBeInTheDocument();

    // 2º bip no código repetido -> 2/3 tubos e (2/4 etiquetas), ainda pendente
    fireEvent.change(inputBip, { target: { value: '15758801' } });
    fireEvent.click(screen.getByRole('button', { name: /^bipar$/i }));
    expect(await screen.findByText('2/3 tubos')).toBeInTheDocument();
    expect(screen.getByText('(2/4 etiquetas)')).toBeInTheDocument();

    // 3º bip no código repetido + bip no segundo código -> 3/3 tubos e (4/4 etiquetas) Confirmado
    fireEvent.change(inputBip, { target: { value: '15758801\n15758802' } });
    fireEvent.click(screen.getByRole('button', { name: /^bipar$/i }));
    expect(await screen.findByText('3/3 tubos')).toBeInTheDocument();
    expect(screen.getByText('(4/4 etiquetas)')).toBeInTheDocument();
    expect(screen.getByText('Confirmado')).toBeInTheDocument();
  });

  it('não duplica o lote na Triagem quando registrarLoteAmostrasParaColeta é disparado simultaneamente para a mesma unidade e data', async () => {
    const codigosA = ['15790408', '15791808', '708243959511'];
    const codigosB = ['708243959511', '15790408', '15791808'];

    await Promise.all([
      registrarLoteAmostrasParaColeta({
        batchId: 'lote_condado_2026-12-28',
        unidadeNome: 'Condado',
        unidadeId: 'u-condado',
        usuarioNome: 'SORAIA',
        dataEnvio: '2026-12-28',
        codigosBarras: codigosA,
      }),
      registrarLoteAmostrasParaColeta({
        batchId: 'lote_condado_2026-12-28',
        unidadeNome: 'Condado',
        unidadeId: 'u-condado',
        usuarioNome: 'SORAIA',
        dataEnvio: '2026-12-28',
        codigosBarras: codigosB,
      }),
      registrarLoteAmostrasParaColeta({
        batchId: 'lote_condado_2026-12-28',
        unidadeNome: 'Condado',
        unidadeId: 'u-condado',
        usuarioNome: 'Unidade',
        dataEnvio: '2026-12-28',
        codigosBarras: codigosB,
      }),
    ]);

    const coletasCondado = obterColetas().filter((c) => c.codigo === 'con2812');
    expect(coletasCondado).toHaveLength(1);
    expect(coletasCondado[0].id).toBe('lote-con2812-28122026');
    expect(coletasCondado[0].coletadora).toBe('SORAIA');
    expect(coletasCondado[0].totalAmostras).toBe(3);
  });

  it('consolida automaticamente lotes duplicados antigos do mesmo código e data preservando confirmações', () => {
    const baseAmostra1 = {
      id: 'am-1',
      coletaId: 'col-1',
      codigoBarrasEtiqueta: '15790408',
      tipoOrigem: 'local' as const,
      situacaoColeta: 'coletado' as const,
      quantidadeTubos: 1,
      bipsConfirmados: 1,
      bipadoRegistro: true,
      bipadoConfirmacao: true,
      statusItem: 'coletado' as const,
    };
    const baseAmostra2 = {
      id: 'am-2',
      coletaId: 'col-1',
      codigoBarrasEtiqueta: '708243959511',
      tipoOrigem: 'terceirizado' as const,
      situacaoColeta: 'coletado' as const,
      quantidadeTubos: 1,
      bipsConfirmados: 0,
      bipadoRegistro: true,
      bipadoConfirmacao: false,
      statusItem: 'pendente' as const,
    };

    const consolidada = mesclarListasColetas(
      [
        {
          id: 'col-1798457340000-1',
          codigo: 'con2812',
          data: '28/12/2026',
          pacienteNome: 'Lote CON2812 - Condado',
          unidade: 'Condado',
          coletadora: 'SORAIA',
          status: 'pendente',
          amostras: [baseAmostra1, baseAmostra2],
          totalAmostras: 2,
          amostrasConfirmadas: 1,
          criadoEm: '2026-12-28T08:29:00.000Z',
          atualizadoEm: '2026-12-28T08:29:00.000Z',
        },
        {
          id: 'col-1798457400000-2',
          codigo: 'con2812',
          data: '28/12/2026',
          pacienteNome: 'Lote CON2812 - Condado',
          unidade: 'Condado',
          coletadora: 'SORAIA',
          status: 'pendente',
          amostras: [
            { ...baseAmostra2, id: 'am-2b', coletaId: 'col-2' },
            { ...baseAmostra1, id: 'am-1b', coletaId: 'col-2', bipsConfirmados: 0, bipadoConfirmacao: false, statusItem: 'pendente' },
          ],
          totalAmostras: 2,
          amostrasConfirmadas: 0,
          criadoEm: '2026-12-28T08:30:00.000Z',
          atualizadoEm: '2026-12-28T08:30:00.000Z',
        },
      ],
      [
        {
          id: 'col-1798457640000-3',
          codigo: 'con2812',
          data: '28/12/2026',
          pacienteNome: 'Lote CON2812 - Condado',
          unidade: 'Condado',
          coletadora: 'Unidade',
          status: 'pendente',
          amostras: [
            { ...baseAmostra2, id: 'am-2c', coletaId: 'col-3' },
            { ...baseAmostra1, id: 'am-1c', coletaId: 'col-3', bipsConfirmados: 0, bipadoConfirmacao: false, statusItem: 'pendente' },
          ],
          totalAmostras: 2,
          amostrasConfirmadas: 0,
          criadoEm: '2026-12-28T08:34:00.000Z',
          atualizadoEm: '2026-12-28T08:34:00.000Z',
        },
      ]
    );

    expect(consolidada).toHaveLength(1);
    expect(consolidada[0].id).toBe('lote-con2812-28122026');
    expect(consolidada[0].coletadora).toBe('SORAIA');
    expect(consolidada[0].totalAmostras).toBe(2);
    expect(consolidada[0].amostrasConfirmadas).toBe(1);
  });
});
