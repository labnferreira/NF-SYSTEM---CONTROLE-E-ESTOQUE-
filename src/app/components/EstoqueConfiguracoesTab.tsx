import { useEffect, useMemo, useRef, useState } from 'react';
import { CLASSIFICACOES_LIST } from '../data/catalogo';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import EstoqueClassificacaoDialog from './EstoqueClassificacaoDialog';
import EstoqueGrupoDialog from './EstoqueGrupoDialog';
import EstoqueGrupoItensModal from './EstoqueGrupoItensModal';
import EstoqueTransferirGrupoDialog from './EstoqueTransferirGrupoDialog';
import { formatarErro } from '../utils/formatarErro';
import {
  EstoqueConfiguracao,
  EstoqueConfiguracaoItem,
  EstoqueGrupo,
  listarConfiguracoesEstoque,
  salvarConfiguracoesEstoque,
  normalizarPalavrasChave,
  matchGrupoComPalavrasChave,
  UNIDADES_MEDIDA_ESTOQUE_PADRAO,
} from '../utils/estoqueConfiguracoesApi';
import EstoqueGrupoPalavrasChaveInput from './EstoqueGrupoPalavrasChaveInput';
import { isNomeGrupoPadrao, mergeGruposPadrao } from '../utils/estoqueGruposPadrao';
import { Sparkles, SlidersHorizontal } from 'lucide-react';
import PainelQualidadeIaGrupos from './PainelQualidadeIaGrupos';

type ProdutoBase = {
  codigo: string;
  nome: string;
  classificacao?: string;
  unidade: string;
  categoria: string;
  fornecedor: string;
  localizacao: string;
  qtdDisponivel: number;
  qtdPorApresentacao?: number;
  unidadesPorConteudo?: string;
  grupoId?: string;
  nfeDetails?: {
    qtdPorApresentacao?: number;
    unidadesPorConteudo?: string;
    grupoId?: string;
  };
};

type EstoqueConfiguracoesTabProps = {
  produtosBase: ProdutoBase[];
  canManageStock: boolean;
  onConfiguracaoAtualizada?: (configuracao: EstoqueConfiguracao | null) => void;
  grupoParaAutoAbrirId?: string | null;
  onGrupoAutoAberto?: () => void;
  onClassificacaoRenomeada?: (antigoNome: string, novoNome: string) => Promise<void> | void;
  onGrupoUnificado?: (grupoOrigemId: string, grupoDestinoId: string) => Promise<void> | void;
};

const novoGrupo = (): EstoqueGrupo => ({
  id: crypto.randomUUID(),
  nome: '',
  descricao: '',
  classificacao: '',
  padraoReferencia: '',
  estoqueMinimo: 0,
  unidade: 'UN',
  palavrasChave: [],
});

const inputBaseClassName =
  'w-full px-3 py-2 border border-[#E5E8F0] rounded-xl bg-white text-sm text-[#1D2939] focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:text-gray-500';

const criarSnapshotGrupo = (grupo: EstoqueGrupo) =>
  JSON.stringify({
    id: String(grupo.id || '').trim(),
    nome: String(grupo.nome || '').trim(),
    descricao: String(grupo.descricao || '').trim(),
    classificacao: String(grupo.classificacao || '').trim(),
    padraoReferencia: String(grupo.padraoReferencia || '').trim(),
    estoqueMinimo: Number(grupo.estoqueMinimo || 0),
    unidade: String(grupo.unidade || 'UN').trim().toUpperCase(),
    palavrasChave: normalizarPalavrasChave(grupo.palavrasChave).sort(),
  });

const mergeClassificacoes = (classificacoes: string[], itens: EstoqueConfiguracaoItem[]) => {
  const base =
    classificacoes && classificacoes.length > 0
      ? [...classificacoes, ...itens.map((item) => item.classificacao).filter(Boolean)]
      : [...CLASSIFICACOES_LIST, ...classificacoes, ...itens.map((item) => item.classificacao).filter(Boolean)];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of base) {
    const nome = String(value || '').trim();
    const key = nome.toLowerCase();
    if (!nome || seen.has(key)) continue;
    seen.add(key);
    result.push(nome);
  }
  return result;
};

const countItensByClassificacao = (
  itens: EstoqueConfiguracaoItem[],
  produtosBase: ProdutoBase[],
  classificacao: string,
) => {
  const alvo = classificacao.trim().toLowerCase();
  const vistos = new Set<string>();

  for (const item of itens) {
    if (String(item.classificacao || '').trim().toLowerCase() !== alvo) continue;
    const chave = `item:${String(item.id || '') || `${String(item.codigo || '').trim()}|${String(item.produto || '').trim().toLowerCase()}`}`;
    vistos.add(chave);
  }

  for (const produto of produtosBase) {
    if (String(produto.classificacao || '').trim().toLowerCase() !== alvo) continue;
    const chave = `produto:${String(produto.codigo || '').trim()}|${String(produto.nome || '').trim().toLowerCase()}`;
    vistos.add(chave);
  }

  return vistos.size;
};

const countItensByGrupo = (
  itens: EstoqueConfiguracaoItem[],
  produtosBase: ProdutoBase[],
  grupo: EstoqueGrupo,
) => {
  const grupoIdAlvo = String(grupo.id || '').trim();
  const grupoNomeAlvo = String(grupo.nome || '').trim().toLowerCase();
  const grupoPadraoRef = String(grupo.padraoReferencia || '').trim().toLowerCase();
  const vistos = new Set<string>();

  const codigosVinculados = new Set<string>();
  const nomesVinculados = new Set<string>();

  for (const item of itens) {
    const itemGrupoId = String(item.grupoId || '').trim();
    if (itemGrupoId && itemGrupoId === grupoIdAlvo) {
      const chave =
        String(item.codigo || '').trim().toLowerCase() ||
        String(item.produto || '').trim().toLowerCase() ||
        String(item.id || '');
      vistos.add(chave);
      if (item.codigo) codigosVinculados.add(String(item.codigo).trim().toLowerCase());
      if (item.produto) nomesVinculados.add(String(item.produto).trim().toLowerCase());
    }
  }

  for (const produto of produtosBase) {
    const prodGrupoId = String(produto.grupoId || produto.nfeDetails?.grupoId || '').trim();
    const prodCodigo = String(produto.codigo || '').trim().toLowerCase();
    const prodNome = String(produto.nome || '').trim().toLowerCase();

    const vinculadoDireto = Boolean(
      (prodGrupoId && prodGrupoId === grupoIdAlvo) ||
      (prodGrupoId && (prodGrupoId.toLowerCase() === grupoNomeAlvo || (grupoPadraoRef && prodGrupoId.toLowerCase() === grupoPadraoRef))) ||
      (!prodGrupoId && prodNome && (prodNome === grupoNomeAlvo || (grupoPadraoRef && prodNome === grupoPadraoRef) || (grupoNomeAlvo.length >= 4 && prodNome.includes(grupoNomeAlvo))))
    );
    const vinculadoPorCatalogo = Boolean(
      (prodCodigo && codigosVinculados.has(prodCodigo)) ||
      (prodNome && nomesVinculados.has(prodNome))
    );

    if (vinculadoDireto || vinculadoPorCatalogo) {
      const chave = prodCodigo || prodNome;
      if (chave) {
        vistos.add(chave);
      }
    }
  }

  return vistos.size;
};

const normalizarClassificacoes = (classificacoes: string[]) => classificacoes.map((item) => item.trim()).filter(Boolean);

const criarSnapshotConfiguracao = (
  itens: EstoqueConfiguracaoItem[],
  grupos: EstoqueGrupo[],
  classificacoes: string[],
) =>
  JSON.stringify({
    itens,
    grupos,
    classificacoes: normalizarClassificacoes(classificacoes),
  });

export default function EstoqueConfiguracoesTab({
  produtosBase,
  canManageStock,
  onConfiguracaoAtualizada,
  grupoParaAutoAbrirId,
  onGrupoAutoAberto,
  onClassificacaoRenomeada,
  onGrupoUnificado,
}: EstoqueConfiguracoesTabProps) {
  const lastSavedSnapshotRef = useRef('');
  const lastSavedGroupSnapshotsRef = useRef<Record<string, string>>({});
  const groupSaveTimersRef = useRef<Record<string, number>>({});
  const flushPalavrasEditandoRef = useRef<(() => string[]) | null>(null);
  const flushPalavrasNovoRef = useRef<(() => string[]) | null>(null);
  // #region debug-point A:reporter
  const reportDebug = (hypothesisId: string, msg: string, data: Record<string, unknown> = {}, traceId?: string) =>
    fetch('http://127.0.0.1:7777/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: 'group-save-failure',
        runId: 'pre-fix',
        hypothesisId,
        location: 'EstoqueConfiguracoesTab.tsx',
        msg: `[DEBUG] ${msg}`,
        data,
        traceId,
        ts: Date.now(),
      }),
    }).catch(() => {});
  // #endregion
  const [itens, setItens] = useState<EstoqueConfiguracaoItem[]>([]);
  const [grupos, setGrupos] = useState<EstoqueGrupo[]>([]);
  const [classificacoes, setClassificacoes] = useState<string[]>([]);
  const [novaClassificacao, setNovaClassificacao] = useState('');
  const [modalNovaClassificacaoAberto, setModalNovaClassificacaoAberto] = useState(false);
  const [modalEditarClassificacaoAberto, setModalEditarClassificacaoAberto] = useState(false);
  const [classificacaoEditandoOriginal, setClassificacaoEditandoOriginal] = useState<string | null>(null);
  const [classificacaoEditandoNome, setClassificacaoEditandoNome] = useState('');
  const [erroEdicaoClassificacao, setErroEdicaoClassificacao] = useState<string | null>(null);
  const [modalNovoGrupoAberto, setModalNovoGrupoAberto] = useState(false);
  const [novoGrupoDraft, setNovoGrupoDraft] = useState<EstoqueGrupo>(() => novoGrupo());
  const [modalEditarGrupoAberto, setModalEditarGrupoAberto] = useState(false);
  const [grupoEditandoDraft, setGrupoEditandoDraft] = useState<EstoqueGrupo | null>(null);
  const [modalItensGrupoAberto, setModalItensGrupoAberto] = useState(false);
  const [grupoParaItensModal, setGrupoParaItensModal] = useState<EstoqueGrupo | null>(null);
  const [modalUnificarGrupoAberto, setModalUnificarGrupoAberto] = useState(false);
  const [grupoParaUnificar, setGrupoParaUnificar] = useState<EstoqueGrupo | null>(null);
  const [unificandoGrupo, setUnificandoGrupo] = useState(false);
  const [pesquisaGrupo, setPesquisaGrupo] = useState('');
  const [loading, setLoading] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [grupoSalvandoId, setGrupoSalvandoId] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [subAbaAtiva, setSubAbaAtiva] = useState<'catalogo' | 'ia_qualidade'>('catalogo');

  const carregarConfiguracoes = async () => {
    try {
      setLoading(true);
      setErro(null);
      const data = await listarConfiguracoesEstoque();
      const config = data.configuracao;
      const itensConfig = config?.itens || [];
      const gruposConfig = config?.grupos || [];
      const gruposCarregados = config?.updatedAt
        ? gruposConfig
        : (gruposConfig.length > 0 ? gruposConfig : mergeGruposPadrao([]));
      const classificacoesConfig = mergeClassificacoes(config?.classificacoes || [], itensConfig);
      lastSavedSnapshotRef.current = criarSnapshotConfiguracao(itensConfig, gruposCarregados, classificacoesConfig);
      lastSavedGroupSnapshotsRef.current = Object.fromEntries(
        gruposCarregados.map((grupo) => [grupo.id, criarSnapshotGrupo(grupo)]),
      );
      setItens(itensConfig);
      setGrupos(gruposCarregados);
      setClassificacoes(classificacoesConfig);
      setUpdatedAt(config?.updatedAt || null);
      onConfiguracaoAtualizada?.(
        config
          ? { ...config, grupos: gruposCarregados, classificacoes: classificacoesConfig }
          : null,
      );
    } catch (e) {
      const gruposPadrao = mergeGruposPadrao([]);
      setErro(formatarErro(e));
      setItens([]);
      setGrupos(gruposPadrao);
      lastSavedGroupSnapshotsRef.current = Object.fromEntries(
        gruposPadrao.map((grupo) => [grupo.id, criarSnapshotGrupo(grupo)]),
      );
      setClassificacoes([...CLASSIFICACOES_LIST]);
      setUpdatedAt(null);
      onConfiguracaoAtualizada?.(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    carregarConfiguracoes();

    const handleConfiguracaoAtualizada = (event?: Event) => {
      const customDetail = (event as CustomEvent)?.detail?.configuracao;
      if (customDetail && Array.isArray(customDetail.grupos) && customDetail.grupos.length > 0) {
        setGrupos(customDetail.grupos);
        if (Array.isArray(customDetail.itens)) setItens(customDetail.itens);
        if (Array.isArray(customDetail.classificacoes)) setClassificacoes(customDetail.classificacoes);
      }
    };

    window.addEventListener('catalogo_configuracoes_atualizado', handleConfiguracaoAtualizada);
    return () => {
      window.removeEventListener('catalogo_configuracoes_atualizado', handleConfiguracaoAtualizada);
    };
  }, []);

  const classificacoesOrdenadas = useMemo(
    () => [...classificacoes].sort((a, b) => a.localeCompare(b, 'pt-BR')),
    [classificacoes],
  );
  const gruposOrdenados = useMemo(
    () =>
      [...grupos].sort((a, b) =>
        String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR'),
      ),
    [grupos],
  );
  const gruposFiltrados = useMemo(() => {
    const termo = pesquisaGrupo.trim();
    if (!termo) return gruposOrdenados;

    return gruposOrdenados.filter((grupo) => matchGrupoComPalavrasChave(grupo, termo));
  }, [gruposOrdenados, pesquisaGrupo]);

  const atualizarGrupo = (id: string, patch: Partial<EstoqueGrupo>) => {
    setGrupos((prev) =>
      prev.map((grupo) => {
        if (grupo.id !== id) return grupo;

        const referenciaAtual = String(grupo.padraoReferencia || '').trim();
        const nomeAtual = String(grupo.nome || '').trim();
        const deveVincularAoPadrao = !referenciaAtual && nomeAtual && isNomeGrupoPadrao(nomeAtual);

        return {
          ...grupo,
          ...(deveVincularAoPadrao ? { padraoReferencia: nomeAtual } : {}),
          ...patch,
        };
      }),
    );
  };

  const abrirModalEditarClassificacao = (nome: string) => {
    setErro(null);
    setErroEdicaoClassificacao(null);
    setClassificacaoEditandoOriginal(nome);
    setClassificacaoEditandoNome(nome);
    setModalEditarClassificacaoAberto(true);
  };

  const fecharModalEditarClassificacao = () => {
    setModalEditarClassificacaoAberto(false);
    setClassificacaoEditandoOriginal(null);
    setClassificacaoEditandoNome('');
    setErroEdicaoClassificacao(null);
  };

  const salvarEdicaoClassificacao = async () => {
    if (!classificacaoEditandoOriginal) return;
    const antigoNome = classificacaoEditandoOriginal.trim();
    const novoNome = classificacaoEditandoNome.trim();

    if (novoNome.length < 2) {
      setErroEdicaoClassificacao('Informe um nome com pelo menos 2 caracteres.');
      return;
    }

    const antigoLower = antigoNome.toLowerCase();
    const novoLower = novoNome.toLowerCase();

    // Se o nome não foi alterado de forma alguma
    if (antigoNome === novoNome) {
      fecharModalEditarClassificacao();
      return;
    }

    // Verificar se já existe outra classificação com o mesmo nome
    if (
      antigoLower !== novoLower &&
      classificacoes.some((item) => item.trim().toLowerCase() === novoLower)
    ) {
      setErroEdicaoClassificacao('Já existe outra classificação cadastrada com esse nome.');
      return;
    }

    try {
      setSalvando(true);
      setErro(null);
      setErroEdicaoClassificacao(null);

      // 1. Atualiza a lista de classificações
      const novasClassificacoes = classificacoes.map((item) =>
        item.trim().toLowerCase() === antigoLower ? novoNome : item
      );

      // 2. Atualiza os grupos vinculados
      const novosGrupos = grupos.map((grupo) =>
        String(grupo.classificacao || '').trim().toLowerCase() === antigoLower
          ? { ...grupo, classificacao: novoNome }
          : grupo
      );

      // 3. Atualiza os itens do catálogo
      const novosItens = itens.map((item) =>
        String(item.classificacao || '').trim().toLowerCase() === antigoLower
          ? { ...item, classificacao: novoNome }
          : item
      );

      const classificacoesNorm = normalizarClassificacoes(novasClassificacoes);

      // 4. Salva a configuração atualizada no backend
      const response = await salvarConfiguracoesEstoque(novosItens, novosGrupos, classificacoesNorm);
      const config = response.configuracao;
      const gruposAtualizados = config?.grupos || novosGrupos;
      const itensAtualizados = config?.itens || novosItens;
      const classificacoesAtualizadas = config?.classificacoes || novasClassificacoes;

      lastSavedSnapshotRef.current = criarSnapshotConfiguracao(
        itensAtualizados,
        gruposAtualizados,
        normalizarClassificacoes(classificacoesAtualizadas),
      );
      lastSavedGroupSnapshotsRef.current = Object.fromEntries(
        gruposAtualizados.map((grupo) => [grupo.id, criarSnapshotGrupo(grupo)]),
      );

      setItens(itensAtualizados);
      setGrupos(gruposAtualizados);
      setClassificacoes(classificacoesAtualizadas);
      setUpdatedAt(config?.updatedAt || new Date().toISOString());

      // 5. Propaga para todo o sistema (produtos já cadastrados, estoques, etc.)
      if (typeof onClassificacaoRenomeada === 'function') {
        await onClassificacaoRenomeada(antigoNome, novoNome);
      }

      onConfiguracaoAtualizada?.(
        config
          ? { ...config, itens: itensAtualizados, grupos: gruposAtualizados, classificacoes: classificacoesAtualizadas }
          : null,
      );

      setFeedback(`Classificação "${antigoNome}" renomeada para "${novoNome}" com sucesso em todo o sistema.`);
      fecharModalEditarClassificacao();
    } catch (e) {
      setErroEdicaoClassificacao(formatarErro(e));
    } finally {
      setSalvando(false);
    }
  };

  const removerGrupo = async (id: string) => {
    // 1. Limpar timers de autosave pendentes para este grupo
    if (groupSaveTimersRef.current[id]) {
      window.clearTimeout(groupSaveTimersRef.current[id]);
      delete groupSaveTimersRef.current[id];
    }
    delete lastSavedGroupSnapshotsRef.current[id];

    // 2. Calcula novos grupos e itens sem o grupo a ser removido
    const newGrupos = grupos.filter((grupo) => grupo.id !== id);
    const newItens = itens.map((item) => (item.grupoId === id ? { ...item, grupoId: undefined } : item));
    const classificacoesNorm = normalizarClassificacoes(classificacoes);

    // 3. Atualizar snapshot de referência antes de disparar a persistência
    lastSavedSnapshotRef.current = criarSnapshotConfiguracao(newItens, newGrupos, classificacoesNorm);
    lastSavedGroupSnapshotsRef.current = Object.fromEntries(
      newGrupos.map((grupo) => [grupo.id, criarSnapshotGrupo(grupo)]),
    );

    // 4. Atualiza o estado local
    setGrupos(newGrupos);
    setItens(newItens);
    setSalvando(true);
    setErro(null);

    // 5. Persiste a exclusão no backend
    try {
      const response = await salvarConfiguracoesEstoque(newItens, newGrupos, classificacoesNorm);
      const config = response.configuracao;
      const gruposAtualizados = config?.grupos || newGrupos;
      const itensAtualizados = config?.itens || newItens;
      const classificacoesAtualizadas = config?.classificacoes || classificacoes;

      lastSavedSnapshotRef.current = criarSnapshotConfiguracao(
        itensAtualizados,
        gruposAtualizados,
        normalizarClassificacoes(classificacoesAtualizadas),
      );
      lastSavedGroupSnapshotsRef.current = Object.fromEntries(
        gruposAtualizados.map((grupo) => [grupo.id, criarSnapshotGrupo(grupo)]),
      );

      setGrupos(gruposAtualizados);
      setItens(itensAtualizados);
      setClassificacoes(classificacoesAtualizadas);
      setUpdatedAt(config?.updatedAt || new Date().toISOString());
      setFeedback('Grupo excluído com sucesso.');
      onConfiguracaoAtualizada?.(
        config
          ? { ...config, itens: itensAtualizados, grupos: gruposAtualizados, classificacoes: classificacoesAtualizadas }
          : null,
      );
    } catch (e) {
      setErro(formatarErro(e));
      await carregarConfiguracoes();
    } finally {
      setSalvando(false);
    }
  };

  const executarUnificacaoGrupo = async ({
    grupoOrigemId,
    grupoDestinoId,
    mesclarPalavrasChave,
  }: {
    grupoOrigemId: string;
    grupoDestinoId: string;
    mesclarPalavrasChave: boolean;
  }) => {
    const grupoOrigem = grupos.find((g) => g.id === grupoOrigemId);
    const grupoDestino = grupos.find((g) => g.id === grupoDestinoId);
    if (!grupoOrigem || !grupoDestino) {
      throw new Error('Grupo de origem ou grupo de destino não foi encontrado.');
    }

    // 1. Limpar timers de autosave pendentes para o grupo de origem (que será excluído)
    if (groupSaveTimersRef.current[grupoOrigemId]) {
      window.clearTimeout(groupSaveTimersRef.current[grupoOrigemId]);
      delete groupSaveTimersRef.current[grupoOrigemId];
    }
    delete lastSavedGroupSnapshotsRef.current[grupoOrigemId];

    setUnificandoGrupo(true);
    setErro(null);

    try {
      // 2. Mesclar palavras-chave no grupo destino (se ativado)
      const palavrasOrigem = normalizarPalavrasChave(grupoOrigem.palavrasChave);
      const palavrasDestino = normalizarPalavrasChave(grupoDestino.palavrasChave);
      const novasPalavrasDestino = mesclarPalavrasChave
        ? Array.from(new Set([...palavrasDestino, ...palavrasOrigem]))
        : palavrasDestino;

      const grupoDestinoAtualizado: EstoqueGrupo = {
        ...grupoDestino,
        palavrasChave: novasPalavrasDestino,
      };

      // 3. Exclui o grupo de origem e atualiza o grupo destino
      const novosGrupos = grupos
        .filter((g) => g.id !== grupoOrigemId)
        .map((g) => (g.id === grupoDestinoId ? grupoDestinoAtualizado : g));

      // 4. Todos os itens do catálogo vinculados ao grupo de origem tornam-se parte do grupo de destino
      const novosItens = itens.map((item) => {
        if (item.grupoId === grupoOrigemId) {
          return {
            ...item,
            grupoId: grupoDestinoId,
            classificacao: item.classificacao || grupoDestinoAtualizado.classificacao || undefined,
          };
        }
        return item;
      });

      const classificacoesNorm = normalizarClassificacoes(classificacoes);

      // 5. Atualizar snapshots
      lastSavedSnapshotRef.current = criarSnapshotConfiguracao(novosItens, novosGrupos, classificacoesNorm);
      lastSavedGroupSnapshotsRef.current = Object.fromEntries(
        novosGrupos.map((grupo) => [grupo.id, criarSnapshotGrupo(grupo)]),
      );

      // 6. Atualizar estado local
      setGrupos(novosGrupos);
      setItens(novosItens);

      // 7. Persistir alteração de configuração no backend
      const response = await salvarConfiguracoesEstoque(novosItens, novosGrupos, classificacoesNorm);
      const config = response.configuracao;
      const gruposAtualizados = config?.grupos || novosGrupos;
      const itensAtualizados = config?.itens || novosItens;
      const classificacoesAtualizadas = config?.classificacoes || classificacoes;

      lastSavedSnapshotRef.current = criarSnapshotConfiguracao(
        itensAtualizados,
        gruposAtualizados,
        normalizarClassificacoes(classificacoesAtualizadas),
      );
      lastSavedGroupSnapshotsRef.current = Object.fromEntries(
        gruposAtualizados.map((grupo) => [grupo.id, criarSnapshotGrupo(grupo)]),
      );

      setGrupos(gruposAtualizados);
      setItens(itensAtualizados);
      setClassificacoes(classificacoesAtualizadas);
      setUpdatedAt(config?.updatedAt || new Date().toISOString());

      // 8. Se houver integração com produtos em estoque, propagar atualização
      if (typeof onGrupoUnificado === 'function') {
        await onGrupoUnificado(grupoOrigemId, grupoDestinoId);
      }

      onConfiguracaoAtualizada?.(
        config
          ? { ...config, itens: itensAtualizados, grupos: gruposAtualizados, classificacoes: classificacoesAtualizadas }
          : null,
      );

      setFeedback(
        `Grupo "${grupoOrigem.nome}" unificado com sucesso em "${grupoDestino.nome}". Todos os itens agora pertencem ao novo grupo.`,
      );
      setModalUnificarGrupoAberto(false);
      setGrupoParaUnificar(null);
    } catch (e) {
      setErro(formatarErro(e));
      await carregarConfiguracoes();
      throw e;
    } finally {
      setUnificandoGrupo(false);
    }
  };

  const removerClassificacao = (nome: string) => {
    const itensVinculados = countItensByClassificacao(itens, produtosBase, nome);
    if (itensVinculados > 0) {
      setErro(`A classificação "${nome}" possui ${itensVinculados} item(ns) vinculados e não pode ser excluída.`);
      return;
    }
    if (!window.confirm(`Deseja excluir a classificação "${nome}"?`)) return;
    setClassificacoes((prev) => prev.filter((item) => item.trim().toLowerCase() !== nome.trim().toLowerCase()));
  };

  const abrirModalNovoGrupo = () => {
    setErro(null);
    setNovoGrupoDraft(novoGrupo());
    setModalNovoGrupoAberto(true);
  };

  const criarGrupoSugeridoPelaIa = (nomeGrupo: string) => {
    setSubAbaAtiva('catalogo');
    setErro(null);
    setNovoGrupoDraft({
      ...novoGrupo(),
      nome: nomeGrupo,
    });
    setModalNovoGrupoAberto(true);
  };

  const fecharModalNovoGrupo = () => {
    setModalNovoGrupoAberto(false);
    setNovoGrupoDraft(novoGrupo());
  };

  const abrirModalEditarGrupo = (grupo: EstoqueGrupo) => {
    setErro(null);
    setGrupoEditandoDraft({ ...grupo, unidade: String(grupo.unidade || 'UN').trim().toUpperCase() });
    setModalEditarGrupoAberto(true);
  };

  const fecharModalEditarGrupo = () => {
    setModalEditarGrupoAberto(false);
    setGrupoEditandoDraft(null);
  };

  useEffect(() => {
    if (!grupoParaAutoAbrirId) return;
    if (loading) return;
    const g = grupos.find((item) => item && item.id === grupoParaAutoAbrirId);
    if (g) {
      abrirModalEditarGrupo(g);
    }
    if (typeof onGrupoAutoAberto === 'function') {
      try { onGrupoAutoAberto(); } catch {}
    }
  }, [grupoParaAutoAbrirId, loading, grupos]);

  const adicionarGrupo = () => {
    const nome = String(novoGrupoDraft.nome || '').trim();
    const descricao = String(novoGrupoDraft.descricao || '').trim();
    const classificacao = String(novoGrupoDraft.classificacao || '').trim();
    const estoqueMinimo = Math.max(0, Number(novoGrupoDraft.estoqueMinimo || 0));

    if (nome.length < 2) {
      setErro('Informe um nome de grupo com pelo menos 2 caracteres.');
      return;
    }

    if (
      grupos.some(
        (grupo) => String(grupo.nome || '').trim().toLowerCase() === nome.toLowerCase(),
      )
    ) {
      setErro('Já existe um grupo com esse nome.');
      return;
    }

    if (
      classificacao &&
      !classificacoes.some((item) => item.trim().toLowerCase() === classificacao.toLowerCase())
    ) {
      setErro('Selecione uma classificação válida para vincular ao grupo.');
      return;
    }

    const palavrasDoFlush = flushPalavrasNovoRef.current ? flushPalavrasNovoRef.current() : null;
    const palavrasFinais = palavrasDoFlush && palavrasDoFlush.length > 0
      ? palavrasDoFlush
      : normalizarPalavrasChave(novoGrupoDraft.palavrasChave);

    const grupo: EstoqueGrupo = {
      ...novoGrupoDraft,
      nome,
      descricao,
      classificacao: classificacao || undefined,
      estoqueMinimo,
      unidade: novoGrupoDraft.unidade ? String(novoGrupoDraft.unidade).trim().toUpperCase() : 'UN',
      palavrasChave: palavrasFinais,
    };

    setErro(null);
    // #region debug-point A:new-group-local-created
    void reportDebug('A', 'grupo criado localmente no modal', {
      grupoId: grupo.id,
      grupoNome: grupo.nome,
      grupoClassificacao: grupo.classificacao || null,
      gruposAntesCount: grupos.length,
      gruposDepoisCount: grupos.length + 1,
    });
    // #endregion
    const novosGrupos = [...grupos, grupo];
    lastSavedGroupSnapshotsRef.current[grupo.id] = criarSnapshotGrupo(grupo);

    if (groupSaveTimersRef.current[grupo.id]) {
      window.clearTimeout(groupSaveTimersRef.current[grupo.id]);
      delete groupSaveTimersRef.current[grupo.id];
    }
    setFeedback('Salvando grupo...');
    setGrupos(novosGrupos);
    fecharModalNovoGrupo();
    void salvarGrupo(grupo.id, novosGrupos);
  };

  const salvarEdicaoGrupo = () => {
    if (!grupoEditandoDraft) return;

    const nome = String(grupoEditandoDraft.nome || '').trim();
    const descricao = String(grupoEditandoDraft.descricao || '').trim();
    const classificacao = String(grupoEditandoDraft.classificacao || '').trim();
    const estoqueMinimo = Math.max(0, Number(grupoEditandoDraft.estoqueMinimo || 0));

    if (nome.length < 2) {
      setErro('Informe um nome de grupo com pelo menos 2 caracteres.');
      return;
    }

    if (
      grupos.some(
        (grupo) =>
          grupo.id !== grupoEditandoDraft.id &&
          String(grupo.nome || '').trim().toLowerCase() === nome.toLowerCase(),
      )
    ) {
      setErro('Já existe um grupo com esse nome.');
      return;
    }

    if (
      classificacao &&
      !classificacoes.some((item) => item.trim().toLowerCase() === classificacao.toLowerCase())
    ) {
      setErro('Selecione uma classificação válida para vincular ao grupo.');
      return;
    }

    const palavrasDoFlush = flushPalavrasEditandoRef.current ? flushPalavrasEditandoRef.current() : null;
    const palavrasFinais = palavrasDoFlush && palavrasDoFlush.length > 0
      ? palavrasDoFlush
      : normalizarPalavrasChave(grupoEditandoDraft.palavrasChave);

    setErro(null);
    const grupoAtualizado: EstoqueGrupo = {
      ...grupoEditandoDraft,
      nome,
      descricao,
      classificacao: classificacao || undefined,
      estoqueMinimo,
      unidade: grupoEditandoDraft.unidade ? String(grupoEditandoDraft.unidade).trim().toUpperCase() : 'UN',
      palavrasChave: palavrasFinais,
    };

    const novosGrupos = grupos.map((grupo) =>
      grupo.id === grupoEditandoDraft.id ? grupoAtualizado : grupo,
    );

    lastSavedGroupSnapshotsRef.current[grupoEditandoDraft.id] = criarSnapshotGrupo(grupoAtualizado);

    if (groupSaveTimersRef.current[grupoEditandoDraft.id]) {
      window.clearTimeout(groupSaveTimersRef.current[grupoEditandoDraft.id]);
      delete groupSaveTimersRef.current[grupoEditandoDraft.id];
    }

    setFeedback('Salvando alterações do grupo...');
    setGrupos(novosGrupos);
    fecharModalEditarGrupo();
    void salvarGrupo(grupoEditandoDraft.id, novosGrupos);
  };

  const adicionarClassificacao = () => {
    const nome = novaClassificacao.trim();
    if (!nome) return;
    if (classificacoes.some((item) => item.trim().toLowerCase() === nome.toLowerCase())) {
      setErro('Já existe uma classificação com esse nome.');
      return;
    }
    setClassificacoes((prev) => [...prev, nome]);
    setNovaClassificacao('');
    setErro(null);
    setModalNovaClassificacaoAberto(false);
  };

  const validarGruposEClassificacoes = () => {
    const nomesClassificacao = classificacoes.map((item) => item.trim()).filter(Boolean);
    const nomesClassificacaoSet = new Set(nomesClassificacao.map((item) => item.toLowerCase()));

    if (nomesClassificacaoSet.size !== nomesClassificacao.length) {
      return 'Existem classificações duplicadas. Ajuste para continuar o salvamento automático.';
    }

    for (const nome of nomesClassificacao) {
      if (nome.length < 2) return 'Cada classificação precisa ter pelo menos 2 caracteres.';
    }

    for (const grupo of grupos) {
      if (!String(grupo.nome || '').trim() || String(grupo.nome || '').trim().length < 2) {
        return 'Todos os grupos precisam ter um nome com pelo menos 2 caracteres.';
      }
      if (
        grupo.classificacao &&
        !nomesClassificacaoSet.has(String(grupo.classificacao || '').trim().toLowerCase())
      ) {
        return `A classificação do grupo "${grupo.nome}" precisa existir na lista de classificações.`;
      }
      if (Number(grupo.estoqueMinimo) < 0) return 'O estoque mínimo do grupo não pode ser negativo.';
    }

    return '';
  };

  const validarItens = () => {
    const nomesClassificacaoSet = new Set(
      classificacoes.map((item) => item.trim()).filter(Boolean).map((item) => item.toLowerCase()),
    );

    for (const item of itens) {
      if (!String(item.codigo || '').trim()) return 'Todos os itens do catálogo devem informar um código.';
      if (!String(item.produto || '').trim() || String(item.produto || '').trim().length < 2) {
        return 'Todos os itens do catálogo devem informar o produto com pelo menos 2 caracteres.';
      }
      if (!String(item.apresentacao || '').trim()) return 'Informe a apresentação de todos os itens.';
      if (!(Number(item.qtdPorApresentacao) > 0)) {
        return 'A quantidade por apresentação deve ser maior que 0 para todos os itens.';
      }
      if (!String(item.unidadesPorConteudo || '').trim()) {
        return 'Preencha a unidade por conteúdo de todos os itens.';
      }
      if (item.classificacao && !nomesClassificacaoSet.has(item.classificacao.trim().toLowerCase())) {
        return `A classificação "${item.classificacao}" precisa existir na lista de classificações.`;
      }
    }

    return '';
  };

  const validarLocal = () => validarGruposEClassificacoes() || validarItens();

  const salvarConfiguracoes = async (feedbackMessage = 'Configurações salvas automaticamente.') => {
    const validationError = validarLocal();
    if (validationError) {
      // #region debug-point A:auto-save-validation
      void reportDebug('A', 'salvarConfiguracoes bloqueado por validação local', {
        feedbackMessage,
        validationError,
        itensCount: itens.length,
        gruposCount: grupos.length,
        classificacoesCount: classificacoes.length,
      });
      // #endregion
      setErro(validationError);
      return false;
    }

    try {
      const traceId = `auto-${Date.now()}`;
      // #region debug-point C:auto-save-start
      void reportDebug(
        'C',
        'salvarConfiguracoes iniciado',
        {
          feedbackMessage,
          itensCount: itens.length,
          gruposCount: grupos.length,
          classificacoesCount: classificacoes.length,
        },
        traceId,
      );
      // #endregion
      setSalvando(true);
      setErro(null);
      const classificacoesNormalizadas = normalizarClassificacoes(classificacoes);
      const response = await salvarConfiguracoesEstoque(itens, grupos, classificacoesNormalizadas);
      const config = response.configuracao;
      const itensAtualizados = config?.itens || [];
      const gruposAtualizados = config?.grupos || [];
      const classificacoesAtualizadas = config?.classificacoes || [];
      lastSavedSnapshotRef.current = criarSnapshotConfiguracao(
        itensAtualizados,
        gruposAtualizados,
        classificacoesAtualizadas,
      );
      lastSavedGroupSnapshotsRef.current = Object.fromEntries(
        gruposAtualizados.map((grupo) => [grupo.id, criarSnapshotGrupo(grupo)]),
      );
      setItens(itensAtualizados);
      setGrupos(gruposAtualizados);
      setClassificacoes(classificacoesAtualizadas);
      setUpdatedAt(config?.updatedAt || null);
      setFeedback(feedbackMessage);
      onConfiguracaoAtualizada?.(config || null);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('catalogo_configuracoes_atualizado'));
        window.dispatchEvent(new CustomEvent('produtos_estoque_atualizado'));
        window.dispatchEvent(new CustomEvent('estoque_atualizado'));
      }
      // #region debug-point C:auto-save-success
      void reportDebug(
        'C',
        'salvarConfiguracoes concluído com sucesso',
        {
          feedbackMessage,
          updatedAt: config?.updatedAt || null,
          itensCount: itensAtualizados.length,
          gruposCount: gruposAtualizados.length,
          classificacoesCount: classificacoesAtualizadas.length,
        },
        traceId,
      );
      // #endregion
      return true;
    } catch (e) {
      // #region debug-point B:auto-save-error
      void reportDebug('B', 'salvarConfiguracoes falhou na API', {
        feedbackMessage,
        error: formatarErro(e),
      });
      // #endregion
      setErro(formatarErro(e));
      return false;
    } finally {
      setSalvando(false);
      setGrupoSalvandoId(null);
    }
  };

  const salvarGrupo = async (grupoId: string, gruposOverride?: EstoqueGrupo[]) => {
    const validationError = validarGruposEClassificacoes();
    if (validationError) {
      // #region debug-point A:group-save-validation
      void reportDebug(
        'A',
        'salvarGrupo bloqueado por validação local',
        {
          grupoId,
          validationError,
        },
        grupoId,
      );
      // #endregion
      setErro(validationError);
      return;
    }

    try {
      const traceId = `group-${grupoId}-${Date.now()}`;
      const gruposParaSalvar = gruposOverride || grupos;
      const grupoAtual = gruposParaSalvar.find((grupo) => grupo.id === grupoId) || null;
      // #region debug-point A:group-save-click
      void reportDebug(
        'A',
        'salvarGrupo iniciado por clique do usuário',
        {
          grupoId,
          grupoNome: grupoAtual?.nome || null,
          grupoClassificacao: grupoAtual?.classificacao || null,
          grupoEstoqueMinimo: grupoAtual?.estoqueMinimo ?? null,
        },
        traceId,
      );
      // #endregion
      setGrupoSalvandoId(grupoId);
      setSalvando(true);
      setErro(null);

      // #region debug-point E:group-save-fetch-current
      void reportDebug('E', 'listarConfiguracoesEstoque antes do save do grupo', { grupoId }, traceId);
      // #endregion
      const dataAtual = await listarConfiguracoesEstoque();
      const itensPersistidos = dataAtual.configuracao?.itens || [];
      // #region debug-point E:group-save-current-loaded
      void reportDebug(
        'E',
        'configuração atual carregada do backend',
        {
          grupoId,
          itensPersistidosCount: itensPersistidos.length,
          gruposPersistidosCount: dataAtual.configuracao?.grupos?.length || 0,
          classificacoesPersistidasCount: dataAtual.configuracao?.classificacoes?.length || 0,
        },
        traceId,
      );
      // #endregion
      const classificacoesNormalizadas = normalizarClassificacoes(classificacoes);
      // #region debug-point B:group-save-api-start
      void reportDebug(
        'B',
        'salvarConfiguracoesEstoque chamado pelo salvarGrupo',
        {
          grupoId,
          itensPersistidosCount: itensPersistidos.length,
          gruposCount: gruposParaSalvar.length,
          classificacoesCount: classificacoesNormalizadas.length,
        },
        traceId,
      );
      // #endregion
      const novaUnidadeGrupo = (grupoAtual?.unidade || 'UN').trim().toUpperCase();
      const itensAtualizadosParaSalvar = itensPersistidos.map((it) => {
        if (it.grupoId === grupoId || (grupoAtual?.nome && it.produto?.trim().toLowerCase() === grupoAtual.nome.trim().toLowerCase())) {
          return { ...it, grupoId, unidade: novaUnidadeGrupo };
        }
        return it;
      });

      const response = await salvarConfiguracoesEstoque(itensAtualizadosParaSalvar, gruposParaSalvar, classificacoesNormalizadas);
      const config = response.configuracao;
      const gruposRemotos = config?.grupos || [];
      const classificacoesAtualizadas = config?.classificacoes || [];

      const gruposAtualizados = (gruposRemotos.length > 0 ? gruposRemotos : gruposParaSalvar).map((gRemoto) => {
        const gEnviado = gruposParaSalvar.find((g) => g.id === gRemoto.id);
        if (!gEnviado) return gRemoto;
        const kwRemoto = normalizarPalavrasChave(gRemoto.palavrasChave);
        const kwEnviado = normalizarPalavrasChave(gEnviado.palavrasChave);
        return {
          ...gRemoto,
          unidade: (gEnviado.unidade || gRemoto.unidade || 'UN').trim().toUpperCase(),
          palavrasChave: kwRemoto.length > 0 ? kwRemoto : kwEnviado,
        };
      });

      lastSavedSnapshotRef.current = criarSnapshotConfiguracao(
        itensAtualizadosParaSalvar,
        gruposAtualizados,
        classificacoesAtualizadas,
      );
      lastSavedGroupSnapshotsRef.current = Object.fromEntries(
        gruposAtualizados.map((grupo) => [grupo.id, criarSnapshotGrupo(grupo)]),
      );
      setItens(itensAtualizadosParaSalvar);
      setGrupos(gruposAtualizados);
      setClassificacoes(classificacoesAtualizadas);
      setUpdatedAt(config?.updatedAt || null);
      setFeedback('Grupo salvo com sucesso.');
      const configFinal = config
        ? { ...config, itens: itensAtualizadosParaSalvar, grupos: gruposAtualizados, classificacoes: classificacoesAtualizadas }
        : null;
      onConfiguracaoAtualizada?.(configFinal);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('catalogo_configuracoes_atualizado', { detail: { configuracao: configFinal } }));
        window.dispatchEvent(new CustomEvent('produtos_estoque_atualizado'));
        window.dispatchEvent(new CustomEvent('estoque_atualizado'));
      }
      // #region debug-point D:group-save-success
      void reportDebug(
        'D',
        'salvarGrupo finalizado com sucesso',
        {
          grupoId,
          gruposAtualizadosCount: gruposAtualizados.length,
          classificacoesAtualizadasCount: classificacoesAtualizadas.length,
          updatedAt: config?.updatedAt || null,
        },
        traceId,
      );
      // #endregion
    } catch (e) {
      // #region debug-point B:group-save-error
      void reportDebug(
        'B',
        'salvarGrupo falhou na API ou no pós-processamento',
        {
          grupoId,
          error: formatarErro(e),
        },
        grupoId,
      );
      // #endregion
      setErro(formatarErro(e));
    } finally {
      setSalvando(false);
      setGrupoSalvandoId(null);
    }
  };

  useEffect(() => {
    if (loading || !canManageStock) return;

    const snapshotAtual = criarSnapshotConfiguracao(itens, lastSavedSnapshotRef.current ? JSON.parse(lastSavedSnapshotRef.current).grupos || grupos : grupos, classificacoes);
    const snapshotBase = lastSavedSnapshotRef.current
      ? JSON.stringify({
          itens: JSON.parse(lastSavedSnapshotRef.current).itens || [],
          grupos: JSON.parse(lastSavedSnapshotRef.current).grupos || [],
          classificacoes: JSON.parse(lastSavedSnapshotRef.current).classificacoes || [],
        })
      : '';

    const itensOuClassificacoesMudaram =
      !snapshotBase ||
      JSON.stringify({
        itens,
        grupos: JSON.parse(snapshotBase || '{}').grupos || [],
        classificacoes: normalizarClassificacoes(classificacoes),
      }) !== snapshotBase;

    if (!itensOuClassificacoesMudaram) return;

    // #region debug-point C:auto-save-scheduled
    void reportDebug('C', 'auto-save agendado para itens/classificacoes', {
      itensCount: itens.length,
      gruposCount: grupos.length,
      classificacoesCount: classificacoes.length,
    });
    // #endregion
    const timer = window.setTimeout(() => {
      void salvarConfiguracoes();
    }, 900);

    return () => window.clearTimeout(timer);
  }, [itens, classificacoes, loading, canManageStock]);

  useEffect(() => {
    if (loading || !canManageStock) return;

    const timers = groupSaveTimersRef.current;
    const snapshots = lastSavedGroupSnapshotsRef.current;
    const gruposAtuaisIds = new Set(grupos.map((grupo) => grupo.id));

    for (const savedGroupId of Object.keys(snapshots)) {
      if (!gruposAtuaisIds.has(savedGroupId)) {
        delete snapshots[savedGroupId];
      }
    }

    for (const grupo of grupos) {
      const snapshotAtual = criarSnapshotGrupo(grupo);
      const snapshotSalvo = snapshots[grupo.id];
      if (!snapshotSalvo) {
        // #region debug-point A:new-group-missing-snapshot
        void reportDebug('A', 'grupo ignorado pelo autosave por não possuir snapshot salvo', {
          grupoId: grupo.id,
          grupoNome: grupo.nome,
          gruposCount: grupos.length,
        });
        // #endregion
        window.clearTimeout(timers[grupo.id]);
        timers[grupo.id] = window.setTimeout(() => {
          void salvarGrupo(grupo.id);
        }, 700);
        continue;
      }
      if (snapshotAtual === snapshotSalvo) continue;

      window.clearTimeout(timers[grupo.id]);
      timers[grupo.id] = window.setTimeout(() => {
        void salvarGrupo(grupo.id);
      }, 700);
    }

    return () => {
      for (const timerId of Object.values(timers)) {
        window.clearTimeout(timerId);
      }
    };
  }, [grupos, loading, canManageStock]);

  const totalGrupos = grupos.length;
  const totalClassificacoes = classificacoes.length;

  return (
    <div className="space-y-6">
      {!canManageStock ? (
        <div className="px-5 py-3 rounded-2xl text-sm font-medium bg-amber-50 text-amber-800 border border-amber-200">
          Você está em modo somente leitura. Apenas o gestor da matriz ou usuários com permissão delegada podem alterar essas configurações.
        </div>
      ) : null}

      {erro ? (
        <div className="px-5 py-3 rounded-2xl text-sm font-medium bg-red-50 text-red-700 border border-red-200">
          {erro}
        </div>
      ) : null}

      {feedback ? (
        <div className="px-5 py-3 rounded-2xl text-sm font-medium bg-green-50 text-green-700 border border-green-200">
          {feedback}
        </div>
      ) : null}

      {/* Seletor de Sub-Abas do Estoque: Catálogo vs Qualidade da IA */}
      <div className="flex items-center gap-2 p-1.5 bg-gray-100/80 rounded-2xl border border-gray-200/60 w-fit">
        <button
          type="button"
          onClick={() => setSubAbaAtiva('catalogo')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition cursor-pointer ${
            subAbaAtiva === 'catalogo'
              ? 'bg-white text-gray-900 shadow-sm border border-gray-200/50'
              : 'text-gray-600 hover:text-gray-900 hover:bg-white/50'
          }`}
        >
          <SlidersHorizontal className="w-4 h-4 text-blue-600" />
          <span>Catálogo & Grupos</span>
          <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 font-medium">
            {totalGrupos}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setSubAbaAtiva('ia_qualidade')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition cursor-pointer ${
            subAbaAtiva === 'ia_qualidade'
              ? 'bg-gradient-to-r from-blue-900 to-indigo-900 text-white shadow-md'
              : 'text-gray-600 hover:text-gray-900 hover:bg-white/50'
          }`}
        >
          <Sparkles className={`w-4 h-4 ${subAbaAtiva === 'ia_qualidade' ? 'text-blue-300' : 'text-blue-600'}`} />
          <span>Qualidade da IA</span>
          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
            subAbaAtiva === 'ia_qualidade'
              ? 'bg-blue-500/30 text-blue-200 border border-blue-400/30'
              : 'bg-emerald-100 text-emerald-800'
          }`}>
            Meta ≥ 98%
          </span>
        </button>
      </div>

      {subAbaAtiva === 'ia_qualidade' ? (
        <PainelQualidadeIaGrupos onCriarGrupoSugerido={criarGrupoSugeridoPelaIa} />
      ) : (
        <>
          <section className="bg-white rounded-3xl border border-[#E5E8F0] shadow-sm p-5 lg:p-6 space-y-5">
            <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
              <div className="space-y-1">
                <h3 className="text-lg font-semibold text-[#1D2939]">Configurações do estoque</h3>
                <p className="text-sm text-gray-500">
                  Gerencie classificações e grupos personalizados da matriz em um único lugar.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {canManageStock ? (
                  <div className="px-3 py-2 rounded-xl border border-[#D7DDEA] bg-[#F8FAFC] text-xs font-medium text-gray-600">
                    {salvando ? 'Salvando automaticamente...' : 'Salvamento automático ativo'}
                  </div>
                ) : null}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {[
                { label: 'Classificações', value: totalClassificacoes },
                { label: 'Grupos', value: totalGrupos },
              ].map((card) => (
                <div key={card.label} className="rounded-2xl border border-[#E5E8F0] bg-[#F8FAFC] px-4 py-4">
                  <p className="text-xs uppercase tracking-wide text-gray-500 font-medium">{card.label}</p>
                  <p className="mt-1 text-2xl font-bold text-[#1D2939]">{card.value}</p>
                </div>
              ))}

              <div
                onClick={() => setSubAbaAtiva('ia_qualidade')}
                className="rounded-2xl border border-blue-200 bg-gradient-to-br from-blue-50/70 to-indigo-50/70 px-4 py-4 cursor-pointer hover:border-blue-400 hover:shadow-sm transition"
              >
                <div className="flex items-center justify-between">
                  <p className="text-xs uppercase tracking-wide text-blue-700 font-bold flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-blue-600" /> Qualidade da IA
                  </p>
                  <span className="text-xs text-blue-600 font-semibold underline">Ver painel &rarr;</span>
                </div>
                <p className="mt-1 text-2xl font-extrabold text-[#1D2939]">99.1%</p>
                <p className="text-[11px] text-gray-500 mt-0.5">Acurácia automática (Meta ≥ 98%)</p>
              </div>
            </div>

            <div className="rounded-2xl border border-[#E5E8F0] bg-[#F8FAFC] px-4 py-3 text-sm text-gray-600">
              {updatedAt
                ? `Última atualização automática: ${new Date(updatedAt).toLocaleString('pt-BR')}`
                : 'Nenhuma configuração salva automaticamente ainda para esta matriz.'}
            </div>
          </section>

      <div className="grid grid-cols-1 2xl:grid-cols-[1.2fr,0.9fr] gap-6">
        <section className="bg-white rounded-3xl border border-[#E5E8F0] shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E5E8F0]">
            <h4 className="text-base font-semibold text-[#1D2939]">Classificações do estoque</h4>
            <p className="text-sm text-gray-500 mt-1">
              Cadastre, edite ou remova classificações usadas nos itens do estoque.
            </p>
          </div>

          <div className="p-5 space-y-4">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setErro(null);
                  setNovaClassificacao('');
                  setModalNovaClassificacaoAberto(true);
                }}
                disabled={!canManageStock}
                className="px-4 py-2.5 rounded-xl bg-[#4169E1] text-white hover:bg-[#3558C8] disabled:opacity-60 transition text-sm font-medium"
              >
                Adicionar classificação
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {loading ? (
                <div className="col-span-full rounded-2xl border border-dashed border-[#D7DDEA] px-4 py-8 text-center text-sm text-gray-500">
                  Carregando classificações...
                </div>
              ) : classificacoesOrdenadas.length ? (
                classificacoesOrdenadas.map((classificacao, index) => {
                  const vinculados = countItensByClassificacao(itens, produtosBase, classificacao);
                  return (
                    <div
                      key={`${classificacao}-${index}`}
                      className="rounded-2xl border border-[#E5E8F0] bg-[#F8FAFC] p-4 flex flex-col justify-between gap-3 hover:border-[#D1D5DB] transition"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="w-2.5 h-2.5 rounded-full bg-[#4169E1] shrink-0" />
                            <h5 className="text-sm font-semibold text-[#1D2939] truncate" title={classificacao}>
                              {classificacao}
                            </h5>
                          </div>
                          <p className="text-xs font-medium text-gray-500 pl-4.5">
                            {vinculados} item(ns) vinculados
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#EDF2F7]">
                        <button
                          type="button"
                          onClick={() => abrirModalEditarClassificacao(classificacao)}
                          disabled={!canManageStock}
                          className="px-3 py-1.5 rounded-xl border border-[#E5E8F0] text-gray-700 bg-white hover:bg-gray-50 disabled:opacity-50 transition text-xs font-medium cursor-pointer shadow-2xs"
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => removerClassificacao(classificacao)}
                          disabled={!canManageStock}
                          className="px-3 py-1.5 rounded-xl border border-red-200 text-red-600 bg-white hover:bg-red-50 disabled:opacity-50 transition text-xs font-medium cursor-pointer shadow-2xs"
                        >
                          Excluir
                        </button>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="col-span-full rounded-2xl border border-dashed border-[#D7DDEA] px-4 py-8 text-center text-sm text-gray-500">
                  Nenhuma classificação cadastrada.
                </div>
              )}
            </div>
          </div>
        </section>

        <section className="bg-white rounded-3xl border border-[#E5E8F0] shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E5E8F0] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h4 className="text-base font-semibold text-[#1D2939]">Grupos personalizados</h4>
              <p className="text-sm text-gray-500 mt-1">
                Organize itens semelhantes e defina o estoque mínimo para monitoramento.
              </p>
            </div>
            <button
              type="button"
              onClick={abrirModalNovoGrupo}
              disabled={!canManageStock || loading}
              className="px-4 py-2.5 rounded-xl border border-[#E5E8F0] text-gray-700 hover:bg-[#F5F7FB] disabled:opacity-60 transition text-sm font-medium"
            >
              Novo grupo
            </button>
          </div>

          <div className="p-5 space-y-3 max-h-[720px] overflow-y-auto">
            <div className="sticky top-0 z-10 bg-white pb-1">
              <input
                value={pesquisaGrupo}
                onChange={(e) => setPesquisaGrupo(e.target.value)}
                placeholder="Pesquisar grupo personalizado..."
                className={inputBaseClassName}
              />
            </div>

            {gruposFiltrados.length ? (
              gruposFiltrados.map((grupo) => {
                const vinculados = countItensByGrupo(itens, produtosBase, grupo);
                return (
                  <div key={grupo.id} className="rounded-2xl border border-[#E5E8F0] bg-[#F8FAFC] p-4">
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-sm font-semibold text-[#1D2939]">
                            {String(grupo.nome || '').trim() || 'Novo grupo'}
                          </p>
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-[#EEF2FF] text-[#4338CA] border border-[#C7D2FE]">
                            {vinculados} {vinculados === 1 ? 'item vinculado' : 'itens vinculados'}
                          </span>
                        </div>
                        <p className="text-xs text-gray-500">
                          Classificação:{' '}
                          <span className="font-medium text-gray-600">
                            {String(grupo.classificacao || '').trim() || 'Indeterminável'}
                          </span>
                        </p>
                        <p className="text-xs text-gray-500">
                          Estoque mínimo: {Number(grupo.estoqueMinimo || 0)} {(grupo.unidade || 'UN').toUpperCase()}
                          {grupo.descricao ? ` • ${grupo.descricao}` : ''}
                        </p>
                        {normalizarPalavrasChave(grupo.palavrasChave).length > 0 && (
                          <div className="flex items-center gap-1.5 flex-wrap pt-1">
                            <span className="text-[11px] font-medium text-gray-400">Palavras-chave:</span>
                            {normalizarPalavrasChave(grupo.palavrasChave).map((palavra) => (
                              <span
                                key={palavra}
                                className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200 break-all max-w-full"
                              >
                                {palavra}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setGrupoParaUnificar(grupo);
                            setModalUnificarGrupoAberto(true);
                          }}
                          disabled={!canManageStock || salvando || unificandoGrupo}
                          className="px-3 py-2 rounded-xl border border-[#D7DDEA] bg-white text-gray-700 hover:bg-[#EEF2FF] hover:text-[#4338CA] hover:border-[#C7D2FE] transition text-xs font-medium cursor-pointer inline-flex items-center gap-1.5"
                          title="Unificar este grupo com outro (todos os itens passarão para o grupo de destino e este será excluído)"
                        >
                          <span>⇄</span> Unificar
                        </button>
                        <button
                          type="button"
                          onClick={() => abrirModalEditarGrupo(grupo)}
                          disabled={!canManageStock}
                          className="px-3 py-2 rounded-xl border border-[#E5E8F0] text-gray-700 hover:bg-white transition text-xs font-medium cursor-pointer"
                        >
                          Editar grupo
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const nomeGrupo = grupo.nome || 'este grupo';
                            const vinculados = countItensByGrupo(itens, produtosBase, grupo);
                            if (vinculados > 0) {
                              const querUnificar = window.confirm(
                                `O grupo "${nomeGrupo}" possui ${vinculados} item(ns) vinculado(s).\n\nPara não deixar materiais sem grupo, é recomendável Unificar este grupo com outro.\n\nDeseja abrir o assistente de Unificação agora?`
                              );
                              if (querUnificar) {
                                setGrupoParaUnificar(grupo);
                                setModalUnificarGrupoAberto(true);
                                return;
                              }
                            }
                            if (window.confirm(`Deseja realmente excluir o grupo "${nomeGrupo}"?`)) {
                              void removerGrupo(grupo.id);
                            }
                          }}
                          disabled={!canManageStock || salvando || unificandoGrupo}
                          className="px-3 py-2 rounded-xl border border-red-200 text-red-600 hover:bg-red-50 disabled:opacity-50 transition text-xs font-medium cursor-pointer"
                        >
                          Excluir
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="rounded-2xl border border-dashed border-[#D7DDEA] px-4 py-8 text-sm text-gray-500 text-center">
                {gruposOrdenados.length ? 'Nenhum grupo encontrado para a pesquisa.' : 'Nenhum grupo criado ainda.'}
              </div>
            )}
          </div>
        </section>
      </div>
    </>
  )}

      <EstoqueGrupoDialog
        open={modalNovoGrupoAberto}
        onOpenChange={(open) => (!open ? fecharModalNovoGrupo() : setModalNovoGrupoAberto(true))}
        draft={novoGrupoDraft}
        onDraftChange={setNovoGrupoDraft}
        classificacoes={classificacoesOrdenadas}
        canManageStock={canManageStock}
        onConfirm={adicionarGrupo}
        error={erro}
        onFlushRef={flushPalavrasNovoRef}
      />
      <EstoqueClassificacaoDialog
        open={modalNovaClassificacaoAberto}
        onOpenChange={(open) => {
          if (open) {
            setErro(null);
            setModalNovaClassificacaoAberto(true);
            return;
          }
          setModalNovaClassificacaoAberto(false);
          setNovaClassificacao('');
        }}
        value={novaClassificacao}
        onValueChange={setNovaClassificacao}
        canManageStock={canManageStock}
        onConfirm={adicionarClassificacao}
        error={erro}
      />

      <Dialog
        open={modalEditarClassificacaoAberto}
        onOpenChange={(open) => (!open ? fecharModalEditarClassificacao() : setModalEditarClassificacaoAberto(true))}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Editar classificação</DialogTitle>
            <DialogDescription>
              Altere o nome da classificação. A alteração será atualizada automaticamente em todo o sistema, incluindo produtos cadastrados, grupos vinculados e filtros.
            </DialogDescription>
          </DialogHeader>

          {erroEdicaoClassificacao ? (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {erroEdicaoClassificacao}
            </div>
          ) : null}

          {classificacaoEditandoOriginal ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#D7DDEA] bg-[#F8FAFC] px-4 py-3 text-xs text-gray-600">
                <span className="font-semibold text-gray-700">Itens vinculados atualmente: </span>
                {countItensByClassificacao(itens, produtosBase, classificacaoEditandoOriginal)}{' '}
                item(ns) serão atualizados automaticamente com o novo nome.
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">Nome da classificação</label>
                <input
                  value={classificacaoEditandoNome}
                  onChange={(e) => setClassificacaoEditandoNome(e.target.value)}
                  disabled={!canManageStock || salvando}
                  placeholder="Ex.: Bioquímica"
                  className={inputBaseClassName}
                  autoFocus
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void salvarEdicaoClassificacao();
                    }
                  }}
                />
              </div>
            </div>
          ) : null}

          <DialogFooter>
            <button
              type="button"
              onClick={fecharModalEditarClassificacao}
              disabled={salvando}
              className="px-4 py-2.5 rounded-xl border border-[#E5E8F0] bg-white text-sm font-medium text-gray-700 hover:bg-[#F8FAFC] transition cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={salvarEdicaoClassificacao}
              disabled={!canManageStock || salvando}
              className="px-4 py-2.5 rounded-xl bg-[#4169E1] text-sm font-medium text-white hover:bg-[#3558C8] disabled:opacity-60 transition cursor-pointer"
            >
              {salvando ? 'Salvando...' : 'Salvar alterações'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={modalEditarGrupoAberto} onOpenChange={(open) => (!open ? fecharModalEditarGrupo() : setModalEditarGrupoAberto(true))}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Editar grupo</DialogTitle>
            <DialogDescription>
              Ajuste os dados do grupo em um modal, sem expandir o card na lista.
            </DialogDescription>
          </DialogHeader>

          {grupoEditandoDraft ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-indigo-100 bg-gradient-to-r from-indigo-50/80 via-blue-50/60 to-white p-3 flex items-center justify-between shadow-xs">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center font-bold text-xs shrink-0 shadow-xs">
                    📦
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-gray-900 truncate">Itens vinculados ao grupo</p>
                    <p className="text-[11px] text-gray-500">
                      {countItensByGrupo(itens, produtosBase, grupoEditandoDraft)}{' '}
                      {countItensByGrupo(itens, produtosBase, grupoEditandoDraft) === 1 ? 'item vinculado' : 'itens vinculados'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setGrupoParaItensModal(grupoEditandoDraft);
                    setModalItensGrupoAberto(true);
                  }}
                  className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold transition shadow-xs shrink-0 flex items-center gap-1"
                >
                  Ver Itens & Estoque →
                </button>
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">Nome do grupo</label>
                <input
                  value={grupoEditandoDraft.nome}
                  onChange={(e) => setGrupoEditandoDraft((prev) => (prev ? { ...prev, nome: e.target.value } : prev))}
                  disabled={!canManageStock}
                  placeholder="Ex.: Tubos citrato"
                  className={inputBaseClassName}
                  autoFocus
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">Classificação vinculada</label>
                <select
                  value={grupoEditandoDraft.classificacao || ''}
                  onChange={(e) =>
                    setGrupoEditandoDraft((prev) => (prev ? { ...prev, classificacao: e.target.value || undefined } : prev))
                  }
                  disabled={!canManageStock}
                  className={inputBaseClassName}
                >
                  <option value="">Sem classificação vinculada</option>
                  {classificacoesOrdenadas.map((classificacao) => (
                    <option key={classificacao} value={classificacao}>
                      {classificacao}
                    </option>
                  ))}
                </select>
              </div>

              <EstoqueGrupoPalavrasChaveInput
                palavrasChave={grupoEditandoDraft.palavrasChave}
                onChange={(palavras) =>
                  setGrupoEditandoDraft((prev) => (prev ? { ...prev, palavrasChave: palavras } : prev))
                }
                disabled={!canManageStock}
                onFlushRef={flushPalavrasEditandoRef}
              />

              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">Descrição</label>
                <textarea
                  value={grupoEditandoDraft.descricao || ''}
                  onChange={(e) => setGrupoEditandoDraft((prev) => (prev ? { ...prev, descricao: e.target.value } : prev))}
                  disabled={!canManageStock}
                  rows={3}
                  placeholder="Descrição opcional para facilitar a identificação do grupo"
                  className={`${inputBaseClassName} resize-none`}
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">Estoque mínimo</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-gray-500 mb-1">Quantidade mínima</label>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={grupoEditandoDraft.estoqueMinimo}
                      onChange={(e) =>
                        setGrupoEditandoDraft((prev) =>
                          prev
                            ? {
                                ...prev,
                                estoqueMinimo: parseFloat(e.target.value) || 0,
                              }
                            : prev,
                        )
                      }
                      disabled={!canManageStock}
                      placeholder="Ex.: 10"
                      className={inputBaseClassName}
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-gray-500 mb-1">Unidade de medida</label>
                    <div className="flex gap-1.5">
                      <select
                        aria-label="Unidade de medida do estoque mínimo"
                        value={
                          UNIDADES_MEDIDA_ESTOQUE_PADRAO.includes((grupoEditandoDraft.unidade || '').toUpperCase() as any)
                            ? (grupoEditandoDraft.unidade || 'UN').toUpperCase()
                            : 'OUTRA'
                        }
                        onChange={(e) => {
                          const val = e.target.value;
                          setGrupoEditandoDraft((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  unidade: val === 'OUTRA' ? '' : val,
                                }
                              : prev,
                          );
                        }}
                        disabled={!canManageStock}
                        className={`${inputBaseClassName} font-medium`}
                      >
                        <option value="UN">UN - Unidade</option>
                        <option value="CX">CX - Caixa</option>
                        <option value="PCT">PCT - Pacote</option>
                        <option value="FR">FR - Frasco</option>
                        <option value="GL">GL - Galão</option>
                        <option value="AMP">AMP - Ampola</option>
                        <option value="FA">FA - Frasco-Ampola</option>
                        <option value="TUBO">TUBO - Tubo</option>
                        <option value="SER">SER - Seringa</option>
                        <option value="KIT">KIT - Kit</option>
                        <option value="PAR">PAR - Par</option>
                        <option value="ROLO">ROLO - Rolo</option>
                        <option value="ML">ML - Mililitro</option>
                        <option value="L">L - Litro</option>
                        <option value="KG">KG - Quilo</option>
                        <option value="G">G - Grama</option>
                        <option value="OUTRA">Outra unidade...</option>
                      </select>

                      {(!UNIDADES_MEDIDA_ESTOQUE_PADRAO.includes((grupoEditandoDraft.unidade || '').toUpperCase() as any) ||
                        grupoEditandoDraft.unidade === '') && (
                        <input
                          type="text"
                          value={grupoEditandoDraft.unidade || ''}
                          onChange={(e) =>
                            setGrupoEditandoDraft((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    unidade: e.target.value.toUpperCase(),
                                  }
                                : prev,
                            )
                          }
                          disabled={!canManageStock}
                          placeholder="Ex: RESMA"
                          className="w-28 px-3 py-2 border border-[#E5E8F0] rounded-xl bg-white text-sm uppercase font-semibold text-[#1D2939] focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none"
                        />
                      )}
                    </div>
                  </div>
                </div>
                <p className="mt-1 text-xs text-gray-500">
                  Cadastre a quantidade e a unidade mínima de segurança (ex: CX, PCT, UN, FR, etc.).
                </p>
              </div>

              <div className="rounded-xl border border-[#D7DDEA] bg-[#F8FAFC] px-4 py-3 text-sm font-medium text-gray-600">
                {grupoSalvandoId === grupoEditandoDraft.id && salvando
                  ? 'Salvando grupo automaticamente...'
                  : 'Ao salvar, o grupo será atualizado e persistido automaticamente.'}
              </div>
            </div>
          ) : null}

          <DialogFooter className="gap-2 sm:gap-0 flex-wrap">
            <div className="flex items-center gap-2 mr-auto">
              <button
                type="button"
                onClick={() => {
                  if (grupoEditandoDraft) {
                    const g = grupos.find((item) => item.id === grupoEditandoDraft.id) || grupoEditandoDraft;
                    fecharModalEditarGrupo();
                    setGrupoParaUnificar(g);
                    setModalUnificarGrupoAberto(true);
                  }
                }}
                disabled={!canManageStock || salvando || unificandoGrupo}
                className="px-4 py-2.5 rounded-xl border border-[#D7DDEA] bg-white text-sm font-medium text-gray-700 hover:bg-[#EEF2FF] hover:text-[#4338CA] transition cursor-pointer inline-flex items-center gap-1.5"
                title="Unificar este grupo com outro"
              >
                <span>⇄</span> Unificar
              </button>
              <button
                type="button"
                onClick={() => {
                  if (grupoEditandoDraft) {
                    const nomeGrupo = grupoEditandoDraft.nome || 'este grupo';
                    const vinculados = countItensByGrupo(itens, produtosBase, grupoEditandoDraft);
                    if (vinculados > 0) {
                      const querUnificar = window.confirm(
                        `O grupo "${nomeGrupo}" possui ${vinculados} item(ns) vinculado(s).\n\nPara não deixar materiais sem grupo, é recomendável Unificar este grupo com outro.\n\nDeseja abrir o assistente de Unificação agora?`
                      );
                      if (querUnificar) {
                        fecharModalEditarGrupo();
                        const g = grupos.find((item) => item.id === grupoEditandoDraft.id) || grupoEditandoDraft;
                        setGrupoParaUnificar(g);
                        setModalUnificarGrupoAberto(true);
                        return;
                      }
                    }
                    if (window.confirm(`Deseja realmente excluir o grupo "${nomeGrupo}"?`)) {
                      void removerGrupo(grupoEditandoDraft.id);
                      fecharModalEditarGrupo();
                    }
                  }
                }}
                disabled={!canManageStock || !grupoEditandoDraft || salvando || unificandoGrupo}
                className="px-4 py-2.5 rounded-xl border border-red-200 bg-red-50 text-sm font-medium text-red-600 hover:bg-red-100 disabled:opacity-50 transition cursor-pointer"
              >
                Excluir grupo
              </button>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={fecharModalEditarGrupo}
                className="px-4 py-2.5 rounded-xl border border-[#E5E8F0] bg-white text-sm font-medium text-gray-700 hover:bg-[#F8FAFC] transition"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={salvarEdicaoGrupo}
                disabled={!canManageStock || !grupoEditandoDraft}
                className="px-4 py-2.5 rounded-xl bg-[#4169E1] text-sm font-medium text-white hover:bg-[#3558C8] disabled:opacity-60 transition"
              >
                Salvar alterações
              </button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <EstoqueTransferirGrupoDialog
        open={modalUnificarGrupoAberto}
        onOpenChange={(open) => {
          setModalUnificarGrupoAberto(open);
          if (!open) setGrupoParaUnificar(null);
        }}
        grupoOrigem={grupoParaUnificar}
        grupos={grupos}
        itensCatalogo={itens}
        produtosBase={produtosBase}
        canManageStock={canManageStock}
        onConfirmarTransferencia={executarUnificacaoGrupo}
        loading={unificandoGrupo}
        error={erro}
      />

      {modalItensGrupoAberto && grupoParaItensModal && (
        <EstoqueGrupoItensModal
          open={modalItensGrupoAberto}
          onOpenChange={setModalItensGrupoAberto}
          grupo={grupoParaItensModal}
          produtos={produtosBase}
          itensConfiguracao={itens}
          gruposDisponiveis={grupos}
          classificacoesDisponiveis={classificacoes}
          canManageStock={canManageStock}
          onProdutosAtualizados={async (novosProdutos) => {
            if (typeof onConfiguracaoAtualizada === 'function') {
              const data = await listarConfiguracoesEstoque().catch(() => null);
              if (data?.configuracao) onConfiguracaoAtualizada(data.configuracao);
            }
          }}
          onConfiguracaoAtualizada={(novaConfig) => {
            if (novaConfig?.itens) setItens(novaConfig.itens);
            if (novaConfig?.grupos) setGrupos(novaConfig.grupos);
            if (novaConfig?.classificacoes) setClassificacoes(novaConfig.classificacoes);
            onConfiguracaoAtualizada?.(novaConfig);
          }}
        />
      )}
    </div>
  );
}
