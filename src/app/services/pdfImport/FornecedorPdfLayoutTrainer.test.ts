import { describe, it, expect } from 'vitest';
import { treinarLayoutPdfFornecedor } from './FornecedorPdfLayoutTrainer';

describe('FornecedorPdfLayoutTrainer', () => {
  it('deve identificar fornecedor com fabricante por sufixo com hífen', () => {
    const linhas = [
      { texto: '001 - REAGENTE ACIDO URICO 250ML - BIOCLIN 10 FR R$ 15,00 R$ 150,00' },
      { texto: '002 - GLICOSE 500ML - IN VITRO 5 FR R$ 12,00 R$ 60,00' },
      { texto: '003 - hCG RAPID TEST 25 mUI - S&U C/100 - BIOCON R$ 85,00 R$ 850,00' },
    ];

    const resultado = treinarLayoutPdfFornecedor(linhas, 'orcamento_biocon.pdf');
    expect(resultado.layout.padraoFabricante).toBe('sufixo_hifen');
    expect(resultado.layout.amostraNomeArquivo).toBe('orcamento_biocon.pdf');
    expect(resultado.itensExemplo.length).toBeGreaterThan(0);
    expect(resultado.confianca).toBe('alta');
  });

  it('deve identificar fornecedor com rótulo explícito (MARCA:)', () => {
    const linhas = [
      { texto: 'SERINGA 10ML LUER LOCK MARCA: DESCARPACK 100 UN R$ 0,50 R$ 50,00' },
      { texto: 'AGULHA 25X7 MARCA: BD 200 UN R$ 0,20 R$ 40,00' },
      { texto: 'LUVA PROCEDIMENTO M MARCA: SUPERMAX 50 CX R$ 30,00 R$ 1500,00' },
    ];

    const resultado = treinarLayoutPdfFornecedor(linhas, 'tabela_hospitalar.pdf');
    expect(resultado.layout.padraoFabricante).toBe('rotulo_explicito');
  });

  it('deve identificar fornecedor com fabricante em coluna isolada e formato C/X', () => {
    const linhas = [
      { texto: '001  DIPIRONA 500MG  C/50  MEDQUIM  100  UN  R$ 5,00' },
      { texto: '002  PARACETAMOL 750MG  C/100  EMS  50  CX  R$ 12,00' },
      { texto: '003  AMOXICILINA 500MG  C/30  EUROFARMA  20  CX  R$ 18,00' },
    ];

    const resultado = treinarLayoutPdfFornecedor(linhas, 'proposta_medquim.pdf');
    expect(resultado.layout.delimitador).toBe('espaco_duplo');
    expect(resultado.layout.formatoQtdUnitario).toBe('c_barra');
  });
});
