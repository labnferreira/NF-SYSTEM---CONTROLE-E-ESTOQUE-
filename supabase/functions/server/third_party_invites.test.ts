import { describe, expect, it } from 'vitest';
import {
  buildGestorPasswordResetEmail,
  buildThirdPartyInviteEmail,
  generateTemporaryPassword,
  isInviteExpired,
  validateAccessUsername,
} from './third_party_invites';

describe('third_party_invites', () => {
  it('normaliza e valida o usuário de acesso', () => {
    expect(validateAccessUsername(' João.Silva ').username).toBe('joao.silva');
    expect(validateAccessUsername('ab').ok).toBe(false);
    expect(validateAccessUsername('joao_silva-1').ok).toBe(true);
  });

  it('marca convites expirados corretamente', () => {
    expect(isInviteExpired('2026-01-01T00:00:00.000Z', new Date('2026-01-02T00:00:00.000Z').getTime())).toBe(true);
    expect(isInviteExpired('2026-01-03T00:00:00.000Z', new Date('2026-01-02T00:00:00.000Z').getTime())).toBe(false);
  });

  it('gera o conteúdo do e-mail com orientação e link seguro', () => {
    const inviteUrl = 'https://circlelabs.app/cadastro-senha?convite=abc123';
    const email = buildThirdPartyInviteEmail({
      inviteUrl,
      unidadeNome: 'Unidade Centro',
      expiresAt: '2026-06-27T10:00:00.000Z',
    });

    expect(email.subject).toContain('acesso');
    expect(email.text).toContain('nome de usuário');
    expect(email.text).toContain(inviteUrl);
    expect(email.html).toContain('Unidade Centro');
    expect(email.html).toContain('cadastrar sua senha');
  });

  it('gera senha temporária forte', () => {
    const password = generateTemporaryPassword();

    expect(password).toHaveLength(12);
    expect(/[A-Z]/.test(password)).toBe(true);
    expect(/[a-z]/.test(password)).toBe(true);
    expect(/\d/.test(password)).toBe(true);
    expect(/[^A-Za-z0-9]/.test(password)).toBe(true);
  });

  it('gera o conteúdo do e-mail de redefinição do gestor', () => {
    const inviteUrl = 'https://circlelabs.app/redefinir-senha-gestor?convite=abc123';
    const email = buildGestorPasswordResetEmail({
      inviteUrl,
      laboratorioNome: 'Matriz Central',
      expiresAt: '2026-06-27T11:00:00.000Z',
    });

    expect(email.subject).toContain('Redefinicao');
    expect(email.text).toContain(inviteUrl);
    expect(email.html).toContain('Matriz Central');
    expect(email.html).toContain('nova senha');
  });
});
