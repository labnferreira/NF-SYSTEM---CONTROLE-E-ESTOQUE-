export type TipoOrigemEtiquetaColeta = "local" | "terceirizado" | "outro";

export interface RegraEtiquetaColeta {
  id: string;
  nome: string;
  tipoOrigem: "local" | "terceirizado";
  ativo: boolean;
  quantidadeCaracteres: number;
  prefixosPermitidos: string[];
  apenasNumeros: boolean;
  extrairComandaAutomatica?: boolean;
}

export interface ConfiguracaoColetaParametros {
  versao: number;
  regras: RegraEtiquetaColeta[];
  atualizadoEm?: string;
  atualizadoPor?: string;
}

export const COLETA_CONFIG_PUBLIC_GLOBAL_KEY = "global:rastreabilidade:coleta_config";

export const coletaConfigKey = (matrizSlug: string) =>
  `coletaConfig:${String(matrizSlug || "default").trim().toLowerCase()}`;

export const coletaConfigPublicKey = (matrizSlug: string) =>
  `coletaConfigPublic:${String(matrizSlug || "default").trim().toLowerCase()}`;

export const CONFIGURACAO_COLETA_PADRAO: ConfiguracaoColetaParametros = {
  versao: 1,
  regras: [
    {
      id: "local",
      nome: "Exame Local",
      tipoOrigem: "local",
      ativo: true,
      quantidadeCaracteres: 8,
      prefixosPermitidos: [],
      apenasNumeros: true,
      extrairComandaAutomatica: true,
    },
    {
      id: "terceirizado",
      nome: "Exame Terceirizado",
      tipoOrigem: "terceirizado",
      ativo: true,
      quantidadeCaracteres: 12,
      prefixosPermitidos: [],
      apenasNumeros: true,
      extrairComandaAutomatica: false,
    },
  ],
};

export function normalizarConfiguracaoColetaServer(
  raw?: Partial<ConfiguracaoColetaParametros> | null,
): ConfiguracaoColetaParametros {
  const regrasBrutas = Array.isArray(raw?.regras) ? raw.regras : [];
  const regrasNormalizadas: RegraEtiquetaColeta[] = regrasBrutas
    .filter((r): r is RegraEtiquetaColeta => Boolean(r && typeof r === "object"))
    .map((r, idx) => {
      const tipoOrigem: "local" | "terceirizado" =
        r.tipoOrigem === "terceirizado" ? "terceirizado" : "local";
      const qtdRaw = Number(r.quantidadeCaracteres);
      const quantidadeCaracteres = Number.isFinite(qtdRaw)
        ? Math.max(1, Math.min(64, Math.floor(qtdRaw)))
        : tipoOrigem === "terceirizado"
        ? 12
        : 8;
      const apenasNumeros = r.apenasNumeros !== false;
      const prefixosRaw = Array.isArray(r.prefixosPermitidos) ? r.prefixosPermitidos : [];
      const vistos = new Set<string>();
      const prefixosPermitidos: string[] = [];
      for (const p of prefixosRaw) {
        const limpo = String(p || "").trim();
        if (!limpo) continue;
        const norm = apenasNumeros ? limpo : limpo.toUpperCase();
        if (!vistos.has(norm)) {
          vistos.add(norm);
          prefixosPermitidos.push(norm);
        }
      }

      return {
        id: String(r.id || `${tipoOrigem}-${idx + 1}`).trim(),
        nome:
          String(r.nome || "").trim() ||
          (tipoOrigem === "terceirizado" ? "Exame Terceirizado" : "Exame Local"),
        tipoOrigem,
        ativo: r.ativo !== false,
        quantidadeCaracteres,
        prefixosPermitidos,
        apenasNumeros,
        extrairComandaAutomatica:
          typeof r.extrairComandaAutomatica === "boolean"
            ? r.extrairComandaAutomatica
            : tipoOrigem === "local",
      };
    });

  return {
    versao: Number(raw?.versao) || 1,
    regras:
      regrasNormalizadas.length > 0
        ? regrasNormalizadas
        : CONFIGURACAO_COLETA_PADRAO.regras.map((r) => ({
            ...r,
            prefixosPermitidos: [...r.prefixosPermitidos],
          })),
    atualizadoEm: raw?.atualizadoEm ? String(raw.atualizadoEm) : undefined,
    atualizadoPor: raw?.atualizadoPor ? String(raw.atualizadoPor) : undefined,
  };
}

export function validarConfiguracaoColetaServer(
  config: ConfiguracaoColetaParametros,
): string | null {
  const norm = normalizarConfiguracaoColetaServer(config);
  const ativas = norm.regras.filter((r) => r.ativo);
  if (ativas.length === 0) {
    return "Mantenha pelo menos uma regra de etiqueta ativa.";
  }
  for (const r of norm.regras) {
    if (!Number.isInteger(r.quantidadeCaracteres) || r.quantidadeCaracteres < 1 || r.quantidadeCaracteres > 64) {
      return `A regra "${r.nome}" deve ter entre 1 e 64 caracteres.`;
    }
    for (const p of r.prefixosPermitidos) {
      if (p.length > r.quantidadeCaracteres) {
        return `O prefixo "${p}" da regra "${r.nome}" não pode ser maior que ${r.quantidadeCaracteres} caracteres.`;
      }
      if (r.apenasNumeros && !/^\d+$/.test(p)) {
        return `O prefixo "${p}" da regra "${r.nome}" deve conter apenas dígitos numéricos.`;
      }
    }
  }
  return null;
}

export function isCodigoEtiquetaValidoServer(
  codigoBarras: string,
  config: ConfiguracaoColetaParametros,
): boolean {
  const limpo = String(codigoBarras || "").trim();
  if (!limpo) return false;

  for (const regra of config.regras) {
    if (!regra.ativo) continue;
    if (limpo.length !== regra.quantidadeCaracteres) continue;
    if (regra.apenasNumeros && !/^\d+$/.test(limpo)) continue;
    if (regra.prefixosPermitidos.length === 0) return true;

    const batePrefixo = regra.prefixosPermitidos.some((prefixo) =>
      regra.apenasNumeros
        ? limpo.startsWith(prefixo)
        : limpo.toUpperCase().startsWith(prefixo.toUpperCase())
    );
    if (batePrefixo) return true;
  }

  return false;
}

export function formatarMensagemCodigoForaPadraoServer(
  codigosInvalidos: string[],
  config: ConfiguracaoColetaParametros,
): string {
  const ativas = config.regras.filter((r) => r.ativo);
  const padraoSemPrefixos =
    ativas.length === 2 &&
    ativas.some((r) => r.tipoOrigem === "local" && r.quantidadeCaracteres === 8 && r.apenasNumeros && r.prefixosPermitidos.length === 0) &&
    ativas.some((r) => r.tipoOrigem === "terceirizado" && r.quantidadeCaracteres === 12 && r.apenasNumeros && r.prefixosPermitidos.length === 0);

  const desc = padraoSemPrefixos
    ? "local: 8 dígitos | terceirizado: 12 dígitos"
    : ativas
        .map((r) => {
          const unit = r.apenasNumeros ? "dígitos" : "caracteres";
          const pref = r.prefixosPermitidos.length > 0 ? ` [início: ${r.prefixosPermitidos.join(", ")}]` : "";
          return `${r.nome}: ${r.quantidadeCaracteres} ${unit}${pref}`;
        })
        .join(" | ");

  return `Código fora do padrão (${desc}). Bipe novamente: ${codigosInvalidos.join(", ")}`;
}
