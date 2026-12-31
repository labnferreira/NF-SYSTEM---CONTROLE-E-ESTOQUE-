import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router';
import BarcodeScanner from '../components/BarcodeScanner';
import { Emitente, ProdutoLeitura } from '../types/nfe';
import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import UnidadeOperacionalShell from '../components/UnidadeOperacionalShell';
import { CLASSIFICACOES_LIST } from '../data/catalogo';
import { formatarErro } from '../utils/formatarErro';
import { buildAuthHeaders } from '../utils/requestAuth';
import { validarConteudoManual } from '../utils/validarConteudoManual';
import {
  calcularTotalConsolidadoItens,
  calcularTotalItemConsolidado,
  calcularTotalPorApresentacao,
  inferirQtdPorApresentacaoXml,
  normalizarQtdPorApresentacao,
  normalizarUnidadeConteudo,
} from '../utils/conteudo';
import { extrairValidadeELoteDoTexto, normalizarValidade } from '../utils/validade';
import { buscarUnidadePorSlug } from '../utils/unidadesApi';
import UnidadeMedidaInput from '../components/UnidadeMedidaInput';

type ProdutoUnidade = {
  id: string;
  codigo: string;
  nome: string;
  unidade: string;
  qtdDisponivel: number;
  lote: string;
  localizacao: string;
  validade: string;
  classificacao?: string;
  categoria: string;
  fornecedor: string;
  qtdReservada: number;
  qtdMinima: number;
  nfeDetails?: ProdutoLeitura;
  emitente?: Emitente;
};

const API_BASE = `https://${projectId}.supabase.co/functions/v1/server`;

type ModalTipo = 'leitura-codigo' | null;

export default function ReceberMateriaisUnidade() {
  const { slug } = useParams<{ slug: string }>();
  const slugAtual = slug ?? '';
  const [nomeUnidade, setNomeUnidade] = useState('Unidade');
  const [items, setItems] = useState<ProdutoUnidade[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState<ModalTipo>(null);
  const [produtosLeitura, setProdutosLeitura] = useState<ProdutoLeitura[]>([]);
  const [emitenteAtual, setEmitenteAtual] = useState<Emitente | undefined>(undefined);
  const [salvando, setSalvando] = useState(false);
  const [mostrarFormManual, setMostrarFormManual] = useState(false);
  const [errosManual, setErrosManual] = useState<Record<string, string>>({});
  const [formManual, setFormManual] = useState({
    codigo: '',
    nome: '',
    categoria: 'Coleta e Laboratório',
    classificacao: '',
    fornecedor: '',
    localizacao: '',
    unidade: 'UN',
    qtdPorApresentacao: '',
    unidadesPorConteudo: 'UN',
    precoUnitario: '',
    precoTotal: '',
    lotes: [{ quantidade: 1, lote: '', validade: '' }],
  });

  const normalizarTexto = (v: unknown) => String(v ?? '').trim().toLowerCase();
  const normalizarNumero = (v: unknown) => {
    const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(',', '.'));
    if (!Number.isFinite(n)) return 0;
    return Math.round(n * 100) / 100;
  };
  const normalizarChave = (v: unknown) =>
    String(v ?? '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .replace(/[^\w]/g, '_');
  const criarIdEstoque = (codigo: string, lote: string, validade: string) => {
    const c = normalizarChave(codigo);
    const l = normalizarChave(lote);
    const v = normalizarChave(validade);
    const id = [c, l, v].filter(Boolean).join('__');
    return id || c || `item__${Date.now()}`;
  };
  const compararOpcional = (a: string, b: string) => {
    if (!a && !b) return true;
    if (!a || !b) return false;
    return a === b;
  };
  const obterLote = (p: ProdutoLeitura) => normalizarTexto(p.lote ?? p.nLote);
  const obterValidade = (p: ProdutoLeitura) => {
    const raw = p.validade ?? p.dVal;
    const norm = normalizarValidade(raw);
    return normalizarTexto(norm || raw);
  };
  const obterValorUnitario = (p: ProdutoLeitura) => normalizarNumero(p.valorUnitario ?? p.vUnCom);

  const saoProdutosIguais = (p1: ProdutoLeitura, p2: ProdutoLeitura): boolean => {
    const nome1 = normalizarTexto(p1.nome ?? p1.xProd);
    const nome2 = normalizarTexto(p2.nome ?? p2.xProd);
    if (nome1 !== nome2) return false;

    const codigo1 = normalizarTexto(p1.codigo ?? p1.cProd);
    const codigo2 = normalizarTexto(p2.codigo ?? p2.cProd);
    if (!compararOpcional(codigo1, codigo2)) return false;

    if (!compararOpcional(normalizarTexto(p1.unidade ?? p1.uCom), normalizarTexto(p2.unidade ?? p2.uCom))) return false;
    if (!compararOpcional(obterLote(p1), obterLote(p2))) return false;
    if (!compararOpcional(obterValidade(p1), obterValidade(p2))) return false;

    if (obterValorUnitario(p1) !== obterValorUnitario(p2)) return false;

    if (!compararOpcional(normalizarTexto(p1.cEAN), normalizarTexto(p2.cEAN))) return false;
    if (!compararOpcional(normalizarTexto(p1.NCM), normalizarTexto(p2.NCM))) return false;
    if (!compararOpcional(normalizarTexto(p1.CEST), normalizarTexto(p2.CEST))) return false;
    if (!compararOpcional(normalizarTexto(p1.CFOP), normalizarTexto(p2.CFOP))) return false;
    if (!compararOpcional(normalizarTexto(p1.classificacao), normalizarTexto(p2.classificacao))) return false;
    if (!compararOpcional(normalizarTexto(p1.fornecedor), normalizarTexto(p2.fornecedor))) return false;
    if (!compararOpcional(normalizarTexto(p1.localizacao), normalizarTexto(p2.localizacao))) return false;

    return true;
  };

  const headers = {
    Authorization: `Bearer ${publicAnonKey}`,
    ...buildAuthHeaders(),
  };

  const carregar = async () => {
    if (!slugAtual) return;
    try {
      setLoading(true);
      setErro(null);
      const res = await fetch(`${API_BASE}/estoque-unidade/${slugAtual}`, { headers });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(String(data?.error || `HTTP ${res.status}`));
      setItems(Array.isArray(data?.produtos) ? data.produtos : []);
    } catch (e) {
      setErro(formatarErro(e));
      setItems([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!slugAtual) return;
    buscarUnidadePorSlug(slugAtual)
      .then((unidade) => setNomeUnidade(unidade?.nome || slugAtual))
      .catch(() => setNomeUnidade(slugAtual));
    carregar();
  }, [slugAtual]);

  const totalItensMovimento = useMemo(() => calcularTotalConsolidadoItens(produtosLeitura), [produtosLeitura]);
  const itensMovimentoInvalidos = useMemo(
    () => produtosLeitura.filter((p) => calcularTotalItemConsolidado(p.quantidade, p.qtdPorApresentacao, p.unidadesPorConteudo, p.unidade ?? p.uCom) <= 0),
    [produtosLeitura],
  );

  const formatarDataDigitada = (valor: string) => {
    const digitos = valor.replace(/\D/g, '').slice(0, 8);
    const dia = digitos.slice(0, 2);
    const mes = digitos.slice(2, 4);
    const ano = digitos.slice(4, 8);
    return [dia, mes, ano].filter(Boolean).join('/');
  };

  const formatarValidadeInput = (valor: string) => {
    const norm = normalizarValidade(valor);
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(norm)) return norm;
    return formatarDataDigitada(valor);
  };

  const handleProdutoEncontrado = (produto: ProdutoLeitura) => {
    setProdutosLeitura((prev) => {
      const idx = prev.findIndex((p) => saoProdutosIguais(p, produto));
      if (idx === -1) return [...prev, produto];

      const existente = prev[idx];
      const novaQtd = (existente.quantidade || 0) + (produto.quantidade || 1);
      const vUn = normalizarNumero(produto.valorUnitario ?? existente.valorUnitario ?? produto.vUnCom ?? existente.vUnCom);
      const vTot = vUn * novaQtd;

      const atualizado: ProdutoLeitura = {
        ...existente,
        ...produto,
        quantidade: novaQtd,
        valorUnitario: vUn,
        valorTotal: vTot,
        qCom: novaQtd,
        vUnCom: vUn,
        vProd: vTot,
      };

      const novaLista = [...prev];
      novaLista[idx] = atualizado;
      return novaLista;
    });
  };

  const handleVariosProdutosEncontrados = (novosProdutos: ProdutoLeitura[], emitente?: Emitente) => {
    setEmitenteAtual(emitente);
    setProdutosLeitura((prev) => {
      const listaAtualizada = [...prev];

      for (const produtoRaw of novosProdutos) {
        const qtdItem = Number(produtoRaw.quantidade || produtoRaw.qCom || 0) || 1;
        const infoApres = (!produtoRaw.qtdPorApresentacao || Number(produtoRaw.qtdPorApresentacao) <= 0)
          ? inferirQtdPorApresentacaoXml(produtoRaw.unidade || produtoRaw.uCom, qtdItem)
          : {};
        const textoDescricao = String(produtoRaw.nome || produtoRaw.xProd || '');
        const extracao = (!produtoRaw.validade || !produtoRaw.lote) ? extrairValidadeELoteDoTexto(textoDescricao) : null;
        const validadeFinal = produtoRaw.validade || produtoRaw.dVal || extracao?.validade || '';
        const loteFinal = produtoRaw.lote || produtoRaw.nLote || extracao?.lote || '';
        const produto: ProdutoLeitura = {
          ...produtoRaw,
          ...infoApres,
          validade: validadeFinal,
          dVal: validadeFinal,
          lote: loteFinal,
          nLote: loteFinal,
          qtdPorApresentacao: normalizarQtdPorApresentacao(produtoRaw.qtdPorApresentacao || infoApres.qtdPorApresentacao),
          unidadesPorConteudo: produtoRaw.unidadesPorConteudo || infoApres.unidadesPorConteudo || (() => {
            const uni = normalizarUnidadeConteudo(produtoRaw.unidadesPorConteudo);
            if (uni) return uni;
            const nome = String(produtoRaw.nome ?? produtoRaw.xProd ?? '');
            if (/\bml\b/i.test(nome)) return 'ML';
            return 'UN';
          })(),
        };
        const idx = listaAtualizada.findIndex((p) => saoProdutosIguais(p, produto));
        if (idx === -1) {
          listaAtualizada.push(produto);
        } else {
          const existente = listaAtualizada[idx];
          const novaQtd = (existente.quantidade || 0) + (produto.quantidade || 1);
          const vUn = normalizarNumero(produto.valorUnitario ?? existente.valorUnitario ?? produto.vUnCom ?? existente.vUnCom);
          const vTot = vUn * novaQtd;
          listaAtualizada[idx] = {
            ...existente,
            ...produto,
            quantidade: novaQtd,
            valorUnitario: vUn,
            valorTotal: vTot,
            qCom: novaQtd,
            vUnCom: vUn,
            vProd: vTot,
          };
        }
      }
      return listaAtualizada;
    });
  };

  const removerProdutoLeitura = (index: number) => setProdutosLeitura((prev) => prev.filter((_, i) => i !== index));

  const adicionarProdutoManual = () => {
    const qtdTotal = (formManual.lotes || []).reduce((acc, l) => acc + (parseInt(String(l.quantidade)) || 0), 0);
    const qtdPorApres = parseFloat(String(formManual.qtdPorApresentacao || '').replace(',', '.')) || 0;
    const unConteudo = String(formManual.unidadesPorConteudo || '').trim();

    const erros = validarConteudoManual({
      nome: formManual.nome,
      quantidadeTotal: qtdTotal,
      qtdPorApresentacao: qtdPorApres,
      unidadesPorConteudo: unConteudo,
    });
    if (Object.keys(erros).length > 0) {
      setErrosManual(erros);
      return;
    }

    const lotesValidos = (formManual.lotes || []).filter((l) => (parseInt(String(l.quantidade)) || 0) > 0);
    const produtosManuais: ProdutoLeitura[] = lotesValidos.map((l) => {
      const qtd = parseInt(String(l.quantidade)) || 0;
      const precoUnit = parseFloat(formManual.precoUnitario.replace(',', '.')) || 0;
      const vTot = Math.round(qtd * precoUnit * 100) / 100;
      const validadeRaw = String(l.validade || '').trim();
      const validade = normalizarValidade(validadeRaw) || validadeRaw;
      const lote = String(l.lote || '').trim();

      const qtdPorInferida = normalizarQtdPorApresentacao(qtdPorApres);
      const unInferida = normalizarUnidadeConteudo(unConteudo) || unConteudo;

      return {
        codigo: String(formManual.codigo || formManual.nome || '').trim(),
        nome: String(formManual.nome || '').trim(),
        unidade: String(formManual.unidade || 'UN').trim() || 'UN',
        quantidade: qtd,
        valorUnitario: precoUnit,
        valorTotal: vTot,
        lote,
        validade,
        nLote: lote,
        dVal: validade,
        categoria: String(formManual.categoria || '').trim(),
        classificacao: String(formManual.classificacao || '').trim() || undefined,
        fornecedor: String(formManual.fornecedor || '').trim(),
        localizacao: String(formManual.localizacao || '').trim(),
        qtdPorApresentacao: qtdPorInferida || undefined,
        unidadesPorConteudo: unInferida || undefined,
      } as any;
    });

    setProdutosLeitura((prev) => [...prev, ...produtosManuais]);
    setErrosManual({});
    setFormManual({
      codigo: '',
      nome: '',
      categoria: 'Coleta e Laboratório',
      classificacao: '',
      fornecedor: '',
      localizacao: '',
      unidade: 'UN',
      qtdPorApresentacao: '',
      unidadesPorConteudo: 'UN',
      precoUnitario: '',
      precoTotal: '',
      lotes: [{ quantidade: 1, lote: '', validade: '' }],
    });
    setMostrarFormManual(false);
  };

  const finalizarEntrada = async () => {
    if (!slugAtual || salvando) return;
    try {
      if (produtosLeitura.length === 0) {
        setErro('Adicione pelo menos um item antes de finalizar a entrada.');
        return;
      }
      if (itensMovimentoInvalidos.length > 0) {
        setErro('Todos os itens precisam ter um total individual válido (Qtd. x Qtd. por Apres.) maior que 0.');
        return;
      }

      const totalItensConsolidado = calcularTotalConsolidadoItens(produtosLeitura);
      const totalItensValidado = produtosLeitura.reduce(
        (acc, item) => acc + calcularTotalItemConsolidado(item.quantidade, item.qtdPorApresentacao, item.unidadesPorConteudo, item.unidade ?? item.uCom),
        0,
      );
      if (Math.abs(totalItensConsolidado - totalItensValidado) > 0.0001) {
        setErro('O total consolidado dos itens diverge da soma dos totais individuais. Revise os itens antes de continuar.');
        return;
      }

      setSalvando(true);
      setErro(null);
      setFeedback(null);

      const movimentosPorId = new Map<
        string,
        { id: string; quantidade: number; produtoPatch: Record<string, unknown> }
      >();
      const itensResumoAudit: Array<{
        id: string;
        codigo: string;
        nome: string;
        classificacao?: string;
        quantidade: number;
        unidade: string;
        lote: string;
        validade: string;
      }> = [];

      for (const produtoLeitura of produtosLeitura) {
        const loteEntrada = String(produtoLeitura.lote || produtoLeitura.nLote || '');
        const validadeEntradaRaw = String(produtoLeitura.validade || produtoLeitura.dVal || '').trim();
        const validadeEntrada = normalizarValidade(validadeEntradaRaw) || validadeEntradaRaw;
        const idEntrada = criarIdEstoque(String(produtoLeitura.codigo || ''), loteEntrada, validadeEntrada);
        const produtoExistente = items.find(
          (p) =>
            p.id === idEntrada ||
            (normalizarTexto(p.codigo) === normalizarTexto(produtoLeitura.codigo) &&
              normalizarTexto(p.lote) === normalizarTexto(loteEntrada) &&
              normalizarTexto(p.validade) === normalizarTexto(validadeEntrada)),
        );
        const idAlvo = produtoExistente?.id || idEntrada;
        const qtdEntrada = Number(produtoLeitura.quantidade || 1) || 1;

        const patchItem: Record<string, unknown> = produtoExistente
          ? {
              id: idAlvo,
              lote: loteEntrada || produtoExistente.lote,
              validade: validadeEntrada || produtoExistente.validade,
              nfeDetails: produtoLeitura,
              emitente: emitenteAtual,
              categoria: (produtoLeitura as any).categoria || produtoExistente.categoria,
              classificacao: (produtoLeitura as any).classificacao || produtoExistente.classificacao,
              localizacao: (produtoLeitura as any).localizacao || produtoExistente.localizacao,
              fornecedor: (produtoLeitura as any).fornecedor || emitenteAtual?.xNome || produtoExistente.fornecedor,
            }
          : {
              id: idAlvo,
              codigo: String(produtoLeitura.codigo || ''),
              nome: String(produtoLeitura.nome || ''),
              categoria: (produtoLeitura as any).categoria || 'Coleta e Laboratório',
              classificacao: (produtoLeitura as any).classificacao,
              lote: loteEntrada,
              localizacao: (produtoLeitura as any).localizacao || '',
              qtdReservada: 0,
              qtdMinima: 0,
              validade: validadeEntrada,
              fornecedor: (produtoLeitura as any).fornecedor || emitenteAtual?.xNome || '',
              unidade: String(produtoLeitura.unidade || 'UN'),
              nfeDetails: produtoLeitura,
              emitente: emitenteAtual,
            };

        const prevMov = movimentosPorId.get(idAlvo);
        movimentosPorId.set(idAlvo, {
          id: idAlvo,
          quantidade: Number((((prevMov?.quantidade || 0) + qtdEntrada)).toFixed(4)),
          produtoPatch: patchItem,
        });

        itensResumoAudit.push({
          id: idAlvo,
          codigo: String(produtoLeitura.codigo || ''),
          nome: String(produtoLeitura.nome || ''),
          classificacao: (produtoLeitura as any).classificacao,
          quantidade: qtdEntrada,
          unidade: String(produtoLeitura.unidade || 'UN'),
          lote: loteEntrada,
          validade: validadeEntrada,
        });
      }

      const res = await fetch(`${API_BASE}/estoque-unidade/${encodeURIComponent(slugAtual)}/movimentar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          operacao: 'entrada',
          movimentos: Array.from(movimentosPorId.values()),
          audit: {
            type: 'entrada',
            totalProdutos: produtosLeitura.length,
            totalItensConsolidado,
            fornecedor: emitenteAtual?.xNome,
            itens: itensResumoAudit,
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok || !Array.isArray(data?.resultados)) {
        throw new Error(String(data?.error || `HTTP ${res.status}`));
      }

      for (const r of data.resultados) {
        const saldoAtual = Number(r?.saldoAtual ?? 0);
        const saldoConfirmado = Number(r?.saldoConfirmado ?? r?.saldoAtual ?? 0);
        if (r?.verificado === false || !Number.isFinite(saldoConfirmado) || Math.abs(saldoConfirmado - saldoAtual) > 0.0001) {
          throw new Error('Divergência detectada ao reafirmar a entrada no estoque da unidade.');
        }
      }

      setProdutosLeitura([]);
      setEmitenteAtual(undefined);
      setModal(null);
      setFeedback('Entrada finalizada e reafirmada no estoque da unidade.');
      await carregar();
    } catch (e) {
      setErro(formatarErro(e));
    } finally {
      setSalvando(false);
    }
  };

  return (
    <UnidadeOperacionalShell
      slug={slugAtual}
      active="receber"
      title="Receber Materiais"
      subtitle="Lançamento de materiais no estoque da unidade"
      unidadeNome={nomeUnidade}
      headerActions={
        <button
          onClick={() => {
            setProdutosLeitura([]);
            setModal('leitura-codigo');
          }}
          className="flex items-center gap-2 px-4 py-2 bg-[#4169E1] hover:bg-[#3558C8] text-white rounded-lg text-sm font-medium transition"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M12 4v1m6 11h2m-6 0h-2v4m0-11v3m0 0h.01M12 12h4.01M16 20h4M4 12h4m12 0h.01M5 8h2a1 1 0 001-1V5a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1zm12 0h2a1 1 0 001-1V5a1 1 0 00-1-1h-2a1 1 0 00-1 1v2a1 1 0 001 1zM5 20h2a1 1 0 001-1v-2a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1z"
            />
          </svg>
          Adicionar Produto
        </button>
      }
    >
      {erro && (
        <div className="mb-5 px-5 py-3 rounded-lg text-sm font-medium bg-red-50 text-red-700 border border-red-200">
          {erro}
        </div>
      )}

      {feedback && (
        <div className="mb-5 px-5 py-3 rounded-lg text-sm font-medium bg-green-50 text-green-700 border border-green-200">
          {feedback}
        </div>
      )}

      <div className="bg-white rounded-xl border border-[#E5E8F0] overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E5E8F0] flex items-center justify-between">
            <h2 className="text-gray-800">Últimos itens do estoque</h2>
            <span className="text-xs text-gray-400">{items.length} item(ns)</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-[#F5F7FB]">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase">Código</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase">Produto</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase">Qtd</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase">Lote</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F3F9]">
                {loading ? (
                  <tr>
                    <td colSpan={4} className="px-6 py-10 text-center text-gray-400">Carregando estoque...</td>
                  </tr>
                ) : items.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-6 py-10 text-center text-gray-400">Nenhum item recebido ainda.</td>
                  </tr>
                ) : (
                  items.slice().reverse().slice(0, 10).map((item) => (
                    <tr key={item.id} className="hover:bg-[#F5F7FB] transition">
                      <td className="px-6 py-4 text-sm font-mono text-gray-500">{item.codigo}</td>
                      <td className="px-6 py-4 text-sm text-gray-900">{item.nome}</td>
                      <td className="px-6 py-4 text-sm text-gray-700">{item.qtdDisponivel}</td>
                      <td className="px-6 py-4 text-sm text-gray-500">{item.lote || '-'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
      </div>

      {modal === 'leitura-codigo' && (
        <div className="fixed inset-0 bg-black/30 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-7xl shadow-xl flex flex-col" style={{ maxHeight: '90vh' }}>
            <div className="px-6 py-5 border-b border-[#E5E8F0] flex items-center justify-between shrink-0">
              <div>
                <h2 className="text-gray-900">Adicionar Produto</h2>
                <p className="text-xs text-gray-400 mt-0.5">Importe NF-e, leia código de barras ou adicione produtos</p>
              </div>
              <button
                onClick={() => setModal(null)}
                className="w-8 h-8 rounded-lg bg-[#F5F7FB] border border-[#E5E8F0] flex items-center justify-center text-gray-400 hover:text-gray-600 transition"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="overflow-y-auto flex-1 p-6 space-y-6">
              <BarcodeScanner onProdutoEncontrado={handleProdutoEncontrado} onVariosProdutosEncontrados={handleVariosProdutosEncontrados} />

              <div className="border-t border-[#E5E8F0] pt-6">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-sm font-semibold text-gray-700">Adicionar Manualmente (Recibo)</h3>
                  <button
                    onClick={() => setMostrarFormManual(!mostrarFormManual)}
                    className="flex items-center gap-2 px-3 py-1.5 bg-green-50 border border-green-200 rounded-lg text-xs font-medium text-green-700 hover:bg-green-100 transition"
                  >
                    {mostrarFormManual ? (
                      <>
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 12H4" />
                        </svg>
                        Fechar
                      </>
                    ) : (
                      <>
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                        </svg>
                        Adicionar Item
                      </>
                    )}
                  </button>
                </div>

                {mostrarFormManual && (
                  <div className="bg-green-50 border border-green-200 rounded-xl p-4 space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      <div className="md:col-span-2 lg:col-span-1">
                        <label className="block text-xs font-medium text-gray-600 mb-1">Nome do Produto *</label>
                        <input
                          type="text"
                          value={formManual.nome}
                          onChange={(e) => {
                            const v = e.target.value;
                            setErrosManual((prev) => {
                              const { nome, ...rest } = prev;
                              return rest;
                            });
                            setFormManual((prev) => ({ ...prev, nome: v }));
                          }}
                          placeholder="Ex: Açúcar União 1kg"
                          className="w-full px-3 py-2 bg-white border border-green-300 rounded-lg text-sm focus:ring-2 focus:ring-green-500 focus:border-green-500 outline-none"
                        />
                        {errosManual.nome ? <p className="text-xs text-red-600 mt-1">{errosManual.nome}</p> : null}
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">Código (opcional)</label>
                        <input
                          type="text"
                          value={formManual.codigo}
                          onChange={(e) => setFormManual((prev) => ({ ...prev, codigo: e.target.value }))}
                          placeholder="Ex: 789123456"
                          className="w-full px-3 py-2 bg-white border border-green-300 rounded-lg text-sm focus:ring-2 focus:ring-green-500 focus:border-green-500 outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">Classificação</label>
                        <select
                          value={formManual.classificacao}
                          onChange={(e) => setFormManual((prev) => ({ ...prev, classificacao: e.target.value }))}
                          className="w-full px-3 py-2 bg-white border border-green-300 rounded-lg text-sm focus:ring-2 focus:ring-green-500 focus:border-green-500 outline-none"
                        >
                          <option value="">Sem classificação</option>
                          {CLASSIFICACOES_LIST.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">Fornecedor (opcional)</label>
                        <input
                          type="text"
                          value={formManual.fornecedor}
                          onChange={(e) => setFormManual((prev) => ({ ...prev, fornecedor: e.target.value }))}
                          placeholder="Ex: Marca / Loja"
                          className="w-full px-3 py-2 bg-white border border-green-300 rounded-lg text-sm focus:ring-2 focus:ring-green-500 focus:border-green-500 outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">Localização (opcional)</label>
                        <input
                          type="text"
                          value={formManual.localizacao}
                          onChange={(e) => setFormManual((prev) => ({ ...prev, localizacao: e.target.value }))}
                          placeholder="Ex: Prateleira A2"
                          className="w-full px-3 py-2 bg-white border border-green-300 rounded-lg text-sm focus:ring-2 focus:ring-green-500 focus:border-green-500 outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">Quantidade Total *</label>
                        <input
                          type="number"
                          value={(formManual.lotes || []).reduce((acc, l) => acc + (parseInt(String(l.quantidade)) || 0), 0)}
                          onChange={(e) => {
                            const novaQtd = parseInt(e.target.value) || 0;
                            setErrosManual((prev) => {
                              const { quantidadeTotal, ...rest } = prev;
                              return rest;
                            });
                            setFormManual((prev) => {
                              const primeiro = (prev.lotes || [])[0] || { quantidade: 0, lote: '', validade: '' };
                              const lotes = [{ ...primeiro, quantidade: novaQtd }];
                              const vUn = parseFloat(prev.precoUnitario.replace(',', '.')) || 0;
                              return { ...prev, lotes, precoTotal: (vUn * novaQtd).toFixed(2).replace('.', ',') };
                            });
                          }}
                          min={0}
                          className="w-full px-3 py-2 bg-white border border-green-300 rounded-lg text-sm focus:ring-2 focus:ring-green-500 focus:border-green-500 outline-none"
                        />
                        {errosManual.quantidadeTotal ? (
                          <p className="text-xs text-red-600 mt-1">{errosManual.quantidadeTotal}</p>
                        ) : null}
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">Qtd. por Apresentação *</label>
                        <input
                          type="number"
                          value={(formManual as any).qtdPorApresentacao}
                          onChange={(e) => {
                            const v = e.target.value;
                            setErrosManual((prev) => {
                              const { qtdPorApresentacao, ...rest } = prev;
                              return rest;
                            });
                            setFormManual((prev) => ({ ...prev, qtdPorApresentacao: v }));
                          }}
                          min={0}
                          step="any"
                          placeholder="Ex: 100"
                          className="w-full px-3 py-2 bg-white border border-green-300 rounded-lg text-sm focus:ring-2 focus:ring-green-500 focus:border-green-500 outline-none"
                        />
                        {errosManual.qtdPorApresentacao ? (
                          <p className="text-xs text-red-600 mt-1">{errosManual.qtdPorApresentacao}</p>
                        ) : null}
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">Unid. por Conteúdo *</label>
                        <select
                          value={(formManual as any).unidadesPorConteudo}
                          onChange={(e) => {
                            const v = e.target.value;
                            setErrosManual((prev) => {
                              const { unidadesPorConteudo, ...rest } = prev;
                              return rest;
                            });
                            setFormManual((prev) => ({ ...prev, unidadesPorConteudo: v }));
                          }}
                          className="w-full px-3 py-2 bg-white border border-green-300 rounded-lg text-sm focus:ring-2 focus:ring-green-500 focus:border-green-500 outline-none"
                        >
                          <option value="UN">Unidade (UN)</option>
                          <option value="ML">mL (ML)</option>
                        </select>
                        {errosManual.unidadesPorConteudo ? (
                          <p className="text-xs text-red-600 mt-1">{errosManual.unidadesPorConteudo}</p>
                        ) : null}
                      </div>
                      <div className="md:col-span-2 lg:col-span-3">
                        <div className="px-3 py-2 bg-white border border-green-200 rounded-lg">
                          <div className="flex items-center justify-between">
                            <span className="text-xs text-gray-600">Total (calculado)</span>
                            {(() => {
                              const qtd = (formManual.lotes || []).reduce((acc, l) => acc + (parseInt(String(l.quantidade)) || 0), 0);
                              const por = Number(String((formManual as any).qtdPorApresentacao || '').replace(',', '.')) || 0;
                              const total = calcularTotalPorApresentacao(qtd, por);
                              const uni = String((formManual as any).unidadesPorConteudo || '').trim();
                              if (!total || !uni) return <span className="text-sm text-gray-400">—</span>;
                              const fmt = Number.isInteger(total) ? String(total) : total.toFixed(2).replace('.', ',');
                              return (
                                <span className="text-sm font-semibold text-gray-900">
                                  {fmt} {uni}
                                </span>
                              );
                            })()}
                          </div>
                          <div className="text-xs text-gray-400 mt-0.5">
                            {(() => {
                              const qtd = (formManual.lotes || []).reduce((acc, l) => acc + (parseInt(String(l.quantidade)) || 0), 0);
                              const por = Number(String((formManual as any).qtdPorApresentacao || '').replace(',', '.')) || 0;
                              if (!qtd || !por) return 'Preencha quantidade total e quantidade por apresentação.';
                              return `${qtd} × ${por}`;
                            })()}
                          </div>
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">Unidade</label>
                        <UnidadeMedidaInput
                          value={formManual.unidade}
                          onChange={(val) => setFormManual((prev) => ({ ...prev, unidade: val }))}
                          placeholder="Ex: UN, CX, ML, L, KG"
                          className="w-full px-3 py-2 bg-white border border-green-300 rounded-lg text-sm font-semibold focus:ring-2 focus:ring-green-500 focus:border-green-500 outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">Preço Unitário (R$)</label>
                        <input
                          type="text"
                          value={formManual.precoUnitario}
                          onChange={(e) => {
                            const novoPrecoUnit = e.target.value;
                            const qtd = (formManual.lotes || []).reduce((acc, l) => acc + (parseInt(String(l.quantidade)) || 0), 0);
                            const totalCalculado = (parseFloat(novoPrecoUnit.replace(',', '.')) || 0) * qtd;
                            setFormManual((prev) => ({
                              ...prev,
                              precoUnitario: novoPrecoUnit,
                              precoTotal: totalCalculado.toFixed(2).replace('.', ','),
                            }));
                          }}
                          placeholder="0,00"
                          className="w-full px-3 py-2 bg-white border border-green-300 rounded-lg text-sm focus:ring-2 focus:ring-green-500 focus:border-green-500 outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">Preço Total (R$)</label>
                        <input
                          type="text"
                          value={formManual.precoTotal}
                          readOnly
                          placeholder="0,00"
                          className="w-full px-3 py-2 bg-gray-100 border border-green-300 rounded-lg text-sm text-gray-600 cursor-not-allowed"
                        />
                      </div>
                      <div className="md:col-span-2 lg:col-span-3">
                        <div className="flex items-center justify-between mb-2">
                          <label className="block text-xs font-medium text-gray-600">Qtd./Lote/Validade</label>
                          <button
                            type="button"
                            onClick={() => {
                              setFormManual((prev) => {
                                const lotes = [...(prev.lotes || []), { quantidade: 1, lote: '', validade: '' }];
                                const qtd = lotes.reduce((acc, l) => acc + (parseInt(String(l.quantidade)) || 0), 0);
                                const vUn = parseFloat(prev.precoUnitario.replace(',', '.')) || 0;
                                return { ...prev, lotes, precoTotal: (vUn * qtd).toFixed(2).replace('.', ',') };
                              });
                            }}
                            className="flex items-center gap-1.5 px-2.5 py-1 bg-white border border-green-200 rounded-lg text-xs font-medium text-green-700 hover:bg-green-100 transition"
                          >
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                            </svg>
                            Adicionar Lote
                          </button>
                        </div>
                        <div className="space-y-2">
                          {(formManual.lotes || []).map((l, idxLote) => (
                            <div key={idxLote} className="grid grid-cols-12 gap-2 items-center">
                              <input
                                type="number"
                                value={l.quantidade}
                                onChange={(e) => {
                                  const novaQtd = parseInt(e.target.value) || 0;
                                  setFormManual((prev) => {
                                    const lotes = (prev.lotes || []).map((it, i) => (i === idxLote ? { ...it, quantidade: novaQtd } : it));
                                    const qtd = lotes.reduce((acc, lt) => acc + (parseInt(String(lt.quantidade)) || 0), 0);
                                    const vUn = parseFloat(prev.precoUnitario.replace(',', '.')) || 0;
                                    return { ...prev, lotes, precoTotal: (vUn * qtd).toFixed(2).replace('.', ',') };
                                  });
                                }}
                                placeholder="Qtd"
                                className="col-span-2 px-3 py-2 bg-white border border-green-300 rounded-lg text-sm focus:ring-2 focus:ring-green-500 focus:border-green-500 outline-none"
                              />
                              <input
                                type="text"
                                value={l.lote}
                                onChange={(e) => {
                                  const novoLote = e.target.value;
                                  setFormManual((prev) => ({
                                    ...prev,
                                    lotes: (prev.lotes || []).map((it, i) => (i === idxLote ? { ...it, lote: novoLote } : it)),
                                  }));
                                }}
                                placeholder="Lote"
                                className="col-span-5 px-3 py-2 bg-white border border-green-300 rounded-lg text-sm focus:ring-2 focus:ring-green-500 focus:border-green-500 outline-none"
                              />
                              <input
                                type="text"
                                value={l.validade}
                                onChange={(e) => {
                                  const novaVal = formatarValidadeInput(e.target.value);
                                  setFormManual((prev) => ({
                                    ...prev,
                                    lotes: (prev.lotes || []).map((it, i) => (i === idxLote ? { ...it, validade: novaVal } : it)),
                                  }));
                                }}
                                placeholder="DD/MM/AAAA"
                                className="col-span-4 px-3 py-2 bg-white border border-green-300 rounded-lg text-sm focus:ring-2 focus:ring-green-500 focus:border-green-500 outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  setFormManual((prev) => {
                                    const restantes = (prev.lotes || []).filter((_, i) => i !== idxLote);
                                    const lotes = restantes.length > 0 ? restantes : [{ quantidade: 1, lote: '', validade: '' }];
                                    const qtd = lotes.reduce((acc, lt) => acc + (parseInt(String(lt.quantidade)) || 0), 0);
                                    const vUn = parseFloat(prev.precoUnitario.replace(',', '.')) || 0;
                                    return { ...prev, lotes, precoTotal: (vUn * qtd).toFixed(2).replace('.', ',') };
                                  });
                                }}
                                className="col-span-1 w-10 h-10 flex items-center justify-center bg-white border border-red-200 rounded-lg text-red-500 hover:bg-red-50 transition"
                                title="Remover lote"
                              >
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 12H4" />
                                </svg>
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                    <div className="flex justify-end">
                      <button
                        onClick={adicionarProdutoManual}
                        className="flex items-center gap-2 px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg text-sm font-medium transition"
                      >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                        </svg>
                        Adicionar à Lista
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {produtosLeitura.length > 0 && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-gray-700">Produtos Adicionados</h3>
                    <span className="text-xs text-gray-400">{produtosLeitura.length} item(s)</span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="bg-[#F5F7FB] rounded-lg px-4 py-3 border border-[#E5E8F0]">
                      <p className="text-xs text-gray-400">Total consolidado dos itens</p>
                      <p className="text-sm font-semibold text-[#7C3AED] mt-1">
                        {Number.isInteger(totalItensMovimento) ? String(totalItensMovimento) : totalItensMovimento.toFixed(2).replace('.', ',')}
                      </p>
                      <p className="text-xs text-gray-500 mt-1">Referência automática: soma dos totais individuais (Qtd. x Qtd. por Apres.).</p>
                    </div>
                    <div
                      className={`rounded-lg px-4 py-3 border ${
                        itensMovimentoInvalidos.length ? 'bg-red-50 border-red-200' : 'bg-green-50 border-green-200'
                      }`}
                    >
                      <p className={`text-xs ${itensMovimentoInvalidos.length ? 'text-red-500' : 'text-green-600'}`}>Validação do movimento</p>
                      <p className={`text-sm font-semibold mt-1 ${itensMovimentoInvalidos.length ? 'text-red-700' : 'text-green-700'}`}>
                        {itensMovimentoInvalidos.length
                          ? `${itensMovimentoInvalidos.length} item(ns) com total individual inválido`
                          : 'Todos os itens possuem total individual válido'}
                      </p>
                    </div>
                  </div>
                  <div className="border border-[#E5E8F0] rounded-lg overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-[#F5F7FB]">
                        <tr>
                          <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase">Código</th>
                          <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase">Produto</th>
                          <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase">Classif.</th>
                          <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase">Qtd</th>
                          <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase">Qtd. por Apres.</th>
                          <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase">Unid. por Conteúdo</th>
                          <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase">Total</th>
                          <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase">Lote</th>
                          <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase">Validade</th>
                          <th className="px-3 py-2 text-right text-xs font-medium text-gray-400 uppercase">Ações</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F1F3F9]">
                        {produtosLeitura.map((p, idx) => (
                          <tr key={idx} className="hover:bg-[#F8F9FC]">
                            <td className="px-3 py-2 font-mono text-xs text-gray-600">{p.codigo}</td>
                            <td className="px-3 py-2">{p.nome}</td>
                            <td className="px-3 py-2">
                              <select
                                value={(p as any).classificacao || ''}
                                onChange={(e) => {
                                  setProdutosLeitura((prev) => prev.map((prod, i) => (i === idx ? ({ ...prod, classificacao: e.target.value } as any) : prod)));
                                }}
                                className="w-32 border border-[#E5E8F0] rounded px-2 py-1 text-xs bg-white focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none"
                              >
                                <option value="">—</option>
                                {CLASSIFICACOES_LIST.map((c) => (
                                  <option key={c} value={c}>
                                    {c}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="px-3 py-2">
                              <input
                                type="number"
                                value={p.quantidade || 1}
                                onChange={(e) => {
                                  setProdutosLeitura((prev) =>
                                    prev.map((prod, i) => (i === idx ? { ...prod, quantidade: parseInt(e.target.value) || 1 } : prod)),
                                  );
                                }}
                                className="w-16 border border-[#E5E8F0] rounded px-2 py-1 text-xs text-center bg-white focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none"
                              />
                            </td>
                            <td className="px-3 py-2">
                              <input
                                type="number"
                                value={Number.isFinite(p.qtdPorApresentacao as any) ? String(p.qtdPorApresentacao) : ''}
                                onChange={(e) => {
                                  const t = e.target.value;
                                  setProdutosLeitura((prev) =>
                                    prev.map((prod, i) =>
                                      i === idx ? { ...prod, qtdPorApresentacao: t === '' ? undefined : parseFloat(t) || 0 } : prod,
                                    ),
                                  );
                                }}
                                step="any"
                                min={0}
                                className="w-20 border border-[#E5E8F0] rounded px-2 py-1 text-xs text-center bg-white focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none"
                              />
                            </td>
                            <td className="px-3 py-2">
                              <select
                                value={p.unidadesPorConteudo || ''}
                                onChange={(e) => {
                                  const v = e.target.value;
                                  setProdutosLeitura((prev) => prev.map((prod, i) => (i === idx ? { ...prod, unidadesPorConteudo: v || undefined } : prod)));
                                }}
                                className="w-24 border border-[#E5E8F0] rounded px-2 py-1 text-xs text-center bg-white focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none"
                              >
                                <option value="">—</option>
                                <option value="UN">Unidade</option>
                                <option value="ML">mL</option>
                              </select>
                            </td>
                            <td className="px-3 py-2 text-xs text-gray-700 whitespace-nowrap">
                              {(() => {
                                const qtd = Number(p.quantidade || 0) || 0;
                                const por = Number(p.qtdPorApresentacao || 0) || 0;
                                const tot = calcularTotalItemConsolidado(qtd, por, p.unidadesPorConteudo, p.unidade ?? p.uCom);
                                if (!tot) return '—';
                                const uniNorm = normalizarUnidadeConteudo(p.unidadesPorConteudo);
                                const uni = uniNorm === 'ML' ? ' mL' : p.unidadesPorConteudo ? ` ${p.unidadesPorConteudo}` : '';
                                const fmt = Number.isInteger(tot) ? String(tot) : tot.toFixed(2).replace('.', ',');
                                return `${fmt}${uni}`;
                              })()}
                            </td>
                            <td className="px-3 py-2">
                              <input
                                type="text"
                                value={p.lote || ''}
                                onChange={(e) => {
                                  const lote = e.target.value;
                                  setProdutosLeitura((prev) => prev.map((prod, i) => (i === idx ? { ...prod, lote, nLote: lote } : prod)));
                                }}
                                placeholder="Lote"
                                className="w-24 border border-[#E5E8F0] rounded px-2 py-1 text-xs bg-white focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none"
                              />
                            </td>
                            <td className="px-3 py-2">
                              <input
                                type="text"
                                value={p.validade || ''}
                                onChange={(e) => {
                                  const val = formatarValidadeInput(e.target.value);
                                  setProdutosLeitura((prev) => prev.map((prod, i) => (i === idx ? { ...prod, validade: val, dVal: val } : prod)));
                                }}
                                placeholder="DD/MM/AAAA"
                                className="w-28 border border-[#E5E8F0] rounded px-2 py-1 text-xs bg-white focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none"
                              />
                            </td>
                            <td className="px-3 py-2 text-right">
                              <div className="flex items-center justify-end gap-1">
                                <button
                                  onClick={() => removerProdutoLeitura(idx)}
                                  className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded transition"
                                  title="Remover"
                                >
                                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                      strokeWidth={2}
                                      d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                                    />
                                  </svg>
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
            <div className="px-6 py-4 border-t border-[#E5E8F0] shrink-0 flex gap-3">
              <button
                onClick={() => setModal(null)}
                className="flex-1 py-2.5 bg-[#F5F7FB] border border-[#E5E8F0] text-gray-600 rounded-lg text-sm font-medium hover:bg-gray-100 transition"
              >
                Cancelar
              </button>
              <button
                onClick={finalizarEntrada}
                disabled={salvando || produtosLeitura.length === 0 || itensMovimentoInvalidos.length > 0}
                className="flex-1 py-2.5 bg-[#4169E1] hover:bg-[#3558C8] disabled:opacity-50 text-white rounded-lg text-sm font-medium transition flex items-center justify-center gap-2"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
                Finalizar Entrada ({produtosLeitura.length})
              </button>
            </div>
          </div>
        </div>
      )}
    </UnidadeOperacionalShell>
  );
}
