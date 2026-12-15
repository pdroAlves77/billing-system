import {
  ChargeError, CUSTOMER, normalizeAmount, statusOf, todayInSaoPaulo, validateDueDate,
  type Charge, type ChargeClient,
} from './charges'

const STORAGE_KEY = 'payments.demo.charges.v2'
const LEGACY_KEY = 'payments.demo.charge.v1'
type Entry = { charge: Charge; key?: string }

function examples(now: number): Entry[] {
  const day = (offset: number) => now + offset * 86_400_000
  function sample(reference: string, amount: string, created: number, due: number, paid?: number): Entry {
    return { charge: {
      id: reference, reference, customerId: CUSTOMER, amount, currency: 'BRL',
      dueDate: todayInSaoPaulo(day(due)), createdAt: new Date(day(created)).toISOString(),
      status: paid == null ? 'PENDENTE' : 'RECEBIDA',
      receivedAt: paid == null ? null : new Date(day(paid)).toISOString(),
    } }
  }
  return [
    sample('DEMO-1005', '245.00', -1, 3),
    sample('DEMO-1004', '89.90', -2, 2, -1),
    sample('DEMO-1003', '1240.50', -5, -1),
    sample('DEMO-1002', '375.00', -6, 0),
    sample('DEMO-1001', '560.00', -8, -3, -4),
  ]
}

function validEntry(entry: Entry): boolean {
  const c = entry?.charge
  return !!c && typeof c.id === 'string' && typeof c.reference === 'string'
    && typeof c.amount === 'string' && normalizeAmount(c.amount) === c.amount
    && validateDueDate(c.dueDate) === null && Number.isFinite(Date.parse(c.createdAt ?? ''))
    && (c.status === 'PENDENTE' || c.status === 'RECEBIDA')
    && (c.receivedAt === null || Number.isFinite(Date.parse(c.receivedAt)))
}

function save(entries: Entry[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entries))
  } catch {
    throw new ChargeError('save')
  }
}

function read(now: number): Entry[] {
  let raw: string | null
  try {
    raw = localStorage.getItem(STORAGE_KEY)
  } catch {
    throw new ChargeError('list')
  }
  if (raw !== null) {
    try {
      const entries = JSON.parse(raw)
      if (Array.isArray(entries) && entries.every(validEntry)) return entries
    } catch { /* Não substitua dados corrompidos por exemplos. */ }
    throw new ChargeError('list')
  }

  const entries = examples(now)
  try {
    const legacy = JSON.parse(localStorage.getItem(LEGACY_KEY) ?? 'null')
    if (legacy?.charge && Number.isSafeInteger(legacy.createdAt)) {
      // A versão anterior não guardava a data de confirmação.
      const entry = { charge: { ...legacy.charge, createdAt: new Date(legacy.createdAt).toISOString(), receivedAt: null } }
      if (validEntry(entry)) entries.unshift(entry)
    }
  } catch { /* Ignore conteúdo inválido da versão anterior. */ }
  save(entries)
  return entries
}

function find(entries: Entry[], id: string) {
  const entry = entries.find(item => item.charge.id === id)
  if (!entry) throw new ChargeError('notFound')
  return entry.charge
}

export function createDemoClient(now = Date.now): ChargeClient {
  return {
    async list(filter, page, size) {
      const instant = now()
      const today = todayInSaoPaulo(instant)
      const rows = read(instant).map(entry => entry.charge)
        .filter(charge => filter === 'ALL' || statusOf(charge, today) === filter)
      return { items: rows.slice(page * size, (page + 1) * size), total: rows.length, today, simulationEnabled: true }
    },

    async create(input, key) {
      const instant = now()
      const entries = read(instant)
      const existing = entries.find(entry => entry.key === key)?.charge
      if (existing) {
        if (existing.customerId !== input.customerId || existing.amount !== input.amount || existing.dueDate !== input.dueDate) {
          throw new ChargeError('conflict')
        }
        return existing
      }
      const dateError = validateDueDate(input.dueDate, todayInSaoPaulo(instant))
      if (dateError) throw new ChargeError(dateError)
      const charge: Charge = {
        ...input, id: crypto.randomUUID(), reference: crypto.randomUUID(), currency: 'BRL',
        status: 'PENDENTE', createdAt: new Date(instant).toISOString(), receivedAt: null,
      }
      save([{ charge, key }, ...entries])
      return charge
    },

    async get(id) {
      return find(read(now()), id)
    },

    async simulateReceipt(id) {
      const instant = now()
      const entries = read(instant)
      const charge = find(entries, id)
      if (charge.status === 'PENDENTE') {
        charge.status = 'RECEBIDA'
        charge.receivedAt = new Date(instant).toISOString()
        save(entries)
      }
      return charge
    },
  }
}
