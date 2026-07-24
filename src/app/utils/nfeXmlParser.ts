import { XMLParser } from 'fast-xml-parser';
import { Emitente, ProdutoLeitura } from '../types/nfe';
import { normalizarValidade } from './validade';

export type NfeXmlParseResult = {
  produtos: ProdutoLeitura[];
  emitente?: Emitente;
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

export const parseNfeXml = (textoXML: string): NfeXmlParseResult => {
  const parser = new XMLParser({
    ignoreAttributes: false,
    allowBooleanAttributes: true,
  });

  const resultado = parser.parse(textoXML);
  const produtos: ProdutoLeitura[] = [];

  const nfeProc = resultado.nfeProc || resultado;
  const nfe = nfeProc?.NFe || nfeProc;
  const infNFe = nfe?.infNFe || nfe;
  const detArray = infNFe?.det;
  const ide = infNFe?.ide;
  const notaFiscal = String(ide?.nNF || '').trim();
  const dataRecebimento =
    normalizarDataRecebimento(ide?.dhSaiEnt || ide?.dhEmi || ide?.dSaiEnt || ide?.dEmi) ||
    new Date().toISOString().slice(0, 10);

  let emitente: Emitente | undefined;
  const emit = infNFe?.emit;
  if (emit) {
    const ender = emit?.enderEmit;
    emitente = {
      CNPJ: emit.CNPJ,
      CPF: emit.CPF,
      xNome: emit.xNome,
      xFant: emit.xFant,
      IE: emit.IE,
      IEST: emit.IEST,
      IM: emit.IM,
      CNAE: emit.CNAE,
      CRT: emit.CRT,
      xLgr: ender?.xLgr,
      nro: ender?.nro,
      xCpl: ender?.xCpl,
      xBairro: ender?.xBairro,
      cMun: ender?.cMun,
      xMun: ender?.xMun,
      UF: ender?.UF,
      CEP: ender?.CEP,
      cPais: ender?.cPais,
      xPais: ender?.xPais,
      fone: ender?.fone,
      email: emit?.email,
    };
  }

  if (detArray) {
    const dets = Array.isArray(detArray) ? detArray : [detArray];

    for (const det of dets) {
      const prod = det?.prod;
      if (!prod) continue;

      const qComOriginal = parseFloat(String(prod?.qCom || '1')) || 1;
      const vUnCom = parseFloat(String(prod?.vUnCom || '0')) || 0;
      const rastroRaw = det?.rastro || prod?.rastro;
      const rastros = Array.isArray(rastroRaw) ? rastroRaw : (rastroRaw ? [rastroRaw] : []);
      const v = (x: any) => parseFloat(String(x || '0')) || 0;
      const prop = (valor: number, fator: number) => valor * fator;

      if (rastros.length > 0) {
        for (const r of rastros) {
          const nLote = String(r?.nLote || '');
          const dFab = String(r?.dFab || '');
          const dValRaw = String(r?.dVal || '');
          const dVal = normalizarValidade(dValRaw) || dValRaw.trim();
          const qLote = v(r?.qLote);
          const qtd = qLote > 0 ? qLote : qComOriginal;
          const fator = qComOriginal > 0 ? qtd / qComOriginal : 1;
          const vProd = vUnCom * qtd;

          produtos.push({
            codigo: String(prod?.cProd || ''),
            nome: String(prod?.xProd || ''),
            unidade: String(prod?.uCom || 'UN'),
            valorUnitario: vUnCom,
            valorTotal: vProd,
            quantidade: qtd,
            lote: nLote,
            validade: dVal,
            dFab,
            dVal,
            cProd: String(prod?.cProd || ''),
            cEAN: String(prod?.cEAN || ''),
            xProd: String(prod?.xProd || ''),
            NCM: String(prod?.NCM || ''),
            CEST: String(prod?.CEST || ''),
            CFOP: String(prod?.CFOP || ''),
            uCom: String(prod?.uCom || ''),
            qCom: qtd,
            vUnCom,
            vProd,
            cEANTrib: String(prod?.cEANTrib || ''),
            uTrib: String(prod?.uTrib || ''),
            qTrib: prop(v(prod?.qTrib), fator),
            vUnTrib: v(prod?.vUnTrib),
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
            dataRecebimento,
            notaFiscal,
            cnpjFornecedor: String(emitente?.CNPJ || emitente?.CPF || ''),
            fabricante: '',
          });
        }
        continue;
      }

      produtos.push({
        codigo: String(prod?.cProd || ''),
        nome: String(prod?.xProd || ''),
        unidade: String(prod?.uCom || 'UN'),
        valorUnitario: vUnCom,
        valorTotal: v(prod?.vProd),
        quantidade: qComOriginal,
        lote: '',
        validade: '',
        dFab: '',
        cProd: String(prod?.cProd || ''),
        cEAN: String(prod?.cEAN || ''),
        xProd: String(prod?.xProd || ''),
        NCM: String(prod?.NCM || ''),
        CEST: String(prod?.CEST || ''),
        CFOP: String(prod?.CFOP || ''),
        uCom: String(prod?.uCom || ''),
        qCom: qComOriginal,
        vUnCom,
        vProd: v(prod?.vProd),
        cEANTrib: String(prod?.cEANTrib || ''),
        uTrib: String(prod?.uTrib || ''),
        qTrib: v(prod?.qTrib),
        vUnTrib: v(prod?.vUnTrib),
        nLote: '',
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
        dataRecebimento,
        notaFiscal,
        cnpjFornecedor: String(emitente?.CNPJ || emitente?.CPF || ''),
        fabricante: '',
      });
    }
  }

  return { produtos, emitente };
};
