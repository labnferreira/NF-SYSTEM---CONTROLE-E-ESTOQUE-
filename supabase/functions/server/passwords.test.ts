import { describe, expect, it } from 'vitest';
import { createPasswordHash, hashOpaqueToken, isLegacyPasswordHash, verifyPasswordHash } from './passwords';

describe('passwords', () => {
  it('gera hash PBKDF2 e valida a senha correspondente', async () => {
    const passwordHash = await createPasswordHash('SenhaSegura123!');

    expect(passwordHash.startsWith('pbkdf2$')).toBe(true);
    await expect(verifyPasswordHash('SenhaSegura123!', passwordHash)).resolves.toBe(true);
    await expect(verifyPasswordHash('SenhaErrada123!', passwordHash)).resolves.toBe(false);
  });

  it('mantém compatibilidade com hashes legados', async () => {
    const legacyHash = await hashOpaqueToken('SenhaSegura123!');

    expect(isLegacyPasswordHash(legacyHash)).toBe(true);
    await expect(verifyPasswordHash('SenhaSegura123!', legacyHash)).resolves.toBe(true);
    await expect(verifyPasswordHash('OutraSenha123!', legacyHash)).resolves.toBe(false);
  });

  it('gera hash determinístico para tokens opacos', async () => {
    const first = await hashOpaqueToken('token-exclusivo');
    const second = await hashOpaqueToken('token-exclusivo');

    expect(first).toBe(second);
    expect(first).toHaveLength(64);
  });
});
