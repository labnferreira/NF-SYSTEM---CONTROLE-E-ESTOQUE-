const textEncoder = new TextEncoder();

const toHex = (bytes: Uint8Array) =>
  Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");

const toBase64 = (bytes: Uint8Array) => {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
};

const fromBase64 = (value: string) => {
  const binary = atob(value);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
};

const timingSafeEqual = (left: string, right: string) => {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i++) {
    diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  }
  return diff === 0;
};

const sha256Hex = async (value: string) => {
  const digest = await crypto.subtle.digest("SHA-256", textEncoder.encode(String(value || "")));
  return toHex(new Uint8Array(digest));
};

const derivePbkdf2 = async (password: string, salt: Uint8Array, iterations: number) => {
  const key = await crypto.subtle.importKey("raw", textEncoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt,
      iterations,
    },
    key,
    256,
  );
  return new Uint8Array(bits);
};

const PASSWORD_HASH_PREFIX = "pbkdf2";
const PASSWORD_HASH_ITERATIONS = 120_000;

export const isLegacyPasswordHash = (passwordHash: string) =>
  !String(passwordHash || "").trim().startsWith(`${PASSWORD_HASH_PREFIX}$`);

export const createPasswordHash = async (password: string) => {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derivePbkdf2(String(password || ""), salt, PASSWORD_HASH_ITERATIONS);
  return `${PASSWORD_HASH_PREFIX}$${PASSWORD_HASH_ITERATIONS}$${toBase64(salt)}$${toBase64(hash)}`;
};

export const verifyPasswordHash = async (password: string, passwordHash: string) => {
  const stored = String(passwordHash || "").trim();
  if (!stored) return false;

  if (isLegacyPasswordHash(stored)) {
    const legacyHash = await sha256Hex(password);
    return timingSafeEqual(legacyHash, stored);
  }

  const [prefix, iterationsRaw, saltRaw, hashRaw] = stored.split("$");
  if (prefix !== PASSWORD_HASH_PREFIX || !iterationsRaw || !saltRaw || !hashRaw) return false;

  const iterations = Number(iterationsRaw);
  if (!Number.isFinite(iterations) || iterations < 1) return false;

  try {
    const salt = fromBase64(saltRaw);
    const expectedHash = fromBase64(hashRaw);
    const derivedHash = await derivePbkdf2(String(password || ""), salt, iterations);
    return timingSafeEqual(toHex(derivedHash), toHex(expectedHash));
  } catch {
    return false;
  }
};

export const hashOpaqueToken = async (token: string) => {
  return await sha256Hex(String(token || "").trim());
};
