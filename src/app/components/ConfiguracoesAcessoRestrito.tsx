type ConfiguracoesAcessoRestritoProps = {
  titulo?: string;
  descricao?: string;
};

export default function ConfiguracoesAcessoRestrito({
  titulo = 'Acesso restrito',
  descricao = 'Esta área é exclusiva para o gestor da matriz. Entre com um perfil de gestão para visualizar e editar essas configurações.',
}: ConfiguracoesAcessoRestritoProps) {
  return (
    <div className="rounded-3xl border border-amber-200 bg-amber-50 p-6 shadow-sm">
      <div className="text-sm font-semibold text-amber-900">{titulo}</div>
      <p className="mt-2 text-sm leading-6 text-amber-800">{descricao}</p>
    </div>
  );
}
