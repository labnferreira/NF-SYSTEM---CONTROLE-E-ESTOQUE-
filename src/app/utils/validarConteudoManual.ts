export const validarConteudoManual = (args: {
  nome: string;
  quantidadeTotal: number;
  qtdPorApresentacao: number;
  unidadesPorConteudo: string;
}) => {
  const erros: Record<string, string> = {};

  if (!String(args.nome || '').trim()) erros.nome = 'Informe o nome do produto.';
  if (!(Number(args.quantidadeTotal) > 0)) erros.quantidadeTotal = 'Informe uma quantidade total maior que 0.';
  if (!(Number(args.qtdPorApresentacao) > 0)) erros.qtdPorApresentacao = 'Informe uma quantidade por apresentação maior que 0.';
  if (!String(args.unidadesPorConteudo || '').trim()) erros.unidadesPorConteudo = 'Selecione a unidade por conteúdo.';

  return erros;
};

