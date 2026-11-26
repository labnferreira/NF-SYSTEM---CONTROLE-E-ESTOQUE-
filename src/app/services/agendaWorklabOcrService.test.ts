import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  validarSeEhTelaWorklab,
  extrairDadosTextoWorklab,
  extrairDadosWorklabPrint,
  correlacionarPacienteComBase,
  detectarESegmentarMultiplosPacientes,
  normalizarDataNascimentoGenerica,
  normalizarCpfGenerico,
  extrairConvenioDinamico,
  extrairEnderecoDinamico,
  extrairExamesDinamico,
  obterDadosPadraoWorklabPrint,
} from './agendaWorklabOcrService';
import type { AgendamentoColetaDomiciliar } from '../types/agendaColeta';

describe('Serviço de OCR Dinâmico e Validação de Prints Worklab (agendaWorklabOcrService)', () => {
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
7875 GUILHERME G. VIEIRA DE ALMEIDA PMCAC — PM CACIMBA DE AREIA
Nº, Matrícula Plano Valid.Carrão Guias Truiar Senha Aut. Co
EXAMES
QD 1 HE E HEMOGRAMA COMPLETO 23-11-2026
OQ 2 Fe El FERRO SÉRICO (AL) 23-11-2026
O 3 Fer EB FERRITINA SÉRICA (AL) . 23-11-2026
O 4 na |) FARRA SÉRICO + INDICE DE SATURAÇÃO DA TRANSFERRINA 23-11-2026
Q 5 e E cucemIA Jejum 23-11-2026
O &s* ro EI HEMOGLOBINA GLICADA (BIO) 23-11-2026
OQ 7 TRANA E3 ANTI - TRANSGLUTAMINASE - IgA (AL) 23-11-2026
Data Entrega Hora Jejum
30/11/2026 14:00 Não v
SUBTOTAL R$ 0.00
`;

  const textoNaoWorklab = `
Receita de Bolo de Cenoura com Cobertura de Chocolate:
- 3 cenouras médias
- 3 ovos
- 1 xícara de óleo
- 2 xícaras de açúcar
- 2 xícaras de farinha de trigo
Bata no liquidificador as cenouras com ovos e óleo. Asse por 40 min.
`;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  const ocrRealImage2 = `cup ão ..
- anvAS boa  MARREQUARA  MTZ
Fenário None * Sec DmaNasc Aros Meses Das RG e Nome da Mãe
53188 ARTRURDELIRACAVPOS BARDUINO | 1 [a6manesi [35 | o [2 TonS6 nas:
dna Se e
da
E dede Tao Cade Ema
ATOCASTELANO SO2 SANTOANTONIO — | paTOS mas
MIO  MédcolscicaneO p——— =
75 || GUILHERME G VIRA DEALVEDA PMCAC || PACACIMEADE AREA
Núventods Plano vendendo — Gus Te: sema — oo
: FE O
e SORWIL1>
DAE ER HEVOSRAMA COMPLETO ENE
O 2 Bros 2172006
O 3 mo BRANCA, : Boracs
O à ma — E mRANCO: NOCEDESATURAÇÃO DA TRANSFERRINA so
OQ 5 e E cucema eum E 2311-2006
O s neo ER HEMOGLOBINA GLICADA (BIO) 2311-2026
D 7 Ao Bam TaNSeLTAANSE (AL Bie0s
ENC E) IMUNOGLOBULINA A - Igá TOTAL (AL) B1T2006
O e 8X BVAMNABIZZA) 2117-2006
À o fouc — E ADOFÓLCOIAL 21206
O nv em E) paRASITOLÓGICO DE FEZES - MIFÊR| 2311-2006
DO mao e Th HORNÓNO MREOESTIMUUANTE (AU Braco
O va — BnUEA Bir20s
À 1 o EB TRANSAMINASE OXALÁCETICA (TGO/AST), 3112006
À um E TRANSAMINASEPRIVCA TORA 21206
À 16 ER FOSFATASE ALCALINA 2311-2006
O 66 GAVAGT- GUTAVILTRANSFEAE BiT206
À) 6 couom — E coLTA DOMICIAR CARTÃO FOEUIDADE BiTa0S
DesEmes Has ne
ATA ramo ão :
suerora nom
tio Obarena Oo peste`;

  it('extrai com fidelidade paciente, endereço e todos os 18 exames a partir do OCR real de Arthur de Lira', () => {
    const val = validarSeEhTelaWorklab(ocrRealImage2);
    expect(val.ehWorklab).toBe(true);

    const extracaoArthur = extrairDadosTextoWorklab(ocrRealImage2);
    expect(extracaoArthur.sucesso).toBe(true);
    expect(extracaoArthur.extracaoPadronizada.nome_completo).toBe('ARTHUR DE LIRA CAMPOS BARDUINO');
    expect(extracaoArthur.extracaoPadronizada.local_coleta.cidade).toBe('PATOS');
    expect(extracaoArthur.extracaoPadronizada.local_coleta.endereco).toContain('ALTO CASTELIANO');
    expect(extracaoArthur.extracaoPadronizada.local_coleta.endereco).toContain('502');
    expect(extracaoArthur.extracaoPadronizada.exames_solicitados.quantidade).toBe(18);
    expect(extracaoArthur.extracaoPadronizada.exames_solicitados.lista.length).toBe(18);
    expect(extracaoArthur.extracaoPadronizada.exames_solicitados.lista[0]).toBe('HEMOGRAMA COMPLETO');
  });

  it('extrai com fidelidade paciente, celular, horário de coleta domiciliar e exames do OCR real de Roque Freitas', () => {
    const val = validarSeEhTelaWorklab(ocrRoqueFreitas);
    expect(val.ehWorklab).toBe(true);

    const extracaoRoque = extrairDadosTextoWorklab(ocrRoqueFreitas);
    expect(extracaoRoque.sucesso).toBe(true);
    expect(extracaoRoque.extracaoPadronizada.nome_completo).toBe('ROQUE FREITAS DOS SANTOS');
    expect(extracaoRoque.extracaoPadronizada.celular_whatsapp).toBe('8399600-1843');
    expect(extracaoRoque.extracaoPadronizada.local_coleta.cidade).toBe('PATOS');
    expect(extracaoRoque.extracaoPadronizada.exames_solicitados.quantidade).toBe(2);
    expect(extracaoRoque.dados?.horario).toBe('07:00');
    expect(extracaoRoque.dados?.data).toBe('2026-11-26');
    expect(extracaoRoque.extracaoPadronizada.convenio).toBe('PASC');
  });

  describe('Cenários Obrigatórios de Teste Dinâmico', () => {
    // 1. Usuário já cadastrado
    it('Cenário 1: Reconhece usuário já existente no sistema e correlaciona seu histórico de coletas', () => {
      const agendamentosExistentes: AgendamentoColetaDomiciliar[] = [
        {
          id: 'ag_antigo_1',
          protocolo: 'CD-20261101-100',
          data: '2026-11-01',
          horario: '08:00',
          horarioFim: '08:30',
          tipoColeta: 'domiciliar',
          paciente: {
            nome: 'MARIA SILVA SANTOS',
            cpfOuRg: '123.456.789-00',
            fichario: '10203',
            celular: '83988776655',
            sexo: 'F',
            convenio: 'UNIMED',
          },
          endereco: {
            logradouro: 'RUA DAS ACACIAS',
            numero: '120',
            bairro: 'CENTRO',
            cidade: 'PATOS',
            linkGoogleMaps: '',
            linkWaze: '',
          },
          exames: [{ codigo: 'HG', nome: 'HEMOGRAMA COMPLETO' }],
          jejumObrigatorio: false,
          valorTaxaDeslocamento: 15,
          valorTotalExames: 15,
          valorTotal: 30,
          coletadorResponsavel: { id: 'c1', nome: 'Ana Paula', ativo: true },
          status: 'realizado',
          criadoPor: 'Sistema',
          criadoEm: '2026-11-01T08:00:00Z',
          atualizadoEm: '2026-11-01T08:00:00Z',
        },
        {
          id: 'ag_antigo_2',
          protocolo: 'CD-20261115-200',
          data: '2026-11-15',
          horario: '08:30',
          horarioFim: '09:00',
          tipoColeta: 'domiciliar',
          paciente: {
            nome: 'MARIA SILVA SANTOS',
            cpfOuRg: '123.456.789-00',
            fichario: '10203',
            celular: '83988776655',
            sexo: 'F',
            convenio: 'UNIMED',
          },
          endereco: {
            logradouro: 'RUA DAS ACACIAS',
            numero: '120',
            bairro: 'CENTRO',
            cidade: 'PATOS',
            linkGoogleMaps: '',
            linkWaze: '',
          },
          exames: [{ codigo: 'GLI', nome: 'GLICEMIA JEJUM' }],
          jejumObrigatorio: true,
          valorTaxaDeslocamento: 15,
          valorTotalExames: 10,
          valorTotal: 25,
          coletadorResponsavel: { id: 'c1', nome: 'Ana Paula', ativo: true },
          status: 'realizado',
          criadoPor: 'Sistema',
          criadoEm: '2026-11-15T08:30:00Z',
          atualizadoEm: '2026-11-15T08:30:00Z',
        },
      ];

      // Print recém-extraído da mesma paciente (mesmo CPF e Fichário)
      const dadosExtraidos: Partial<AgendamentoColetaDomiciliar> = {
        data: '2026-11-28',
        paciente: {
          nome: 'MARIA SILVA SANTOS',
          cpfOuRg: '123.456.789-00',
          fichario: '10203',
          sexo: 'F',
          convenio: 'UNIMED',
          celular: '', // Faltou no print por corte
        },
        endereco: {
          logradouro: 'RUA DAS ACACIAS',
          numero: '120',
          bairro: 'CENTRO',
          cidade: 'PATOS',
          linkGoogleMaps: '',
          linkWaze: '',
        },
      };

      const correlacao = correlacionarPacienteComBase(dadosExtraidos, agendamentosExistentes);

      expect(correlacao.statusPaciente).toBe('existente');
      expect(correlacao.historicoColetasCount).toBe(2);
      expect(correlacao.pacienteExistente?.nome).toBe('MARIA SILVA SANTOS');
      expect(correlacao.duplicidadeDetectada).toBe(false);
      // Sugere com segurança o celular do cadastro histórico para completar o campo ausente
      expect(correlacao.dadosSugeridos?.paciente?.celular).toBe('83988776655');
    });

    // 2. Usuário nunca identificado anteriormente
    it('Cenário 2: Identifica automaticamente novo usuário desconhecido e permite seu cadastramento', () => {
      const agendamentosExistentes: AgendamentoColetaDomiciliar[] = [];

      const textoNovoPaciente = `
Código Atend. Data Senha Usuário Unidade
- 27/11/2026 b1234a MARIA MTZ
PACIENTE
Fichário Nome * Sexo Data Nasc Anos Meses Dias RG CPF Nome da Mãe
77889 CARLOS EDUARDO LIMA M 12/04/1995 31 7 15 045.123.789-60
ENDEREÇO / CONTATO
Cep Endereço Cidade Telefone Celular E-mail
AVENIDA BRASIL N 1500, CENTRO PATOS 8398765-4321
CONVÊNIO
Código Convênio * Empresa
BRADESCO BRADESCO SAÚDE
EXAMES
Item Exame Descrição do Exame
1 HG HEMOGRAMA COMPLETO 27-11-2026
2 GLI GLICEMIA JEJUM 27-11-2026
`;
      const res = extrairDadosTextoWorklab(textoNovoPaciente);
      expect(res.sucesso).toBe(true);
      expect(res.dados?.paciente?.nome).toBe('CARLOS EDUARDO LIMA');
      expect(res.dados?.paciente?.cpfOuRg).toBe('045.123.789-60');
      expect(res.dados?.paciente?.convenio).toBe('BRADESCO SAÚDE');

      const correlacao = correlacionarPacienteComBase(res.dados || {}, agendamentosExistentes);
      expect(correlacao.statusPaciente).toBe('novo');
      expect(correlacao.historicoColetasCount).toBe(0);
      expect(correlacao.pacienteExistente).toBeUndefined();
      expect(correlacao.confiancaCampos.nome).toBe('alta');
      expect(correlacao.confiancaCampos.cpf).toBe('alta');
      expect(correlacao.confiancaCampos.celular).toBe('alta');
    });

    // 3. Imagem com layout diferente
    it('Cenário 3: Extrai dados com precisão em layout alternativo de orçamento/pedido', () => {
      const layoutAlternativo = `
ORÇAMENTO WORKLAB - LABORATÓRIO DE ANÁLISES CLÍNICAS
CLIENTE / PACIENTE: BEATRIZ NOGUEIRA FARIAS
CPF: 333.444.555-66 | FICHÁRIO: 90123 | SEXO: F | NASC: 18/07/1988
CONTATO: 8399881-2233
ENDEREÇO: RUA CORONEL PEDRO FIRMINO N 45 - BRASILIA - PATOS
CONVÊNIO: CASSI
EXAMES SOLICITADOS:
1 PSA2 PSA TOTAL/LIVRE (AL) 35.00
2 TSHAL TSH - HORMÔNIO TIREOESTIMULANTE (AL) 25.00
SUBTOTAL: R$ 60.00
DESCONTO: R$ 0.00
TOTAL: R$ 60.00
`;
      const res = extrairDadosTextoWorklab(layoutAlternativo);
      expect(res.sucesso).toBe(true);
      expect(res.dados?.paciente?.nome).toBe('BEATRIZ NOGUEIRA FARIAS');
      expect(res.dados?.paciente?.cpfOuRg).toBe('333.444.555-66');
      expect(res.dados?.paciente?.dataNascimento).toBe('1988-07-18');
      expect(res.dados?.paciente?.celular).toBe('8399881-2233');
      expect(res.dados?.paciente?.convenio).toBe('CASSI');
      expect(res.dados?.valorTotal).toBe(60);
      expect(res.dados?.exames?.length).toBeGreaterThanOrEqual(2);
    });

    // 4. Imagem com informações incompletas
    it('Cenário 4: Sinaliza campos incompletos e não inventa ou preenche informações inexistentes', () => {
      const textoIncompleto = `
Código Atend. Data Senha Usuário Unidade
- 25/11/2026 b5t MTZ
PACIENTE
Nome: GABRIELA SOUZA MELLO F 05/10/1990
ENDEREÇO / CONTATO
RUA DAS FLORES
EXAMES
1 HG HEMOGRAMA COMPLETO
`;
      const res = extrairDadosTextoWorklab(textoIncompleto);
      expect(res.sucesso).toBe(true);
      expect(res.dados?.paciente?.nome).toBe('GABRIELA SOUZA MELLO');
      // Não inventa CPF se não estiver no print
      expect(res.dados?.paciente?.cpfOuRg).toBeUndefined();
      // Não inventa celular se não estiver no print
      expect(res.dados?.paciente?.celular).toBeUndefined();
      // Sinaliza nos campos incompletos
      expect(res.camposIncompletos).toContain('Celular / WhatsApp');
      expect(res.camposIncompletos).toContain('CPF');
      expect(res.camposIncompletos).toContain('Número do Endereço');
      expect(res.confiancaCampos?.celular).toBe('ausente');
      expect(res.confiancaCampos?.cpf).toBe('ausente');
    });

    // 5. Imagem com baixa qualidade e imperfeições de OCR
    it('Cenário 5: Trata ruídos ópticos de baixa qualidade (substituição de o/0, aspas em CPF, prefixos)', () => {
      // Data com "o" no lugar de zero ("15/o5/1992"), CPF com aspas geradas por OCR ("089.918.194-5'"), prefixo NDE
      const textoBaixaQualidade = `
PACIENTE
Fichário Nome * Sexo Data Nasc
44112 — JOAO PAULO SILVEIRA M 15/o5/1992 089.918.194-5'
ENDEREÇO / CONTATO
NDE, RUA RUI BARBOSA N 88 PATOS 83991223344
EXAMES
Item Exame Descrição do Exame
1 HG EB HEMOGRAMA COMPLETO 25-11-2026
2 GLI CUCEMIA JEJUM 25-11-2026
`;
      const res = extrairDadosTextoWorklab(textoBaixaQualidade);
      expect(res.sucesso).toBe(true);
      expect(res.dados?.paciente?.nome).toBe('JOAO PAULO SILVEIRA');
      // Data de nascimento tratada e normalizada mesmo com "o"
      expect(res.dados?.paciente?.dataNascimento).toBe('1992-05-15');
      // CPF limpo sem aspas
      expect(res.dados?.paciente?.cpfOuRg).toBe('089.918.194-51');
      // Prefixo NDE removido do endereço
      expect(res.dados?.endereco?.logradouro).toBe('RUA RUI BARBOSA');
      expect(res.dados?.endereco?.numero).toBe('88');
      // Reparo fonético de "CUCEMIA JEJUM" para "GLICEMIA JEJUM"
      expect(res.dados?.exames?.some((e) => e.nome.includes('GLICEMIA JEJUM'))).toBe(true);
    });

    // 6. Dois ou mais usuários na mesma imagem
    it('Cenário 6: Detecta e segmenta múltiplos usuários na mesma imagem sem contaminar dados entre eles', () => {
      const textoMultiplos = `
CÓDIGO ATEND. 101 Data: 25/11/2026
PACIENTE
Fichário Nome * Sexo Data Nasc
1001 LUCAS FERREIRA COSTA M 10/02/1980 111.222.333-44
ENDEREÇO / CONTATO
RUA PRIMEIRO DE MAIO N 100 PATOS 8391111-2222
EXAMES
1 HG HEMOGRAMA COMPLETO

CÓDIGO ATEND. 102 Data: 25/11/2026
PACIENTE
Fichário Nome * Sexo Data Nasc
1002 JULIANA MENDES LIMA F 20/08/1993 555.666.777-88
ENDEREÇO / CONTATO
RUA SEGUNDA DE MAIO N 200 PATOS 8393333-4444
EXAMES
1 TSHAL TSH - HORMÔNIO TIREOESTIMULANTE (AL)
`;
      const segmentos = detectarESegmentarMultiplosPacientes(textoMultiplos);
      expect(segmentos.length).toBe(2);

      const res = extrairDadosTextoWorklab(textoMultiplos);
      expect(res.sucesso).toBe(true);
      expect(res.multiplosPacientes).toBeDefined();
      expect(res.multiplosPacientes?.length).toBe(2);

      const p1 = res.multiplosPacientes?.[0];
      const p2 = res.multiplosPacientes?.[1];

      // Garante que o Paciente 1 tem seus próprios dados e exames
      expect(p1?.paciente?.nome).toBe('LUCAS FERREIRA COSTA');
      expect(p1?.paciente?.cpfOuRg).toBe('111.222.333-44');
      expect(p1?.paciente?.celular).toBe('8391111-2222');
      expect(p1?.endereco?.logradouro).toBe('RUA PRIMEIRO DE MAIO');
      expect(p1?.exames?.[0]?.nome).toContain('HEMOGRAMA COMPLETO');

      // Garante que o Paciente 2 não foi contaminado pelos dados do Paciente 1
      expect(p2?.paciente?.nome).toBe('JULIANA MENDES LIMA');
      expect(p2?.paciente?.cpfOuRg).toBe('555.666.777-88');
      expect(p2?.paciente?.celular).toBe('8393333-4444');
      expect(p2?.endereco?.logradouro).toBe('RUA SEGUNDA DE MAIO');
      expect(p2?.exames?.[0]?.nome).toContain('TSH');
    });

    // 7. Registros duplicados
    it('Cenário 7: Detecta tentativa de agendamento duplicado para o mesmo paciente na mesma data', () => {
      const agendamentosExistentes: AgendamentoColetaDomiciliar[] = [
        {
          id: 'ag_existente_hoje',
          protocolo: 'CD-20261125-999',
          data: '2026-11-25',
          horario: '07:30',
          horarioFim: '08:00',
          tipoColeta: 'domiciliar',
          paciente: {
            nome: 'ROQUE FREITAS DOS SANTOS',
            cpfOuRg: '089.918.194-51',
            celular: '8399600-1843',
            sexo: 'M',
            convenio: 'PASC',
          },
          endereco: {
            logradouro: 'RUA HORACIO NOBREGA',
            numero: '746',
            cidade: 'PATOS',
            linkGoogleMaps: '',
            linkWaze: '',
          },
          exames: [{ codigo: 'HG', nome: 'HEMOGRAMA COMPLETO' }],
          jejumObrigatorio: false,
          valorTaxaDeslocamento: 15,
          valorTotalExames: 15,
          valorTotal: 30,
          coletadorResponsavel: { id: 'c1', nome: 'Ana Paula', ativo: true },
          status: 'agendado',
          criadoPor: 'Recepção',
          criadoEm: '2026-11-25T07:00:00Z',
          atualizadoEm: '2026-11-25T07:00:00Z',
        },
      ];

      // Novo print tentando agendar Roque Freitas para o mesmo dia 25/11/2026
      const dadosExtraidos: Partial<AgendamentoColetaDomiciliar> = {
        data: '2026-11-25',
        horario: '09:00',
        paciente: {
          nome: 'ROQUE FREITAS DOS SANTOS',
          cpfOuRg: '089.918.194-51',
          celular: '8399600-1843',
        },
      };

      const correlacao = correlacionarPacienteComBase(dadosExtraidos, agendamentosExistentes);

      expect(correlacao.statusPaciente).toBe('existente');
      expect(correlacao.duplicidadeDetectada).toBe(true);
      expect(correlacao.mensagemDuplicidade).toContain('Já existe um agendamento para este paciente na data 2026-11-25');
      expect(correlacao.mensagemDuplicidade).toContain('07:30');
      expect(correlacao.mensagemDuplicidade).toContain('CD-20261125-999');
    });
  });

  // =========================================================================
  // TESTES DE REGRESSÃO E PARSERS DINÂMICOS
  // =========================================================================

  describe('Parsers Dinâmicos Isolados', () => {
    it('normalizarDataNascimentoGenerica lida com formatos variados sem anos estáticos', () => {
      expect(normalizarDataNascimentoGenerica('15/05/1986')).toBe('1986-05-15');
      expect(normalizarDataNascimentoGenerica('26-10-1991')).toBe('1991-10-26');
      expect(normalizarDataNascimentoGenerica('01.01.2000')).toBe('2000-01-01');
      expect(normalizarDataNascimentoGenerica('260/1991')).toBe('1991-10-26');
      expect(normalizarDataNascimentoGenerica('invalido')).toBeNull();
    });

    it('normalizarCpfGenerico formata corretamente CPFs com ruídos', () => {
      expect(normalizarCpfGenerico('089.918.194-51')).toBe('089.918.194-51');
      expect(normalizarCpfGenerico("089.918.194-5'")).toBe('089.918.194-51');
      expect(normalizarCpfGenerico('11005669457')).toBe('110.056.694-57');
    });

    it('extrairConvenioDinamico captura qualquer convênio sem listas fechadas', () => {
      expect(extrairConvenioDinamico('Código Convênio * Empresa\nPMCAC PM CACIMBA DE AREIA')).toBe('PM CACIMBA DE AREIA');
      expect(extrairConvenioDinamico('Convênio: BRADESCO SAUDE')).toBe('BRADESCO SAUDE');
      expect(extrairConvenioDinamico('Convênio: NOVO CONVENIO REGIONAL')).toBe('NOVO CONVENIO REGIONAL');
    });

    it('extrairEnderecoDinamico separa rua, número e cidade sem listas fixas de municípios', () => {
      const end1 = extrairEnderecoDinamico('ENDEREÇO / CONTATO\nCep Endereço Cidade Telefone Celular E-mail\nNDE, RUA HORACIO NOBREGA N 746 PATOS 8399600-1843');
      expect(end1.logradouro).toBe('RUA HORACIO NOBREGA');
      expect(end1.numero).toBe('746');
      expect(end1.cidade).toBe('PATOS');

      const end2 = extrairEnderecoDinamico('ALTO CASTELIANO 502, SANTO ANTONIO PATOS 838123-5430');
      expect(end2.logradouro).toContain('ALTO CASTELIANO');
      expect(end2.numero).toBe('502');
      expect(end2.bairro).toBe('SANTO ANTONIO');
      expect(end2.cidade).toBe('PATOS');
    });

    it('extrairExamesDinamico aceita qualquer novo exame na tabela', () => {
      const textoExames = `
EXAMES
1 NOVOEXAME EXAME NOVO NUNCA VISTO ANTES 25-11-2026 50.00
2 BIOMOL TESTE BIOLOGIA MOLECULAR AVANCADO 25-11-2026 120.00
`;
      const { exames } = extrairExamesDinamico(textoExames);
      expect(exames.length).toBe(2);
      expect(exames[0].codigo).toBe('NOVOEXAME');
      expect(exames[0].nome).toBe('EXAME NOVO NUNCA VISTO ANTES');
      expect(exames[0].preco).toBe(50);
      expect(exames[1].codigo).toBe('BIOMOL');
      expect(exames[1].nome).toBe('TESTE BIOLOGIA MOLECULAR AVANCADO');
      expect(exames[1].preco).toBe(120);
    });
  });

  describe('Validação de Prontuários Legados', () => {
    it('extrai com fidelidade os dados de Roque Freitas do print Worklab', () => {
      const resultado = extrairDadosTextoWorklab(ocrRoqueFreitas);
      expect(resultado.sucesso).toBe(true);
      expect(resultado.dados?.paciente?.nome).toBe('ROQUE FREITAS DOS SANTOS');
      expect(resultado.dados?.paciente?.sexo).toBe('M');
      expect(resultado.dados?.paciente?.dataNascimento).toBe('1986-05-15');
      expect(resultado.dados?.paciente?.cpfOuRg).toBe('089.918.194-51');
      expect(resultado.dados?.paciente?.celular).toBe('8399600-1843');
      expect(resultado.dados?.paciente?.convenio).toBe('PASC');
      expect(resultado.dados?.endereco?.logradouro).toBe('RUA HORACIO NOBREGA');
      expect(resultado.dados?.endereco?.numero).toBe('746');
      expect(resultado.dados?.horario).toBe('07:00');
    });

    it('extrai com fidelidade os dados de Arthur de Lira do print Worklab', () => {
      const resultado = extrairDadosTextoWorklab(ocrArthurBarduino);
      expect(resultado.sucesso).toBe(true);
      expect(resultado.dados?.paciente?.fichario).toBe('53188');
      expect(resultado.dados?.paciente?.nome).toBe('ARTHUR DE LIRA CAMPOS BARDUINO');
      expect(resultado.dados?.paciente?.sexo).toBe('M');
      expect(resultado.dados?.paciente?.dataNascimento).toBe('1991-10-26');
      expect(resultado.dados?.paciente?.cpfOuRg).toBe('110.056.694-57');
      expect(resultado.dados?.paciente?.celular).toBe('838123-5430');
      expect(resultado.dados?.paciente?.convenio).toBe('PM CACIMBA DE AREIA');
    });

    it('rejeita texto aleatório não reconhecido como Worklab', () => {
      const validacao = validarSeEhTelaWorklab(textoNaoWorklab);
      expect(validacao.ehWorklab).toBe(false);

      const res = extrairDadosTextoWorklab(textoNaoWorklab);
      expect(res.sucesso).toBe(false);
      expect(res.mensagem).toContain('não é reconhecida como tela de atendimento do Worklab');
    });
  });

  describe('Formato Padronizado de Extração (WorklabExtracaoPadronizada)', () => {
    it('retorna a estrutura JSON padronizada exata exigida para Arthur de Lira', () => {
      const resultado = extrairDadosTextoWorklab(ocrArthurBarduino);
      expect(resultado.sucesso).toBe(true);
      expect(resultado.extracaoPadronizada).toBeDefined();

      const padrao = resultado.extracaoPadronizada!;
      // A. Nome Completo
      expect(padrao.nome_completo).toBe('ARTHUR DE LIRA CAMPOS BARDUINO');

      // B. Celular / WhatsApp com DDD preservado
      expect(padrao.celular_whatsapp).toBe('838123-5430');

      // C. Local da Coleta Domiciliar (endereco, cidade, endereco_completo)
      expect(padrao.local_coleta.endereco).toContain('ALTO CASTELIANO');
      expect(padrao.local_coleta.endereco).toContain('502');
      expect(padrao.local_coleta.cidade).toBe('PATOS');
      expect(padrao.local_coleta.endereco_completo).toContain('PATOS');

      // D. Exames Solicitados (quantidade dinâmica exata e lista sem limite fixo)
      expect(padrao.exames_solicitados.quantidade).toBeGreaterThanOrEqual(7);
      expect(padrao.exames_solicitados.quantidade).toBe(padrao.exames_solicitados.lista.length);
      expect(padrao.exames_solicitados.lista).toEqual(
        expect.arrayContaining([
          expect.stringContaining('HEMOGRAMA COMPLETO'),
          expect.stringContaining('FERRO SÉRICO'),
          expect.stringContaining('FERRITINA SÉRICA'),
        ])
      );
    });

    it('retorna a estrutura JSON padronizada exata exigida para Roque Freitas', () => {
      const resultado = extrairDadosTextoWorklab(ocrRoqueFreitas);
      expect(resultado.sucesso).toBe(true);
      expect(resultado.extracaoPadronizada).toBeDefined();

      const padrao = resultado.extracaoPadronizada!;
      expect(padrao.nome_completo).toBe('ROQUE FREITAS DOS SANTOS');
      expect(padrao.celular_whatsapp).toBe('8399600-1843');
      expect(padrao.local_coleta.endereco).toContain('RUA HORACIO NOBREGA');
      expect(padrao.local_coleta.cidade).toBe('PATOS');
      expect(padrao.exames_solicitados.quantidade).toBe(2);
      expect(padrao.exames_solicitados.quantidade).toBe(padrao.exames_solicitados.lista.length);
      expect(padrao.exames_solicitados.lista[0]).toContain('PSA TOTAL');
      expect(padrao.exames_solicitados.lista[1]).toContain('HEMOGRAMA COMPLETO');
    });

    it('valida que quantidade informada corresponde rigorosamente ao tamanho da lista', () => {
      const textoExamesDinamicos = `
PACIENTE
Nome: JULIANA MENDES ALBUQUERQUE F 12/03/1990
ENDEREÇO / CONTATO
RUA DOS IPES N 400 PATOS 8399888-7766
EXAMES
1 VITD VITAMINA D 25 HIDROXI
2 COLES COLESTEROL TOTAL E FRACOES
3 TRIG TRIGLICERIDEOS
4 CREAT CREATININA
5 UREIA UREIA
`;
      const res = extrairDadosTextoWorklab(textoExamesDinamicos);
      expect(res.sucesso).toBe(true);
      expect(res.extracaoPadronizada).toBeDefined();
      expect(res.extracaoPadronizada!.exames_solicitados.quantidade).toBe(5);
      expect(res.extracaoPadronizada!.exames_solicitados.lista.length).toBe(5);
    });
  });

  describe('obterDadosPadraoWorklabPrint', () => {
    it('retorna uma estrutura limpa sem pacientes pré-definidos', () => {
      const dados = obterDadosPadraoWorklabPrint();
      expect(dados.paciente?.nome).toBe('');
      expect(dados.paciente?.cpfOuRg).toBe('');
      expect(dados.exames).toEqual([]);
    });
  });

  describe('extrairDadosWorklabPrint com Gemini Vision Edge Function', () => {
    const mockFile = new File(['fake-image-bytes'], 'print-worklab.png', { type: 'image/png' });

    beforeEach(() => {
      vi.restoreAllMocks();
    });

    it('monta a URL e cabeçalhos reais do Supabase sem ReferenceError em projectId', async () => {
      const fetchSpy = vi.spyOn(global, 'fetch').mockImplementation(async (input, init) => {
        const url = String(input);
        expect(url).toContain('.supabase.co/functions/v1/server/agenda/worklab-ia');

        const headers = init?.headers as Record<string, string>;
        expect(headers['Content-Type']).toBe('application/json');
        expect(headers['apikey']).toBeDefined();
        expect(headers['Authorization']).toContain('Bearer ');

        return new Response(
          JSON.stringify({
            sucesso: true,
            dados: {
              nome_completo: 'MARIA SILVA SANTOS',
              cpf: '123.456.789-00',
              data_nascimento: '1985-04-12',
              sexo: 'F',
              fichario: 'FC-999',
              celular: '83988776655',
              convenio: 'UNIMED',
              rua: 'Rua das Flores',
              numero: '120',
              complemento: 'Apto 101',
              bairro: 'Centro',
              cidade: 'Patos',
              ponto_referencia: 'Próximo à praça',
              exames: ['HEMOGRAMA COMPLETO', 'GLICEMIA DE JEJUM'],
              jejum_obrigatorio: true,
              valor_total: 150.5,
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      });

      const resultado = await extrairDadosWorklabPrint(mockFile);

      expect(fetchSpy).toHaveBeenCalled();
      expect(resultado.sucesso).toBe(true);
      expect(resultado.dados?.paciente?.nome).toBe('MARIA SILVA SANTOS');
      expect(resultado.dados?.paciente?.sexo).toBe('F');
      expect(resultado.dados?.paciente?.convenio).toBe('UNIMED');
      expect(resultado.dados?.endereco?.complemento).toBe('Apto 101');
      expect(resultado.dados?.endereco?.pontoReferencia).toBe('Próximo à praça');
      expect(resultado.dados?.valorTotal).toBe(150.5);
      expect(resultado.dados?.exames).toHaveLength(2);
      expect(resultado.dados?.jejumObrigatorio).toBe(true);
    });

    it('faz fallback para /functions/v1/worklab-ia se a rota server retornar 404', async () => {
      let chamadas = 0;
      const fetchSpy = vi.spyOn(global, 'fetch').mockImplementation(async (input) => {
        chamadas++;
        const url = String(input);

        if (url.includes('/server/agenda/worklab-ia')) {
          return new Response('Not Found', { status: 404 });
        }

        if (url.includes('/worklab-ia')) {
          return new Response(
            JSON.stringify({
              sucesso: true,
              dados: {
                nome_completo: 'JOSE PEREIRA LIMA',
                rua: 'Av Brasil',
                exames: ['GLICEMIA'],
                valor_total: null,
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }

        return new Response('Error', { status: 500 });
      });

      const resultado = await extrairDadosWorklabPrint(mockFile);

      expect(chamadas).toBe(2);
      expect(resultado.sucesso).toBe(true);
      expect(resultado.dados?.paciente?.nome).toBe('JOSE PEREIRA LIMA');
      expect(resultado.dados?.valorTotal).toBeUndefined();
    });

    it('trata adequadamente quando sexo é nulo ou string vazia ou por extenso', async () => {
      vi.spyOn(global, 'fetch').mockResolvedValue(
        new Response(
          JSON.stringify({
            sucesso: true,
            dados: {
              nome_completo: 'CLARA BEATRIZ NUNES',
              sexo: '',
              valor_total: null,
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );

      const resultadoVazio = await extrairDadosWorklabPrint(mockFile);
      expect(resultadoVazio.sucesso).toBe(true);
      expect(resultadoVazio.dados?.paciente?.nome).toBe('CLARA BEATRIZ NUNES');
      expect(resultadoVazio.dados?.paciente?.sexo).toBeUndefined();

      vi.spyOn(global, 'fetch').mockResolvedValue(
        new Response(
          JSON.stringify({
            sucesso: true,
            dados: {
              nome_completo: 'ROBERTO COSTA',
              sexo: 'MASCULINO',
              valor_total: 80,
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );

      const resultadoMasc = await extrairDadosWorklabPrint(mockFile);
      expect(resultadoMasc.sucesso).toBe(true);
      expect(resultadoMasc.dados?.paciente?.sexo).toBe('M');
      expect(resultadoMasc.dados?.valorTotal).toBe(80);
    });

    it('trata adequadamente resposta com erro retornado pela Edge Function', async () => {
      vi.spyOn(global, 'fetch').mockResolvedValue(
        new Response(
          JSON.stringify({ error: 'Chave GEMINI_API_KEY não configurada no Supabase' }),
          { status: 500, headers: { 'Content-Type': 'application/json' } }
        )
      );

      const resultado = await extrairDadosWorklabPrint(mockFile);
      expect(resultado.sucesso).toBe(false);
      expect(resultado.mensagem).toContain('GEMINI_API_KEY');
    });
  });
});
