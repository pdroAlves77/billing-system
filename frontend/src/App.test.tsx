import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { App } from './App'
import { CUSTOMER, type Charge } from './charges'
import { localClient } from './localClient'
import { createDemoClient } from './demoClient'

const created: Charge = {
  createdAt: '2026-01-01T12:00:00Z', receivedAt: null,
  id: 'abc-123', reference: 'ref-123', status: 'PENDENTE', currency: 'BRL',
  customerId: CUSTOMER, amount: '25.90', dueDate: '2099-01-01',
}

beforeEach(() => {
  vi.spyOn(localClient, 'list').mockResolvedValue({
    items: [], total: 0, today: '2026-01-01', simulationEnabled: false,
  })
})

afterEach(() => {
  vi.restoreAllMocks()
  cleanup()
  vi.unstubAllGlobals()
  localStorage.clear()
})

async function fillForm() {
  const user = userEvent.setup()
  await user.type(screen.getByLabelText('Valor da cobrança'), '25,90')
  fireEvent.change(screen.getByLabelText('Escolher vencimento no calendário'), { target: { value: created.dueDate } })
  return user
}

it('pagina e filtra na API, abre por GET e só simula por ação explícita', async () => {
  vi.mocked(localClient.list).mockRestore()
  const user = userEvent.setup()
  const page = { items: [created], total: 9, today: '2026-01-01', simulationEnabled: true }
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json(page))
    .mockResolvedValueOnce(Response.json(page))
    .mockResolvedValueOnce(Response.json({ ...page, total: 1 }))
    .mockResolvedValueOnce(Response.json(created))
    .mockResolvedValueOnce(Response.json({ ...created, status: 'RECEBIDA', receivedAt: '2026-01-02T12:00:00Z' }))
  vi.stubGlobal('fetch', fetch)
  render(<App client={localClient} publicDemo={false} />)
  await user.click(await screen.findByRole('button', { name: 'Próxima página' }))
  expect(await screen.findByText('Página 2 de 2')).toBeVisible()
  await user.click(screen.getByText('Pendentes'))
  await user.click(await screen.findByText(created.reference))
  expect(await screen.findByText('Histórico')).toBeVisible()
  expect(fetch.mock.calls.map(([url, options]) => [url, options.method ?? 'GET'])).toEqual([
    ['/charges?filter=ALL&page=0&size=8', 'GET'],
    ['/charges?filter=ALL&page=1&size=8', 'GET'],
    ['/charges?filter=PENDING&page=0&size=8', 'GET'],
    ['/charges/abc-123', 'GET'],
  ])
  await user.click(screen.getByText('Simular confirmação'))
  expect(await screen.findByText('Pagamento confirmado na simulação')).toBeVisible()
  expect(fetch).toHaveBeenLastCalledWith('/charges/abc-123/simulate-receipt', { method: 'POST' })
  expect(screen.queryByText('Simular confirmação')).toBeNull()
})

it('bloqueia um ano de cinco dígitos no formulário antes de chamar o cliente', async () => {
  const create = vi.fn()
  render(<App client={{ ...localClient, create }} publicDemo={false} />)
  await userEvent.click(screen.getByRole('button', { name: 'Nova cobrança' }))
  const user = await fillForm()
  const date = screen.getByLabelText('Escolher vencimento no calendário')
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
  await userEvent.click(screen.getByRole('button', { name: 'Nova cobrança' }))
  expect(screen.getByText('Modo demonstração · nenhum pagamento real')).toBeVisible()
  const user = await fillForm()
  expect(screen.getByRole('region', { name: 'Resumo da cobrança' })).toHaveTextContent('R$ 25,90')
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
  expect(await screen.findByRole('heading', { name: 'Detalhes da cobrança' })).toBeVisible()
  expect(screen.getByText('R$ 25,90')).toBeVisible()
  expect(screen.getByText('Pendente')).toBeVisible()
  expect(screen.queryByText('Simular confirmação')).toBeNull()
})

it('conserva os dados no erro e faz apenas GET no mesmo ID durante a nova tentativa', async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json(created, { status: 201 }))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ ...created, status: 'RECEBIDA' }))
  vi.stubGlobal('fetch', fetch)
  render(<App client={localClient} publicDemo={false} />)
  await userEvent.click(screen.getByRole('button', { name: 'Nova cobrança' }))
  const user = await fillForm()
  await user.click(screen.getByText('Criar cobrança'))
  await user.click(await screen.findByText('Atualizar status'))
  expect(await screen.findByRole('alert')).toHaveTextContent('Tente novamente')
  for (const text of ['R$ 25,90', created.reference, 'Pendente']) {
    expect(screen.getByText(text)).toBeVisible()
  }
  await user.click(screen.getByText('Atualizar status'))
  expect(await screen.findByText('Paga')).toBeVisible()
  expect(screen.queryByRole('alert')).toBeNull()
  expect(fetch.mock.calls.map(([url, options]) => [url, options.method])).toEqual([
    ['/charges', 'POST'], ['/charges/abc-123', 'GET'], ['/charges/abc-123', 'GET'],
  ])
})

it('repete o POST com a mesma chave após perda da resposta e troca a chave na nova cobrança', async () => {
  const fetch = vi.fn()
    .mockRejectedValueOnce(new TypeError('offline'))
    .mockResolvedValueOnce(Response.json(created, { status: 201 }))
    .mockResolvedValueOnce(Response.json({ ...created, id: 'abc-456', reference: 'ref-456' }, { status: 201 }))
  vi.stubGlobal('fetch', fetch)
  render(<App client={localClient} publicDemo={false} />)
  await userEvent.click(screen.getByRole('button', { name: 'Nova cobrança' }))
  expect(screen.queryByText('Simular perda de conexão')).toBeNull()
  const user = await fillForm()
  await user.click(screen.getByText('Criar cobrança'))
  expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível confirmar')
  expect(screen.getByLabelText('Valor da cobrança')).toHaveValue('25,90')
  await user.click(screen.getByText('ENG'))
  await user.click(screen.getByText('Try again'))
  expect(await screen.findByText(created.reference)).toBeVisible()
  await user.click(screen.getByText('PT-BR'))
  await user.click(screen.getByText('Nova cobrança'))
  await fillForm()
  await user.click(screen.getByText('Criar cobrança'))
  expect(await screen.findByText('ref-456')).toBeVisible()

  expect(fetch).toHaveBeenCalledTimes(3)
  const [first, retry, next] = fetch.mock.calls.map(([, options]) => options)
  expect(first.headers['Idempotency-Key']).toMatch(/^[a-f0-9-]{36}$/)
  expect(retry).toEqual(first)
  expect(next.body).toBe(first.body)
  expect(next.headers['Idempotency-Key']).toBeTruthy()
  expect(next.headers['Idempotency-Key']).not.toBe(first.headers['Idempotency-Key'])
})

it('troca a chave ao enviar dados alterados e traduz o conflito da API', async () => {
  const fetch = vi.fn()
    .mockRejectedValueOnce(new TypeError('offline'))
    .mockResolvedValueOnce(new Response(null, { status: 409 }))
  vi.stubGlobal('fetch', fetch)
  render(<App client={localClient} publicDemo={false} />)
  await userEvent.click(screen.getByRole('button', { name: 'Nova cobrança' }))
  const user = await fillForm()
  await user.click(screen.getByText('Criar cobrança'))
  fireEvent.change(screen.getByLabelText('Valor da cobrança'), { target: { value: '26' } })
  await user.click(screen.getByText('Criar cobrança'))
  expect(await screen.findByRole('alert')).toHaveTextContent('dados diferentes')
  await user.click(screen.getByText('ENG'))
  expect(screen.getByRole('alert')).toHaveTextContent('different details')
  const [a, b] = fetch.mock.calls.map(([, options]) => options.headers['Idempotency-Key'])
  expect(b).not.toBe(a)
})

it('nunca usa a API como alternativa se a consulta da demo pública falhar', async () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  const client = createDemoClient()
  vi.spyOn(client, 'get').mockRejectedValueOnce(new Error('indisponível'))
  render(<App client={client} publicDemo />)
  await userEvent.click(screen.getByRole('button', { name: 'Nova cobrança' }))
  const user = await fillForm()
  await user.click(screen.getByText('Criar cobrança'))
  await user.click(await screen.findByText('Atualizar status'))
  expect(await screen.findByRole('alert')).toBeVisible()
  await user.click(screen.getByText('Atualizar status'))
  expect(screen.getByText('Pendente')).toBeVisible()
  expect(fetch).not.toHaveBeenCalled()
})

it('preserva a edição, o payload e a cobrança ao alternar o idioma e o tema', async () => {
  const response = { ...created, dueDate: '2099-05-31' }
  const fetch = vi.fn().mockResolvedValueOnce(Response.json(response, { status: 201 }))
  vi.stubGlobal('fetch', fetch)
  render(<App client={localClient} publicDemo={false} />)
  await userEvent.click(screen.getByRole('button', { name: 'Nova cobrança' }))
  const user = userEvent.setup()
  const amount = screen.getByLabelText('Valor da cobrança')
  const date = screen.getByLabelText('Data de vencimento')
  await user.clear(date)
  await user.type(date, '3105')
  await user.type(amount, '25,')
  await user.click(screen.getByText('ENG'))
  expect(amount).toHaveValue('25.')
  expect(date).toHaveValue('31-05')
  expect(screen.getByLabelText('Due date')).toBe(date)
  await user.type(date, '2099')
  expect(date).toHaveValue('31-05-2099')
  await user.type(amount, '90')
  await user.click(screen.getByText('PT-BR'))
  expect(amount).toHaveValue('25,90')
  await user.click(screen.getByText('ENG'))
  await user.click(screen.getByText('Create a charge'))
  expect(await screen.findByText('BRL 25.90')).toBeVisible()
  expect(screen.getByText('Pending')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Switch to dark mode' }))
  await user.click(screen.getByText('PT-BR'))
  expect(screen.getByText(created.reference)).toBeVisible()
  expect(screen.getByText('Pendente')).toBeVisible()
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({
    customerId: CUSTOMER, amount: '25.90', dueDate: '2099-05-31',
  })
})

it('traduz erros existentes do formulário e da API sem refazer requisições', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(Response.json(
    { detail: 'Cliente não encontrado para o customerId informado.' }, { status: 400 },
  ))
  vi.stubGlobal('fetch', fetch)
  render(<App client={localClient} publicDemo={false} />)
  await userEvent.click(screen.getByRole('button', { name: 'Nova cobrança' }))
  const user = userEvent.setup()
  await user.click(screen.getByText('Criar cobrança'))
  expect(screen.getByRole('alert')).toHaveTextContent('valor positivo')
  await user.click(screen.getByText('ENG'))
  expect(screen.getByRole('alert')).toHaveTextContent('positive amount')
  await user.type(screen.getByLabelText('Charge amount'), '25.90')
  await user.click(screen.getByText('Create a charge'))
  expect(await screen.findByRole('alert')).toHaveTextContent('Customer not found.')
  await user.click(screen.getByText('PT-BR'))
  expect(screen.getByRole('alert')).toHaveTextContent('cliente informado não foi encontrado')
  expect(fetch).toHaveBeenCalledTimes(1)
})

it('mantém os controles utilizáveis se o navegador bloquear o armazenamento', async () => {
  vi.stubGlobal('localStorage', {
    getItem: () => { throw new Error('blocked') },
    setItem: () => { throw new Error('blocked') },
  })
  const user = userEvent.setup()
  render(<App client={createDemoClient()} publicDemo />)
  await userEvent.click(screen.getByRole('button', { name: 'Nova cobrança' }))
  await user.click(screen.getByText('ENG'))
  await user.click(screen.getByRole('button', { name: 'Switch to dark mode' }))
  expect(document.documentElement.dataset.theme).toBe('dark')
  await user.type(screen.getByLabelText('Charge amount'), '25.90')
  await user.click(screen.getByText('Create a charge'))
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not load charges')
})
