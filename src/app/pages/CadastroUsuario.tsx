import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  CadastroForm,
  calcularForcaSenha,
  isReservedEmail,
  normalizarEmail,
  registrarUsuario,
  validarConfirmacaoSenha,
  validarEmail,
  validarFormularioCadastro,
  validarNome,
  validarSenha,
  validarTermos,
  verificarEmailDuplicado,
} from '../utils/usuarioCadastro';

type FieldKey = keyof CadastroForm;

const initialForm: CadastroForm = {
  nome: '',
  email: '',
  senha: '',
  confirmarSenha: '',
  aceitouTermos: false,
};

export default function CadastroUsuario() {
  const navigate = useNavigate();
  const [form, setForm] = useState<CadastroForm>(initialForm);
  const [errors, setErrors] = useState<Partial<Record<FieldKey, string>>>({});
  const [touched, setTouched] = useState<Partial<Record<FieldKey, boolean>>>({});
  const [showSenha, setShowSenha] = useState(false);
  const [showConfirmarSenha, setShowConfirmarSenha] = useState(false);
  const [emailStatus, setEmailStatus] = useState<'idle' | 'checking' | 'available' | 'duplicate'>('idle');
  const [emailStatusMessage, setEmailStatusMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [countdown, setCountdown] = useState(5);

  const passwordStrength = useMemo(() => calcularForcaSenha(form.senha), [form.senha]);
  const senhaRules = useMemo(() => {
    const senha = String(form.senha || '');
    const confirmarSenha = String(form.confirmarSenha || '');
    const rules = [
      { label: 'Pelo menos 8 caracteres', ok: senha.length >= 8 },
      { label: 'Pelo menos uma letra maiúscula', ok: /[A-Z]/.test(senha) },
      { label: 'Pelo menos uma letra minúscula', ok: /[a-z]/.test(senha) },
      { label: 'Pelo menos um número', ok: /\d/.test(senha) },
      { label: 'Pelo menos um caractere especial (!@#$%^&*)', ok: /[^A-Za-z0-9]/.test(senha) },
    ];
    const confirmarOk = Boolean(confirmarSenha) && confirmarSenha === senha;
    return { rules, confirmarOk };
  }, [form.senha, form.confirmarSenha]);

  const IconEye = ({ open }: { open: boolean }) => {
    return open ? (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M2.458 12C3.732 7.943 7.523 5 12 5c4.477 0 8.268 2.943 9.542 7-1.274 4.057-5.065 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
        />
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
      </svg>
    ) : (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M3 3l18 18M10.477 10.477a3 3 0 104.243 4.243"
        />
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M7.362 7.561C5.68 8.739 4.357 10.26 3.458 12c1.274 4.057 5.065 7 9.542 7 1.497 0 2.92-.33 4.191-.919M9.88 5.082A9.77 9.77 0 0112 5c4.477 0 8.268 2.943 9.542 7a11.772 11.772 0 01-2.213 3.592"
        />
      </svg>
    );
  };

  const RuleIcon = ({ ok }: { ok: boolean }) => {
    return ok ? (
      <svg className="w-4 h-4 text-green-600 shrink-0 transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
      </svg>
    ) : (
      <svg className="w-4 h-4 text-red-600 shrink-0 transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
      </svg>
    );
  };

  const setFieldValue = <K extends FieldKey>(field: K, value: CadastroForm[K]) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const validateField = (field: FieldKey, currentForm = form) => {
    switch (field) {
      case 'nome':
        return validarNome(currentForm.nome);
      case 'email':
        return validarEmail(currentForm.email);
      case 'senha':
        return validarSenha(currentForm.senha);
      case 'confirmarSenha':
        return validarConfirmacaoSenha(currentForm.senha, currentForm.confirmarSenha);
      case 'aceitouTermos':
        return validarTermos(currentForm.aceitouTermos);
      default:
        return '';
    }
  };

  const handleBlur = (field: FieldKey) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
    setErrors((prev) => ({ ...prev, [field]: validateField(field) }));
  };

  useEffect(() => {
    if (!touched.email) return;
    setErrors((prev) => ({ ...prev, email: validateField('email') }));
  }, [form.email, touched.email]);

  useEffect(() => {
    if (!touched.senha) return;
    setErrors((prev) => ({
      ...prev,
      senha: validateField('senha'),
      confirmarSenha: touched.confirmarSenha ? validateField('confirmarSenha') : prev.confirmarSenha,
    }));
  }, [form.senha, touched.senha, touched.confirmarSenha]);

  useEffect(() => {
    if (!touched.confirmarSenha) return;
    setErrors((prev) => ({ ...prev, confirmarSenha: validateField('confirmarSenha') }));
  }, [form.confirmarSenha, form.senha, touched.confirmarSenha]);

  useEffect(() => {
    if (!touched.nome) return;
    setErrors((prev) => ({ ...prev, nome: validateField('nome') }));
  }, [form.nome, touched.nome]);

  useEffect(() => {
    if (!touched.aceitouTermos) return;
    setErrors((prev) => ({ ...prev, aceitouTermos: validateField('aceitouTermos') }));
  }, [form.aceitouTermos, touched.aceitouTermos]);

  useEffect(() => {
    const email = normalizarEmail(form.email);
    const emailError = validarEmail(email);

    if (!email || emailError) {
      setEmailStatus('idle');
      setEmailStatusMessage('');
      return;
    }

    if (isReservedEmail(email)) {
      setEmailStatus('duplicate');
      setEmailStatusMessage('Este e-mail já está em uso no sistema.');
      setErrors((prev) => ({ ...prev, email: 'Este e-mail já está em uso no sistema.' }));
      return;
    }

    setEmailStatus('checking');
    setEmailStatusMessage('Verificando disponibilidade...');

    const timeout = window.setTimeout(async () => {
      try {
        const result = await verificarEmailDuplicado(email);
        if (result.exists) {
          setEmailStatus('duplicate');
          setEmailStatusMessage(result.message || 'Este e-mail já está cadastrado.');
          setErrors((prev) => ({ ...prev, email: result.message || 'Este e-mail já está cadastrado.' }));
          return;
        }
        setEmailStatus('available');
        setEmailStatusMessage('E-mail disponível.');
        setErrors((prev) => ({ ...prev, email: touched.email ? validateField('email') : prev.email }));
      } catch {
        setEmailStatus('idle');
        setEmailStatusMessage('');
      }
    }, 450);

    return () => window.clearTimeout(timeout);
  }, [form.email, touched.email]);

  useEffect(() => {
    if (!successMessage) return;
    if (countdown <= 0) {
      navigate('/');
      return;
    }
    const timeout = window.setTimeout(() => setCountdown((prev) => prev - 1), 1000);
    return () => window.clearTimeout(timeout);
  }, [successMessage, countdown, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || successMessage) return;

    const nextTouched: Partial<Record<FieldKey, boolean>> = {
      nome: true,
      email: true,
      senha: true,
      confirmarSenha: true,
      aceitouTermos: true,
    };
    setTouched(nextTouched);

    const validationErrors = validarFormularioCadastro(form);
    if (emailStatus === 'duplicate') {
      validationErrors.email = emailStatusMessage || 'Este e-mail já está cadastrado.';
    }
    setErrors(validationErrors);
    setApiError('');

    if (Object.keys(validationErrors).length > 0) return;

    setSubmitting(true);
    try {
      const emailCheck = await verificarEmailDuplicado(form.email);
      if (emailCheck.exists) {
        setEmailStatus('duplicate');
        setEmailStatusMessage(emailCheck.message || 'Este e-mail já está cadastrado.');
        setErrors((prev) => ({ ...prev, email: emailCheck.message || 'Este e-mail já está cadastrado.' }));
        return;
      }

      await registrarUsuario({
        nome: form.nome,
        email: form.email,
        senha: form.senha,
      });

      setSuccessMessage('Cadastro realizado com sucesso. Você será redirecionado para o login.');
      setCountdown(5);
      setForm(initialForm);
      setErrors({});
      setTouched({});
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Não foi possível concluir o cadastro.';
      if (/e-mail/i.test(message)) {
        setErrors((prev) => ({ ...prev, email: message }));
      } else {
        setApiError(message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F7FB] flex items-center justify-center p-4">
      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        <section className="bg-[#4169E1] rounded-2xl p-8 text-white shadow-lg flex flex-col justify-between">
          <div className="space-y-5">
            <div className="w-14 h-14 rounded-2xl bg-white/15 flex items-center justify-center">
              <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 12h14M12 5l7 7-7 7" />
              </svg>
            </div>
            <div>
              <h1 className="text-3xl font-semibold leading-tight">Criar conta</h1>
              <p className="mt-3 text-sm text-white/85 max-w-md">
                Cadastre um novo acesso ao sistema com validações em tempo real, senha forte e confirmação segura dos dados.
              </p>
            </div>
            <ul className="space-y-3 text-sm text-white/90">
              <li className="flex gap-3">
                <span className="mt-0.5">•</span>
                <span>Validação instantânea de nome, e-mail, senha e confirmação.</span>
              </li>
              <li className="flex gap-3">
                <span className="mt-0.5">•</span>
                <span>Checagem de duplicidade de e-mail antes do envio do cadastro.</span>
              </li>
              <li className="flex gap-3">
                <span className="mt-0.5">•</span>
                <span>Feedback visual claro para sucesso, erro e processamento.</span>
              </li>
            </ul>
          </div>
          <p className="text-xs text-white/75 mt-8">Layout responsivo, contraste acessível e foco em hierarquia visual.</p>
        </section>

        <section className="bg-white rounded-2xl border border-[#E5E8F0] shadow-sm p-6 md:p-8">
          <div className="flex items-start justify-between gap-4 mb-6">
            <div>
              <h2 className="text-xl font-semibold text-gray-900">Cadastro de usuário</h2>
              <p className="text-sm text-gray-500 mt-1">Preencha os dados abaixo para criar seu acesso.</p>
            </div>
            <Link to="/" className="text-sm text-[#4169E1] hover:text-[#3558C8] font-medium">
              Ir para login
            </Link>
          </div>

          {successMessage ? (
            <div className="space-y-4" role="status" aria-live="polite">
              <div className="rounded-xl border border-green-200 bg-green-50 px-4 py-4">
                <p className="text-green-700 font-medium">{successMessage}</p>
                <p className="text-sm text-green-700/80 mt-1">Redirecionando para o login em {countdown}s...</p>
              </div>
              <Link
                to="/"
                className="inline-flex items-center justify-center w-full bg-[#4169E1] hover:bg-[#3558C8] text-white font-medium py-3 px-4 rounded-lg transition"
              >
                Ir agora para o login
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5" noValidate>
              <div>
                <label htmlFor="cadastro-nome" className="block text-sm text-gray-600 mb-1.5">
                  Nome completo
                </label>
                <input
                  id="cadastro-nome"
                  type="text"
                  value={form.nome}
                  onChange={(e) => setFieldValue('nome', e.target.value)}
                  onBlur={() => handleBlur('nome')}
                  className="w-full px-4 py-3 border border-[#E5E8F0] rounded-lg focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none transition bg-[#F5F7FB]"
                  placeholder="Digite seu nome completo"
                  aria-invalid={Boolean(errors.nome)}
                  aria-describedby={errors.nome ? 'cadastro-nome-erro' : undefined}
                />
                {errors.nome && <p id="cadastro-nome-erro" className="text-sm text-red-600 mt-1.5">{errors.nome}</p>}
              </div>

              <div>
                <label htmlFor="cadastro-email" className="block text-sm text-gray-600 mb-1.5">
                  E-mail
                </label>
                <input
                  id="cadastro-email"
                  type="email"
                  value={form.email}
                  onChange={(e) => setFieldValue('email', e.target.value)}
                  onBlur={() => handleBlur('email')}
                  className="w-full px-4 py-3 border border-[#E5E8F0] rounded-lg focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none transition bg-[#F5F7FB]"
                  placeholder="seu@email.com"
                  aria-invalid={Boolean(errors.email)}
                  aria-describedby="cadastro-email-ajuda"
                />
                <div id="cadastro-email-ajuda" className="mt-1.5 min-h-5">
                  {errors.email ? (
                    <p className="text-sm text-red-600">{errors.email}</p>
                  ) : emailStatusMessage ? (
                    <p className={`text-sm ${emailStatus === 'duplicate' ? 'text-red-600' : emailStatus === 'available' ? 'text-green-600' : 'text-gray-500'}`}>
                      {emailStatusMessage}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="cadastro-senha" className="block text-sm text-gray-600 mb-1.5">
                    Senha
                  </label>
                  <div className="relative">
                    <input
                      id="cadastro-senha"
                      type={showSenha ? 'text' : 'password'}
                      value={form.senha}
                      onChange={(e) => setFieldValue('senha', e.target.value)}
                      onBlur={() => handleBlur('senha')}
                      className="w-full px-4 py-3 pr-12 border border-[#E5E8F0] rounded-lg focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none transition bg-[#F5F7FB]"
                      placeholder="Digite sua senha"
                      aria-invalid={Boolean(errors.senha)}
                      aria-describedby="cadastro-senha-ajuda"
                    />
                    <button
                      type="button"
                      onClick={() => setShowSenha((prev) => !prev)}
                      className="absolute inset-y-0 right-3 text-gray-500 hover:text-gray-700 transition"
                      aria-label={showSenha ? 'Ocultar senha' : 'Mostrar senha'}
                    >
                      <IconEye open={showSenha} />
                    </button>
                  </div>
                  <div id="cadastro-senha-ajuda" className="mt-2 space-y-2">
                    <div className="h-2 bg-gray-100 rounded-full overflow-hidden" aria-hidden="true">
                      <div className={`h-full ${passwordStrength.color} transition-all`} style={{ width: `${passwordStrength.score}%` }} />
                    </div>
                    <p className="text-xs text-gray-500">Força da senha: <span className="font-medium">{passwordStrength.label}</span></p>
                    {errors.senha && <p className="text-sm text-red-600">{errors.senha}</p>}
                  </div>
                </div>

                <div>
                  <label htmlFor="cadastro-confirmar-senha" className="block text-sm text-gray-600 mb-1.5">
                    Confirmar senha
                  </label>
                  <div className="relative">
                    <input
                      id="cadastro-confirmar-senha"
                      type={showConfirmarSenha ? 'text' : 'password'}
                      value={form.confirmarSenha}
                      onChange={(e) => setFieldValue('confirmarSenha', e.target.value)}
                      onBlur={() => handleBlur('confirmarSenha')}
                      className="w-full px-4 py-3 pr-12 border border-[#E5E8F0] rounded-lg focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none transition bg-[#F5F7FB]"
                      placeholder="Confirme sua senha"
                      aria-invalid={Boolean(errors.confirmarSenha)}
                      aria-describedby={errors.confirmarSenha ? 'cadastro-confirmar-senha-erro' : undefined}
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmarSenha((prev) => !prev)}
                      className="absolute inset-y-0 right-3 text-gray-500 hover:text-gray-700 transition"
                      aria-label={showConfirmarSenha ? 'Ocultar confirmação de senha' : 'Mostrar confirmação de senha'}
                    >
                      <IconEye open={showConfirmarSenha} />
                    </button>
                  </div>
                  {errors.confirmarSenha && (
                    <p id="cadastro-confirmar-senha-erro" className="text-sm text-red-600 mt-1.5">
                      {errors.confirmarSenha}
                    </p>
                  )}
                </div>
              </div>

              <div className="rounded-lg border border-[#E5E8F0] bg-[#F8FAFC] p-4 space-y-2">
                {senhaRules.rules.map((r) => (
                  <div key={r.label} className="flex items-center gap-2 text-sm">
                    <RuleIcon ok={r.ok} />
                    <span className={`transition-colors ${r.ok ? 'text-green-700' : 'text-red-700'}`}>{r.label}</span>
                  </div>
                ))}
                <div className="flex items-center gap-2 text-sm pt-1">
                  <RuleIcon ok={senhaRules.confirmarOk} />
                  <span className={`transition-colors ${senhaRules.confirmarOk ? 'text-green-700' : 'text-red-700'}`}>As senhas coincidem</span>
                </div>
              </div>

              <div>
                <label className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    checked={form.aceitouTermos}
                    onChange={(e) => setFieldValue('aceitouTermos', e.target.checked)}
                    onBlur={() => handleBlur('aceitouTermos')}
                    className="mt-1 h-4 w-4 rounded border-[#CBD5E1] text-[#4169E1] focus:ring-[#4169E1]"
                    aria-invalid={Boolean(errors.aceitouTermos)}
                  />
                  <span className="text-sm text-gray-600">
                    Li e aceito os <a href="#" className="text-[#4169E1] font-medium">Termos de Uso</a> e a{' '}
                    <a href="#" className="text-[#4169E1] font-medium">Política de Privacidade</a>.
                  </span>
                </label>
                {errors.aceitouTermos && <p className="text-sm text-red-600 mt-1.5">{errors.aceitouTermos}</p>}
              </div>

              {apiError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3" role="alert">
                  <p className="text-sm text-red-700">{apiError}</p>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 bg-[#4169E1] hover:bg-[#3558C8] disabled:opacity-70 text-white font-medium py-3 px-4 rounded-lg transition"
              >
                {submitting && (
                  <span className="inline-block w-4 h-4 rounded-full border-2 border-white/40 border-t-white animate-spin" aria-hidden="true" />
                )}
                {submitting ? 'Processando cadastro...' : 'Cadastrar usuário'}
              </button>

              <p className="text-sm text-center text-gray-500">
                Já possui cadastro?{' '}
                <Link to="/" className="text-[#4169E1] hover:text-[#3558C8] font-medium">
                  Acessar login
                </Link>
              </p>
            </form>
          )}
        </section>
      </div>
    </div>
  );
}
