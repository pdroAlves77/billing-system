import { afterEach, expect, it } from 'vitest'
import { CUSTOMER, formatBRL, normalizeAmount } from './charges'
import { createDemoClient } from './demoClient'
import { dateAsTyped, displayAmountInput, reverseDateParts } from './i18n'

afterEach(() => localStorage.clear())

it.each([
  ['25,90', '25.90'], ['25.90', '25.90'], ['25', '25.00'],
  ['0,1', '0.10'], [' 000,01 ', '0.01'], ['99999999999999999,99', '99999999999999999.99'],
])('normaliza %s como %s', (input, expected) => {
  expect(normalizeAmount(input)).toBe(expected)
})

it.each(['', '0', '0,00', '-1', '1,001', '1.000', '1e3', '1.000,00', '100000000000000000,00'])(
  'recusa %s sem arredondar', input => expect(normalizeAmount(input)).toBeNull(),
)

it('preserva os centavos mesmo além do limite de inteiros exatos de Number', () => {
  expect(formatBRL('99999999999999999.99')).toBe('R$ 99.999.999.999.999.999,99')
  expect(formatBRL('99999999999999999.99', 'en')).toBe('BRL 99,999,999,999,999,999.99')
  expect(displayAmountInput('99999999999999999,99', 'en')).toBe('99999999999999999.99')
  expect(displayAmountInput('25.9', 'pt-BR')).toBe('25,9')
  expect(displayAmountInput('1.234,56', 'en')).toBe('1.234,56')
})

it('mantém dia, mês e ano nos dois idiomas sem converter fuso horário', () => {
  expect(reverseDateParts('2028-02-29')).toBe('29-02-2028')
  expect(reverseDateParts(dateAsTyped('29022028'))).toBe('2028-02-29')
})

// Em São Paulo ainda é 28 de fevereiro, um segundo antes da meia-noite.
const beforeMidnight = Date.parse('2027-03-01T02:59:59Z')
const input = { customerId: CUSTOMER, amount: '25.90', dueDate: '2027-02-28' } as const

it('importa a cobrança da demo anterior sem inventar a data de confirmação', async () => {
  const charge = { ...input, id: 'anterior', reference: 'ref', status: 'RECEBIDA', currency: 'BRL' }
  localStorage.setItem('payments.demo.charge.v1', JSON.stringify({ charge, createdAt: beforeMidnight }))
  const demo = createDemoClient(() => beforeMidnight + 1000)
  const paid = await demo.list('PAID', 0, 10)
  expect(paid.items[0]).toEqual({ ...charge, createdAt: new Date(beforeMidnight).toISOString(), receivedAt: null })
  expect((await demo.list('OVERDUE', 0, 10)).items).not.toContainEqual(paid.items[0])
})

it.each(['30000-01-01', '2027-02-29', '2027-04-31', '2027-03-1', '2027-02-27'])(
  'recusa o vencimento %s na criação sem gravar', async dueDate => {
    const demo = createDemoClient(() => beforeMidnight)
    await expect(demo.create({ ...input, dueDate }, 'a')).rejects.toThrow(/vencimento/i)
    expect((await demo.list('ALL', 0, 10)).total).toBe(5)
  },
)

it('aceita hoje em São Paulo e mantém a cobrança ao virar o dia, mas recusa nova criação para ontem', async () => {
  const created = await createDemoClient(() => beforeMidnight).create(input, 'a')
  const nextDay = createDemoClient(() => beforeMidnight + 1000)
  expect(await nextDay.create(input, 'a')).toEqual(created)
  await expect(nextDay.create({ ...input, amount: '26.00' }, 'a')).rejects.toMatchObject({ code: 'conflict' })
  await expect(nextDay.create(input, 'b')).rejects.toThrow(/vencimento/i)
  expect((await nextDay.list('OVERDUE', 0, 10)).items).toContainEqual(created)
  expect(await nextDay.get(created.id)).toEqual(created)
})

it('aceita 29 de fevereiro em ano bissexto e rejeita uma data impossível ao restaurar', async () => {
  const demo = createDemoClient(() => beforeMidnight)
  const charge = await demo.create({ ...input, dueDate: '2028-02-29' }, 'a')
  expect(await demo.get(charge.id)).toEqual(charge)
  const key = localStorage.key(0)!
  localStorage.setItem(key, localStorage.getItem(key)!.replace('2028-02-29', '2027-02-29'))
  await expect(demo.get(charge.id)).rejects.toMatchObject({ code: 'list' })
})

it('só confirma por ação explícita e preserva a data, a referência e a chave após recarregar', async () => {
  let now = beforeMidnight
  const demo = createDemoClient(() => now)
  const created = await demo.create(input, 'a')
  now += 10_000
  expect(await demo.get(created.id)).toEqual(created)
  expect((await demo.list('OVERDUE', 0, 10)).items).toContainEqual(created)
  const paid = await demo.simulateReceipt(created.id)
  expect(paid).toEqual({ ...created, status: 'RECEBIDA', receivedAt: new Date(now).toISOString() })
  now += 10_000
  const reloaded = createDemoClient(() => now)
  expect(await reloaded.simulateReceipt(created.id)).toEqual(paid)
  expect(await reloaded.create(input, 'a')).toEqual(paid)
  expect((await reloaded.list('PAID', 0, 10)).items).toContainEqual(paid)
  expect((await reloaded.list('OVERDUE', 0, 10)).items).not.toContainEqual(paid)
  await expect(reloaded.get('outro-id')).rejects.toThrow('não encontrada')
})

it('filtra antes de paginar e preserva todas as cobranças com chaves diferentes', async () => {
  const demo = createDemoClient(() => beforeMidnight)
  const first = await demo.create(input, 'a')
  const second = await demo.create(input, 'b')
  expect(first.reference).not.toEqual(second.reference)
  expect((await demo.list('PENDING', 0, 1)).items).toEqual([second])
  expect((await demo.list('PENDING', 1, 1)).items).toEqual([first])
  expect((await demo.list('ALL', 0, 10)).total).toEqual(7)
})
