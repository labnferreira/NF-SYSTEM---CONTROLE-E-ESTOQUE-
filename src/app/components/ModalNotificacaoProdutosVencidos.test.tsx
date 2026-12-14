import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router';
import ModalNotificacaoProdutosVencidos from './ModalNotificacaoProdutosVencidos';
import {
  foiNotificacaoProdutosVencidosVista,
  obterProdutosVencidosEmEstoque,
  podeReceberAlertaProdutosVencidosMatriz,
  type RelatorioProdutosVencidosMatriz,
} from '../utils/produtosVencidosAlerta';
import type { Session } from '../utils/session';

const mockNavigate = vi.fn();

vi.mock('react-router', async () => {
  const actual = await vi.importActual<typeof import('react-router')>('react-router');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

describe('ModalNotificacaoProdutosVencidos e regras de permissão', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
  });

  it('permite notificação apenas para quem acessa estoque/histórico da matriz e pode dar baixa', () => {
    const gestor: Session = {
      token: 't1',
      role: 'gestor',
      name: 'Gestor',
    };
    const auditorComBaixa: Session = {
      token: 't2',
      role: 'auditoria',
      name: 'Auditor Estoque',
      permissions: {
        manageStock: true,
        rights: { estoque: { read: true, write: true, delete: false } },
      },
    };
    const auditorSomenteLeitura: Session = {
      token: 't3',
      role: 'auditoria',
      name: 'Auditor Leitura',
      permissions: {
        manageStock: false,
        rights: { estoque: { read: true, write: false, delete: false } },
      },
    };
    const usuarioUnidade: Session = {
      token: 't4',
      role: 'unidade',
      name: 'Unidade Centro',
      unidadeSlug: 'centro',
      permissions: {
        manageStock: true,
        rights: { estoque: { read: true, write: true, delete: false } },
      },
    };

    expect(podeReceberAlertaProdutosVencidosMatriz(gestor)).toBe(true);
    expect(podeReceberAlertaProdutosVencidosMatriz(auditorComBaixa)).toBe(true);
    expect(podeReceberAlertaProdutosVencidosMatriz(auditorSomenteLeitura, false)).toBe(false);
    expect(podeReceberAlertaProdutosVencidosMatriz(usuarioUnidade, true)).toBe(false);
  });

  it('identifica apenas produtos vencidos com saldo disponível em estoque', () => {
    const agoraMs = new Date('2026-12-14T12:00:00Z').getTime();
    const resultado = obterProdutosVencidosEmEstoque(
      [
        {
          id: 'p1',
          codigo: '14921',
          nome: 'Controle de Qualidade',
          classificacao: 'Bioquímica',
          validade: '2026-10-28',
          qtdDisponivel: 1,
          unidade: 'UN',
        },
        {
          id: 'p2',
          codigo: '14922',
          nome: 'Produto Vencido Zerado',
          validade: '2026-10-01',
          qtdDisponivel: 0,
          unidade: 'UN',
        },
        {
          id: 'p3',
          codigo: '14923',
          nome: 'Produto Válido',
          validade: '2027-05-01',
          qtdDisponivel: 10,
          unidade: 'CX',
        },
      ],
      agoraMs,
    );

    expect(resultado.temProdutosVencidos).toBe(true);
    expect(resultado.totalProdutosVencidos).toBe(1);
    expect(resultado.produtos.map((p) => p.nome)).toEqual(['Controle de Qualidade']);
  });

  it('exibe os produtos vencidos e navega para /estoque-central?aba=resumo ao clicar no botão', () => {
    const onOpenChange = vi.fn();
    const relatorio: RelatorioProdutosVencidosMatriz = {
      autorizado: true,
      temProdutosVencidos: true,
      totalProdutosVencidos: 2,
      produtos: [
        {
          id: 'p1',
          codigo: '14921',
          nome: 'Controle de Qualidade',
          classificacao: 'Bioquímica',
          validade: '2026-10-28',
          qtdDisponivel: 1,
          unidade: 'UN',
        },
        {
          id: 'p2',
          codigo: 'MANUAL',
          nome: 'Tubo INGRA Amarelo',
          classificacao: 'Imunologia',
          validade: '2026-11-23',
          qtdDisponivel: 3,
          unidade: 'UN',
        },
      ],
    };

    render(
      <MemoryRouter>
        <ModalNotificacaoProdutosVencidos
          open={true}
          onOpenChange={onOpenChange}
          relatorio={relatorio}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText('Produtos Vencidos Ainda em Estoque')).toBeInTheDocument();
    expect(screen.getByText('Controle de Qualidade')).toBeInTheDocument();
    expect(screen.getByText('Tubo INGRA Amarelo')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Visualizar Produtos Vencidos/i }));

    expect(foiNotificacaoProdutosVencidosVista()).toBe(true);
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(mockNavigate).toHaveBeenCalledWith('/estoque-central?aba=resumo', {
      state: { abaResumo: 'validade' },
    });
  });
});
