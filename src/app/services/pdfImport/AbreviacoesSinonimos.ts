const normalizarEntrada = (value: string): string =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\w\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const expandirVariantes = (termos: string[]): string[] => {
  const saida = new Set<string>();
  for (const t of termos) {
    const norm = normalizarEntrada(t);
    if (!norm) continue;
    saida.add(norm);
    saida.add(norm.replace(/\s+/g, ''));
    const tokens = norm.split(' ').filter(Boolean);
    if (tokens.length >= 2) saida.add(tokens.join(''));
  }
  return Array.from(saida).sort((a, b) => b.length - a.length);
};

const buildGrupoSinonimo = (primario: string, sinonimos: string[]): { termoCanonico: string; variantes: Set<string> } => {
  const termoCanonico = normalizarEntrada(primario);
  const variantes = new Set<string>(expandirVariantes([primario, ...sinonimos]));
  return { termoCanonico, variantes };
};

const buildMapCanonico = (grupos: ReturnType<typeof buildGrupoSinonimo>[]) => {
  const varianteParaCanonico = new Map<string, string>();
  for (const grupo of grupos) {
    if (grupo.termoCanonico) varianteParaCanonico.set(grupo.termoCanonico, grupo.termoCanonico);
    for (const v of grupo.variantes) {
      if (!v) continue;
      varianteParaCanonico.set(v, grupo.termoCanonico);
    }
  }
  return { varianteParaCanonico, grupos };
};

const DICIONARIO_BASE = buildMapCanonico([
  buildGrupoSinonimo('diluente', ['dil', 'diluent', 'diluento', 'solucao diluidora', 'solução diluidora']),
  buildGrupoSinonimo('creatinina', ['crt', 'creat', 'creatin', 'creatinin', 'creatinina']),
  buildGrupoSinonimo('monoreagente', ['mono reagente', 'monoreag', 'monor', 'monoreagentes']),
  buildGrupoSinonimo('detergente', ['det', 'deterg', 'deterge', 'detergentes', 'sabao', 'sabao liquido']),
  buildGrupoSinonimo('desproteinizante', ['desprot', 'desprotein', 'desproteiniz', 'desproteiniza', 'desproteinização']),
  buildGrupoSinonimo('solucao', ['sol', 'soluc', 'solução', 'soluto', 'liquido']),
  buildGrupoSinonimo('lisante', ['lysante', 'lys', 'liisante', 'lisa celulas', 'lisante reagente']),
  buildGrupoSinonimo('usante', ['usant', 'usnate', 'solução usante', 'usante reagente']),
  buildGrupoSinonimo('gpt', ['alt', 'tgp', 'alanina aminotransferase', 'alanina amino transferase', 'glutamico piruvico transaminase']),
  buildGrupoSinonimo('got', ['ast', 'tgo', 'aspartato aminotransferase', 'aspartato amino transferase', 'glutamico oxalacetico transaminase']),
  buildGrupoSinonimo('ifcc', ['metodo ifcc', 'método ifcc', 'metodo internacional', 'ifcc metodo']),
  buildGrupoSinonimo('modular', ['mod', 'cobas modular', 'equipamento modular']),
  buildGrupoSinonimo('seringa', ['sering', 'seringas', 'srg']),
  buildGrupoSinonimo('descartavel', ['desc', 'descart', 'descartaveis', 'descartável']),
  buildGrupoSinonimo('agulha', ['agul', 'agulhas', 'ag']),
  buildGrupoSinonimo('luva', ['luv', 'luvas', 'luva procedimento', 'luva latex', 'luva nitrilo', 'lv']),
  buildGrupoSinonimo('latex', ['ltx', 'látex', 'borracha natural']),
  buildGrupoSinonimo('nitrilo', ['nitril', 'nbr', 'nitrilica', 'nitrílica']),
  buildGrupoSinonimo('procedimento', ['proc', 'proced', 'exame', 'procedimentos']),
  buildGrupoSinonimo('frasco', ['fr', 'frs', 'frascos', 'frasco amber', 'frasco plastico', 'frasco plástico', 'recipiente']),
  buildGrupoSinonimo('ampola', ['amp', 'amps', 'ampolas', 'ampoule', 'ampola vidro']),
  buildGrupoSinonimo('rolo', ['rl', 'rls', 'rolo filme', 'rolo pvc']),
  buildGrupoSinonimo('pvc', ['filme pvc', 'poli cloreto de vinila']),
  buildGrupoSinonimo('pct', ['pacote', 'pacotes', 'pacotinho', 'embalagem']),
  buildGrupoSinonimo('caixa', ['cx', 'cxs', 'caixas', 'caixa master', 'caixa secundaria']),
  buildGrupoSinonimo('unidade', ['un', 'und', 'unidades', 'peca', 'pecas', 'peça', 'peças']),
  buildGrupoSinonimo('mililitro', ['ml', 'mls', 'mililitros']),
  buildGrupoSinonimo('litro', ['l', 'lt', 'lts', 'litros']),
  buildGrupoSinonimo('quilograma', ['kg', 'kgs', 'quilo', 'quilos', 'kilograma']),
  buildGrupoSinonimo('grama', ['g', 'gr', 'gramas']),
  buildGrupoSinonimo('miligrama', ['mg', 'mgs', 'miligramas']),
  buildGrupoSinonimo('metro', ['m', 'mts', 'metros']),
  buildGrupoSinonimo('centimetro', ['cm', 'cms', 'centímetro', 'centimetros', 'centímetros']),
  buildGrupoSinonimo('milimetro', ['mm', 'mms', 'milímetro', 'milimetros', 'milímetros']),
  buildGrupoSinonimo('almofada', ['almofadinha', 'algodão', 'algodao', 'almofadas']),
  buildGrupoSinonimo('curativo', ['cur', 'curativos', 'band aid', 'adesivo']),
  buildGrupoSinonimo('gaze', ['gzes', 'gazes', 'gaze esterelizada', 'gaze nao esterelizada', 'gaze não esterelizada']),
  buildGrupoSinonimo('esparadrapo', ['esp', 'esparad', 'esparadrapo hipoalergenico', 'esparadrapo hipoalergênico', 'micropore']),
  buildGrupoSinonimo('micropore', ['micro pore', 'esparadrapo microporoso', 'fita micropore']),
  buildGrupoSinonimo('atadura', ['atad', 'ataduras', 'atadura crepe', 'atadura elastica', 'atadura elástica']),
  buildGrupoSinonimo('termometro', ['term', 'termometros', 'termômetro', 'termometro clinico', 'termômetro clínico', 'termometro digital']),
  buildGrupoSinonimo('digital', ['dig', 'digitais']),
  buildGrupoSinonimo('oximetro', ['oxi', 'oximetros', 'oxímetro', 'oximetro de dedo', 'oximetro pulso']),
  buildGrupoSinonimo('pressao', ['press', 'pressão', 'pressao arterial', 'aparelho de pressao', 'tensiometro']),
  buildGrupoSinonimo('tensiometro', ['aparelho pressao', 'medidor pressao']),
  buildGrupoSinonimo('estetoscopio', ['esteto', 'estetoscopios']),
  buildGrupoSinonimo('nebulizador', ['neb', 'nebul', 'nebulizadores', 'inalador']),
  buildGrupoSinonimo('inalador', ['inal', 'inaladores', 'nebulizador']),
  buildGrupoSinonimo('cuba', ['cubas', 'cuba rim', 'cuba clinica', 'cuba clínica']),
  buildGrupoSinonimo('comadre', ['comadres', 'comadre hospitalar']),
  buildGrupoSinonimo('papagaio', ['papagaios', 'urinal', 'urinais']),
  buildGrupoSinonimo('lencol', ['lençol', 'lencois', 'lençóis', 'lencol descartavel', 'lençol descartável']),
  buildGrupoSinonimo('maca', ['macas', 'macas hospitalares', 'maca atendimento']),
  buildGrupoSinonimo('absorvente', ['absorv', 'absorventes', 'absorvente higienico', 'absorvente higiênico']),
  buildGrupoSinonimo('fralda', ['frald', 'fraldas', 'fralda geriatrica', 'fralda geriátrica', 'fralda infantil']),
  buildGrupoSinonimo('geriatrico', ['geriátrico', 'geriatria']),
  buildGrupoSinonimo('toalha', ['toalhas', 'toalha de banho', 'toalha descartavel']),
  buildGrupoSinonimo('papel', ['pap', 'papeis', 'papel higienico', 'papel higiênico', 'higienico', 'higiênico']),
  buildGrupoSinonimo('sabonete', ['sabon', 'sabonetes', 'sabonete liquido', 'sabonete líquido', 'saboneteira']),
  buildGrupoSinonimo('alcool', ['alc', 'álcool', 'alcool etilico', 'álcool etílico', 'alcool 70', 'álcool 70', 'alcool gel', 'álcool gel', 'alcool 70%', 'álcool 70%']),
  buildGrupoSinonimo('gel', ['géis', 'gel hidro alcoolico', 'gel hidro alcoólico']),
  buildGrupoSinonimo('clorexidina', ['clorhex', 'clorexid', 'digluconato de clorexidina', 'pvpi']),
  buildGrupoSinonimo('iodo', ['iod', 'iodos', 'polivinilpirrolidona iodada', 'pvp i']),
  buildGrupoSinonimo('merthiolate', ['mertiolate', 'tiomersal']),
  buildGrupoSinonimo('algodao', ['alg', 'algodoes', 'algodão', 'bola de algodao', 'bobina algodao', 'bobina algodão']),
  buildGrupoSinonimo('haste', ['hastes flexiveis', 'hastes flexíveis', 'cotonete', 'cotonetes']),
  buildGrupoSinonimo('cotonete', ['haste flexivel', 'haste flexível', 'cotton']),
  buildGrupoSinonimo('atoxico', ['não toxico', 'não tóxico', 'não tox', 'sem toxidade', 'sem toxicidade']),
  buildGrupoSinonimo('esterelizado', ['ester', 'esteril', 'estéril', 'esterilizado', 'esterilizado', 'autoclavado', 'autoclave']),
  buildGrupoSinonimo('cloridrato', ['clorid', 'clor']),
  buildGrupoSinonimo('lidocaina', ['lidoc', 'lido', 'anestesico local', 'anestésico local']),
  buildGrupoSinonimo('anestesico', ['anes', 'anestes', 'anestesicos', 'anestésicos', 'dorme pele']),
  buildGrupoSinonimo('soro', ['soro fisiologico', 'soro fisiológico', 'sf 0 9', 'sf', 'soro glicosado', 'sg 5', 'solução salina', 'solucao salina']),
  buildGrupoSinonimo('fisiologico', ['fisio', 'sf', 'fisiológico']),
  buildGrupoSinonimo('glicosado', ['glic', 'sg', 'glicose', 'glicosado']),
  buildGrupoSinonimo('glicose', ['glic', 'açucar', 'acucar']),
  buildGrupoSinonimo('heparina', ['hepar', 'heparinizado', 'hepar sodica', 'hepar sódica']),
  buildGrupoSinonimo('ev', ['endovenoso', 'venoso', 'intravenoso', 'i v', 'i.v.']),
  buildGrupoSinonimo('sc', ['subcutaneo', 'sub cutaneo', 'subcutâneo', 's c', 's.c.', 'hipodermico', 'hipodérmico']),
  buildGrupoSinonimo('im', ['intramuscular', 'intra muscular', 'i m', 'i.m.']),
  buildGrupoSinonimo('jelco', ['cateter', 'cateter intravenoso', 'jelco iva', 'scalp', 'scalp iva']),
  buildGrupoSinonimo('scalp', ['scalp iv', 'borboleta']),
  buildGrupoSinonimo('equipamento', ['equip', 'equipamentos', 'aparelho', 'aparelhos', 'maquina', 'máquina', 'maquinas']),
  buildGrupoSinonimo('reagente', ['reag', 'reagentes', 'quimico', 'químico', 'quimicos', 'químicos']),
  buildGrupoSinonimo('hmg86', ['hmg 86', 'hmg 086', 'human', 'human diagnosticos', 'human diagnósticos', 'reagente hmg']),
  buildGrupoSinonimo('hmg85', ['hmg 85', 'hmg 085']),
  buildGrupoSinonimo('bioclin', ['bioclin quibasa', 'quibasa']),
  buildGrupoSinonimo('abbott', ['abbott', 'abbot']),
  buildGrupoSinonimo('roche', ['cobas', 'roche diagnostica', 'roche diagnóstica', 'elecsys']),
  buildGrupoSinonimo('siemens', ['advia', 'siemens healthineers', 'dimension']),
  buildGrupoSinonimo('beckman', ['beckman coulter', 'coulter', 'au480', 'au680']),
  buildGrupoSinonimo('mindray', ['mindray bs', 'bs 200', 'bs 380', 'bs 480']),
  buildGrupoSinonimo('ce', ['c.e.', 'conformidade europeia', 'conformidade européia', 'marcacao ce', 'marcação ce']),
  buildGrupoSinonimo('anvisa', ['ms', 'ministerio da saude', 'ministério da saúde', 'numero registro anvisa', 'número registro anvisa', 'registro anvisa']),
  buildGrupoSinonimo('inmetro', ['certificado inmetro']),
  buildGrupoSinonimo('iso', ['iso 9001', 'iso 13485', 'iso 14001']),
  buildGrupoSinonimo('hospitalar', ['hosp', 'hospital', 'hospitalares']),
  buildGrupoSinonimo('laboratorial', ['lab', 'laboratório', 'laboratorio', 'analises clinicas', 'análises clínicas', 'analises clinica']),
  buildGrupoSinonimo('acido urico', ['ac urico', 'ac. urico', 'acido úrico', 'ac urico monoreagente', 'urico', 'uric acid', 'uric']),
  buildGrupoSinonimo('colesterol', ['colest', 'colesterol total', 'colest total', 'cholesterol', 'col']),
  buildGrupoSinonimo('colesterol hdl', ['hdl direto', 'hdl', 'hdl colesterol', 'hdl-c']),
  buildGrupoSinonimo('colesterol ldl', ['ldl direto', 'ldl', 'ldl colesterol', 'ldl-c']),
  buildGrupoSinonimo('triglicerideos', ['triglicerides', 'triglicérides', 'triglic', 'triglicerideos monoreagente', 'triglycerides']),
  buildGrupoSinonimo('glicose', ['glic', 'glicemia', 'glucose', 'glicose monoreagente']),
  buildGrupoSinonimo('ureia', ['urea', 'ureia uv', 'ureia ce', 'ureia enzimatica', 'uréia']),
  buildGrupoSinonimo('creatinina', ['crt', 'creat', 'creatin', 'creatinin', 'creatinina monoreagente', 'creatinina cinetica']),
  buildGrupoSinonimo('bilirrubina', ['bilirrub', 'bilirrubina total', 'bilirrubina direta', 'bilirrubinas', 'bt', 'bd']),
  buildGrupoSinonimo('fosfatase alcalina', ['fosf alc', 'fosfatase alc', 'alkaline phosphatase', 'alp', 'fal']),
  buildGrupoSinonimo('gama gt', ['g-gt', 'ggt', 'gamma gt', 'gama glutamil', 'gama glutamil transferase']),
  buildGrupoSinonimo('ckmb', ['ck-mb', 'ck mb', 'ck-nac', 'ck nac', 'creatinoquinase mb', 'creatine kinase mb']),
  buildGrupoSinonimo('troponina', ['trop', 'troponina i', 'troponina t', 'trop i', 'trop t', 'cardiac troponin']),
  buildGrupoSinonimo('d-dimero', ['ddimero', 'd dimero', 'd-dimer', 'dimero d']),
  buildGrupoSinonimo('hemoglobina glicada', ['hba1c', 'a1c', 'hemo glicada', 'hba1-c', 'glicohemoglobina']),
  buildGrupoSinonimo('proteina c reativa', ['pcr', 'pcr ultrassensivel', 'pcr ultra', 'crp', 'c-reactive protein']),
  buildGrupoSinonimo('proteinas totais', ['prot total', 'proteinas totais e fracoes', 'albumina']),
  buildGrupoSinonimo('albumina', ['alb', 'album']),
  buildGrupoSinonimo('amilase', ['amylase', 'amil']),
  buildGrupoSinonimo('lipase', ['lip']),
  buildGrupoSinonimo('lactato', ['acido latico', 'ácido lático', 'lactic acid', 'lac']),
  buildGrupoSinonimo('ferro', ['ferro serico', 'ferro sérico', 'iron']),
  buildGrupoSinonimo('ferritina', ['ferritin', 'ferrit']),
  buildGrupoSinonimo('calcio', ['cálcio', 'calcio total', 'calcio arsenazo', 'calcium']),
  buildGrupoSinonimo('magnesio', ['magnésio', 'magnesium', 'mg']),
  buildGrupoSinonimo('fosforo', ['fósforo', 'phosphorus']),
  buildGrupoSinonimo('sodio', ['sódio', 'sodium', 'na']),
  buildGrupoSinonimo('potassio', ['potássio', 'potassium', 'k']),
  buildGrupoSinonimo('cloro', ['cloretos', 'chloride', 'cl']),
  buildGrupoSinonimo('tsh', ['tireotrofina', 'tireoestimulante', 'tsh ultra']),
  buildGrupoSinonimo('t4 livre', ['tiroxina livre', 'free t4', 't4l']),
  buildGrupoSinonimo('beta hcg', ['bhcg', 'b-hcg', 'hcg', 'teste de gravidez']),
  buildGrupoSinonimo('psa', ['psa total', 'psa livre', 'antigeno prostatico']),
  buildGrupoSinonimo('vhs', ['velocidade de hemossedimentacao', 'sedimentacao']),
  buildGrupoSinonimo('vdrl', ['sifilis', 'sífilis', 'rpr']),
  buildGrupoSinonimo('hiv', ['anti hiv', 'hiv 1 e 2', 'hiv duo']),
  buildGrupoSinonimo('hepatite b', ['hbsag', 'anti-hbs', 'anti-hbc']),
  buildGrupoSinonimo('hepatite c', ['anti-hcv', 'hcv']),
  buildGrupoSinonimo('dengue', ['dengue ns1', 'dengue igg/igm', 'dengue duo', 'dengue combo']),
  buildGrupoSinonimo('fita de urina', ['fita urina', 'tiras de urina', 'uroanalise', 'uroanálise', 'combi screen', 'urofit', '10 parametros', '11 parametros', 'eas']),
  buildGrupoSinonimo('tubo edta', ['tubo tampa roxa', 'tubo roxo', 'edta k2', 'edta k3']),
  buildGrupoSinonimo('tubo seco', ['tubo tampa vermelha', 'tubo vermelho', 'tubo com ativador']),
  buildGrupoSinonimo('tubo gel', ['tubo tampa amarela', 'tubo amarelo', 'gel separador']),
  buildGrupoSinonimo('tubo citrato', ['tubo tampa azul', 'tubo azul', 'citrato de sodio']),
  buildGrupoSinonimo('tubo fluoreto', ['tubo tampa cinza', 'tubo cinza', 'fluoreto de sodio']),
  buildGrupoSinonimo('agulha multipla', ['agulha a vacuo', 'agulha para coleta', 'agulha bi-ponta', 'agulha biponta']),
  buildGrupoSinonimo('adaptador', ['holder', 'canhao', 'canhão', 'adaptador de coleta']),
  buildGrupoSinonimo('garrote', ['torniquete', 'garrote elastico']),
  buildGrupoSinonimo('ponteira', ['ponteiras', 'tip', 'tips', 'ponteira azul', 'ponteira amarela', 'ponteira branca', 'ponteira com filtro', 'ponteira sem filtro']),
  buildGrupoSinonimo('microtubo', ['eppendorf', 'tubo eppendorf', 'tubo conico', 'micro tubo', 'falcon']),
  buildGrupoSinonimo('swab', ['swabs', 'haste coletora', 'swab esteril', 'swab rayon']),
  buildGrupoSinonimo('lanceta', ['lancetas', 'lanceta retratil', 'lanceta de seguranca', 'lanceta segurança']),
  buildGrupoSinonimo('clinico', ['clin', 'clinica', 'clínica', 'clínico']),
  buildGrupoSinonimo('odontologico', ['odonto', 'dentista', 'odontologia', 'odontológico']),
  buildGrupoSinonimo('veterinario', ['vet', 'veterinária', 'veterinaria', 'veterinário']),
  buildGrupoSinonimo('estoque', ['est', 'almoxarifado', 'estoques', 'deposito', 'depósito']),
  buildGrupoSinonimo('pedido', ['ped', 'pedidos', 'solicitação', 'solicitacao', 'requisição', 'requisicao']),
  buildGrupoSinonimo('fornecedor', ['fornec', 'fornecedores', 'fabricante', 'distribuidor']),
  buildGrupoSinonimo('fabricante', ['fab', 'fabricantes', 'fabrica', 'fábrica', 'marca']),
  buildGrupoSinonimo('marca', ['marcas', 'brand']),
  buildGrupoSinonimo('nota fiscal', ['nf', 'nfe', 'nota', 'danfe', 'xml']),
  buildGrupoSinonimo('item', ['it', 'itens', 'produto', 'produtos', 'material', 'materiais']),
  buildGrupoSinonimo('codigo', ['cod', 'ref', 'referencia', 'referência', 'sku', 'código']),
  buildGrupoSinonimo('quantidade', ['qtd', 'qtde', 'quant', 'qnt', 'qtdade', 'quantidade']),
  buildGrupoSinonimo('valor', ['vl', 'val', 'preco', 'preço', 'custo']),
  buildGrupoSinonimo('unitario', ['unit', 'un', 'por unidade', 'unitário']),
  buildGrupoSinonimo('total', ['tot', 'geral', 'valor final', 'importancia', 'importância']),
  buildGrupoSinonimo('desconto', ['desc', 'promoção', 'promocao', 'bonificação', 'bonificacao']),
  buildGrupoSinonimo('condicao', ['cond', 'condicoes', 'condições', 'pagamento', 'prazo', 'condição']),
  buildGrupoSinonimo('prazo', ['prazos', 'entrega', 'tempo de entrega']),
  buildGrupoSinonimo('frete', ['fretes', 'transporte', 'carreteiro', 'envio', 'frete gratis', 'frete grátis', 'frete incluso']),
  buildGrupoSinonimo('pagamento', ['pag', 'pagamentos', 'boleto', 'pix', 'transferencia', 'transferência', 'cartao', 'cartão', 'credito', 'crédito', 'debito', 'débito']),
  buildGrupoSinonimo('boleto', ['bol', 'boleto bancario', 'boleto bancário']),
  buildGrupoSinonimo('pix', ['pix copia e cola', 'pix cópia e cola', 'chave pix']),
  buildGrupoSinonimo('garantia', ['gar', 'garantias', 'garantia']),
  buildGrupoSinonimo('validade', ['val', 'vencimento', 'venc', 'data de validade', 'lote']),
  buildGrupoSinonimo('lote', ['lt', 'lotes', 'numero lote', 'número lote', 'batelada']),
  buildGrupoSinonimo('serie', ['serie', 'série', 'numero de serie', 'número de série', 'ns']),
  buildGrupoSinonimo('registro', ['reg', 'registros', 'numero registro', 'número registro']),
]);

// Tokens genéricos (comuns a MUITOS produtos): não contam como diferenciador exclusivo e pontuam muito pouco
const TOKENS_GENERICOS = new Set([
  'reagente', 'reagentes', 'solucao', 'solução', 'solucoes', 'soluções', 'liquido', 'líquido',
  'kit', 'kits', 'caixa', 'caixas', 'cx', 'cxs', 'frasco', 'frascos', 'fr', 'frs', 'ampola', 'ampolas', 'amp',
  'un', 'und', 'unidade', 'unidades', 'ml', 'mls', 'l', 'lt', 'lts', 'kg', 'g', 'gr', 'mg', 'cm', 'mm',
  'rolo', 'rl', 'pct', 'pcts', 'pacote', 'pacotes', 'descartavel', 'descartável', 'descartaveis',
  'esterelizado', 'esterilizado', 'esterilizada', 'estéril', 'esteril', 'hospitalar', 'laboratorial',
  'clinico', 'clínico', 'unitario', 'unitário', 'item', 'itens', 'codigo', 'código', 'cod', 'ref',
  'valor', 'preco', 'preço', 'produto', 'produtos', 'material', 'materiais', 'fabricante', 'fornecedor',
  'marca', 'garantia', 'tabela', 'proposta', 'comercial', 'cliente', 'observacao', 'observações',
  'condicao', 'condição', 'pagamento', 'frete', 'entrega', 'prazo', 'total', 'subtotal', 'quantidade',
  'qtd', 'qtde', 'unid', 'embalagem', 'emb', 'tipo', 'modelo', 'linha',
]);

const GERAR_ABREVIACOES = (entrada: string): string[] => {
  const n = normalizarEntrada(entrada);
  if (!n) return [];
  const saidas: Set<string> = new Set([n]);
  const tokens = n.split(' ').filter(Boolean);
  if (tokens.length === 0) return [];

  // Para palavras únicas, só gera prefixos se a palavra tiver pelo menos 5 caracteres
  // e os prefixos gerados tenham pelo menos 4 caracteres (evita colisões de 3 letras como "tub", "col", "aci")
  if (tokens.length === 1) {
    const t = tokens[0];
    if (t.length >= 5) {
      for (let l = 4; l < t.length; l += 1) {
        saidas.add(t.slice(0, l));
      }
    }
    return Array.from(saidas);
  }

  // Para frases / termos compostos (ex: "Acido Urico" -> "AU", "Ck Mb" -> "CKMB")
  const iniciais = tokens.map((t) => (t && /\d+/.test(t) ? t : t[0])).join('');
  if (iniciais.length >= 2 && iniciais.length <= 5) {
    saidas.add(iniciais);
  }
  if (tokens.length >= 2) {
    saidas.add(tokens.join(''));
    if (tokens[0].length >= 4) {
      for (let l = 4; l <= tokens[0].length; l += 1) saidas.add(tokens[0].slice(0, l));
    }
  }
  return Array.from(saidas).sort((a, b) => b.length - a.length).filter((t) => t.length >= 2);
};

// ----------------------------------------------------------------------------
// MÓDULOS PÚBLICOS
// ----------------------------------------------------------------------------

export const expandirTokensComAbreviacoes = (tokens: string[]): string[] => {
  const saida = new Set<string>();
  for (const original of tokens) {
    if (!original) continue;
    saida.add(original);
    if (DICIONARIO_BASE.varianteParaCanonico.has(original)) {
      const canonico = DICIONARIO_BASE.varianteParaCanonico.get(original);
      if (canonico) {
        saida.add(canonico);
        for (const [variante, outro] of DICIONARIO_BASE.varianteParaCanonico.entries()) {
          if (outro === canonico && variante.length >= 2) saida.add(variante);
        }
      }
    }
    for (const abreviacao of GERAR_ABREVIACOES(original)) {
      if (abreviacao.length >= 2) saida.add(abreviacao);
    }
  }
  return Array.from(saida).filter((t) => t.length >= 2);
};

export const ngramas = (tokens: string[], min = 2, max = 3): string[] => {
  if (!tokens.length) return [];
  const saida = new Set<string>();
  for (let size = min; size <= Math.min(max, tokens.length); size += 1) {
    for (let start = 0; start + size <= tokens.length; start += 1) {
      const slice = tokens.slice(start, start + size);
      saida.add(slice.join(' '));
      saida.add(slice.join(''));
    }
  }
  return Array.from(saida);
};

export const normalizarTextoMatcher = normalizarEntrada;

export type MatchTextosFiel = {
  hits: number;
  hitsEspecificos: number;
  hitsGenericos: number;
  score: number;
  pctCatalogo: number;
  pctLinha: number;
  matchTokens: string[];
  tokensDiferenciadores: string[];
};

export const calcularScoreFidelidadeEntreTextos = (
  textoLinha: string,
  textoCatalogo: string,
  opcoes?: {
    tokensProdutoEspecificos?: string[];
    tokensCatalogoTodos?: string[];
  },
): MatchTextosFiel => {
  const linhaNorm = normalizarTextoMatcher(textoLinha);
  const catalogoNorm = normalizarTextoMatcher(textoCatalogo);
  const linhaTokens = linhaNorm.split(' ').filter((t) => t.length >= 2);
  const catalogoTokens = catalogoNorm.split(' ').filter((t) => t.length >= 2);
  const empty: MatchTextosFiel = {
    hits: 0,
    hitsEspecificos: 0,
    hitsGenericos: 0,
    score: 0,
    pctCatalogo: 0,
    pctLinha: 0,
    matchTokens: [],
    tokensDiferenciadores: [],
  };
  if (linhaTokens.length === 0 || catalogoTokens.length === 0) return empty;

  const catalogoExpandido = new Set(expandirTokensComAbreviacoes(catalogoTokens));
  const catalogoEspecifico = new Set(
    Array.from(catalogoExpandido).filter((t) => !TOKENS_GENERICOS.has(t)),
  );
  const catalogoNgrams = new Set(ngramas(catalogoTokens, 2, 3));
  const matchTokens: string[] = [];
  const tokensDiferenciadores: string[] = [];
  let hitsEspecificos = 0;
  let hitsGenericos = 0;
  const vistos = new Set<string>();

  for (const original of linhaTokens) {
    if (!original || original.length < 2) continue;

    // 1. Match exato no SET expandido (diferenciador se não estiver em TOKENS_GENERICOS)
    if (catalogoExpandido.has(original) && !vistos.has(original)) {
      vistos.add(original);
      matchTokens.push(original);
      const especifico = catalogoEspecifico.has(original);
      if (especifico) {
        tokensDiferenciadores.push(original);
        hitsEspecificos += 1;
      } else {
        hitsGenericos += 1;
      }
      continue;
    }

    // 2. Abreviação GERADA do catálogo bate exato (ex: catálogo "diluente" gerou "dil")
    let achouAbreviacao = false;
    for (const tokenCatalogo of catalogoTokens) {
      const abs = GERAR_ABREVIACOES(tokenCatalogo);
      if (abs.includes(original) && !vistos.has(`abrev:${original}`)) {
        vistos.add(`abrev:${original}`);
        matchTokens.push(`${tokenCatalogo}≈${original}`);
        const especifico = catalogoEspecifico.has(tokenCatalogo);
        if (especifico) {
          tokensDiferenciadores.push(original);
          hitsEspecificos += 1;
        } else {
          hitsGenericos += 1;
        }
        achouAbreviacao = true;
        break;
      }
    }
    if (achouAbreviacao) continue;
  }

  // 3. N-gram matching exato (sempre considerado específico — é frase do produto)
  const linhaNgrams = ngramas(linhaTokens, 2, 3);
  for (const ng of linhaNgrams) {
    if (catalogoNgrams.has(ng) && !vistos.has(`ng:${ng}`)) {
      vistos.add(`ng:${ng}`);
      matchTokens.push(`ng:${ng}`);
      tokensDiferenciadores.push(ng);
      hitsEspecificos += 1;
    }
  }

  const hits = hitsEspecificos + hitsGenericos;
  const especificosCatalogo = Math.max(
    1,
    Array.from(catalogoExpandido).filter((t) => !TOKENS_GENERICOS.has(t)).length,
  );
  const maxPossivelPontuacao = especificosCatalogo * 1.5 + Math.max(0, catalogoTokens.length - especificosCatalogo) * 0.3;
  const score = Math.min(1, (hitsEspecificos * 1.5 + hitsGenericos * 0.3) / Math.max(1, maxPossivelPontuacao));
  const matchesTokenSimples = matchTokens.filter((m) => !m.startsWith('ng:')).length;
  const pctCatalogo = catalogoTokens.length > 0 ? Math.min(1, matchesTokenSimples / catalogoTokens.length) : 0;
  const pctLinha = linhaTokens.length > 0 ? Math.min(1, matchesTokenSimples / linhaTokens.length) : 0;

  if (opcoes?.tokensProdutoEspecificos && opcoes.tokensProdutoEspecificos.length > 0) {
    for (const tokenEspecifico of opcoes.tokensProdutoEspecificos) {
      if (tokensDiferenciadores.includes(tokenEspecifico)) continue;
      const linhaTextoFlat = linhaTokens.join(' ');
      const catalogoTextoFlat = (opcoes.tokensCatalogoTodos || catalogoTokens).join(' ');
      if (
        catalogoExpandido.has(tokenEspecifico) &&
        (linhaTokens.includes(tokenEspecifico) || linhaTextoFlat.includes(tokenEspecifico) || catalogoTextoFlat.includes(tokenEspecifico))
      ) {
        // Token específico existe na linha? só contamos se for verdadeiro
        if (linhaTokens.some((lt) => lt === tokenEspecifico || catalogoExpandido.has(lt) && catalogoEspecifico.has(tokenEspecifico))) {
          tokensDiferenciadores.push(tokenEspecifico);
        }
      }
    }
  }

  return {
    hits,
    hitsEspecificos,
    hitsGenericos,
    score,
    pctCatalogo,
    pctLinha,
    matchTokens,
    tokensDiferenciadores,
  };
};
