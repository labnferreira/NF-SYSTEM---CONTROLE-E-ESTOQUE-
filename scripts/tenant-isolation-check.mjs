import process from 'node:process'

const API_BASE =
  process.env.API_BASE ||
  `https://${process.env.SUPABASE_HUB_PROJECT_REF || 'vkcwymnhndhtkdbjztwu'}.supabase.co/functions/v1/make-server-6f68749b`

const HUB_ANON_KEY =
  process.env.SUPABASE_ANON_KEY ||
  process.env.PUBLIC_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZrY3d5bW5obmRodGtkYmp6dHd1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzg1NjQwMDIsImV4cCI6MjA5NDE0MDAwMn0.nBCK54QW-IkGSFYFRYIbIr7lDC02XOWkJsoN5TPLPxA'

const MGMT_TOKEN =
  process.env.CIRCLELABS_MGMT_TOKEN ||
  process.env.MGMT_TOKEN ||
  process.env.SUPABASE_MGMT_TOKEN ||
  process.env.SUPABASE_MANAGEMENT_API_TOKEN

const baseHeaders = (extra = {}) => ({
  Authorization: `Bearer ${HUB_ANON_KEY}`,
  apikey: HUB_ANON_KEY,
  ...extra,
})

const jsonFetch = async (url, init) => {
  const res = await fetch(url, init)
  const text = await res.text().catch(() => '')
  const data = text ? JSON.parse(text) : null
  if (!res.ok) {
    throw new Error(`${res.status} ${res.statusText} - ${JSON.stringify(data)}`)
  }
  return data
}

const normalizeDigits = (v) => String(v || '').replace(/\D/g, '')

const calcCnpjDv = (base, weights) => {
  let sum = 0
  for (let i = 0; i < weights.length; i++) sum += Number(base[i] || 0) * weights[i]
  const mod = sum % 11
  return mod < 2 ? 0 : 11 - mod
}

const generateValidCnpj = () => {
  const seed = Array.from({ length: 12 }, () => Math.floor(Math.random() * 10)).join('')
  const d1 = calcCnpjDv(seed, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2])
  const d2 = calcCnpjDv(seed + String(d1), [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2])
  return seed + String(d1) + String(d2)
}

const createLab = async (nome) => {
  const body = {
    nomeLaboratorio: nome,
    cidade: 'São Paulo',
    cnpj: generateValidCnpj(),
    gestorNome: `Gestor ${nome}`,
    senha: 'Aa!12345aa',
  }
  return await jsonFetch(`${API_BASE}/admin/matrizes`, {
    method: 'POST',
    headers: baseHeaders({
      'Content-Type': 'application/json',
      'x-user-role': 'admin',
      'x-user-email': 'admin@lab.com',
    }),
    body: JSON.stringify(body),
  })
}

const loginGestor = async (codigo, nome, senha) => {
  return await jsonFetch(`${API_BASE}/usuarios/login`, {
    method: 'POST',
    headers: baseHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ login: String(codigo), nome: String(nome), senha }),
  })
}

const listProdutos = async (principal) => {
  const data = await jsonFetch(`${API_BASE}/produtos`, {
    method: 'GET',
    headers: baseHeaders({
      'x-user-role': principal.role,
      'x-user-email': principal.email,
    }),
  })
  return Array.isArray(data?.produtos) ? data.produtos : []
}

const saveProduto = async (principal, produto) => {
  return await jsonFetch(`${API_BASE}/produtos`, {
    method: 'POST',
    headers: baseHeaders({
      'Content-Type': 'application/json',
      'x-user-role': principal.role,
      'x-user-email': principal.email,
    }),
    body: JSON.stringify(produto),
  })
}

const deleteProject = async (projectRef) => {
  if (!MGMT_TOKEN) return
  await jsonFetch(`https://api.supabase.com/v1/projects/${projectRef}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${MGMT_TOKEN}` },
  })
}

const main = async () => {
  const cleanup = String(process.env.CLEANUP || '').trim() === 'true'
  const createdRefs = []

  try {
    const a = await createLab('Lab A')
    const b = await createLab('Lab B')

    const refA = String(a?.matriz?.tenant?.projectRef || '').trim()
    const refB = String(b?.matriz?.tenant?.projectRef || '').trim()
    if (refA) createdRefs.push(refA)
    if (refB) createdRefs.push(refB)

    const codigoA = normalizeDigits(a?.matriz?.codigo)
    const codigoB = normalizeDigits(b?.matriz?.codigo)

    const gestorA = await loginGestor(codigoA, String(a?.usuario?.nome || ''), 'Aa!12345aa')
    const gestorB = await loginGestor(codigoB, String(b?.usuario?.nome || ''), 'Aa!12345aa')

    const principalA = { role: 'gestor', email: gestorA?.user?.email }
    const principalB = { role: 'gestor', email: gestorB?.user?.email }

    const produto = { id: `P-${Date.now()}`, nome: 'Produto A', codigo: 'PA', unidade: 'UN', qtdDisponivel: 1 }
    await saveProduto(principalA, produto)

    const produtosA = await listProdutos(principalA)
    const produtosB = await listProdutos(principalB)

    const hasA = produtosA.some((p) => String(p?.id) === String(produto.id))
    const hasB = produtosB.some((p) => String(p?.id) === String(produto.id))

    if (!hasA) throw new Error('Falha: produto não apareceu no laboratório A.')
    if (hasB) throw new Error('Falha: produto do laboratório A apareceu no laboratório B (isolamento quebrado).')

    process.stdout.write('OK: isolamento entre laboratórios validado.\n')
  } finally {
    if (cleanup) {
      for (const ref of createdRefs) await deleteProject(ref)
      process.stdout.write('Cleanup: projetos removidos.\n')
    }
  }
}

await main()
