import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { concluirCadastroLaboratorio, validarConviteLaboratorio } from '../utils/adminMatrizesApi';
import { formatarErro } from '../utils/formatarErro';

const normalizeCnpj = (value: string) => String(value || '').replace(/\D/g, '');
const formatCnpj = (value: string) => {
  const d = normalizeCnpj(value).slice(0, 14);
  const p1 = d.slice(0, 2);
  const p2 = d.slice(2, 5);
  const p3 = d.slice(5, 8);
  const p4 = d.slice(8, 12);
  const p5 = d.slice(12, 14);
  let out = p1;
  if (p2) out += `.${p2}`;
  if (p3) out += `.${p3}`;
  if (p4) out += `/${p4}`;
  if (p5) out += `-${p5}`;
  return out;
};

const isValidCnpj = (value: string) => {
  const cnpj = normalizeCnpj(value);
  if (cnpj.length !== 14) return false;
  if (/^(\d)\1+$/.test(cnpj)) return false;
  const calc = (base: string, weights: number[]) => {
    let sum = 0;
    for (let i = 0; i < weights.length; i++) sum += Number(base[i] || 0) * weights[i];
    const mod = sum % 11;
    return mod < 2 ? 0 : 11 - mod;
  };
  const d1 = calc(cnpj.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const d2 = calc(cnpj.slice(0, 12) + String(d1), [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return cnpj === cnpj.slice(0, 12) + String(d1) + String(d2);
};

export default function CadastroLaboratorio() {
  const [searchParams] = useSearchParams();
  const token = String(searchParams.get('convite') || '').trim();
  const [loading, setLoading] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [ultimoIdCriado, setUltimoIdCriado] = useState('');
  const [email, setEmail] = useState('');
  const [showSenha, setShowSenha] = useState(false);
  const [showConfirmarSenha, setShowConfirmarSenha] = useState(false);
  const [form, setForm] = useState({
    nomeLaboratorio: '',
    cidade: '',
    cnpj: '',
    gestorNome: '',
    senha: '',
    confirmarSenha: '',
  });

  const senha = String(form.senha || '');
  const confirmarSenha = String(form.confirmarSenha || '');
  const regrasSenha = useMemo(
    () => [
      { label: 'Pelo menos 8 caracteres', ok: senha.length >= 8 },
      { label: 'Pelo menos uma letra maiúscula', ok: /[A-Z]/.test(senha) },
      { label: 'Pelo menos uma letra minúscula', ok: /[a-z]/.test(senha) },
      { label: 'Pelo menos um número', ok: /\d/.test(senha) },
      { label: 'Pelo menos um caractere especial (!@#$%^&*)', ok: /[^A-Za-z0-9]/.test(senha) },
    ],
    [senha],
  );
  const senhaOk = regrasSenha.every((regra) => regra.ok);
  const confirmarOk = Boolean(confirmarSenha) && confirmarSenha === senha;

  useEffect(() => {
    const carregarConvite = async () => {
      if (!token) {
        setErro('Convite inválido.');
        setLoading(false);
        return;
      }
      try {
        setLoading(true);
        setErro(null);
        const convite = await validarConviteLaboratorio(token);
        setEmail(convite.email);
      } catch (e) {
        setErro(formatarErro(e));
      } finally {
        setLoading(false);
      }
    };

    carregarConvite();
  }, [token]);

  const IconEye = ({ open }: { open: boolean }) =>
    open ? (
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
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 3l18 18M10.477 10.477a3 3 0 104.243 4.243" />
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M7.362 7.561C5.68 8.739 4.357 10.26 3.458 12c1.274 4.057 5.065 7 9.542 7 1.497 0 2.92-.33 4.191-.919M9.88 5.082A9.77 9.77 0 0112 5c4.477 0 8.268 2.943 9.542 7a11.772 11.772 0 01-2.213 3.592"
        />
      </svg>
    );

  const RuleIcon = ({ ok }: { ok: boolean }) =>
    ok ? (
      <svg className="w-4 h-4 text-green-600 shrink-0 transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
      </svg>
    ) : (
      <svg className="w-4 h-4 text-red-600 shrink-0 transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
      </svg>
    );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (salvando || !token) return;

    if (!senhaOk) {
      setErro('A senha não atende aos requisitos mínimos.');
      return;
    }
    if (!confirmarOk) {
      setErro('As senhas não coincidem.');
      return;
    }
    if (!isValidCnpj(form.cnpj)) {
      setErro('CNPJ inválido.');
      return;
    }

    try {
      setSalvando(true);
      setErro(null);
      setFeedback(null);
      const res = await concluirCadastroLaboratorio(token, {
        nomeLaboratorio: form.nomeLaboratorio,
        cidade: form.cidade,
        cnpj: normalizeCnpj(form.cnpj),
        gestorNome: form.gestorNome,
        senha: form.senha,
      });
      const codigo = String((res as any)?.matriz?.codigo || '').trim();
      setUltimoIdCriado(codigo);
      setFeedback(codigo ? `Cadastro concluído. ID do laboratório: ${codigo}` : 'Cadastro concluído com sucesso.');
      setForm({
        nomeLaboratorio: '',
        cidade: '',
        cnpj: '',
        gestorNome: '',
        senha: '',
        confirmarSenha: '',
      });
    } catch (e) {
      setErro(formatarErro(e));
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F7FB] px-4 py-8">
      <div className="max-w-2xl mx-auto space-y-5">
        <div className="bg-white border border-[#E5E8F0] rounded-2xl p-6 shadow-sm">
          <div className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium bg-[#EEF2FF] text-[#4169E1] mb-4">
            Cadastro de laboratório
          </div>
          <h1 className="text-2xl font-semibold text-gray-900">Concluir cadastro</h1>
          <p className="text-sm text-gray-500 mt-2">
            Preencha os dados do laboratório e finalize a criação do seu acesso de gestor.
          </p>
        </div>

        {erro ? (
          <div className="px-5 py-3 rounded-xl text-sm font-medium bg-red-50 text-red-700 border border-red-200">
            {erro}
          </div>
        ) : null}

        {feedback ? (
          <div className="px-5 py-3 rounded-xl text-sm font-medium bg-green-50 text-green-700 border border-green-200">
            {feedback}
          </div>
        ) : null}

        <div className="bg-white border border-[#E5E8F0] rounded-2xl p-5 shadow-sm">
          {loading ? (
            <div className="py-10 text-center text-sm text-gray-400">Validando convite...</div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3">
              {ultimoIdCriado ? (
                <div className="rounded-xl border border-green-200 bg-green-50 px-4 py-3">
                  <div className="text-xs text-green-700 font-medium">ID do laboratório</div>
                  <div className="text-lg font-semibold text-green-900 tracking-widest">{ultimoIdCriado}</div>
                </div>
              ) : null}

              <div>
                <label className="block text-sm text-gray-600 mb-1.5">E-mail do gestor</label>
                <input
                  type="email"
                  value={email}
                  readOnly
                  className="w-full px-4 py-3 border border-[#E5E8F0] rounded-lg bg-[#F5F7FB] text-gray-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-sm text-gray-600 mb-1.5">Nome do laboratório</label>
                <input
                  type="text"
                  value={form.nomeLaboratorio}
                  onChange={(e) => setForm((prev) => ({ ...prev, nomeLaboratorio: e.target.value }))}
                  className="w-full px-4 py-3 border border-[#E5E8F0] rounded-lg bg-[#F5F7FB] focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none"
                  placeholder="Ex.: Laboratório Vida"
                  required
                />
              </div>

              <div>
                <label className="block text-sm text-gray-600 mb-1.5">Cidade da matriz</label>
                <input
                  type="text"
                  value={form.cidade}
                  onChange={(e) => setForm((prev) => ({ ...prev, cidade: e.target.value }))}
                  className="w-full px-4 py-3 border border-[#E5E8F0] rounded-lg bg-[#F5F7FB] focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none"
                  placeholder="Ex.: Recife - PE"
                  required
                />
              </div>

              <div>
                <label className="block text-sm text-gray-600 mb-1.5">CNPJ</label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={formatCnpj(form.cnpj)}
                  onChange={(e) => setForm((prev) => ({ ...prev, cnpj: normalizeCnpj(e.target.value) }))}
                  className="w-full px-4 py-3 border border-[#E5E8F0] rounded-lg bg-[#F5F7FB] focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none"
                  placeholder="00.000.000/0000-00"
                  required
                />
              </div>

              <div>
                <label className="block text-sm text-gray-600 mb-1.5">Nome do gestor master</label>
                <input
                  type="text"
                  value={form.gestorNome}
                  onChange={(e) => setForm((prev) => ({ ...prev, gestorNome: e.target.value }))}
                  className="w-full px-4 py-3 border border-[#E5E8F0] rounded-lg bg-[#F5F7FB] focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none"
                  placeholder="Ex.: João da Silva"
                  required
                />
              </div>

              <div>
                <label className="block text-sm text-gray-600 mb-1.5">Senha inicial</label>
                <div className="relative">
                  <input
                    type={showSenha ? 'text' : 'password'}
                    value={form.senha}
                    onChange={(e) => setForm((prev) => ({ ...prev, senha: e.target.value }))}
                    className="w-full px-4 py-3 pr-12 border border-[#E5E8F0] rounded-lg bg-[#F5F7FB] focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none"
                    placeholder="Digite a senha inicial"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowSenha((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700 transition"
                    aria-label={showSenha ? 'Ocultar senha' : 'Mostrar senha'}
                  >
                    <IconEye open={showSenha} />
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-sm text-gray-600 mb-1.5">Confirmar senha</label>
                <div className="relative">
                  <input
                    type={showConfirmarSenha ? 'text' : 'password'}
                    value={form.confirmarSenha}
                    onChange={(e) => setForm((prev) => ({ ...prev, confirmarSenha: e.target.value }))}
                    className="w-full px-4 py-3 pr-12 border border-[#E5E8F0] rounded-lg bg-[#F5F7FB] focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none"
                    placeholder="Repita a senha"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmarSenha((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700 transition"
                    aria-label={showConfirmarSenha ? 'Ocultar confirmação de senha' : 'Mostrar confirmação de senha'}
                  >
                    <IconEye open={showConfirmarSenha} />
                  </button>
                </div>
              </div>

              <div className="rounded-lg border border-[#E5E8F0] bg-[#F8FAFC] p-4 space-y-2">
                {regrasSenha.map((regra) => (
                  <div key={regra.label} className="flex items-center gap-2 text-sm">
                    <RuleIcon ok={regra.ok} />
                    <span className={`transition-colors ${regra.ok ? 'text-green-700' : 'text-red-700'}`}>{regra.label}</span>
                  </div>
                ))}
                <div className="flex items-center gap-2 text-sm pt-1">
                  <RuleIcon ok={confirmarOk} />
                  <span className={`transition-colors ${confirmarOk ? 'text-green-700' : 'text-red-700'}`}>As senhas coincidem</span>
                </div>
              </div>

              <button
                type="submit"
                disabled={salvando || loading || !email}
                className="w-full px-4 py-3 bg-[#4169E1] hover:bg-[#3558C8] disabled:opacity-70 text-white rounded-lg text-sm font-medium transition"
              >
                {salvando ? 'Concluindo cadastro...' : 'Concluir cadastro do laboratório'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
