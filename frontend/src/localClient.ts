import type { Charge, ChargeClient } from './charges'

async function readCharge(response: Response): Promise<Charge> {
  if (!response.ok) {
    const problem = response.status === 400 ? await response.json().catch(() => null) : null
    throw new Error(problem?.detail || 'Não foi possível completar a solicitação.')
  }
  return response.json()
}

export const localClient: ChargeClient = {
  async create(input) {
    return readCharge(await fetch('/charges', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    }))
  },

  async get(id) {
    return readCharge(await fetch('/charges/' + encodeURIComponent(id), {
      method: 'GET', cache: 'no-store',
    }))
  },
}
