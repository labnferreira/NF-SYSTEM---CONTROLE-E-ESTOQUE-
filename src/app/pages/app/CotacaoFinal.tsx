import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import CotacaoTabsNav from '../../components/CotacaoTabsNav';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';
import type { CotacaoFinalItemPreco, CotacaoPdfBibliotecaItem } from '../../types/cotacao';
import { gerarPdfCotacaoFinalSelecionada } from '../../utils/cotacaoFinalPdfGerador';
import { calcularValorTotalSelecionadoCotacaoFinal, listarCotacaoFinalPdfs, salvarOuAtualizarCotacaoFinalPdf } from '../../utils/cotacaoFinalPdfs';
import { extrairCotacaoFinalComIa } from '../../utils/cotacaoFinalExtracaoApi';
import { listarCotacaoFornecedores, type CotacaoFornecedor } from '../../utils/cotacaoFornecedoresApi';
import {
  combinarResultadosCotacaoFinal,
  extrairItensCotacaoDoPdf,
  extrairTextoCotacaoDoPdf,
} from '../../utils/cotacaoFinalPdfParser';
import {
  COTACAO_PDF_BIBLIOTECA_UPDATED_EVENT,
  listarCotacaoPdfBiblioteca,
  vincularCotacaoFinalNaBiblioteca,
} from '../../utils/cotacaoPdfBiblioteca';
import { criarOuAtualizarPedidoRecebimentoPendente } from '../../utils/estoquePedidosPendentes';

type PdfComparacaoSlot = {
  id: number;
  nome: string;
  arquivo: File | null;
  dataUrl: string | null;
  cotacaoVinculadaId: string;
  fornecedorVinculadoId: string;
  fornecedorVinculadoNome: string;
  itensExtraidos: CotacaoFinalItemPreco[];
};

type ComparacaoProdutoPorPdf = {
  id: string;
  slotId: number;
  slotNome: string;
  nomeProduto: string;
  quantidade: string;
  unidade: string;
  unidadeConteudo: string;
  valorUnitario: string;
  valorPorUnidade: string;
  valorTotal: string;
  valorUnitarioNumero: number | null;
  valorPorUnidadeNumero: number | null;
  valorTotalNumero: number | null;
  selecionado: boolean;
};

type ComparacaoGrupo = {
  grupo: string;
  slotsComparados: Array<{
    slotId: number;
    slotNome: string;
    subtotalGrupo: number | null;
    itens: ComparacaoProdutoPorPdf[];
  }>;
  menorValorUnitarioGrupo: number | null;
  maiorValorUnitarioGrupo: number | null;
  menorValorPorUnidadeGrupo: number | null;
  maiorValorPorUnidadeGrupo: number | null;
  menorValorTotalGrupo: number | null;
  maiorValorTotalGrupo: number | null;
};

type PdfComparacaoSlotPersistido = Omit<PdfComparacaoSlot, 'arquivo'> & {
  arquivoNome: string;
  arquivoTipo: string;
};

type CotacaoFinalEstadoInicial = {
  pdfSlots: PdfComparacaoSlot[];
  quantidadePdfsVisiveis: number;
  pdfTabelaAtivoId: number;
};

const formatarTamanhoArquivo = (bytes: number) => {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

const lerArquivoComoDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Não foi possível ler o PDF selecionado.'));
    reader.readAsDataURL(file);
  });

const criarArquivoPorDataUrl = (dataUrl: string | null, nomeArquivo: string, tipoArquivo: string) => {
  const valor = String(dataUrl || '').trim();
  const nome = String(nomeArquivo || '').trim();
  if (!valor || !nome || typeof window === 'undefined') return null;
  if (!valor.startsWith('data:')) return null;

  const [cabecalho, conteudo] = valor.split(',', 2);
  if (!cabecalho || !conteudo) return null;

  const mimeType = tipoArquivo || cabecalho.match(/^data:([^;]+)/i)?.[1] || 'application/pdf';
  const isBase64 = /;base64/i.test(cabecalho);

  try {
    if (isBase64) {
      const conteudoBinario = window.atob(conteudo);
      const bytes = new Uint8Array(conteudoBinario.length);
      for (let index = 0; index < conteudoBinario.length; index += 1) {
        bytes[index] = conteudoBinario.charCodeAt(index);
      }
      return new File([bytes], nome, { type: mimeType });
    }

    return new File([decodeURIComponent(conteudo)], nome, { type: mimeType });
  } catch {
    return null;
  }
};

const criarSlotPdf = (id: number): PdfComparacaoSlot => ({
  id,
  nome: `PDF ${id}`,
  arquivo: null,
  dataUrl: null,
  cotacaoVinculadaId: '',
  fornecedorVinculadoId: '',
  fornecedorVinculadoNome: '',
  itensExtraidos: [],
});

const criarEstadoInicialCotacaoFinal = (): CotacaoFinalEstadoInicial => ({
  pdfSlots: [criarSlotPdf(1), criarSlotPdf(2), criarSlotPdf(3)],
  quantidadePdfsVisiveis: 1,
  pdfTabelaAtivoId: 1,
});

const calcularQuantidadePdfsVisiveis = (slots: PdfComparacaoSlot[]) => {
  const maiorSlotEmUso = slots.reduce((maior, slot) => {
    const possuiConteudo = Boolean(
      slot.arquivo ||
        slot.dataUrl ||
        slot.cotacaoVinculadaId ||
        slot.fornecedorVinculadoId ||
        slot.fornecedorVinculadoNome ||
        slot.itensExtraidos.length,
    );
    return possuiConteudo ? Math.max(maior, slot.id) : maior;
  }, 1);

  return Math.min(3, Math.max(1, maiorSlotEmUso));
};

const criarItemManualCotacao = (): CotacaoFinalItemPreco => ({
  id: crypto.randomUUID(),
  nomeProduto: '',
  grupo: '',
  fabricante: '',
  quantidade: '1',
  unidade: 'UN',
  unidadeConteudo: '',
  valorUnitario: '',
  desconto: '0',
  valorTotal: '',
  selecionado: false,
});

const parseNumeroCotacao = (value: string) => {
  const sanitized = String(value || '')
    .replace(/[^\d,.-]/g, '')
    .replace(/\.(?=\d{3}(?:\D|$))/g, '')
    .replace(',', '.')
    .trim();

  if (!sanitized || sanitized === '-' || sanitized === '.') return null;
  const parsed = Number(sanitized);
  return Number.isFinite(parsed) ? parsed : null;
};

const formatarValorTotalCotacao = (value: number) =>
  new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);

const formatarValorUnitarioCotacao = (value: number) =>
  new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 4,
    maximumFractionDigits: 4,
  }).format(value);

const calcularValorPorUnidadeConteudo = (unidadeConteudo: string | undefined, valorUnitario: string) => {
  const valorUnitarioNumero = parseNumeroCotacao(valorUnitario);
  if (valorUnitarioNumero === null) return null;

  const conteudoNumero = parseNumeroCotacao(unidadeConteudo || '');
  if (conteudoNumero === null || conteudoNumero <= 0) return null;
  return valorUnitarioNumero / conteudoNumero;
};

const recalcularValorTotal = (quantidade: string, valorUnitario: string, valorAtual: string) => {
  const quantidadeNumero = parseNumeroCotacao(quantidade);
  const valorUnitarioNumero = parseNumeroCotacao(valorUnitario);

  if (quantidadeNumero === null || valorUnitarioNumero === null) {
    return String(valorAtual || '').trim();
  }

  return formatarValorTotalCotacao(quantidadeNumero * valorUnitarioNumero);
};

const obterNomeFornecedorPorArquivo = (fileName: string) => {
  const base = String(fileName || '')
    .replace(/\.pdf$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return base || 'Fornecedor não informado';
};

const obterRotuloSlot = (slot: Pick<PdfComparacaoSlot, 'nome' | 'fornecedorVinculadoNome'>) =>
  String(slot.fornecedorVinculadoNome || '').trim() || slot.nome;

const normalizarIdentificador = (value: string) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\w]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');

export default function CotacaoFinal() {
  const navigate = useNavigate();
  const location = useLocation();
  const estadoInicialRef = useRef<CotacaoFinalEstadoInicial | null>(null);
  if (!estadoInicialRef.current) {
    estadoInicialRef.current = criarEstadoInicialCotacaoFinal();
  }
  const [pdfSlots, setPdfSlots] = useState<PdfComparacaoSlot[]>(estadoInicialRef.current.pdfSlots);
  const [quantidadePdfsVisiveis, setQuantidadePdfsVisiveis] = useState(estadoInicialRef.current.quantidadePdfsVisiveis);
  const [pdfTabelaAtivoId, setPdfTabelaAtivoId] = useState(estadoInicialRef.current.pdfTabelaAtivoId);
  const [cotacoesDisponiveis, setCotacoesDisponiveis] = useState<CotacaoPdfBibliotecaItem[]>([]);
  const [fornecedoresDisponiveis, setFornecedoresDisponiveis] = useState<CotacaoFornecedor[]>([]);
  const [vinculoAbertoSlotId, setVinculoAbertoSlotId] = useState<number | null>(null);
  const [fornecedorAbertoSlotId, setFornecedorAbertoSlotId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [extraindoPdfId, setExtraindoPdfId] = useState<number | null>(null);
  const [pdfPendenteRemocaoId, setPdfPendenteRemocaoId] = useState<number | null>(null);
  const [itemPendenteRemocao, setItemPendenteRemocao] = useState<{ slotId: number; itemId: string } | null>(null);
  const [pdfPendenteDownloadId, setPdfPendenteDownloadId] = useState<number | null>(null);
  const [gerandoPdfFinalId, setGerandoPdfFinalId] = useState<number | null>(null);
  const [carregandoFornecedores, setCarregandoFornecedores] = useState(false);
  const [finalizacaoPendente, setFinalizacaoPendente] = useState<{ slotId: number; nome: string } | null>(null);

  const carregarCotacoesDisponiveis = () => {
    setCotacoesDisponiveis(listarCotacaoPdfBiblioteca());
  };

  useEffect(() => {
    carregarCotacoesDisponiveis();
  }, []);

  useEffect(() => {
    const handleAtualizacaoBiblioteca = () => {
      carregarCotacoesDisponiveis();
    };
    const handleVisibilidade = () => {
      if (!document.hidden) carregarCotacoesDisponiveis();
    };

    window.addEventListener(COTACAO_PDF_BIBLIOTECA_UPDATED_EVENT, handleAtualizacaoBiblioteca);
    window.addEventListener('focus', handleAtualizacaoBiblioteca);
    window.addEventListener('storage', handleAtualizacaoBiblioteca);
    document.addEventListener('visibilitychange', handleVisibilidade);

    return () => {
      window.removeEventListener(COTACAO_PDF_BIBLIOTECA_UPDATED_EVENT, handleAtualizacaoBiblioteca);
      window.removeEventListener('focus', handleAtualizacaoBiblioteca);
      window.removeEventListener('storage', handleAtualizacaoBiblioteca);
      document.removeEventListener('visibilitychange', handleVisibilidade);
    };
  }, []);

  useEffect(() => {
    const state = (location.state as { pdfSelecionadoId?: string } | null) || null;
    const searchParams = new URLSearchParams(location.search);
    const pdfSelecionadoId = String(searchParams.get('pdfSelecionadoId') || state?.pdfSelecionadoId || '').trim();
    if (!pdfSelecionadoId) return;

    const cotacaoSalva = listarCotacaoFinalPdfs().find((item) => item.id === pdfSelecionadoId) || null;
    if (!cotacaoSalva) {
      setErro('Não foi possível localizar os detalhes desta cotação no Histórico.');
      return;
    }

    setQuantidadePdfsVisiveis(1);
    setPdfTabelaAtivoId(1);
    setErro(null);
    setFeedback(`Detalhes de ${cotacaoSalva.nome} carregados na tabela.`);
    setPdfSlots([
      {
        ...criarSlotPdf(1),
        nome: cotacaoSalva.origemPdfSlotNome || cotacaoSalva.fornecedorNome || 'PDF 1',
        arquivo: criarArquivoPorDataUrl(
          cotacaoSalva.pdfDataUrl || cotacaoSalva.pdfCompiladoDataUrl || null,
          cotacaoSalva.pdfNomeArquivo || cotacaoSalva.pdfCompiladoNomeArquivo || 'pedido.pdf',
          'application/pdf',
        ),
        dataUrl: cotacaoSalva.pdfDataUrl || cotacaoSalva.pdfCompiladoDataUrl || null,
        cotacaoVinculadaId: cotacaoSalva.cotacaoPdfId,
        fornecedorVinculadoId: cotacaoSalva.fornecedorId,
        fornecedorVinculadoNome: cotacaoSalva.fornecedorNome,
        itensExtraidos: cotacaoSalva.itensCotados,
      },
      criarSlotPdf(2),
      criarSlotPdf(3),
    ]);

    if (!searchParams.get('pdfSelecionadoId')) {
      const nextSearch = new URLSearchParams(location.search);
      nextSearch.set('pdfSelecionadoId', pdfSelecionadoId);
      navigate(
        {
          pathname: location.pathname,
          search: `?${nextSearch.toString()}`,
        },
        { replace: true, state: {} },
      );
    }
  }, [location.pathname, location.search, location.state, navigate]);

  const carregarFornecedoresDisponiveis = async () => {
    try {
      setCarregandoFornecedores(true);
      const resposta = await listarCotacaoFornecedores();
      const fornecedores = Array.isArray(resposta.fornecedores) ? resposta.fornecedores : [];
      setFornecedoresDisponiveis(fornecedores);
      return fornecedores;
    } catch (error) {
      setErro(error instanceof Error ? error.message : 'Não foi possível carregar os fornecedores cadastrados.');
      return null;
    } finally {
      setCarregandoFornecedores(false);
    }
  };

  useEffect(() => {
    void carregarFornecedoresDisponiveis();
  }, []);

  useEffect(() => {
    if (!feedback) return;

    const timeoutId = window.setTimeout(() => {
      setFeedback(null);
    }, 3000);

    return () => window.clearTimeout(timeoutId);
  }, [feedback]);

  const analisarArquivo = async (slotId: number, file: File) => {
    try {
      setExtraindoPdfId(slotId);
      setErro(null);
      setFeedback(null);
      setPdfTabelaAtivoId(slotId);
      const slotAtual = pdfSlots.find((slot) => slot.id === slotId) || null;
      const cotacaoVinculada = cotacoesDisponiveis.find((cotacao) => cotacao.id === slotAtual?.cotacaoVinculadaId) || null;
      const nomesEsperados = cotacaoVinculada?.subgrupo.grupos.map((grupo) => String(grupo.nome || '').trim()).filter(Boolean) || [];

      const extracaoLocalPromise = extrairItensCotacaoDoPdf(file)
        .then((itens) => ({ itens, erro: null as Error | null }))
        .catch((error) => ({
          itens: [] as CotacaoFinalItemPreco[],
          erro: error instanceof Error ? error : new Error('Não foi possível processar a leitura local do PDF.'),
        }));

      const textoExtraido = await extrairTextoCotacaoDoPdf(file);
      let itensIa: CotacaoFinalItemPreco[] = [];
      let erroIa: Error | null = null;
      let origemIa = 'IA';

      try {
        const respostaIa = await extrairCotacaoFinalComIa({
          textoExtraido,
          nomesEsperados,
        });
        itensIa = respostaIa.itens;
        origemIa = [respostaIa.provider, respostaIa.model].filter(Boolean).join('/') || 'IA';
      } catch (error) {
        // Se a IA/API falhar, continuamos com a leitura local para manter a tabela disponível.
        erroIa = error instanceof Error ? error : new Error('Não foi possível analisar o PDF com IA.');
      }

      const leituraLocal = await extracaoLocalPromise;
      const itensLocais = leituraLocal.itens;
      const itens =
        itensLocais.length > 0
          ? combinarResultadosCotacaoFinal(itensLocais, itensIa, {
              preservarComplementaresNaoCasados: false,
            })
          : combinarResultadosCotacaoFinal(itensIa, itensLocais);
      const itensInicialmenteDesmarcados = itens.map((item) => ({
        ...item,
        selecionado: false,
      }));

      if (itensInicialmenteDesmarcados.length === 0) {
        throw leituraLocal.erro || erroIa || new Error('Não foi possível analisar o PDF do fornecedor.');
      }

      setPdfSlots((current) =>
        current.map((item) =>
          item.id === slotId
            ? {
                ...item,
                itensExtraidos: itensInicialmenteDesmarcados,
              }
            : item,
        ),
      );
      if (itensIa.length > 0 && itensLocais.length > 0) {
        setFeedback(
          `${itensInicialmenteDesmarcados.length} item(ns) analisado(s) automaticamente no PDF ${slotId} com ${origemIa} + leitura local, ampliando a cobertura para diferentes modelos de cotação.`,
        );
      } else if (itensIa.length > 0) {
        setFeedback(`${itensInicialmenteDesmarcados.length} item(ns) analisado(s) automaticamente no PDF ${slotId} com ${origemIa}.`);
      } else {
        setFeedback(
          `${itensInicialmenteDesmarcados.length} item(ns) analisado(s) automaticamente no PDF ${slotId} pela leitura local do PDF.`,
        );
      }
    } catch (error) {
      setPdfSlots((current) =>
        current.map((item) =>
          item.id === slotId
            ? {
                ...item,
                itensExtraidos: [],
              }
            : item,
        ),
      );
      setErro(error instanceof Error ? error.message : 'Não foi possível analisar o PDF do fornecedor.');
    } finally {
      setExtraindoPdfId(null);
    }
  };

  const handleSelecionarArquivo = async (slotId: number, file: File | null) => {
    setErro(null);
    setFeedback(null);
    if (!file) {
      setPdfSlots((current) =>
        current.map((slot) =>
          slot.id === slotId
            ? {
                ...slot,
                arquivo: null,
                dataUrl: null,
                fornecedorVinculadoId: '',
                fornecedorVinculadoNome: '',
                itensExtraidos: [],
              }
            : slot,
        ),
      );
      return;
    }
    try {
      const dataUrl = await lerArquivoComoDataUrl(file);
      setPdfSlots((current) =>
        current.map((slot) =>
          slot.id === slotId
            ? {
                ...slot,
                arquivo: file,
                dataUrl,
                fornecedorVinculadoId: '',
                fornecedorVinculadoNome: '',
                itensExtraidos: [],
              }
            : slot,
        ),
      );
      setPdfTabelaAtivoId(slotId);
      setFeedback(`${file.name} carregado com sucesso no PDF ${slotId}.`);
      await analisarArquivo(slotId, file);
    } catch (error) {
      setPdfSlots((current) =>
        current.map((slot) =>
          slot.id === slotId
            ? {
                ...slot,
                arquivo: null,
                dataUrl: null,
                fornecedorVinculadoId: '',
                fornecedorVinculadoNome: '',
                itensExtraidos: [],
              }
            : slot,
        ),
      );
      setErro(error instanceof Error ? error.message : 'Não foi possível abrir o PDF selecionado.');
    }
  };

  const handleAdicionarMaisPdf = () => {
    setQuantidadePdfsVisiveis((current) => Math.min(3, current + 1));
  };

  const handleAbrirVinculoFornecedor = async (slotId: number) => {
    const slotSelecionado = pdfSlots.find((slot) => slot.id === slotId) || null;
    if (!slotSelecionado?.arquivo) {
      setErro('Carregue um PDF do fornecedor antes de vincular o fornecedor.');
      return;
    }

    setErro(null);
    const fornecedores = await carregarFornecedoresDisponiveis();
    if (fornecedores === null) return;
    if (fornecedores.length === 0) {
      navigate('/cotacao/fornecedores');
      return;
    }

    setFornecedorAbertoSlotId(slotId);
  };

  const handleSelecionarFornecedor = (slotId: number, fornecedor: CotacaoFornecedor) => {
    const nomeFornecedor = String(fornecedor.nome || '').trim();
    let slotNome = '';

    setPdfSlots((current) =>
      current.map((slot) => {
        if (slot.id !== slotId) return slot;
        slotNome = slot.nome;
        return {
          ...slot,
          fornecedorVinculadoId: String(fornecedor.id || ''),
          fornecedorVinculadoNome: nomeFornecedor,
        };
      }),
    );

    setFornecedorAbertoSlotId(null);
    setFeedback(nomeFornecedor ? `${nomeFornecedor} vinculado ao ${slotNome}.` : 'Fornecedor vinculado com sucesso.');
  };

  const confirmarRemocaoPdf = () => {
    if (!pdfPendenteRemocaoId) return;
    const slotRemovido = pdfSlots.find((slot) => slot.id === pdfPendenteRemocaoId) || null;
    setPdfSlots((current) =>
      current.map((slot) =>
        slot.id === pdfPendenteRemocaoId
          ? {
              ...criarSlotPdf(slot.id),
            }
          : slot,
      ),
    );
    if (pdfTabelaAtivoId === pdfPendenteRemocaoId) {
      const proximoAtivo = pdfSlots.find((slot) => slot.id !== pdfPendenteRemocaoId && slot.arquivo)?.id || 1;
      setPdfTabelaAtivoId(proximoAtivo);
    }
    if (vinculoAbertoSlotId === pdfPendenteRemocaoId) {
      setVinculoAbertoSlotId(null);
    }
    setPdfPendenteRemocaoId(null);
    setErro(null);
    setFeedback(slotRemovido ? `${slotRemovido.nome} removido com sucesso.` : null);
  };

  const handleAdicionarItemManual = (slotId: number) => {
    setPdfSlots((current) =>
      current.map((slot) =>
        slot.id === slotId
          ? {
              ...slot,
              itensExtraidos: [...slot.itensExtraidos, criarItemManualCotacao()],
            }
          : slot,
      ),
    );
    setErro(null);
    setFeedback(`Novo item manual adicionado ao ${pdfSlots.find((slot) => slot.id === slotId)?.nome || `PDF ${slotId}`}.`);
  };

  const handleAlterarNomeProdutoItem = (slotId: number, itemId: string, nomeProduto: string) => {
    setPdfSlots((current) =>
      current.map((slot) =>
        slot.id === slotId
          ? {
              ...slot,
              itensExtraidos: slot.itensExtraidos.map((item) =>
                item.id === itemId
                  ? {
                      ...item,
                      nomeProduto,
                    }
                  : item,
              ),
            }
          : slot,
      ),
    );
  };

  const handleAlterarFabricanteItem = (slotId: number, itemId: string, fabricante: string) => {
    setPdfSlots((current) =>
      current.map((slot) =>
        slot.id === slotId
          ? {
              ...slot,
              itensExtraidos: slot.itensExtraidos.map((item) =>
                item.id === itemId
                  ? {
                      ...item,
                      fabricante,
                    }
                  : item,
              ),
            }
          : slot,
      ),
    );
  };

  const handleAlterarQuantidadeItem = (slotId: number, itemId: string, quantidade: string) => {
    setPdfSlots((current) =>
      current.map((slot) =>
        slot.id === slotId
          ? {
              ...slot,
              itensExtraidos: slot.itensExtraidos.map((item) =>
                item.id === itemId
                  ? {
                      ...item,
                      quantidade,
                      valorTotal: recalcularValorTotal(quantidade, item.valorUnitario, item.valorTotal),
                    }
                  : item,
              ),
            }
          : slot,
      ),
    );
  };

  const handleAlterarUnidadeItem = (slotId: number, itemId: string, unidade: string) => {
    setPdfSlots((current) =>
      current.map((slot) =>
        slot.id === slotId
          ? {
              ...slot,
              itensExtraidos: slot.itensExtraidos.map((item) =>
                item.id === itemId
                  ? {
                      ...item,
                      unidade,
                    }
                  : item,
              ),
            }
          : slot,
      ),
    );
  };

  const handleAlterarValorUnitarioItem = (slotId: number, itemId: string, valorUnitario: string) => {
    setPdfSlots((current) =>
      current.map((slot) =>
        slot.id === slotId
          ? {
              ...slot,
              itensExtraidos: slot.itensExtraidos.map((item) =>
                item.id === itemId
                  ? {
                      ...item,
                      valorUnitario,
                      valorTotal: recalcularValorTotal(item.quantidade, valorUnitario, item.valorTotal),
                    }
                  : item,
              ),
            }
          : slot,
      ),
    );
  };

  const confirmarRemocaoItem = () => {
    if (!itemPendenteRemocao) return;

    const { slotId, itemId } = itemPendenteRemocao;
    let itemRemovidoNome = '';
    let slotNome = '';

    setPdfSlots((current) =>
      current.map((slot) => {
        if (slot.id !== slotId) return slot;

        slotNome = slot.nome;
        const itemRemovido = slot.itensExtraidos.find((item) => item.id === itemId) || null;
        itemRemovidoNome = String(itemRemovido?.nomeProduto || '').trim();

        return {
          ...slot,
          itensExtraidos: slot.itensExtraidos.filter((item) => item.id !== itemId),
        };
      }),
    );

    setItemPendenteRemocao(null);
    setErro(null);
    setFeedback(itemRemovidoNome ? `${itemRemovidoNome} removido de ${slotNome}.` : `Item removido de ${slotNome || `PDF ${slotId}`}.`);
  };

  const confirmarDownloadPdfFinal = () => {
    if (!pdfPendenteDownloadId) return;
    const slotId = pdfPendenteDownloadId;
    setPdfPendenteDownloadId(null);
    void handleBaixarPdfFinal(slotId);
  };

  const resetarTelaCotacaoFinal = (destino?: string) => {
    const estadoPadrao = criarEstadoInicialCotacaoFinal();
    setPdfSlots(estadoPadrao.pdfSlots);
    setQuantidadePdfsVisiveis(estadoPadrao.quantidadePdfsVisiveis);
    setPdfTabelaAtivoId(estadoPadrao.pdfTabelaAtivoId);
    setVinculoAbertoSlotId(null);
    setFornecedorAbertoSlotId(null);
    setPdfPendenteRemocaoId(null);
    setItemPendenteRemocao(null);
    setPdfPendenteDownloadId(null);
    setFinalizacaoPendente(null);
    setErro(null);
    navigate(destino || '/cotacao/final', { replace: true });
  };

  const handleAlterarGrupoItem = (slotId: number, itemId: string, grupo: string) => {
    setPdfSlots((current) =>
      current.map((slot) =>
        slot.id === slotId
          ? {
              ...slot,
              itensExtraidos: slot.itensExtraidos.map((item) =>
                item.id === itemId
                  ? {
                      ...item,
                      grupo,
                    }
                  : item,
              ),
            }
          : slot,
      ),
    );
  };

  const handleAlterarUnidadeConteudoItem = (slotId: number, itemId: string, unidadeConteudo: string) => {
    setPdfSlots((current) =>
      current.map((slot) =>
        slot.id === slotId
          ? {
              ...slot,
              itensExtraidos: slot.itensExtraidos.map((item) =>
                item.id === itemId
                  ? {
                      ...item,
                      unidadeConteudo,
                    }
                  : item,
              ),
            }
          : slot,
      ),
    );
  };

  const handleAlterarSelecaoItem = (slotId: number, itemId: string, selecionado: boolean) => {
    setPdfSlots((current) =>
      current.map((slot) =>
        slot.id === slotId
          ? {
              ...slot,
              itensExtraidos: slot.itensExtraidos.map((item) =>
                item.id === itemId
                  ? {
                      ...item,
                      selecionado,
                    }
                  : item,
              ),
            }
          : slot,
      ),
    );
  };

  const handleSelecionarTodosItens = (slotId: number, selecionado: boolean) => {
    setPdfSlots((current) =>
      current.map((slot) =>
        slot.id === slotId
          ? {
              ...slot,
              itensExtraidos: slot.itensExtraidos.map((item) => ({
                ...item,
                selecionado,
              })),
            }
          : slot,
      ),
    );
  };

  const handleSelecionarItemDaComparacao = (slotId: number, itemId: string) => {
    setPdfTabelaAtivoId(slotId);
    setPdfSlots((current) =>
      current.map((slot) =>
        slot.id === slotId
          ? {
              ...slot,
              itensExtraidos: slot.itensExtraidos.map((item) =>
                item.id === itemId
                  ? {
                      ...item,
                      selecionado: !item.selecionado,
                    }
                  : item,
              ),
            }
          : slot,
      ),
    );
  };

  const handleVincularCotacaoAoPdf = (slotId: number, cotacaoVinculadaId: string) => {
    const cotacaoVinculada = cotacoesDisponiveis.find((cotacao) => cotacao.id === cotacaoVinculadaId) || null;
    const gruposDaCotacao = new Set(
      (cotacaoVinculada?.subgrupo.grupos || []).map((grupo) => String(grupo.nome || '').trim()).filter(Boolean),
    );
    setPdfSlots((current) =>
      current.map((slot) =>
        slot.id === slotId
          ? {
              ...slot,
              cotacaoVinculadaId,
              itensExtraidos: slot.itensExtraidos.map((item) => {
                const grupoAtual = String(item.grupo || '').trim();
                return {
                  ...item,
                  grupo: grupoAtual && gruposDaCotacao.has(grupoAtual) ? grupoAtual : '',
                };
              }),
            }
          : slot,
      ),
    );
    setFeedback(
      cotacaoVinculada
        ? `${cotacaoVinculada.nome} vinculada ao ${pdfSlots.find((slot) => slot.id === slotId)?.nome || `PDF ${slotId}`}.`
        : `Vinculação removida do PDF ${slotId}.`,
    );
  };

  const handleBaixarPdfFinal = async (slotId?: number) => {
    const slotSelecionado = pdfSlots.find((slot) => slot.id === (slotId || pdfTabelaAtivoId)) || slotTabelaAtivo || null;

    if (!slotSelecionado?.arquivo || !slotSelecionado.dataUrl) {
      setErro('Carregue um PDF do fornecedor antes de gerar a cotação final.');
      return;
    }

    const cotacaoVinculada = getCotacaoVinculada(slotSelecionado);
    if (!cotacaoVinculada) {
      setErro('Vincule uma cotação inicial ao PDF ativo antes de baixar a cotação final.');
      return;
    }

    const itensSelecionados = slotSelecionado.itensExtraidos.filter((item) => item.selecionado);
    if (itensSelecionados.length === 0) {
      setErro('Selecione ao menos um item para montar o PDF da cotação final.');
      return;
    }

    try {
      setErro(null);
      setPdfTabelaAtivoId(slotSelecionado.id);
      setGerandoPdfFinalId(slotSelecionado.id);
      const fornecedorNome = String(slotSelecionado.fornecedorVinculadoNome || '').trim() || obterNomeFornecedorPorArquivo(slotSelecionado.arquivo.name);
      const titulo = `Pedidos - ${obterRotuloSlot(slotSelecionado)}`;
      const pdfGerado = await gerarPdfCotacaoFinalSelecionada({
        titulo,
        fornecedorNome,
        preVisualizacaoNome: cotacaoVinculada.nome,
        itens: itensSelecionados,
        download: true,
      });

      const registroFinal = salvarOuAtualizarCotacaoFinalPdf({
        nome: `${cotacaoVinculada.nome} - ${slotSelecionado.nome} - ${fornecedorNome}`,
        fornecedorId: normalizarIdentificador(fornecedorNome) || `fornecedor-${slotSelecionado.id}`,
        fornecedorNome,
        cotacaoPdfId: cotacaoVinculada.id,
        cotacaoPdfNome: cotacaoVinculada.nome,
        origemPdfSlotId: slotSelecionado.id,
        origemPdfSlotNome: slotSelecionado.nome,
        itensCotados: slotSelecionado.itensExtraidos,
        itensSelecionados,
        observacoes: '',
        status: 'finalizada',
        valorTotalSelecionado: calcularValorTotalSelecionadoCotacaoFinal(itensSelecionados),
        pdfNomeArquivo: slotSelecionado.arquivo.name,
        pdfDataUrl: slotSelecionado.dataUrl,
        pdfTamanhoBytes: slotSelecionado.arquivo.size,
        pdfCompiladoNomeArquivo: pdfGerado.fileName,
        pdfCompiladoDataUrl: pdfGerado.pdfDataUrl,
        pdfCompiladoTamanhoBytes: pdfGerado.pdfTamanhoBytes,
      });

      vincularCotacaoFinalNaBiblioteca(cotacaoVinculada.id, {
        finalPdfId: registroFinal.saved.id,
        nome: registroFinal.saved.nome,
        pdfNomeArquivo: registroFinal.saved.pdfCompiladoNomeArquivo,
        pdfDataUrl: registroFinal.saved.pdfCompiladoDataUrl,
        createdAt: registroFinal.saved.createdAt,
        valorTotal: registroFinal.saved.valorTotalSelecionado,
        status: registroFinal.saved.status,
      });
      criarOuAtualizarPedidoRecebimentoPendente(registroFinal.saved);
      carregarCotacoesDisponiveis();
      setFinalizacaoPendente({
        slotId: slotSelecionado.id,
        nome: registroFinal.saved.nome,
      });
      setFeedback(`${slotSelecionado.nome} foi salvo no Histórico. Confirme a finalização para reiniciar a tela.`);
    } catch (error) {
      setErro(error instanceof Error ? error.message : 'Não foi possível gerar o PDF final desta cotação.');
    } finally {
      setGerandoPdfFinalId(null);
    }
  };

  const pdfSlotsVisiveis = pdfSlots.slice(0, quantidadePdfsVisiveis);
  const slotTabelaAtivo = pdfSlots.find((slot) => slot.id === pdfTabelaAtivoId) || pdfSlotsVisiveis[0];
  const pdfPendenteRemocao = pdfSlots.find((slot) => slot.id === pdfPendenteRemocaoId) || null;
  const pdfPendenteDownload = pdfSlots.find((slot) => slot.id === pdfPendenteDownloadId) || null;
  const itemPendenteRemocaoDetalhe = itemPendenteRemocao
    ? (() => {
        const slot = pdfSlots.find((item) => item.id === itemPendenteRemocao.slotId) || null;
        const item = slot?.itensExtraidos.find((registro) => registro.id === itemPendenteRemocao.itemId) || null;
        return slot && item ? { slot, item } : null;
      })()
    : null;
  const cotacaoVinculadaAtiva =
    cotacoesDisponiveis.find((cotacao) => cotacao.id === slotTabelaAtivo?.cotacaoVinculadaId) || null;
  const getCotacaoVinculada = (slot: PdfComparacaoSlot) =>
    cotacoesDisponiveis.find((cotacao) => cotacao.id === slot.cotacaoVinculadaId) || null;
  const getGruposCotacaoSlot = (slot: PdfComparacaoSlot) =>
    Array.from(
      new Set(
        (getCotacaoVinculada(slot)?.subgrupo.grupos || [])
          .map((grupo) => String(grupo.nome || '').trim())
          .filter(Boolean),
      ),
    );
  const getGruposDisponiveisParaItem = (slot: PdfComparacaoSlot, itemId: string) => {
    const gruposBase = getGruposCotacaoSlot(slot);
    return gruposBase;
  };
  const itensSelecionadosAtivos = slotTabelaAtivo?.itensExtraidos.filter((item) => item.selecionado) || [];
  const slotPodeBaixarPdfFinal = (slot: PdfComparacaoSlot | null | undefined) =>
    Boolean(slot?.arquivo && slot.dataUrl && slot.cotacaoVinculadaId && slot.itensExtraidos.some((item) => item.selecionado));
  const todosItensAtivosSelecionados =
    Boolean(slotTabelaAtivo?.itensExtraidos.length) && itensSelecionadosAtivos.length === (slotTabelaAtivo?.itensExtraidos.length || 0);
  const getCotacoesSelecionaveisParaSlot = (slot: PdfComparacaoSlot) =>
    cotacoesDisponiveis.filter((cotacao) => cotacao.status === 'pendente' || cotacao.id === slot.cotacaoVinculadaId);
  const gruposSugeridos = useMemo(
    () =>
      Array.from(
        new Set(
          (cotacaoVinculadaAtiva?.subgrupo.grupos || [])
            .map((grupo) => String(grupo.nome || '').trim())
            .filter(Boolean),
        ),
      ),
    [cotacaoVinculadaAtiva],
  );
  const comparacaoGrupos = useMemo<ComparacaoGrupo[]>(() => {
    const slotsComGrupos = pdfSlotsVisiveis.filter(
      (slot) => slot.arquivo && slot.itensExtraidos.some((item) => String(item.grupo || '').trim()),
    );
    if (slotsComGrupos.length < 2) return [];

    const grupoSlotsMap = new Map<string, Set<number>>();
    for (const slot of slotsComGrupos) {
      const gruposDoSlot = new Set(
        slot.itensExtraidos
          .map((item) => String(item.grupo || '').trim())
          .filter(Boolean),
      );
      for (const grupo of gruposDoSlot) {
        if (!grupoSlotsMap.has(grupo)) {
          grupoSlotsMap.set(grupo, new Set<number>());
        }
        grupoSlotsMap.get(grupo)?.add(slot.id);
      }
    }

    const gruposComuns = Array.from(grupoSlotsMap.entries())
      .filter(([, slotIds]) => slotIds.size >= 2)
      .map(([grupo]) => grupo)
      .sort((a, b) => a.localeCompare(b, 'pt-BR'));

    return gruposComuns
      .map((grupo) => {
        const slotsComparados = slotsComGrupos.map((slot) => {
          const itensGrupo = slot.itensExtraidos.filter((item) => String(item.grupo || '').trim() === grupo);
          const subtotal = itensGrupo.reduce((acc, item) => {
            const valor = parseNumeroCotacao(item.valorTotal);
            return valor === null ? acc : acc + valor;
          }, 0);

          const itens = itensGrupo.map<ComparacaoProdutoPorPdf>((item) => ({
            id: item.id,
            slotId: slot.id,
            slotNome: obterRotuloSlot(slot),
            nomeProduto: item.nomeProduto,
            quantidade: item.quantidade,
            unidade: item.unidade,
            unidadeConteudo: item.unidadeConteudo || '',
            valorUnitario: item.valorUnitario,
            valorPorUnidade:
              (() => {
                const valorPorUnidade = calcularValorPorUnidadeConteudo(item.unidadeConteudo, item.valorUnitario);
                return valorPorUnidade === null ? '-' : formatarValorUnitarioCotacao(valorPorUnidade);
              })(),
            valorTotal: item.valorTotal,
            valorUnitarioNumero: parseNumeroCotacao(item.valorUnitario),
            valorPorUnidadeNumero: calcularValorPorUnidadeConteudo(item.unidadeConteudo, item.valorUnitario),
            valorTotalNumero: parseNumeroCotacao(item.valorTotal),
            selecionado: Boolean(item.selecionado),
          }));

          return {
            slotId: slot.id,
            slotNome: obterRotuloSlot(slot),
            subtotalGrupo: itensGrupo.length > 0 ? subtotal : null,
            itens,
          };
        });
        const todosItensGrupo = slotsComparados.flatMap((slot) => slot.itens);
        const valoresUnitarios = todosItensGrupo
          .map((item) => item.valorUnitarioNumero)
          .filter((valor): valor is number => valor !== null);
        const valoresPorUnidade = todosItensGrupo
          .map((item) => item.valorPorUnidadeNumero)
          .filter((valor): valor is number => valor !== null);
        const valoresTotais = todosItensGrupo
          .map((item) => item.valorTotalNumero)
          .filter((valor): valor is number => valor !== null);

        return {
          grupo,
          slotsComparados: slotsComparados.filter((slot) => slot.itens.length > 0),
          menorValorUnitarioGrupo: valoresUnitarios.length > 0 ? Math.min(...valoresUnitarios) : null,
          maiorValorUnitarioGrupo: valoresUnitarios.length > 0 ? Math.max(...valoresUnitarios) : null,
          menorValorPorUnidadeGrupo: valoresPorUnidade.length > 0 ? Math.min(...valoresPorUnidade) : null,
          maiorValorPorUnidadeGrupo: valoresPorUnidade.length > 0 ? Math.max(...valoresPorUnidade) : null,
          menorValorTotalGrupo: valoresTotais.length > 0 ? Math.min(...valoresTotais) : null,
          maiorValorTotalGrupo: valoresTotais.length > 0 ? Math.max(...valoresTotais) : null,
        };
      })
      .filter((grupo) => grupo.slotsComparados.length >= 2);
  }, [cotacoesDisponiveis, pdfSlotsVisiveis]);

  return (
    <div className="min-h-screen bg-[#F5F7FB]">
      <header className="bg-white border-b border-[#E5E8F0]">
        <div className="px-6 py-4 flex items-center gap-4">
          <button
            onClick={() => navigate('/cotacao/pdfs')}
            className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700 transition"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
            </svg>
            Voltar
          </button>
          <div className="h-4 w-px bg-[#E5E8F0]" />
          <div>
            <h1 className="text-gray-900 text-lg font-semibold">Pedidos</h1>
            <p className="text-sm text-gray-500 mt-1">
              Área dedicada aos pedidos vinculados e à comparação dos PDFs recebidos dos fornecedores.
            </p>
          </div>
        </div>
      </header>

      <div className="p-6 space-y-6">
        <CotacaoTabsNav value="final" />

        {erro ? <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{erro}</div> : null}
        {feedback ? (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700">{feedback}</div>
        ) : null}

        <div className="grid grid-cols-1 xl:grid-cols-[0.42fr_1fr] gap-6 items-start">
          <section className="bg-white border border-[#E5E8F0] rounded-xl p-6">
            <div>
              <h2 className="text-base font-semibold text-gray-900">Arquivos PDF</h2>
              <p className="text-sm text-gray-500 mt-1">
                Mantenha o pedido principal e adicione até mais 2 arquivos para comparação.
              </p>
            </div>

            <div className="mt-5 space-y-4">
              {pdfSlotsVisiveis.map((slot) => (
                <div key={slot.id} className="rounded-2xl border border-[#E5E8F0] bg-[#F8FAFC] p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-gray-900">{obterRotuloSlot(slot)}</p>
                      <p className="mt-1 text-xs text-gray-500">
                        {slot.arquivo
                          ? `Arquivo carregado • ${formatarTamanhoArquivo(slot.arquivo.size)}`
                          : `Selecione o arquivo de ${obterRotuloSlot(slot).toLowerCase()}.`}
                      </p>
                      {slot.fornecedorVinculadoNome ? (
                        <p className="mt-1 text-xs font-medium text-[#3558C8]">Fornecedor vinculado: {slot.fornecedorVinculadoNome}</p>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      onClick={() => setVinculoAbertoSlotId((current) => (current === slot.id ? null : slot.id))}
                      className="rounded-xl border border-[#D7DCEC] bg-white px-3 py-2 text-xs font-medium text-[#3558C8] transition hover:bg-[#F1F5FF]"
                    >
                      Vincular cotação ao PDF
                    </button>
                  </div>

                  {vinculoAbertoSlotId === slot.id ? (
                    <div className="mt-4 rounded-2xl border border-[#DCE6FF] bg-white p-4">
                      <label className="mb-2 block text-xs font-medium uppercase tracking-wider text-gray-500">
                        Cotação vinculada a {obterRotuloSlot(slot)}
                      </label>
                      <select
                        value={slot.cotacaoVinculadaId || ''}
                        onChange={(event) => handleVincularCotacaoAoPdf(slot.id, event.target.value)}
                        className="w-full rounded-xl border border-[#D7DCEC] bg-white px-4 py-3 text-sm text-gray-700 outline-none transition focus:border-[#4169E1] focus:ring-2 focus:ring-[#DCE6FF]"
                      >
                        <option value="">Selecione uma cotação em pré-visualização</option>
                        {getCotacoesSelecionaveisParaSlot(slot).map((cotacao) => (
                          <option key={cotacao.id} value={cotacao.id}>
                            {cotacao.nome} • Cotação nº {cotacao.config.numeroCotacao}
                          </option>
                        ))}
                      </select>

                      <div className="mt-3">
                        <p className="text-xs font-medium uppercase tracking-wider text-gray-500">
                          Grupos da cotação vinculada
                        </p>
                        {getGruposCotacaoSlot(slot).length > 0 ? (
                          <div className="mt-2 flex flex-wrap gap-2">
                            {getGruposCotacaoSlot(slot).map((grupo) => (
                              <span
                                key={`${slot.id}-${grupo}`}
                                className="rounded-full border border-[#C7D2FE] bg-[#EEF2FF] px-3 py-1 text-xs font-medium text-[#3558C8]"
                              >
                                {grupo}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <p className="mt-2 text-sm text-gray-500">Selecione uma cotação para carregar os grupos cadastrados nela.</p>
                        )}
                      </div>
                    </div>
                  ) : null}

                  <div className="mt-3 flex flex-wrap justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => void handleAbrirVinculoFornecedor(slot.id)}
                      disabled={!slot.arquivo}
                      className="rounded-xl border border-[#C7D2FE] bg-[#EEF2FF] px-3 py-2 text-xs font-medium text-[#3558C8] transition hover:bg-[#E0E7FF] disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      Vincular fornecedor
                    </button>
                    <button
                      type="button"
                      onClick={() => setPdfPendenteDownloadId(slot.id)}
                      disabled={!slotPodeBaixarPdfFinal(slot) || gerandoPdfFinalId === slot.id}
                      className="rounded-xl bg-[#4169E1] px-3 py-2 text-xs font-medium text-white shadow-sm transition hover:bg-[#3558C8] disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {gerandoPdfFinalId === slot.id ? 'Gerando PDF final...' : 'Baixar PDF final'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPdfPendenteRemocaoId(slot.id)}
                      disabled={!slot.arquivo}
                      className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 transition hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Remover
                    </button>
                  </div>

                  <div className="mt-4 rounded-xl border border-[#E5E8F0] bg-white p-3">
                    <label className="inline-flex cursor-pointer items-center justify-center rounded-lg bg-[#EEF2FF] px-3 py-2 text-sm font-medium text-[#3558C8] transition hover:bg-[#E0E7FF]">
                      Escolher arquivo
                      <input
                        type="file"
                        accept="application/pdf"
                        onChange={(e) => void handleSelecionarArquivo(slot.id, e.target.files?.[0] || null)}
                        className="hidden"
                      />
                    </label>
                  </div>

                  {extraindoPdfId === slot.id ? (
                    <p className="mt-4 text-xs font-medium text-[#3558C8]">Analisando {obterRotuloSlot(slot)} automaticamente...</p>
                  ) : null}
                </div>
              ))}
            </div>

            {quantidadePdfsVisiveis < 3 ? (
              <div className="mt-5">
                <button
                  type="button"
                  onClick={handleAdicionarMaisPdf}
                  className="w-full rounded-xl border border-[#C7D2FE] bg-[#EEF2FF] px-4 py-3 text-sm font-medium text-[#3558C8] hover:bg-[#E0E7FF] transition"
                >
                  Adicionar PDF {quantidadePdfsVisiveis + 1}
                </button>
              </div>
            ) : null}
          </section>

          <section className="bg-white border border-[#E5E8F0] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E5E8F0]">
              <h2 className="text-base font-semibold text-gray-900">Leitor de PDFs</h2>
              <p className="text-sm text-gray-500 mt-1">
                Compare visualmente até 3 PDFs do fornecedor na mesma tela.
              </p>
            </div>

            {!pdfSlotsVisiveis.some((slot) => slot.dataUrl) ? (
              <div className="px-6 py-10 text-sm text-gray-500">
                Selecione um PDF para abrir o leitor.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 p-6 2xl:grid-cols-3 xl:grid-cols-2">
                {pdfSlotsVisiveis.map((slot) => (
                  <div key={slot.id} className="overflow-hidden rounded-2xl border border-[#DCE4F5] bg-[#FAFBFF]">
                    <div className="border-b border-[#E5E8F0] bg-white px-4 py-3">
                      <p className="text-sm font-semibold text-gray-900">{obterRotuloSlot(slot)}</p>
                      <p className="mt-1 text-xs text-gray-500">
                        {slot.arquivo ? slot.arquivo.name : 'Nenhum arquivo carregado.'}
                      </p>
                    </div>
                    {slot.dataUrl ? (
                      <iframe title={`Leitor de ${obterRotuloSlot(slot)}`} src={slot.dataUrl} className="h-[760px] w-full bg-white" />
                    ) : (
                      <div className="flex h-[760px] items-center justify-center px-6 text-center text-sm text-gray-500">
                        Adicione um arquivo neste slot para comparar com os demais PDFs.
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        <section className="bg-white border border-[#E5E8F0] rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E5E8F0]">
            <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
              <div>
                <h2 className="text-base font-semibold text-gray-900">Tabela de visualização</h2>
                <p className="text-sm text-gray-500 mt-1">
                  Itens identificados a partir da análise do {slotTabelaAtivo?.nome || 'PDF selecionado'}.
                </p>
                <p className="mt-2 text-xs text-gray-400">
                  {itensSelecionadosAtivos.length} item(ns) selecionado(s) para o PDF final.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleAdicionarItemManual(slotTabelaAtivo?.id || 0)}
                  disabled={!slotTabelaAtivo?.arquivo}
                  className="inline-flex items-center justify-center rounded-xl border border-[#C7D2FE] bg-[#EEF2FF] px-4 py-2.5 text-sm font-medium text-[#3558C8] transition hover:bg-[#E0E7FF] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  Adicionar item manual
                </button>
                <button
                  type="button"
                  onClick={() => handleSelecionarTodosItens(slotTabelaAtivo?.id || 0, !todosItensAtivosSelecionados)}
                  disabled={!slotTabelaAtivo?.itensExtraidos.length}
                  className="inline-flex items-center justify-center rounded-xl border border-[#D7DCEC] bg-white px-4 py-2.5 text-sm font-medium text-[#3558C8] transition hover:bg-[#F1F5FF] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {todosItensAtivosSelecionados ? 'Limpar seleção' : 'Selecionar todos'}
                </button>
                <button
                  type="button"
                  onClick={() => setPdfPendenteDownloadId(slotTabelaAtivo?.id || null)}
                  disabled={
                    !slotPodeBaixarPdfFinal(slotTabelaAtivo) ||
                    gerandoPdfFinalId === slotTabelaAtivo?.id
                  }
                  className="inline-flex items-center justify-center rounded-xl bg-[#4169E1] px-4 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-[#3558C8] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {gerandoPdfFinalId === slotTabelaAtivo?.id ? 'Gerando PDF final...' : 'Baixar PDF final'}
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 border-b border-[#E5E8F0] px-6 py-4">
            {pdfSlotsVisiveis.map((slot) => (
              <button
                key={slot.id}
                type="button"
                onClick={() => setPdfTabelaAtivoId(slot.id)}
                className={`rounded-xl px-4 py-2 text-sm font-medium transition ${
                  pdfTabelaAtivoId === slot.id
                    ? 'bg-[#4169E1] text-white'
                    : 'border border-[#D7DCEC] bg-white text-[#3558C8] hover:bg-[#F1F5FF]'
                }`}
              >
                {obterRotuloSlot(slot)}
              </button>
            ))}
          </div>

          {slotTabelaAtivo?.itensExtraidos.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead className="bg-[#F5F7FB]">
                  <tr>
                    <th className="px-4 py-3 text-xs font-medium uppercase tracking-wider text-gray-500">Selecionar</th>
                    <th className="px-4 py-3 text-xs font-medium uppercase tracking-wider text-gray-500">Nome do Produto</th>
                    <th className="px-4 py-3 text-xs font-medium uppercase tracking-wider text-gray-500">Grupo</th>
                    <th className="px-4 py-3 text-xs font-medium uppercase tracking-wider text-gray-500">Fabricante</th>
                    <th className="px-4 py-3 text-xs font-medium uppercase tracking-wider text-gray-500">Qtd</th>
                    <th className="px-4 py-3 text-xs font-medium uppercase tracking-wider text-gray-500">UN</th>
                    <th className="px-4 py-3 text-xs font-medium uppercase tracking-wider text-gray-500">Unidade de Conteúdo</th>
                    <th className="px-4 py-3 text-xs font-medium uppercase tracking-wider text-gray-500">Vl. Unit</th>
                    <th className="px-4 py-3 text-xs font-medium uppercase tracking-wider text-gray-500">Valor por Unidade</th>
                    <th className="px-4 py-3 text-xs font-medium uppercase tracking-wider text-gray-500">Vl. Tot</th>
                    <th className="px-4 py-3 text-xs font-medium uppercase tracking-wider text-gray-500">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F3F9]">
                  {slotTabelaAtivo.itensExtraidos.map((item) => (
                    <tr
                      key={`${slotTabelaAtivo.id}-${item.id}`}
                      className={item.selecionado ? 'bg-[#EAF2FF]' : 'bg-white'}
                    >
                      <td className="px-4 py-3 text-sm text-gray-700">
                        <label className="inline-flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={item.selecionado}
                            onChange={(event) => handleAlterarSelecaoItem(slotTabelaAtivo.id, item.id, event.target.checked)}
                            className="h-4 w-4 rounded border-[#C7D2FE] text-[#4169E1] focus:ring-[#4169E1]/30"
                          />
                          <span className="text-xs text-gray-500">Incluir</span>
                        </label>
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-700">
                        <input
                          type="text"
                          value={item.nomeProduto || ''}
                          onChange={(event) => handleAlterarNomeProdutoItem(slotTabelaAtivo.id, item.id, event.target.value)}
                          className="w-56 rounded-lg border border-[#D7DCEC] bg-white px-3 py-2 text-sm text-gray-700 outline-none transition focus:border-[#4169E1] focus:ring-2 focus:ring-[#DCE6FF]"
                          placeholder="Nome do produto"
                        />
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-700">
                        {(() => {
                          const gruposDisponiveisItem = getGruposDisponiveisParaItem(slotTabelaAtivo, item.id);

                          return (
                        <select
                          value={item.grupo || ''}
                          onChange={(event) => handleAlterarGrupoItem(slotTabelaAtivo.id, item.id, event.target.value)}
                          disabled={gruposDisponiveisItem.length === 0}
                          className="w-56 rounded-lg border border-[#D7DCEC] bg-white px-3 py-2 text-sm text-gray-700 outline-none transition focus:border-[#4169E1] focus:ring-2 focus:ring-[#DCE6FF] disabled:cursor-not-allowed disabled:bg-[#F8FAFC] disabled:text-gray-400"
                        >
                          <option value="">{gruposSugeridos.length ? 'Selecione um grupo' : 'Vincule uma cotação'}</option>
                          {gruposDisponiveisItem.map((grupo) => (
                            <option key={`${slotTabelaAtivo.id}-${item.id}-${grupo}`} value={grupo}>
                              {grupo}
                            </option>
                          ))}
                        </select>
                          );
                        })()}
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-700">
                        <input
                          type="text"
                          value={item.fabricante || ''}
                          onChange={(event) => handleAlterarFabricanteItem(slotTabelaAtivo.id, item.id, event.target.value)}
                          className="w-40 rounded-lg border border-[#D7DCEC] bg-white px-3 py-2 text-sm text-gray-700 outline-none transition focus:border-[#4169E1] focus:ring-2 focus:ring-[#DCE6FF]"
                          placeholder="Fabricante"
                        />
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-700">
                        <input
                          type="text"
                          inputMode="decimal"
                          value={item.quantidade || ''}
                          onChange={(event) => handleAlterarQuantidadeItem(slotTabelaAtivo.id, item.id, event.target.value)}
                          className="w-24 rounded-lg border border-[#D7DCEC] bg-white px-3 py-2 text-sm text-gray-700 outline-none transition focus:border-[#4169E1] focus:ring-2 focus:ring-[#DCE6FF]"
                          placeholder="Qtd"
                        />
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-700">
                        <input
                          type="text"
                          value={item.unidade || ''}
                          onChange={(event) => handleAlterarUnidadeItem(slotTabelaAtivo.id, item.id, event.target.value)}
                          className="w-20 rounded-lg border border-[#D7DCEC] bg-white px-3 py-2 text-sm uppercase text-gray-700 outline-none transition focus:border-[#4169E1] focus:ring-2 focus:ring-[#DCE6FF]"
                          placeholder="UN"
                        />
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-700">
                        <input
                          type="text"
                          inputMode="decimal"
                          value={item.unidadeConteudo || ''}
                          onChange={(event) => handleAlterarUnidadeConteudoItem(slotTabelaAtivo.id, item.id, event.target.value)}
                          className="w-28 rounded-lg border border-[#D7DCEC] bg-white px-3 py-2 text-sm text-gray-700 outline-none transition focus:border-[#4169E1] focus:ring-2 focus:ring-[#DCE6FF]"
                          placeholder="Conteúdo"
                        />
                      </td>
                      <td className="px-4 py-3 text-sm font-semibold text-[#3558C8]">
                        <input
                          type="text"
                          inputMode="decimal"
                          value={item.valorUnitario || ''}
                          onChange={(event) => handleAlterarValorUnitarioItem(slotTabelaAtivo.id, item.id, event.target.value)}
                          className="w-28 rounded-lg border border-[#D7DCEC] bg-white px-3 py-2 text-sm font-semibold text-[#3558C8] outline-none transition focus:border-[#4169E1] focus:ring-2 focus:ring-[#DCE6FF]"
                          placeholder="Vl. Unit"
                        />
                      </td>
                      <td className="px-4 py-3 text-sm font-semibold text-[#3558C8]">
                        {(() => {
                          const valorAjustado = calcularValorPorUnidadeConteudo(item.unidadeConteudo, item.valorUnitario);

                          return (
                            <div>
                              <p>{valorAjustado === null ? '-' : formatarValorUnitarioCotacao(valorAjustado)}</p>
                              {String(item.unidadeConteudo || '').trim() ? (
                                <p className="mt-1 text-xs font-normal text-gray-400">Resultado da divisao</p>
                              ) : null}
                            </div>
                          );
                        })()}
                      </td>
                      <td className="px-4 py-3 text-sm font-semibold text-gray-900">{item.valorTotal || '-'}</td>
                      <td className="px-4 py-3 text-sm text-gray-700">
                        <button
                          type="button"
                          onClick={() => setItemPendenteRemocao({ slotId: slotTabelaAtivo.id, itemId: item.id })}
                          className="inline-flex items-center justify-center rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 transition hover:bg-red-100"
                        >
                          Remover
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="px-6 py-10 text-sm text-gray-500">
              {slotTabelaAtivo?.arquivo
                ? `Nenhum item foi carregado no ${slotTabelaAtivo.nome}. Use "Adicionar item manual" para incluir produtos na tabela.`
                : `Depois de analisar o ${slotTabelaAtivo?.nome || 'PDF selecionado'}, os itens extraídos aparecem aqui para conferência.`}
            </div>
          )}
        </section>

        <section className="bg-white border border-[#E5E8F0] rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E5E8F0]">
            <h2 className="text-base font-semibold text-gray-900">Comparação por grupos</h2>
            <p className="text-sm text-gray-500 mt-1">
              Compara `Vl. Unit`, `Valor por Unidade` e `Vl. Tot` entre produtos de grupos em comum nos PDFs carregados.
            </p>
          </div>

          {comparacaoGrupos.length > 0 ? (
            <div className="space-y-6 p-6">
              {comparacaoGrupos.map((grupoComparado) => (
                <div key={grupoComparado.grupo} className="rounded-2xl border border-[#E5E8F0] bg-[#FAFBFF]">
                  <div className="border-b border-[#E5E8F0] px-5 py-4">
                    <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
                      <div>
                        <p className="text-sm font-semibold text-gray-900">Grupo: {grupoComparado.grupo}</p>
                        <p className="mt-1 text-xs text-gray-500">
                          Itens classificados neste grupo em {grupoComparado.slotsComparados.length} PDF(s).
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {grupoComparado.slotsComparados.map((slotComparado) => (
                          <div
                            key={`${grupoComparado.grupo}-${slotComparado.slotId}`}
                            className="rounded-xl border border-[#DCE6FF] bg-white px-3 py-2 text-xs text-[#3558C8]"
                          >
                            <span className="font-semibold">{slotComparado.slotNome}</span>
                            <span className="ml-2">
                              Subtotal do grupo:{' '}
                              {slotComparado.subtotalGrupo === null ? '-' : formatarValorTotalCotacao(slotComparado.subtotalGrupo)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left">
                      <thead className="bg-white">
                        <tr>
                          {grupoComparado.slotsComparados.map((slotComparado) => (
                            <th
                              key={`${grupoComparado.grupo}-cabecalho-${slotComparado.slotId}`}
                              className="px-4 py-3 text-xs font-medium uppercase tracking-wider text-gray-500"
                            >
                              {slotComparado.slotNome}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        <tr className="bg-white align-top">
                          {grupoComparado.slotsComparados.map((slotComparado) => (
                            <td
                              key={`${grupoComparado.grupo}-itens-${slotComparado.slotId}`}
                              className="px-4 py-4 text-sm text-gray-700"
                            >
                              <div className="space-y-3">
                                {slotComparado.itens.map((itemPdf) => {
                                  const unitarioDestaque =
                                    itemPdf.valorUnitarioNumero !== null &&
                                    grupoComparado.menorValorUnitarioGrupo !== null &&
                                    itemPdf.valorUnitarioNumero === grupoComparado.menorValorUnitarioGrupo;
                                  const unitarioMaiorDestaque =
                                    itemPdf.valorUnitarioNumero !== null &&
                                    grupoComparado.maiorValorUnitarioGrupo !== null &&
                                    itemPdf.valorUnitarioNumero === grupoComparado.maiorValorUnitarioGrupo;
                                  const valorPorUnidadeDestaque =
                                    itemPdf.valorPorUnidadeNumero !== null &&
                                    grupoComparado.menorValorPorUnidadeGrupo !== null &&
                                    itemPdf.valorPorUnidadeNumero === grupoComparado.menorValorPorUnidadeGrupo;
                                  const valorPorUnidadeMaiorDestaque =
                                    itemPdf.valorPorUnidadeNumero !== null &&
                                    grupoComparado.maiorValorPorUnidadeGrupo !== null &&
                                    itemPdf.valorPorUnidadeNumero === grupoComparado.maiorValorPorUnidadeGrupo;
                                  const totalDestaque =
                                    itemPdf.valorTotalNumero !== null &&
                                    grupoComparado.menorValorTotalGrupo !== null &&
                                    itemPdf.valorTotalNumero === grupoComparado.menorValorTotalGrupo;
                                  const totalMaiorDestaque =
                                    itemPdf.valorTotalNumero !== null &&
                                    grupoComparado.maiorValorTotalGrupo !== null &&
                                    itemPdf.valorTotalNumero === grupoComparado.maiorValorTotalGrupo;

                                  return (
                                    <button
                                      key={`${slotComparado.slotId}-${itemPdf.id}`}
                                      type="button"
                                      onClick={() => handleSelecionarItemDaComparacao(slotComparado.slotId, itemPdf.id)}
                                      className={`w-full rounded-xl border p-3 text-left transition ${
                                        itemPdf.selecionado
                                          ? 'border-[#9DB7FF] bg-[#EAF2FF] shadow-sm hover:bg-[#DDE9FF]'
                                          : 'border-[#E5E8F0] bg-white hover:border-[#D7E3FF] hover:bg-white'
                                      }`}
                                    >
                                      <p className="font-medium text-gray-900">{itemPdf.nomeProduto || 'Produto sem descrição'}</p>
                                      <p className="mt-1 text-xs text-gray-500">
                                        {itemPdf.quantidade || '-'} {itemPdf.unidade || ''}
                                      </p>
                                      <div className="mt-2 flex items-center gap-2">
                                        <span className="text-xs uppercase tracking-wider text-gray-400">Vl. Unit</span>
                                        <span
                                          className={`font-semibold ${
                                            unitarioDestaque
                                              ? 'text-emerald-600'
                                              : unitarioMaiorDestaque
                                                ? 'text-red-600'
                                                : 'text-[#3558C8]'
                                          }`}
                                        >
                                          {itemPdf.valorUnitario || '-'}
                                        </span>
                                      </div>
                                      <div className="mt-1 flex items-center gap-2">
                                        <span className="text-xs uppercase tracking-wider text-gray-400">Valor por Unidade</span>
                                        <span
                                          className={`font-semibold ${
                                            valorPorUnidadeDestaque
                                              ? 'text-emerald-600'
                                              : valorPorUnidadeMaiorDestaque
                                                ? 'text-red-600'
                                                : 'text-[#3558C8]'
                                          }`}
                                        >
                                          {itemPdf.valorPorUnidade || '-'}
                                        </span>
                                      </div>
                                      <div className="mt-1 flex items-center gap-2">
                                        <span className="text-xs uppercase tracking-wider text-gray-400">Vl. Tot</span>
                                        <span
                                          className={`font-semibold ${
                                            totalDestaque
                                              ? 'text-emerald-600'
                                              : totalMaiorDestaque
                                                ? 'text-red-600'
                                                : 'text-gray-900'
                                          }`}
                                        >
                                          {itemPdf.valorTotal || '-'}
                                        </span>
                                      </div>
                                    </button>
                                  );
                                })}
                              </div>
                            </td>
                          ))}
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="px-6 py-10 text-sm text-gray-500">
              Vincule grupos iguais em pelo menos dois PDFs para liberar a comparação automática de `Vl. Unit` e `Vl. Tot`.
            </div>
          )}
        </section>

        <Dialog open={Boolean(fornecedorAbertoSlotId)} onOpenChange={(open) => (!open ? setFornecedorAbertoSlotId(null) : undefined)}>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>Vincular fornecedor</DialogTitle>
              <DialogDescription>
                Selecione um fornecedor cadastrado para associar ao PDF atual. Se não existir cadastro, use a tela de fornecedores.
              </DialogDescription>
            </DialogHeader>

            <div className="max-h-[360px] space-y-3 overflow-y-auto pr-1">
              {carregandoFornecedores ? (
                <p className="text-sm text-gray-500">Carregando fornecedores...</p>
              ) : fornecedoresDisponiveis.length === 0 ? (
                <div className="rounded-xl border border-[#E5E8F0] bg-[#F8FAFC] p-4 text-sm text-gray-500">
                  Nenhum fornecedor cadastrado no momento.
                </div>
              ) : (
                fornecedoresDisponiveis
                  .slice()
                  .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
                  .map((fornecedor) => (
                    <button
                      key={fornecedor.id}
                      type="button"
                      onClick={() => handleSelecionarFornecedor(fornecedorAbertoSlotId || 0, fornecedor)}
                      className="w-full rounded-xl border border-[#E5E8F0] bg-white p-4 text-left transition hover:border-[#C7D2FE] hover:bg-[#F8FAFF]"
                    >
                      <p className="text-sm font-semibold text-gray-900">{fornecedor.nome}</p>
                      <p className="mt-1 text-xs text-gray-500">
                        {[fornecedor.responsavel, fornecedor.telefone, fornecedor.email].filter(Boolean).join(' • ') || 'Sem detalhes adicionais'}
                      </p>
                    </button>
                  ))
              )}
            </div>

            <DialogFooter>
              <button
                type="button"
                onClick={() => setFornecedorAbertoSlotId(null)}
                className="rounded-xl border border-[#E5E8F0] bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-[#F8FAFC] transition"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  setFornecedorAbertoSlotId(null);
                  navigate('/cotacao/fornecedores');
                }}
                className="rounded-xl bg-[#4169E1] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#3558C8] transition"
              >
                Cadastrar fornecedor
              </button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={Boolean(pdfPendenteRemocao)} onOpenChange={(open) => (!open ? setPdfPendenteRemocaoId(null) : undefined)}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Remover este PDF?</DialogTitle>
              <DialogDescription>
                {pdfPendenteRemocao
                  ? `Ao remover o ${pdfPendenteRemocao.nome}, o sistema também limpará o arquivo, os itens analisados, os grupos atribuídos e a cotação vinculada a este PDF.`
                  : 'Confirme a remoção deste item.'}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <button
                type="button"
                onClick={() => setPdfPendenteRemocaoId(null)}
                className="rounded-xl border border-[#E5E8F0] bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-[#F8FAFC] transition"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={confirmarRemocaoPdf}
                className="rounded-xl bg-red-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-red-700 transition"
              >
                Remover
              </button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={Boolean(pdfPendenteDownload)} onOpenChange={(open) => (!open ? setPdfPendenteDownloadId(null) : undefined)}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Baixar PDF final agora?</DialogTitle>
              <DialogDescription>
                {pdfPendenteDownload
                  ? `Ao continuar, o PDF final do ${pdfPendenteDownload.nome} será gerado e ficará armazenado em Histórico para acesso futuro, caso você queira consultar novamente.`
                  : 'Confirme para gerar o PDF final. Depois, ele ficará salvo no Histórico para consulta futura.'}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <button
                type="button"
                onClick={() => setPdfPendenteDownloadId(null)}
                className="rounded-xl border border-[#E5E8F0] bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-[#F8FAFC] transition"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={confirmarDownloadPdfFinal}
                className="rounded-xl bg-[#4169E1] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#3558C8] transition"
              >
                Confirmar e baixar
              </button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={Boolean(finalizacaoPendente)} onOpenChange={(open) => (!open ? setFinalizacaoPendente(null) : undefined)}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Finalizar cotação?</DialogTitle>
              <DialogDescription>
                {finalizacaoPendente
                  ? `O pedido "${finalizacaoPendente.nome}" já foi salvo no Histórico. Ao confirmar, a tela será reiniciada para começar uma nova cotação.`
                  : 'O pedido já foi salvo no Histórico. Confirme para reiniciar a tela.'}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <button
                type="button"
                onClick={() => setFinalizacaoPendente(null)}
                className="rounded-xl border border-[#E5E8F0] bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-[#F8FAFC] transition"
              >
                Continuar editando
              </button>
              <button
                type="button"
                onClick={() => resetarTelaCotacaoFinal('/estoque-central?aba=inspecao')}
                className="rounded-xl bg-[#4169E1] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#3558C8] transition"
              >
                Ir para Inspeção de pedidos
              </button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={Boolean(itemPendenteRemocaoDetalhe)} onOpenChange={(open) => (!open ? setItemPendenteRemocao(null) : undefined)}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Remover este item?</DialogTitle>
              <DialogDescription>
                {itemPendenteRemocaoDetalhe
                  ? `Ao remover este item de ${itemPendenteRemocaoDetalhe.slot.nome}, a linha "${itemPendenteRemocaoDetalhe.item.nomeProduto || 'Item manual'}" será apagada da tabela de visualização.`
                  : 'Confirme para remover este item da tabela de visualização.'}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <button
                type="button"
                onClick={() => setItemPendenteRemocao(null)}
                className="inline-flex items-center justify-center rounded-xl border border-[#D7DCEC] bg-white px-4 py-2 text-sm font-medium text-gray-600 transition hover:bg-[#F8FAFC]"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={confirmarRemocaoItem}
                className="inline-flex items-center justify-center rounded-xl bg-red-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-red-700"
              >
                Remover item
              </button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
}
