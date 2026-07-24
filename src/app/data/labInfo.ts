export const LAB_INFO = {
  nome: 'Laboratório NFerreira',
  slogan: 'Excelência e precisão em serviços laboratoriais',
  anosExperiencia: 'Mais de 10 anos de excelência',
  unidades: {
    total: 15,
    observacao: 'Convênios aceitos em todas as unidades',
  },
  contato: {
    telefone: '(83) 98767-7807',
    email: 'laboratorio_bioanalise@hotmail.com',
    whatsappUrl: 'https://api.whatsapp.com/send/?phone=5583998475982&text&type=phone_number&app_absent=0',
  },
  endereco: {
    logradouro: 'Rua Peregrino Filho, 215',
    bairro: 'Centro',
    cidade: 'Patos',
    uf: 'PB',
    cep: '58700-450',
  },
  horario: {
    semana: 'Segunda a Sexta: 6h às 17h',
    sabado: 'Sábado: 7h às 11h',
    observacao: 'Algumas unidades 24h',
  },
  institucional: {
    missao:
      'Garantir a satisfação e bem-estar dos nossos pacientes firmando a certeza de que somos a melhor empresa para atender as suas necessidades no âmbito laboratorial e de diagnósticos na área da saúde.',
    visao:
      'Ser reconhecido por pacientes e profissionais da área da saúde, como a melhor opção em análises clínicas no sertão paraibano até 2027.',
    valores: [
      'Comprometimento em ajudar ao próximo.',
      'Fazer o melhor todos os dias.',
      'Criar aconchego através dos serviços.',
      'Ser um time positivo.',
      'Ter espírito de família.',
      'Abraçar e conduzir mudanças.',
      'Ser bem humorado.',
      'Buscar crescimento e aprendizado.',
      'Valorizar a vida e o meio ambiente.',
      'Agir com determinação implacável.',
      'Qualidade sempre!',
    ],
  },
  servicos: [
    {
      titulo: 'Exames Laboratoriais',
      resumo: 'Seu diagnóstico com a precisão e qualidade que você espera.',
      exemplos: ['Hemograma completo', 'Perfil lipídico', 'Glicemia e diabetes'],
      canalAgendamento: 'WhatsApp',
    },
    {
      titulo: 'Consultas e Procedimentos',
      resumo: 'Agende sua consulta com um dos nossos especialistas.',
      canalAgendamento: 'WhatsApp',
    },
    {
      titulo: 'Medicina Ocupacional',
      resumo: 'Consultas especializadas e procedimentos para empresas e trabalhadores.',
      exemplos: ['Exames admissionais', 'Exames periódicos', 'Atestados de saúde ocupacional'],
    },
    {
      titulo: 'Toxicologia',
      resumo: 'Exames toxicológicos para CNH e outras necessidades legais.',
      exemplos: ['Renovação de CNH', 'Primeira habilitação', 'Mudança de categoria'],
      canalAgendamento: 'WhatsApp',
    },
    {
      titulo: 'Genética (BIOGENE)',
      resumo:
        'Teste genético que você faz apenas uma vez na vida para prevenção, diagnóstico e tratamento personalizado.',
      url: 'https://www.labnferreira.com.br/biogene',
      processoEm3Passos: ['Coleta (saliva) simples e rápida', 'Análise avançada do DNA', 'Relatório detalhado + acompanhamento'],
      destaques: ['Medicina personalizada', 'Prevenção inteligente', 'Resultados rápidos'],
      paineis: [
        { nome: 'PERFORMA', foco: 'Performance, emagrecimento e nutrição', caracteristicas: '78–80' },
        { nome: 'PREVINA MAN', foco: 'Prevenção de doenças (masculino)', caracteristicas: '78–80' },
        { nome: 'PREVINA FEM', foco: 'Prevenção de doenças (feminino)', caracteristicas: '78–80' },
        { nome: 'PREVINA KIDS', foco: 'Monitoramento da saúde infantil', caracteristicas: '78–80' },
        { nome: 'BIOGENE MASTER', foco: 'Teste mais completo (recomendado)', caracteristicas: 'até 244' },
      ],
    },
  ],
  convenios: {
    url: 'https://www.labnferreira.com.br/convenios',
    lista: [
      'AFRAFEP',
      'CAMED',
      'CASSI',
      'COMSEDER',
      'FUNASA',
      'GEAP',
      'HAPVIDA',
      'LIFE',
      'PASC SAÚDE',
      'SAÚDE CAIXA',
      'POSTAL SAÚDE',
      'BRADESCO SAÚDE',
      'SELECT SAÚDE',
    ],
    documentosNecessarios: ['Carteirinha do convênio atualizada', 'Documento de identidade com foto', 'Pedido médico (quando necessário)'],
  },
} as const;
