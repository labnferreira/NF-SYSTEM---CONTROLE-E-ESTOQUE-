import { XMLParser } from 'fast-xml-parser';
import {
  DocumentoEndereco,
  Emitente,
  NFeIdentificacaoBasica,
  NFeTransporte,
  NFeTransporteVolumes,
  ProdutoLeitura,
} from '../types/nfe';
import { extrairValidadeELoteDoTexto, normalizarValidade } from './validade';
import { inferirQtdPorApresentacaoXml } from './conteudo';

export type NfeXmlParseResult = {
  produtos: ProdutoLeitura[];
  emitente?: Emitente;
  identificacao?: NFeIdentificacaoBasica;
  transporte?: NFeTransporte;
  destinatario?: DocumentoEndereco & {
    CNPJ?: string;
    CPF?: string;
    xNome?: string;
    IE?: string;
  };
};

const normalizarDataRecebimento = (valor?: string) => {
  const raw = String(valor || '').trim();
  if (!raw) return '';
  const isoMatch = raw.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) return isoMatch[1];
  const data = new Date(raw);
  if (Number.isNaN(data.getTime())) return '';
  return data.toISOString().slice(0, 10);
};

const v = (x: any) => parseFloat(String(x || '0')) || 0;

const extrairChaveAcesso = (infNFe: any, nfeProc: any) => {
  const idNFe = String(infNFe?.['@_Id'] || infNFe?.id || '').trim();
  if (idNFe.startsWith('NFe')) return idNFe.replace(/^NFe/, '');
  const protChave = String(nfeProc?.protNFe?.infProt?.chNFe || '').trim();
  if (protChave) return protChave;
  return '';
};

const extrairIdentificacao = (infNFe: any, nfeProc: any): NFeIdentificacaoBasica | undefined => {
  const ide = infNFe?.ide;
  if (!ide) return undefined;
  const total = infNFe?.total?.ICMSTot || {};
  return {
    chaveAcesso: extrairChaveAcesso(infNFe, nfeProc),
    idNFe: String(infNFe?.['@_Id'] || infNFe?.id || '').trim(),
    versao: String(nfeProc?.['@_versao'] || nfeProc?.versao || infNFe?.['@_versao'] || '').trim(),
    naturezaOperacao: String(ide?.natOp || '').trim(),
    numeroNota: String(ide?.nNF || '').trim(),
    serie: String(ide?.serie || '').trim(),
    modelo: String(ide?.mod || '').trim(),
    dataEmissao: normalizarDataRecebimento(ide?.dhEmi || ide?.dEmi),
    dataSaidaEntrada: normalizarDataRecebimento(ide?.dhSaiEnt || ide?.dSaiEnt),
    tipoOperacao: String(ide?.tpNF || '').trim(),
    idDestino: String(ide?.idDest || '').trim(),
    codigoMunicipioFatoGerador: String(ide?.cMunFG || '').trim(),
    baseCalculoICMS: v(total?.vBC),
    valorTotalICMS: v(total?.vICMS),
    valorTotalICMSST: v(total?.vST),
    valorTotalProdutos: v(total?.vProd),
    valorTotalFrete: v(total?.vFrete),
    valorTotalSeguro: v(total?.vSeg),
    valorTotalDesconto: v(total?.vDesc),
    valorTotalOutros: v(total?.vOutro),
    valorTotalNota: v(total?.vNF),
    valorTotalIPI: v(total?.vIPI),
    valorTotalPIS: v(total?.vPIS),
    valorTotalCOFINS: v(total?.vCOFINS),
  };
};

const extrairEmitente = (infNFe: any): Emitente | undefined => {
  const emit = infNFe?.emit;
  if (!emit) return undefined;
  const ender = emit?.enderEmit;
  return {
    CNPJ: String(emit.CNPJ || '').trim(),
    CPF: String(emit.CPF || '').trim(),
    xNome: String(emit.xNome || '').trim(),
    xFant: String(emit.xFant || '').trim(),
    IE: String(emit.IE || '').trim(),
    IEST: String(emit.IEST || '').trim(),
    IM: String(emit.IM || '').trim(),
    CNAE: String(emit.CNAE || '').trim(),
    CRT: String(emit.CRT || '').trim(),
    xLgr: String(ender?.xLgr || '').trim(),
    nro: String(ender?.nro || '').trim(),
    xCpl: String(ender?.xCpl || '').trim(),
    xBairro: String(ender?.xBairro || '').trim(),
    cMun: String(ender?.cMun || '').trim(),
    xMun: String(ender?.xMun || '').trim(),
    UF: String(ender?.UF || '').trim(),
    CEP: String(ender?.CEP || '').trim(),
    cPais: String(ender?.cPais || '').trim(),
    xPais: String(ender?.xPais || '').trim(),
    fone: String(ender?.fone || '').trim(),
    email: String(emit?.email || '').trim(),
  };
};

const extrairDestinatario = (infNFe: any) => {
  const dest = infNFe?.dest;
  if (!dest) return undefined;
  const ender = dest?.enderDest;
  return {
    CNPJ: String(dest.CNPJ || '').trim(),
    CPF: String(dest.CPF || '').trim(),
    xNome: String(dest.xNome || '').trim(),
    IE: String(dest.IE || '').trim(),
    xLgr: String(ender?.xLgr || '').trim(),
    nro: String(ender?.nro || '').trim(),
    xCpl: String(ender?.xCpl || '').trim(),
    xBairro: String(ender?.xBairro || '').trim(),
    cMun: String(ender?.cMun || '').trim(),
    xMun: String(ender?.xMun || '').trim(),
    UF: String(ender?.UF || '').trim(),
    CEP: String(ender?.CEP || '').trim(),
    cPais: String(ender?.cPais || '').trim(),
    xPais: String(ender?.xPais || '').trim(),
    fone: String(ender?.fone || '').trim(),
    email: String(dest?.email || '').trim(),
  };
};

const extrairTransporte = (infNFe: any, identificacao?: NFeIdentificacaoBasica): NFeTransporte | undefined => {
  const transp = infNFe?.transp;
  if (!transp) return identificacao?.valorTotalFrete ? { valorFrete: identificacao.valorTotalFrete } : undefined;
  const transporta = transp?.transporta;
  const veicTransp = transp?.veicTransp;
  const volRaw = transp?.vol;
  const volumes: NFeTransporteVolumes | undefined = volRaw
    ? {
        qtdVolumes: v(volRaw.qVol),
        especie: String(volRaw.esp || '').trim(),
        marca: String(volRaw.marca || '').trim(),
        numeracao: String(volRaw.nVol || '').trim(),
        pesoLiquidoKg: v(volRaw.pesoL),
        pesoBrutoKg: v(volRaw.pesoB),
      }
    : undefined;
  return {
    modalidadeFrete: String(transp?.modFrete || '').trim(),
    transportadorCNPJ: String(transporta?.CNPJ || '').trim(),
    transportadorCPF: String(transporta?.CPF || '').trim(),
    transportadorNome: String(transporta?.xNome || '').trim(),
    transportadorIE: String(transporta?.IE || '').trim(),
    transportadorEnderecoCompleto: String(
      [transporta?.xLgr, transporta?.nro && `, ${transporta.nro}`, transporta?.xBairro && ` - ${transporta.xBairro}`, transporta?.xMun, transporta?.UF && `/${transporta.UF}`]
        .filter(Boolean)
        .join(''),
    ).trim(),
    transportadorMunicipio: String(transporta?.xMun || '').trim(),
    transportadorUF: String(transporta?.UF || '').trim(),
    veiculoPlaca: String(veicTransp?.placa || '').trim(),
    veiculoUF: String(veicTransp?.UF || '').trim(),
    veiculoRNTC: String(veicTransp?.RNTC || '').trim(),
    volumes,
    valorFrete: identificacao?.valorTotalFrete ? identificacao.valorTotalFrete : v(transp?.vag?.vFrete),
  };
};

const formatarEndereco = (obj: Emitente | undefined) => {
  if (!obj) return '';
  const partes = [
    obj.xLgr,
    obj.nro && `${obj.nro}`,
    obj.xCpl && `${obj.xCpl}`,
    obj.xBairro && `${obj.xBairro}`,
    [obj.xMun, obj.UF && `${obj.UF}`].filter(Boolean).join('/'),
    obj.CEP && `CEP ${obj.CEP}`,
  ].filter(Boolean);
  return partes.join(', ');
};

export const parseNfeXml = (textoXML: string): NfeXmlParseResult => {
  const parser = new XMLParser({
    ignoreAttributes: false,
    allowBooleanAttributes: true,
    attributeNamePrefix: '@_',
  });

  const resultado = parser.parse(textoXML);
  const produtos: ProdutoLeitura[] = [];

  const nfeProc = resultado.nfeProc || resultado;
  const nfe = nfeProc?.NFe || nfeProc;
  const infNFe = nfe?.infNFe || nfe;
  const identificacao = extrairIdentificacao(infNFe, nfeProc);
  const emitente = extrairEmitente(infNFe);
  const destinatario = extrairDestinatario(infNFe);
  const transporte = extrairTransporte(infNFe, identificacao);

  const notaFiscal = identificacao?.numeroNota || '';
  const serieNotaFiscal = identificacao?.serie || '';
  const dataEmissao = identificacao?.dataEmissao || '';
  const dataSaidaEntrada = identificacao?.dataSaidaEntrada || '';
  const chaveAcesso = identificacao?.chaveAcesso || '';
  const naturezaOperacao = identificacao?.naturezaOperacao || '';
  const dataRecebimento =
    normalizarDataRecebimento(dataSaidaEntrada || dataEmissao) ||
    new Date().toISOString().slice(0, 10);

  const fornecedor = String(emitente?.xFant || emitente?.xNome || '').trim();
  const enderecoFornecedor = formatarEndereco(emitente);
  const cidadeFornecedor = String(emitente?.xMun || '').trim();
  const estadoFornecedor = String(emitente?.UF || '').trim();
  const cepFornecedor = String(emitente?.CEP || '').trim();
  const foneFornecedor = String(emitente?.fone || '').trim();
  const emailFornecedor = String(emitente?.email || '').trim();
  const transportador = String(transporte?.transportadorNome || '').trim();
  const modalidadeFrete = String(transporte?.modalidadeFrete || '').trim();
  const qtdVolumes = transporte?.volumes?.qtdVolumes;
  const pesoBrutoKg = transporte?.volumes?.pesoBrutoKg;
  const pesoLiquidoKg = transporte?.volumes?.pesoLiquidoKg;
  const cnpjFornecedor = String(emitente?.CNPJ || emitente?.CPF || '').trim();

  const detArray = infNFe?.det;

  if (detArray) {
    const dets = Array.isArray(detArray) ? detArray : [detArray];

    for (const det of dets) {
      const prod = det?.prod;
      if (!prod) continue;

      const qComOriginal = parseFloat(String(prod?.qCom || '1')) || 1;
      const vUnCom = parseFloat(String(prod?.vUnCom || '0')) || 0;
      const rastroRaw = det?.rastro || prod?.rastro;
      const rastros = Array.isArray(rastroRaw) ? rastroRaw : (rastroRaw ? [rastroRaw] : []);
      const prop = (valor: number, fator: number) => valor * fator;

      const baseFields: Partial<ProdutoLeitura> = {
        codigo: String(prod?.cProd || ''),
        unidade: String(prod?.uCom || 'UN'),
        valorUnitario: vUnCom,
        cProd: String(prod?.cProd || ''),
        cEAN: String(prod?.cEAN || ''),
        xProd: String(prod?.xProd || ''),
        NCM: String(prod?.NCM || ''),
        CEST: String(prod?.CEST || ''),
        CFOP: String(prod?.CFOP || ''),
        uCom: String(prod?.uCom || ''),
        vUnCom,
        cEANTrib: String(prod?.cEANTrib || ''),
        uTrib: String(prod?.uTrib || ''),
        vUnTrib: v(prod?.vUnTrib),
        dataRecebimento,
        notaFiscal,
        serieNotaFiscal,
        chaveAcesso,
        dataEmissao,
        dataSaidaEntrada,
        naturezaOperacao,
        cnpjFornecedor,
        fornecedor,
        enderecoFornecedor,
        cidadeFornecedor,
        estadoFornecedor,
        cepFornecedor,
        foneFornecedor,
        emailFornecedor,
        transportador,
        modalidadeFrete,
        qtdVolumes,
        pesoBrutoKg,
        pesoLiquidoKg,
        fabricante: '',
        valorTotalNota: identificacao?.valorTotalNota,
        valorTotalProdutos: identificacao?.valorTotalProdutos,
        valorTotalFrete: identificacao?.valorTotalFrete,
        valorTotalSeguro: identificacao?.valorTotalSeguro,
        valorTotalDesconto: identificacao?.valorTotalDesconto,
        valorTotalOutros: identificacao?.valorTotalOutros,
        valorTotalICMS: identificacao?.valorTotalICMS,
        valorTotalIPI: identificacao?.valorTotalIPI,
        valorTotalPIS: identificacao?.valorTotalPIS,
        valorTotalCOFINS: identificacao?.valorTotalCOFINS,
      };

      const textoDescricaoItem = [
        prod?.xProd,
        det?.infAdProd,
      ].filter(Boolean).map(String).join(' ');

      const extracaoTexto = extrairValidadeELoteDoTexto(textoDescricaoItem);

      if (rastros.length > 0) {
        for (const r of rastros) {
          const nLoteRaw = String(r?.nLote || '');
          const nLote = nLoteRaw || extracaoTexto.lote || '';
          const dFab = String(r?.dFab || '');
          const dValRaw = String(r?.dVal || '');
          const dVal = normalizarValidade(dValRaw) || dValRaw.trim() || extracaoTexto.validade || '';
          const qLote = v(r?.qLote);
          const qtd = qLote > 0 ? qLote : qComOriginal;
          const fator = qComOriginal > 0 ? qtd / qComOriginal : 1;
          const vProd = vUnCom * qtd;

          const infoApres = inferirQtdPorApresentacaoXml(prod?.uCom || 'UN', qtd);

          produtos.push({
            ...baseFields,
            ...infoApres,
            nome: String(prod?.xProd || ''),
            valorTotal: vProd,
            quantidade: qtd,
            lote: nLote,
            validade: dVal,
            dFab,
            dVal,
            qCom: qtd,
            vProd,
            qTrib: prop(v(prod?.qTrib), fator),
            nLote,
            qLote,
            vICMS: prop(v(det?.imposto?.ICMS?.vICMS), fator),
            vICMSST: prop(v(det?.imposto?.ICMS?.vICMSST), fator),
            vIPI: prop(v(det?.imposto?.IPI?.vIPI), fator),
            vPIS: prop(v(det?.imposto?.PIS?.vPIS), fator),
            vCOFINS: prop(v(det?.imposto?.COFINS?.vCOFINS), fator),
            vSeg: prop(v(prod?.vSeg), fator),
            vFrete: prop(v(prod?.vFrete), fator),
            vDesc: prop(v(prod?.vDesc), fator),
            vOutro: prop(v(prod?.vOutro), fator),
            codigo: String(prod?.cProd || ''),
            unidade: String(prod?.uCom || 'UN'),
          } as ProdutoLeitura);
        }
        continue;
      }

      const infoApres = inferirQtdPorApresentacaoXml(prod?.uCom || 'UN', qComOriginal);
      const validadeSemRastro = extracaoTexto.validade || '';
      const loteSemRastro = extracaoTexto.lote || '';

      produtos.push({
        ...baseFields,
        ...infoApres,
        nome: String(prod?.xProd || ''),
        valorTotal: v(prod?.vProd),
        quantidade: qComOriginal,
        lote: loteSemRastro,
        validade: validadeSemRastro,
        dFab: '',
        qCom: qComOriginal,
        vProd: v(prod?.vProd),
        qTrib: v(prod?.qTrib),
        nLote: loteSemRastro,
        dVal: validadeSemRastro,
        qLote: 0,
        vICMS: v(det?.imposto?.ICMS?.vICMS),
        vICMSST: v(det?.imposto?.ICMS?.vICMSST),
        vIPI: v(det?.imposto?.IPI?.vIPI),
        vPIS: v(det?.imposto?.PIS?.vPIS),
        vCOFINS: v(det?.imposto?.COFINS?.vCOFINS),
        vSeg: v(prod?.vSeg),
        vFrete: v(prod?.vFrete),
        vDesc: v(prod?.vDesc),
        vOutro: v(prod?.vOutro),
        codigo: String(prod?.cProd || ''),
        unidade: String(prod?.uCom || 'UN'),
      } as ProdutoLeitura);
    }
  }

  return {
    produtos,
    emitente,
    identificacao,
    transporte,
    destinatario,
  };
};

