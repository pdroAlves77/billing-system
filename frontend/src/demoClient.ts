import { CUSTOMER, normalizeAmount, todayInSaoPaulo, validateDueDate, type Charge, type ChargeClient } from './charges'

const DELAY_MS = 10_000
const STORAGE_KEY = 'payments.demo.charge.v1'
type Entry = { charge: Charge; createdAt: number }

function readEntry(): Entry | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const { charge, createdAt } = JSON.parse(raw)
    const { id, reference, amount, dueDate, status } = charge
    if (!Number.isSafeInteger(createdAt) || typeof id !== 'string' || typeof reference !== 'string'
      || typeof amount !== 'string' || normalizeAmount(amount) !== amount
      || validateDueDate(dueDate) !== null
      || (status !== 'PENDENTE' && status !== 'RECEBIDA')) return null
    return {
      createdAt,
      charge: { id, reference, amount, dueDate, status, customerId: CUSTOMER, currency: 'BRL' },
    }
  } catch {
    return null
  }
}

function save(entry: Entry) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entry))
  } catch {
    throw new Error('Não foi possível salvar a demonstração. Permita o armazenamento neste navegador.')
  }
}

export function createDemoClient(now = Date.now): ChargeClient {
  return {
    restore: () => readEntry()?.charge ?? null,
    reset: () => localStorage.removeItem(STORAGE_KEY),

    async create(input) {
      const createdAt = now()
      const dateError = validateDueDate(input.dueDate, todayInSaoPaulo(createdAt))
      if (dateError) throw new Error(dateError)

      const charge: Charge = {
        ...input,
        id: crypto.randomUUID(),
        reference: crypto.randomUUID(),
        currency: 'BRL',
        status: 'PENDENTE',
      }
      save({ charge, createdAt })
      return charge
    },

    async get(id) {
      const entry = readEntry()
      if (!entry || entry.charge.id !== id) throw new Error('Cobrança não encontrada.')
      if (entry.charge.status === 'PENDENTE' && now() - entry.createdAt >= DELAY_MS) {
        entry.charge = { ...entry.charge, status: 'RECEBIDA' }
        save(entry)
      }
      return entry.charge
    },
  }
}
