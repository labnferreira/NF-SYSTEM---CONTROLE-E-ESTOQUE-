import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CotacaoPdfBibliotecaItem, CotacaoSubgrupo } from '../types/cotacao';
import {
  carregarCotacaoBibliotecaRemota,
  mesclarCotacaoBibliotecaItens,
  obterChaveKvCotacaoBiblioteca,
  obterEscoposMatrizCotacao,
  salvarCotacaoBibliotecaRemota,
  SUPABASE_KV_URL,
} from './cotacaoBibliotecaApi';
import {
  cadastrarCotacaoPdfBiblioteca,
  listarCotacaoPdfBiblioteca,
  obterCotacaoPdfBibliotecaPorIdAsync,
  sincronizarCotacaoPdfBibliotecaApi,
} from './cotacaoPdfBiblioteca';
import { setSession } from './session';

const criarSubgrupo = (id = 'sub-1', nome = 'Subgrupo Seringas'): CotacaoSubgrupo => ({
  id,
  nome,
  grupos: [
    {
      id: 'grp-1',
      nome: 'Seringa descartavel 10ml',
      descricao: 'Uso hospitalar',
      estoqueMinimo: 10,
      totalAtual: 3,
      unidade: 'UN',
      itensRelacionados: 1,
      status: 'baixo',
    },
  ],
});

const criarItemBiblioteca = (
  id: string,
  nome: string,
  autor: string,
  updatedAt = '2026-09-04T10:00:00.000Z',
): CotacaoPdfBibliotecaItem => ({
  id,
  nome,
  subgrupo: criarSubgrupo(id, nome),
  config: {
    titulo: 'Cotação de Materiais',
    numeroCotacao: '001',
    rodapeEsquerdo: 'Matriz Teste',
    rodapeDireito: 'MAT-01',
    observacoes: '',
    nomeArquivoPrefixo: 'cotacao',
    mostrarDataGeracao: true,
    mostrarDescricao: true,
    mostrarEstoqueAtual: true,
    mostrarEstoqueMinimo: true,
    mostrarItensVinculados: true,
    mostrarObservacoes: true,
  },
  createdByName: autor,
  status: 'pendente',
  cotacaoFinalVinculada: null,
  createdAt: '2026-09-04T09:00:00.000Z',
  updatedAt,
});

describe('cotacaoBibliotecaApi - Multi-user sync', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();

    setSession({
      role: 'gestor',
      nome: 'Igor',
      email: 'igor@lab.com',
      matrizSlug: 'labnferreira',
      matrizCodigo: '8188',
      matrizNome: 'Laboratório Ferreira',
    });
  });

  it('gera a chave KV correta para o tenant da matriz', () => {
    expect(obterChaveKvCotacaoBiblioteca()).toBe('cotacaoBiblioteca:labnferreira');
    const escopos = obterEscoposMatrizCotacao();
    expect(escopos).toContain('labnferreira');
    expect(escopos).toContain('8188');
  });

  it('mescla itens locais e remotos respeitando cotações criadas por outros usuários', () => {
    const itemUsuarioA = criarItemBiblioteca('cot-1', 'Cotação Luvas', 'Carlos Comprador');
    const itemUsuarioB = criarItemBiblioteca('cot-2', 'Cotação Reagentes', 'Igor Gestor');

    const mesclados = mesclarCotacaoBibliotecaItens([itemUsuarioB], [itemUsuarioA]);

    expect(mesclados).toHaveLength(2);
    expect(mesclados.map((c) => c.id)).toContain('cot-1');
    expect(mesclados.map((c) => c.id)).toContain('cot-2');
  });

  it('atualiza item existente caso o remoto possua versão mais recente', () => {
    const itemAntigo = criarItemBiblioteca('cot-1', 'Versao Antiga', 'Carlos', '2026-09-04T09:00:00.000Z');
    const itemAtualizado = criarItemBiblioteca('cot-1', 'Versao Atualizada', 'Carlos', '2026-09-04T11:00:00.000Z');

    const mesclados = mesclarCotacaoBibliotecaItens([itemAntigo], [itemAtualizado]);

    expect(mesclados).toHaveLength(1);
    expect(mesclados[0].nome).toBe('Versao Atualizada');
  });

  it('sincroniza cotações do Supabase para o usuário B mesmo com storage local vazio', async () => {
    const cotaDoUsuarioA = criarItemBiblioteca('cot-nuvem-1', 'Cotação Agulhas', 'Usuário A (Outro PC)');

    // Simula resposta do Supabase retornando cotação criada por outro usuário
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url).includes('kv_store_6f68749b')) {
        return new Response(JSON.stringify([{ value: [cotaDoUsuarioA] }]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ error: 'not found' }), { status: 404 });
    });

    // Usuário B entra com storage local vazio
    expect(listarCotacaoPdfBiblioteca()).toHaveLength(0);

    // Sincroniza da nuvem
    const itensSincronizados = await sincronizarCotacaoPdfBibliotecaApi();

    expect(itensSincronizados).toHaveLength(1);
    expect(itensSincronizados[0].id).toBe('cot-nuvem-1');
    expect(itensSincronizados[0].createdByName).toBe('Usuário A (Outro PC)');

    // Agora o cache local do Usuário B possui a cotação
    expect(listarCotacaoPdfBiblioteca()).toHaveLength(1);
  });

  it('obterCotacaoPdfBibliotecaPorIdAsync busca da nuvem se não encontrar no cache local', async () => {
    const cotaRemota = criarItemBiblioteca('cot-remota-xyz', 'Cotação Especial', 'Usuário A');

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url).includes('kv_store_6f68749b')) {
        return new Response(JSON.stringify([{ value: [cotaRemota] }]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ error: 'not found' }), { status: 404 });
    });

    const item = await obterCotacaoPdfBibliotecaPorIdAsync('cot-remota-xyz');
    expect(item).not.toBeNull();
    expect(item?.id).toBe('cot-remota-xyz');
    expect(item?.nome).toBe('Cotação Especial');
  });

  it('migra cotações locais automaticamente para a nuvem se a nuvem estiver vazia', async () => {
    // Usuário A já tinha uma cotação no localStorage
    const local = criarItemBiblioteca('cot-legada-1', 'Cotação Existente', 'Igor');
    localStorage.setItem('cotacao-pdf-biblioteca:labnferreira', JSON.stringify([local]));

    let dadosSalvosNaCloud: any = null;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      if (String(url).includes('kv_store_6f68749b')) {
        if (init?.method === 'POST') {
          dadosSalvosNaCloud = JSON.parse(String(init?.body || '{}'));
          return new Response(JSON.stringify({ ok: true }), { status: 201 });
        }
        // GET retorna vazio inicialmente
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ error: 'not found' }), { status: 404 });
    });

    const resultado = await sincronizarCotacaoPdfBibliotecaApi();

    expect(resultado).toHaveLength(1);
    expect(resultado[0].id).toBe('cot-legada-1');
    // Verifica que enviou a cotação existente para a nuvem
    expect(dadosSalvosNaCloud).not.toBeNull();
    expect(dadosSalvosNaCloud?.key).toBe('cotacaoBiblioteca:labnferreira');
    expect(dadosSalvosNaCloud?.value[0]?.id).toBe('cot-legada-1');
  });
});
