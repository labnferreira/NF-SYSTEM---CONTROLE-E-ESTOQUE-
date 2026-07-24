import type { EstoqueGrupo } from './estoqueConfiguracoesApi';

type RegistroComGrupoEClassificacao = {
  grupoId?: string;
  classificacao?: string;
};

export type EstadoClassificacaoGrupo = {
  grupo: EstoqueGrupo | null;
  grupoId?: string;
  classificacao?: string;
  alerta: string | null;
};

const limparTexto = (value?: string | null) => String(value || '').trim();

export const obterEstadoClassificacaoGrupo = (
  grupos: EstoqueGrupo[],
  grupoId?: string,
): EstadoClassificacaoGrupo => {
  const grupoIdNormalizado = limparTexto(grupoId);
  if (!grupoIdNormalizado) {
    return {
      grupo: null,
      grupoId: undefined,
      classificacao: undefined,
      alerta: null,
    };
  }

  const grupo =
    grupos.find((item) => limparTexto(item.id) === grupoIdNormalizado) || null;

  if (!grupo) {
    return {
      grupo: null,
      grupoId: grupoIdNormalizado,
      classificacao: undefined,
      alerta: 'O grupo selecionado não foi encontrado. Atualize a página e tente novamente.',
    };
  }

  const classificacao = limparTexto(grupo.classificacao);
  if (!classificacao) {
    const nomeGrupo = limparTexto(grupo.nome) || 'selecionado';
    return {
      grupo,
      grupoId: grupoIdNormalizado,
      classificacao: undefined,
      alerta: `O grupo "${nomeGrupo}" não possui classificação vinculada. Vincule uma classificação ao grupo em Configurações de Estoque antes de continuar.`,
    };
  }

  return {
    grupo,
    grupoId: grupoIdNormalizado,
    classificacao,
    alerta: null,
  };
};

export const sincronizarClassificacaoComGrupo = <T extends RegistroComGrupoEClassificacao>(
  registro: T,
  grupos: EstoqueGrupo[],
  options?: {
    limparQuandoSemGrupo?: boolean;
  },
) => {
  const limparQuandoSemGrupo = Boolean(options?.limparQuandoSemGrupo);
  const estado = obterEstadoClassificacaoGrupo(grupos, registro.grupoId);

  if (!estado.grupoId) {
    return {
      registro: {
        ...registro,
        grupoId: undefined,
        ...(limparQuandoSemGrupo ? { classificacao: undefined } : {}),
      } as T,
      estado,
    };
  }

  return {
    registro: {
      ...registro,
      grupoId: estado.grupoId,
      classificacao: estado.classificacao,
    } as T,
    estado,
  };
};
