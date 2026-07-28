import { describe, expect, it } from 'vitest';
import {
  calcularForcaSenha,
  validarConfirmacaoSenha,
  validarEmail,
  validarFormularioCadastro,
  validarNome,
  validarSenha,
  validarTermos,
} from './usuarioCadastro';

describe('usuarioCadastro validations', () => {
  it('valida nome com limites min e max', () => {
    expect(validarNome('')).toContain('Informe');
    expect(validarNome('Al')).toContain('pelo menos 3');
    expect(validarNome('A'.repeat(101))).toContain('no máximo 100');
    expect(validarNome('Maria Ferreira')).toBe('');
  });

  it('valida formato de e-mail', () => {
    expect(validarEmail('')).toContain('Informe');
    expect(validarEmail('invalido')).toContain('válido');
    expect(validarEmail('user@lab.com')).toBe('');
  });

  it('valida força mínima da senha', () => {
    expect(validarSenha('abc')).toContain('mínimo 8 caracteres');
    expect(validarSenha('Senhaforte1!')).toBe('');
  });

  it('valida confirmação de senha e aceite dos termos', () => {
    expect(validarConfirmacaoSenha('Senhaforte1!', '')).toContain('Confirme');
    expect(validarConfirmacaoSenha('Senhaforte1!', 'Outra1!')).toContain('não coincidem');
    expect(validarConfirmacaoSenha('Senhaforte1!', 'Senhaforte1!')).toBe('');
    expect(validarTermos(false)).toContain('deve aceitar');
    expect(validarTermos(true)).toBe('');
  });

  it('retorna erros consolidados do formulário', () => {
    const result = validarFormularioCadastro({
      nome: 'Jo',
      email: 'email-invalido',
      senha: '123',
      confirmarSenha: '456',
      aceitouTermos: false,
    });

    expect(result.nome).toBeTruthy();
    expect(result.email).toBeTruthy();
    expect(result.senha).toBeTruthy();
    expect(result.confirmarSenha).toBeTruthy();
    expect(result.aceitouTermos).toBeTruthy();
  });
});

describe('calcularForcaSenha', () => {
  it('atualiza a força da senha em tempo real', () => {
    expect(calcularForcaSenha('abc').label).toBe('Fraca');
    expect(calcularForcaSenha('Senha123').label).toBe('Forte');
    expect(calcularForcaSenha('Senha123!').label).toBe('Forte');
  });
});
