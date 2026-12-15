export const CUSTOMER = 'cliente-demo'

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
}

export interface ChargeClient {
  create(input: NewCharge): Promise<Charge>
  get(id: string): Promise<Charge>
  restore?(): Charge | null
  reset?(): void
}

export function normalizeAmount(input: string): string | null {
  const match = /^(\d+)(?:[,.](\d{1,2}))?$/.exec(input.trim())
  if (!match) return null

  const integer = match[1].replace(/^0+(?=\d)/, '')
  const cents = (match[2] ?? '').padEnd(2, '0')
  if (integer.length > 17 || (integer === '0' && cents === '00')) return null

  return integer + '.' + cents
}

export function formatBRL(amount: string): string {
  const [integer, cents] = amount.split('.')
  return 'R$ ' + integer.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + cents
}

export function todayInSaoPaulo(instant = Date.now()): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(instant)
}

export function validateDueDate(value: unknown, minDate?: string): string | null {
  const invalid = 'Informe um vencimento válido no formato AAAA-MM-DD.'
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000-')) {
    return invalid
  }

  // A conversão para ISO revela datas que o JavaScript ajustaria para o mês seguinte.
  const date = new Date(value + 'T00:00:00Z')
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) return invalid
  if (minDate && value < minDate) return 'Escolha um vencimento para hoje ou uma data futura.'
  return null
}
