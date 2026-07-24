const normalizeAccessUsername = (value: string) =>
  String(value || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9._-]+/g, "");

export const validateAccessUsername = (value: string) => {
  const username = normalizeAccessUsername(value);
  if (!username) return { ok: false, username, error: "Informe o nome de usuário." };
  if (username.length < 3 || username.length > 40) {
    return { ok: false, username, error: "O nome de usuário deve ter entre 3 e 40 caracteres." };
  }
  if (!/^[a-z0-9._-]+$/.test(username)) {
    return { ok: false, username, error: "Use apenas letras, números, ponto, hífen ou sublinhado." };
  }
  return { ok: true, username, error: "" };
};

export const isInviteExpired = (expiresAt: string, now = Date.now()) => {
  const expiresAtMs = new Date(String(expiresAt || "")).getTime();
  if (!Number.isFinite(expiresAtMs)) return true;
  return expiresAtMs < now;
};

export const buildThirdPartyInviteEmail = (input: {
  inviteUrl: string;
  unidadeNome: string;
  expiresAt: string;
}) => {
  const subject = "Convite para criar seu acesso na CircleLABs";
  const text =
    `Olá,\n\n` +
    `Seu acesso à unidade ${input.unidadeNome} foi liberado na CircleLABs.\n\n` +
    `Para concluir o primeiro acesso:\n` +
    `1. Abra o link exclusivo abaixo.\n` +
    `2. Cadastre seu nome de usuário.\n` +
    `3. Defina sua senha de acesso.\n\n` +
    `Depois disso, você entrará no sistema com o ID do laboratório, o nome de usuário cadastrado e a senha definida por você.\n\n` +
    `Link seguro para cadastro de senha:\n${input.inviteUrl}\n\n` +
    `Validade do link: até ${input.expiresAt}.\n`;

  const html =
    `<p>Olá,</p>` +
    `<p>Seu acesso à unidade <strong>${input.unidadeNome}</strong> foi liberado na <strong>CircleLABs</strong>.</p>` +
    `<p>Para concluir o primeiro acesso:</p>` +
    `<ol>` +
    `<li>Abra o link exclusivo abaixo.</li>` +
    `<li>Cadastre seu nome de usuário.</li>` +
    `<li>Defina sua senha de acesso.</li>` +
    `</ol>` +
    `<p>Depois disso, você entrará no sistema com o <strong>ID do laboratório</strong>, o <strong>nome de usuário</strong> cadastrado e a <strong>senha</strong> definida por você.</p>` +
    `<p><a href="${input.inviteUrl}">Clique aqui para cadastrar sua senha</a></p>` +
    `<p>Validade do link: <strong>${input.expiresAt}</strong>.</p>`;

  return { subject, text, html };
};

export const generateTemporaryPassword = () => {
  const uppercase = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lowercase = "abcdefghijkmnopqrstuvwxyz";
  const digits = "23456789";
  const special = "!@#$%&*?";
  const all = `${uppercase}${lowercase}${digits}${special}`;

  const pick = (source: string) => source[crypto.getRandomValues(new Uint32Array(1))[0] % source.length];
  const chars = [
    pick(uppercase),
    pick(lowercase),
    pick(digits),
    pick(special),
  ];

  while (chars.length < 12) chars.push(pick(all));

  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }

  return chars.join("");
};

export const buildGestorPasswordResetEmail = (input: {
  inviteUrl: string;
  laboratorioNome: string;
  expiresAt: string;
}) => {
  const subject = "Redefinicao de senha do gestor na CircleLABs";
  const text =
    `Ola,\n\n` +
    `Recebemos uma solicitacao de redefinicao de senha para o laboratorio ${input.laboratorioNome}.\n\n` +
    `Use o link seguro abaixo para cadastrar uma nova senha:\n${input.inviteUrl}\n\n` +
    `O link expira em ${input.expiresAt}.\n`;
  const html =
    `<p>Ola,</p>` +
    `<p>Recebemos uma solicitacao de redefinicao de senha para o laboratorio <strong>${input.laboratorioNome}</strong>.</p>` +
    `<p><a href="${input.inviteUrl}">Clique aqui para cadastrar uma nova senha</a></p>` +
    `<p>O link expira em <strong>${input.expiresAt}</strong>.</p>`;

  return { subject, text, html };
};
