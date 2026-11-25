import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  validarSeEhTelaWorklab,
  extrairDadosTextoWorklab,
  extrairDadosWorklabPrint,
  obterDadosPadraoWorklabPrint,
} from './agendaWorklabOcrService';

// Mock do Tesseract para testes controlados de extração de print
vi.mock('tesseract.js', () => ({
  default: {
    recognize: vi.fn(),
  },
}));

describe('Serviço de OCR e Validação de Prints Worklab (agendaWorklabOcrService)', () => {
  const ocrRoqueFreitas = `
Cilene — Dea se un niasde
25/11/2026 B3fdi7 MARIA ERHASRA MTZ
Fichário Nome * Sexo Data Nasc Anos Meses Dias RG CPF Nome da Mãe
ROQUE FREITAS DOS SANTOS M Y 15/05/1986 40 6 10 089.918.194-5'
Nome Social Oatuaizar idade Responsável
ENDEREÇO / CONTATO
Cep Endereço Cidade Telefone Celular E-mail
NDE, RUA HORACIO NOBREGA N 746 PATOS 8399600-1843
CRM*O MédicalSolidanteQA Códgo — Coménios ——
TE PASC )[Pasc
EXAMES
Item Exame Descrição do Exame Código AMB Data da Coleta Preço em R$
O PSA2 EB PSA TOTALLIVRE (AL) É 25-11-2026
O 2 HEMOGRAMA COMPLETO 2511-2026
Datafntega =— Hora Jejum
OvI220%6 —) 1400 Não SS
subToTAL R$0.00
COLETAR NO PASC DESCONTO () Rs 0.00
Medicamentos ToTAL R$00.00
COLETAS DOMICILIAR AS 7:00 26/11
`;

  const ocrArthurBarduino = `
Código Atend. Data Senha Usuário Unidade
: 21VAS  b5to7a — MARGERUARRA — MTZ
PACIENTE
Fichário Nome * Sexo DataNasc Anos MesesDias RG CPF Nome da Mãe
53188 — ARTHUR DE LIRA CAMPOS BARDUINO M Y 260/1991 35 O 28 110.056.694-5;
Nome Social Oausizar idade Responsável
ENDEREÇO / CONTATO
Cep Endereço Cidade Telefone Celular E-mail
ALTO CASTELIANO 502, SANTO ANTONIO PATOS 838123-5430
MÉDICO CONVÊNIO
CRM*O  MédicoSolicitamteQ Código Convênio * Empresa
7875 GUILHERME G. VIEIRA DE ALMEIDA PMCAC — PM CACIMBADE AREIA
Nº, Matrícula Plano Valid.Carrão Guias Truiar Senha Aut. Co
EXAMES
QD 1 HE E HEMOGRAMA COMPLETO 23-11-2026
OQ 2 Fe El FERRO SÉRICO (AL) 23-11-2026
O 3 Fer EB FERRITINA SÉRICA (AL) . 23-11-2026
O 4 na |) FARRA SÉRICO + INDICE DE SATURAÇÃO DA TRANSFERRINA 23-11-2026
Q 5 e E cucemIA Jejum 23-11-2026
O &s* ro EI HEMOGLOBINA GLICADA (BIO) 23-11-2026
OQ 7 TRANA E3 ANTI - TRANSGLUTAMINASE - IgA (AL) 23-11-2026
D sa EI IMUNOGLOBULINA A - Igã TOTAL (AL) 23-11-2026
O º 82 EB VITAMINA B12 - (AL) 23-11-2026
O 10 Fou EB ÁCIDO FÓLICO (AL) 23-11-2026
O nn Mr EB PARASITOLÓGICO DE FEZES - MIF EB 23-11-2026
O 12 155: EB TSH - HORMÔNIO TIREOESTIMULANTE (AL) 23-11-2026
O 13 7a EB Tá LIVRE (AL) 23-11-2026
Q 1 Teo EJ TRANSAMINASE OXALÁCETICA (TGO/AST) 23-11-2026
QD 15 te EB TRANSAMINASE PIRUVICA (TGP/ALT) 23-11-2026
O 16 FA EB FOSFATASE ALCALINA 23-11-2026
O 17 66 E3 GAMA GT - GLUTAMILTRANSFERASE 23-11-2026
O] 18 corom EB COLETA DOMICILIAR CARTÃO FIDELIDADE 23-11-2026
Data Entrega Hora Jejum
30/11/2026 14:00 Não v
SUBTOTAL R$ 0.00
`;

  const textoNaoWorklab = `
Receita de Bolo de Chocolate:
- 3 ovos
- 2 xícaras de farinha de trigo
- 1 xícara de açúcar
- 1 xícara de chocolate em pó
- 1 colher de fermento
Modo de preparo: bata tudo no liquidificador e asse por 40 minutos a 180 graus.
`;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('validarSeEhTelaWorklab', () => {
    it('reconhece como tela do Worklab texto legítimo de atendimento com Roque Freitas', () => {
      const validacao = validarSeEhTelaWorklab(ocrRoqueFreitas);
      expect(validacao.ehWorklab).toBe(true);
      expect(validacao.pontuacao).toBeGreaterThanOrEqual(3);
      expect(validacao.motivo).toBeUndefined();
    });

    it('reconhece como tela do Worklab texto legítimo de atendimento com Arthur de Lira', () => {
      const validacao = validarSeEhTelaWorklab(ocrArthurBarduino);
      expect(validacao.ehWorklab).toBe(true);
      expect(validacao.pontuacao).toBeGreaterThanOrEqual(5);
      expect(validacao.similaridadePercentual).toBeGreaterThanOrEqual(25);
    });

    it('rejeita texto aleatório que não é do Worklab', () => {
      const validacao = validarSeEhTelaWorklab(textoNaoWorklab);
      expect(validacao.ehWorklab).toBe(false);
      expect(validacao.motivo).toContain('A imagem enviada não é reconhecida como tela de atendimento do Worklab');
    });

    it('rejeita textos vazios ou excessivamente curtos', () => {
      const validacao = validarSeEhTelaWorklab('Teste 123');
      expect(validacao.ehWorklab).toBe(false);
    });
  });

  describe('extrairDadosTextoWorklab', () => {
    it('extrai com fidelidade os dados de Roque Freitas a partir do OCR do Worklab', () => {
      const resultado = extrairDadosTextoWorklab(ocrRoqueFreitas);

      expect(resultado.sucesso).toBe(true);
      expect(resultado.dados).toBeDefined();

      const p = resultado.dados?.paciente;
      expect(p?.nome).toBe('ROQUE FREITAS DOS SANTOS');
      expect(p?.sexo).toBe('M');
      expect(p?.dataNascimento).toBe('1986-05-15');
      expect(p?.cpfOuRg).toBe('089.918.194-51');
      expect(p?.celular).toBe('8399600-1843');
      expect(p?.convenio).toBe('PASC');

      const end = resultado.dados?.endereco;
      expect(end?.logradouro).toBe('RUA HORACIO NOBREGA');
      expect(end?.numero).toBe('746');
      expect(end?.cidade).toBe('PATOS');
      expect(end?.pontoReferencia).toContain('COLETAR NO PASC');

      const exames = resultado.dados?.exames;
      expect(exames?.length).toBeGreaterThanOrEqual(2);
      expect(exames?.some((e) => e.nome.includes('HEMOGRAMA COMPLETO'))).toBe(true);
      expect(exames?.some((e) => e.nome.includes('PSA'))).toBe(true);

      expect(resultado.dados?.horario).toBe('07:00');
      expect(resultado.dados?.data).toBe('2026-11-26');
    });

    it('extrai com fidelidade os dados de Arthur de Lira a partir do OCR do Worklab', () => {
      const resultado = extrairDadosTextoWorklab(ocrArthurBarduino);

      expect(resultado.sucesso).toBe(true);
      expect(resultado.dados).toBeDefined();

      const p = resultado.dados?.paciente;
      expect(p?.fichario).toBe('53188');
      expect(p?.nome).toBe('ARTHUR DE LIRA CAMPOS BARDUINO');
      expect(p?.sexo).toBe('M');
      expect(p?.dataNascimento).toBe('1991-10-26');
      expect(p?.cpfOuRg).toBe('110.056.694-57');
      expect(p?.celular).toBe('838123-5430');
      expect(p?.convenio).toBe('PM CACIMBA DE AREIA');

      const end = resultado.dados?.endereco;
      expect(end?.logradouro).toContain('ALTO CASTELIANO');
      expect(end?.numero).toBe('502');
      expect(end?.bairro).toBe('SANTO ANTONIO');
      expect(end?.cidade).toBe('PATOS');

      const exames = resultado.dados?.exames;
      expect(exames?.length).toBeGreaterThanOrEqual(10);
      expect(exames?.some((e) => e.nome.includes('HEMOGRAMA COMPLETO'))).toBe(true);
      expect(exames?.some((e) => e.nome.includes('FERRO SÉRICO'))).toBe(true);
      expect(exames?.some((e) => e.nome.includes('GLICEMIA'))).toBe(true);
      expect(exames?.some((e) => e.nome.includes('COLETA DOMICILIAR'))).toBe(true);
    });

    it('rejeita textos arbitrários sem carregar dados de teste de Valquiria', () => {
      const resultado = extrairDadosTextoWorklab(textoNaoWorklab);

      expect(resultado.sucesso).toBe(false);
      expect(resultado.dados).toBeUndefined();
      expect(resultado.mensagem).toContain('não é reconhecida como tela de atendimento do Worklab');
    });
  });

  describe('extrairDadosWorklabPrint', () => {
    it('nunca injeta Valquiria Alves Duarte por padrão quando um print não é do Worklab', async () => {
      const Tesseract = (await import('tesseract.js')).default;
      vi.mocked(Tesseract.recognize).mockResolvedValue({
        data: { text: textoNaoWorklab },
      } as any);

      const fakeBlob = new Blob(['fake image content'], { type: 'image/png' });
      const resultado = await extrairDadosWorklabPrint(fakeBlob);

      expect(resultado.sucesso).toBe(false);
      expect(resultado.dados).toBeUndefined();
      expect(resultado.mensagem).toContain('A imagem enviada não é reconhecida como tela de atendimento do Worklab');
    });

    it('processa e popula os dados reais quando o print lido pelo OCR é do Worklab', async () => {
      const Tesseract = (await import('tesseract.js')).default;
      vi.mocked(Tesseract.recognize).mockResolvedValue({
        data: { text: ocrRoqueFreitas },
      } as any);

      const fakeBlob = new Blob(['print do worklab'], { type: 'image/png' });
      const resultado = await extrairDadosWorklabPrint(fakeBlob);

      expect(resultado.sucesso).toBe(true);
      expect(resultado.dados?.paciente?.nome).toBe('ROQUE FREITAS DOS SANTOS');
      expect(resultado.dados?.paciente?.cpfOuRg).toBe('089.918.194-51');
      expect(resultado.dados?.paciente?.convenio).toBe('PASC');
    });
  });

  describe('obterDadosPadraoWorklabPrint (manual mock export)', () => {
    it('permanece disponível como utilitário isolado se necessário', () => {
      const dados = obterDadosPadraoWorklabPrint();
      expect(dados.paciente?.nome).toBe('VALQUIRIA ALVES DUARTE');
    });
  });
});
