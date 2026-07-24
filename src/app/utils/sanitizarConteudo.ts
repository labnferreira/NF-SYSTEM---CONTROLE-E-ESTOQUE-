export const sanitizarCamposConteudo = <T extends Record<string, any>>(obj: T): T => {
  return { ...obj };
};
