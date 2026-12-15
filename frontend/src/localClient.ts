import { ChargeError, type Charge, type ChargeClient } from './charges'
import type { ErrorKey } from './i18n'

// O contrato atual identifica o campo em ProblemDetail.detail.
function validationError(detail: string): ErrorKey {
  if (detail.includes('amount')) return 'invalidAmount'
  if (detail.includes('dueDate')) return detail.includes('hoje') ? 'pastDate' : 'invalidDate'
  if (detail.includes('customerId')) return 'invalidCustomer'
  if (detail.includes('currency')) return 'invalidCurrency'
  return 'invalidRequest'
}

async function readCharge(response: Response): Promise<Charge> {
  if (response.status === 400) {
    const problem = await response.json().catch(() => null)
    throw new ChargeError(validationError(typeof problem?.detail === 'string' ? problem.detail : ''))
  }
  if (response.status === 404) throw new ChargeError('notFound')
  if (response.status === 409) throw new ChargeError('conflict')
  if (!response.ok) throw new Error()
  return response.json()
}

export const localClient: ChargeClient = {
  async list(filter, page, size) {
    const params = new URLSearchParams({ filter, page: String(page), size: String(size) })
    const response = await fetch('/charges?' + params, { cache: 'no-store' })
    if (!response.ok) throw new ChargeError('list')
    return response.json()
  },

  async create(input, key) {
    return readCharge(await fetch('/charges', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
      body: JSON.stringify(input),
    }))
  },

  async get(id) {
    return readCharge(await fetch('/charges/' + encodeURIComponent(id), {
      method: 'GET', cache: 'no-store',
    }))
  },

  async simulateReceipt(id) {
    return readCharge(await fetch('/charges/' + encodeURIComponent(id) + '/simulate-receipt', { method: 'POST' }))
  },
}
