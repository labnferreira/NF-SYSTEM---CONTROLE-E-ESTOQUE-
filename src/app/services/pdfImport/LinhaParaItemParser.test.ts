import { describe, expect, it } from 'vitest';
import { parsearLinhaEditavelParaItem } from './LinhaParaItemParser';

describe('LinhaParaItemParser - Extração de Fabricantes', () => {
  it('deve extrair fabricante com rótulo explícito (MARCA:, FABRICANTE:, FAB:)', () => {
    const item1 = parsearLinhaEditavelParaItem({
      texto: 'PARACETAMOL 500MG MARCA: MEDLEY 100 UN R$ 15,00',
    });
    expect(item1.fabricante).toBe('MEDLEY');
    expect(item1.nomeProduto).toContain('PARACETAMOL 500MG');

    const item2 = parsearLinhaEditavelParaItem({
      texto: 'SERINGA 10ML LER SLIP FABRICANTE: DESCARPACK R$ 35,00',
    });
    expect(item2.fabricante).toBe('DESCARPACK');

    const item3 = parsearLinhaEditavelParaItem({
      texto: 'LUVA PROCEDIMENTO P FAB. SUPERMAX R$ 28,00',
    });
    expect(item3.fabricante).toBe('SUPERMAX');
  });

  it('deve extrair fabricante entre parênteses ou colchetes', () => {
    const item1 = parsearLinhaEditavelParaItem({
      texto: 'AGULHA DE VERESS 120MM (PROSINTESE) CX 10 UN R$ 350,00',
    });
    expect(item1.fabricante).toBe('PROSINTESE');

    const item2 = parsearLinhaEditavelParaItem({
      texto: 'ALCOOL 70% 1L [RIOQUIMICA] R$ 12,00',
    });
    expect(item2.fabricante).toBe('RIOQUIMICA');
  });

  it('deve extrair fabricante por dicionário de marcas conhecidas', () => {
    const item1 = parsearLinhaEditavelParaItem({
      texto: 'SERINGA 10ML LER SLIP C/AG 25X7 BECTON DICKINSON CX C/100 R$ 45,00',
    });
    expect(item1.fabricante).toBe('BECTON DICKINSON');

    const item2 = parsearLinhaEditavelParaItem({
      texto: 'GLICOSE 50% 10ML FARMACE R$ 2,50',
    });
    expect(item2.fabricante).toBe('FARMACE');

    const item3 = parsearLinhaEditavelParaItem({
      texto: 'CATETER VENOSO CENTRAL 16G X 20CM TELEFLEX R$ 180,00',
    });
    expect(item3.fabricante).toBe('TELEFLEX');
  });

  it('deve extrair fabricante separado por hífen ou barra e limpar o nome do produto', () => {
    const item1 = parsearLinhaEditavelParaItem({
      texto: 'FITA ADESIVA HOSPITALAR 19MM X 50M - CREMER R$ 8,50',
    });
    expect(item1.fabricante).toBe('CREMER');
    expect(item1.nomeProduto).toContain('FITA ADESIVA HOSPITALAR');
    expect(item1.nomeProduto).not.toContain('CREMER');

    const item2 = parsearLinhaEditavelParaItem({
      texto: 'ACIDO URICO MONOREAGENTE 250ML - BIOCLIN 10 FR R$ 15,00 R$ 150,00',
    });
    expect(item2.fabricante).toBe('BIOCLIN');
    expect(item2.nomeProduto).toContain('ACIDO URICO MONOREAGENTE');
    expect(item2.nomeProduto).not.toContain('BIOCLIN');
    expect(item2.quantidade).toBe('10');

    const item3 = parsearLinhaEditavelParaItem({
      texto: 'REAGENTE CK-MB 100 TESTES - LABTEST R$ 120,00',
    });
    expect(item3.fabricante).toBe('LABTEST');
    expect(item3.nomeProduto).toBe('REAGENTE CK-MB');

    const item4 = parsearLinhaEditavelParaItem({
      texto: 'CATETER VENOSO CENTRAL 16G X 20CM – TELEFLEX R$ 180,00',
    });
    expect(item4.fabricante).toBe('TELEFLEX');
    expect(item4.nomeProduto).toContain('CATETER VENOSO CENTRAL');
    expect(item4.nomeProduto).not.toContain('TELEFLEX');

    const item5 = parsearLinhaEditavelParaItem({
      texto: 'SERINGA DESCARTAVEL 10ML LUER LOCK - BD 100 UN R$ 25,00',
    });
    expect(item5.fabricante).toBe('BD');
    expect(item5.nomeProduto).toContain('SERINGA DESCARTAVEL');
    expect(item5.nomeProduto).not.toContain('BD');

    const item6 = parsearLinhaEditavelParaItem({
      texto: 'DILUENTE HEMATOLOGICO 20L / HUMAN DIAGNOSTICS R$ 250,00',
    });
    expect(item6.fabricante).toBe('HUMAN DIAGNOSTICS');
    expect(item6.nomeProduto).toContain('DILUENTE HEMATOLOGICO');
    expect(item6.nomeProduto).not.toContain('HUMAN');

    const itemHcg = parsearLinhaEditavelParaItem({
      texto: 'hCG RAPID TEST 25 mUI - S&U C/100 - BIOCON R$ 85,00',
    });
    expect(itemHcg.fabricante).toBe('BIOCON');
    expect(itemHcg.unidadeConteudo).toBe('C/100');
    expect(itemHcg.nomeProduto).toBe('hCG RAPID TEST');
  });

  it('deve utilizar fabricante do produtoReferencia como fallback', () => {
    const item = parsearLinhaEditavelParaItem(
      { texto: 'PRODUTO GENERICO SEM FABRICANTE NA LINHA R$ 10,00' },
      {
        codigo: '001',
        nomeProduto: 'PRODUTO GENERICO',
        grupo: 'GRUPO A',
        fabricante: 'CRISTALIA',
        apresentacao: 'CX',
      },
    );
    expect(item.fabricante).toBe('CRISTALIA');
  });

  it('deve extrair fabricante de colunas separadas por múltiplos espaços (formato tabular PDF)', () => {
    // Simula linha vinda do PdfTextExtractor com gaps de coluna preservados como 2 espaços
    const item1 = parsearLinhaEditavelParaItem({
      texto: '001  DIPIRONA 500MG  MEDQUIM  100  UN  R$ 5,00',
    });
    expect(item1.fabricante).toBe('MEDQUIM');

    const item2 = parsearLinhaEditavelParaItem({
      texto: 'SERINGA 5ML S/A  DESCARPACK  50  CX  R$ 45,00',
    });
    expect(item2.fabricante).toBe('DESCARPACK');

    const item3 = parsearLinhaEditavelParaItem({
      texto: 'LUVA PROCEDIMENTO M  SUPERMAX  100  CX  R$ 28,50',
    });
    expect(item3.fabricante).toBe('SUPERMAX');
  });

  it('deve extrair fabricante com nome composto em colunas', () => {
    const item = parsearLinhaEditavelParaItem({
      texto: 'ALCOOL ISOPROPILICO 70%  NEO QUIMICA  12  FR  R$ 8,00',
    });
    expect(item.fabricante).toBe('NEO QUIMICA');
  });

  describe('Extração de Quantidade Unitária (unidadeConteudo)', () => {
    it('deve extrair diferentes formatos de quantidade unitária do texto', () => {
      // 1. X TESTES ou X TESTE
      expect(parsearLinhaEditavelParaItem({ texto: 'PRODUTO 25 TESTES R$ 50' }).unidadeConteudo).toBe('25 TESTES');
      expect(parsearLinhaEditavelParaItem({ texto: 'PRODUTO 1 TESTE R$ 10' }).unidadeConteudo).toBe('1 TESTE');
      expect(parsearLinhaEditavelParaItem({ texto: 'PRODUTO B CX C/ 150 TESTES R$ 200' }).unidadeConteudo).toBe('150 TESTES');
      expect(parsearLinhaEditavelParaItem({ texto: 'PRODUTO C 100 TESTE' }).unidadeConteudo).toBe('100 TESTE');

      // 2. C/ X
      expect(parsearLinhaEditavelParaItem({ texto: 'PRODUTO C/ 100 R$ 20' }).unidadeConteudo).toBe('C/100');
      expect(parsearLinhaEditavelParaItem({ texto: 'DIPIRONA C/50 R$ 10' }).unidadeConteudo).toBe('C/50');
      expect(parsearLinhaEditavelParaItem({ texto: 'DIPIRONA C/ 50 R$ 10' }).unidadeConteudo).toBe('C/50');

      // 3. X un
      expect(parsearLinhaEditavelParaItem({ texto: 'PRODUTO 50 un R$ 15' }).unidadeConteudo).toBe('50 UN');
      expect(parsearLinhaEditavelParaItem({ texto: 'AGULHA 100un R$ 20' }).unidadeConteudo).toBe('100 UN');
      expect(parsearLinhaEditavelParaItem({ texto: 'AGULHA 5 un R$ 5' }).unidadeConteudo).toBe('5 UN');
      expect(parsearLinhaEditavelParaItem({ texto: 'AGULHA 10 unids R$ 10' }).unidadeConteudo).toBe('10 UNIDS');

      // 4. X LITROS
      expect(parsearLinhaEditavelParaItem({ texto: 'PRODUTO 5 LITROS R$ 25' }).unidadeConteudo).toBe('5 LITROS');
      expect(parsearLinhaEditavelParaItem({ texto: 'ALCOOL 1 LITRO R$ 10' }).unidadeConteudo).toBe('1 LITRO');
      expect(parsearLinhaEditavelParaItem({ texto: 'ALCOOL 10 LITROS R$ 50' }).unidadeConteudo).toBe('10 LITROS');

      // 5. CX/ X
      expect(parsearLinhaEditavelParaItem({ texto: 'PRODUTO CX/ 100 R$ 100' }).unidadeConteudo).toBe('CX/100');
      expect(parsearLinhaEditavelParaItem({ texto: 'PRODUTO CX/100 R$ 10' }).unidadeConteudo).toBe('CX/100');
      expect(parsearLinhaEditavelParaItem({ texto: 'PRODUTO CX/ 50 R$ 10' }).unidadeConteudo).toBe('CX/50');

      // 6. PT/ X
      expect(parsearLinhaEditavelParaItem({ texto: 'PRODUTO PT/ 10 R$ 40' }).unidadeConteudo).toBe('PT/10');
      expect(parsearLinhaEditavelParaItem({ texto: 'PRODUTO PT/10 R$ 10' }).unidadeConteudo).toBe('PT/10');

      // 7. Unidades seguidas por / e numero
      expect(parsearLinhaEditavelParaItem({ texto: 'PRODUTO AMP/10 R$ 80' }).unidadeConteudo).toBe('AMP/10');
      expect(parsearLinhaEditavelParaItem({ texto: 'PRODUTO FR/5 R$ 30' }).unidadeConteudo).toBe('FR/5');
      expect(parsearLinhaEditavelParaItem({ texto: 'PRODUTO PCT/25 R$ 10' }).unidadeConteudo).toBe('PCT/25');
      expect(parsearLinhaEditavelParaItem({ texto: 'PRODUTO COMP/30 R$ 10' }).unidadeConteudo).toBe('COMP/30');

      // 8. X ML e X L
      expect(parsearLinhaEditavelParaItem({ texto: 'PRODUTO 500 ML R$ 12' }).unidadeConteudo).toBe('500 ML');
      expect(parsearLinhaEditavelParaItem({ texto: 'PRODUTO 2 L R$ 8' }).unidadeConteudo).toBe('2 L');
      expect(parsearLinhaEditavelParaItem({ texto: 'ALCOOL 5L R$ 30' }).unidadeConteudo).toBe('5 L');
      expect(parsearLinhaEditavelParaItem({ texto: 'SORO 500ML R$ 5' }).unidadeConteudo).toBe('500 ML');

      // 9. Priorização: se tiver ml e c/ ou teste, deve preferir o c/ ou teste
      expect(parsearLinhaEditavelParaItem({ texto: 'PRODUTO 10ML C/100 R$ 90' }).unidadeConteudo).toBe('C/100');
      expect(parsearLinhaEditavelParaItem({ texto: 'PRODUTO 5ML 10 TESTES R$ 70' }).unidadeConteudo).toBe('10 TESTES');
      expect(parsearLinhaEditavelParaItem({ texto: 'PRODUTO 2L 20 TESTES R$ 40' }).unidadeConteudo).toBe('20 TESTES');
      expect(parsearLinhaEditavelParaItem({ texto: 'PRODUTO CX/50 250ML R$ 15' }).unidadeConteudo).toBe('CX/50');
      expect(parsearLinhaEditavelParaItem({ texto: 'PRODUTO 100un 10ML R$ 20' }).unidadeConteudo).toBe('100 UN');

      // 10. Novas unidades adicionais pedidas pelo usuário
      expect(parsearLinhaEditavelParaItem({ texto: 'PRODUTO 100 mg R$ 10' }).unidadeConteudo).toBe('100 MG');
      expect(parsearLinhaEditavelParaItem({ texto: 'PRODUTO 50 μm R$ 15' }).unidadeConteudo).toBe('50 ΜM');
      expect(parsearLinhaEditavelParaItem({ texto: 'PRODUTO 220 V R$ 30' }).unidadeConteudo).toBe('220 V');
      expect(parsearLinhaEditavelParaItem({ texto: 'PRODUTO 5 RL R$ 100' }).unidadeConteudo).toBe('5 RL');
      expect(parsearLinhaEditavelParaItem({ texto: 'PRODUTO 12 FD R$ 150' }).unidadeConteudo).toBe('12 FD');
      expect(parsearLinhaEditavelParaItem({ texto: 'PRODUTO 3 KT R$ 90' }).unidadeConteudo).toBe('3 KT');

      // 11. Fallback '1 UN' para unidade de medida UN quando não há outra apresentação
      const itemUnPuro = parsearLinhaEditavelParaItem({ texto: 'SERINGA DESCARTAVEL R$ 10' });
      expect(itemUnPuro.unidade).toBe('UN');
      expect(itemUnPuro.unidadeConteudo).toBe('1 UN');

      const itemUnComVolume = parsearLinhaEditavelParaItem({ texto: 'SABONETE LIQUIDO 250 ML UN R$ 15' });
      expect(itemUnComVolume.unidade).toBe('UN');
      expect(itemUnComVolume.unidadeConteudo).toBe('250 ML');
    });

    it('deve extrair quantidade correta a partir de valores e tokens na linha', () => {
      const item1 = parsearLinhaEditavelParaItem({
        texto: '01 ACIDO URICO LIQUICOLOR 250ML 10 UN R$ 15,00 R$ 150,00',
      });
      expect(item1.quantidade).toBe('10');
      expect(item1.valorUnitario).toBe('15,00');
      expect(item1.valorTotal).toBe('150,00');

      const item2 = parsearLinhaEditavelParaItem({
        texto: '02 REAGENTE CK-MB 5 CX R$ 120,00 R$ 600,00',
      });
      expect(item2.quantidade).toBe('5');
      expect(item2.valorUnitario).toBe('120,00');
      expect(item2.valorTotal).toBe('600,00');
    });
  });
});
