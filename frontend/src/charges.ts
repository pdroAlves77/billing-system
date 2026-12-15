import { defaultLanguage, messages, type ErrorKey, type Language } from './i18n'

export const CUSTOMER = 'cliente-demo'

export class ChargeError extends Error {
  constructor(readonly code: ErrorKey) {
    super(messages[defaultLanguage].errors[code])
  }
}

export type NewCharge = {
  customerId: typeof CUSTOMER
  amount: string
  dueDate: string
}

export type Charge = NewCharge & {
  id: string
  reference: string
  currency: 'BRL'
  status: 'PENDENTE' | 'RECEBIDA'
  createdAt: string | null
  receivedAt: string | null
}

export const filters = ['ALL', 'PENDING', 'PAID', 'OVERDUE'] as const
export type Filter = typeof filters[number]
export type ChargePage = { items: Charge[]; total: number; today: string; simulationEnabled: boolean }

export function statusOf(charge: Charge, today: string) {
  if (charge.status === 'RECEBIDA') return 'PAID'
  return charge.dueDate < today ? 'OVERDUE' : 'PENDING'
}

export interface ChargeClient {
  list(filter: Filter, page: number, size: number): Promise<ChargePage>
  create(input: NewCharge, key: string): Promise<Charge>
  get(id: string): Promise<Charge>
  simulateReceipt(id: string): Promise<Charge>
}

export function normalizeAmount(input: string): string | null {
  const match = /^(\d+)(?:[,.](\d{1,2}))?$/.exec(input.trim())
  if (!match) return null

  const integer = match[1].replace(/^0+(?=\d)/, '')
  const cents = (match[2] ?? '').padEnd(2, '0')
  if (integer.length > 17 || (integer === '0' && cents === '00')) return null

  return integer + '.' + cents
}

export function formatBRL(amount: string, language: Language = defaultLanguage): string {
  const [integer, cents] = amount.split('.')
  const [group, decimal] = language === 'pt-BR' ? ['.', ','] : [',', '.']
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, group)
  return messages[language].currency + ' ' + grouped + decimal + cents
}

export function todayInSaoPaulo(instant = Date.now()): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(instant)
}

export function validateDueDate(value: unknown, minDate?: string): ErrorKey | null {
  const invalid = 'invalidDate'
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000-')) {
    return invalid
  }

  // A conversão para ISO revela datas que o JavaScript ajustaria para o mês seguinte.
  const date = new Date(value + 'T00:00:00Z')
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) return invalid
  if (minDate && value < minDate) return 'pastDate'
  return null
}
