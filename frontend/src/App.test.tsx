import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import { App } from './App'
import { CUSTOMER, type Charge } from './charges'
import { localClient } from './localClient'
import { createDemoClient } from './demoClient'

const created: Charge = {
  id: 'abc-123', reference: 'ref-123', status: 'PENDENTE', currency: 'BRL',
  customerId: CUSTOMER, amount: '25.90', dueDate: '2099-01-01',
}

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.unstubAllGlobals()
})

async function fillForm() {
  const user = userEvent.setup()
  await user.type(screen.getByLabelText('Valor da cobrança'), '25,90')
  fireEvent.change(screen.getByLabelText('Data de vencimento'), { target: { value: created.dueDate } })
  return user
}

it('bloqueia um ano de cinco dígitos no formulário antes de chamar o cliente', async () => {
  const create = vi.fn()
  render(<App client={{ ...localClient, create }} publicDemo={false} />)
  const user = await fillForm()
  const date = screen.getByLabelText('Data de vencimento')
  fireEvent.change(date, { target: { value: '30000-01-01' } })
  expect(date).toHaveValue('30000-01-01')
  await user.click(screen.getByText('Criar cobrança'))
  expect(create).not.toHaveBeenCalled()
  expect(screen.getByRole('alert')).toHaveTextContent(/vencimento/i)
})

it('envia o valor normalizado e bloqueia cliques e reenvio do formulário durante o POST', async () => {
  let finish!: (response: Response) => void
  const fetch = vi.fn(() => new Promise<Response>(resolve => { finish = resolve }))
  vi.stubGlobal('fetch', fetch)
  render(<App client={localClient} publicDemo={false} />)
  expect(screen.getByText('Modo demonstração · nenhum pagamento real')).toBeVisible()
  const user = await fillForm()
  const button = screen.getByRole('button', { name: 'Criar cobrança' })
  await user.dblClick(button)
  expect(button).toBeDisabled()
  fireEvent.submit(button.closest('form')!)
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(fetch).toHaveBeenCalledWith('/charges', expect.objectContaining({
    method: 'POST',
    body: JSON.stringify({ customerId: CUSTOMER, amount: '25.90', dueDate: '2099-01-01' }),
  }))
  finish(Response.json(created, { status: 201 }))
  expect(await screen.findByText('R$ 25,90')).toBeVisible()
  expect(screen.getByText('PENDENTE')).toBeVisible()
})

it('conserva os dados no erro e faz apenas GET no mesmo ID durante a nova tentativa', async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json(created, { status: 201 }))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ ...created, status: 'RECEBIDA' }))
  vi.stubGlobal('fetch', fetch)
  render(<App client={localClient} publicDemo={false} />)
  const user = await fillForm()
  await user.click(screen.getByText('Criar cobrança'))
  await user.click(await screen.findByText('Atualizar status'))
  expect(await screen.findByRole('alert')).toHaveTextContent('Tente novamente')
  for (const text of ['R$ 25,90', created.reference, 'PENDENTE']) {
    expect(screen.getByText(text)).toBeVisible()
  }
  await user.click(screen.getByText('Atualizar status'))
  expect(await screen.findByText('RECEBIDA')).toBeVisible()
  expect(screen.queryByRole('alert')).toBeNull()
  expect(fetch.mock.calls.map(([url, options]) => [url, options.method])).toEqual([
    ['/charges', 'POST'], ['/charges/abc-123', 'GET'], ['/charges/abc-123', 'GET'],
  ])
})

it('permite corrigir o formulário depois de uma falha de criação', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new TypeError('offline')))
  render(<App client={localClient} publicDemo={false} />)
  const user = await fillForm()
  await user.click(screen.getByText('Criar cobrança'))
  expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível criar')
  expect(screen.getByText('Criar cobrança')).toBeEnabled()
  expect(screen.getByLabelText('Valor da cobrança')).toHaveValue('25,90')
})

it('nunca usa a API como alternativa se a consulta da demo pública falhar', async () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  const client = createDemoClient()
  vi.spyOn(client, 'get').mockRejectedValueOnce(new Error('indisponível'))
  render(<App client={client} publicDemo />)
  const user = await fillForm()
  await user.click(screen.getByText('Criar cobrança'))
  await user.click(await screen.findByText('Atualizar status'))
  expect(await screen.findByRole('alert')).toBeVisible()
  await user.click(screen.getByText('Atualizar status'))
  expect(screen.getByText('PENDENTE')).toBeVisible()
  expect(fetch).not.toHaveBeenCalled()
})
