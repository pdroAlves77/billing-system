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

it.each(['30000-01-01', '2027-02-29', '2027-04-31', '2027-03-1', '2027-02-27'])(
  'recusa o vencimento %s na criação sem gravar', async dueDate => {
    const demo = createDemoClient(() => beforeMidnight)
    await expect(demo.create({ ...input, dueDate })).rejects.toThrow(/vencimento/i)
    expect(localStorage.length).toBe(0)
  },
)

it('aceita hoje em São Paulo e mantém a cobrança ao virar o dia, mas recusa nova criação para ontem', async () => {
  const created = await createDemoClient(() => beforeMidnight).create(input)
  const nextDay = createDemoClient(() => beforeMidnight + 1000)
  await expect(nextDay.create(input)).rejects.toThrow(/vencimento/i)
  expect(nextDay.restore?.()).toEqual(created)
  expect(await nextDay.get(created.id)).toEqual(created)
})

it('aceita 29 de fevereiro em ano bissexto e rejeita uma data impossível ao restaurar', async () => {
  const demo = createDemoClient(() => beforeMidnight)
  const charge = await demo.create({ ...input, dueDate: '2028-02-29' })
  expect(demo.restore?.()).toEqual(charge)
  const key = localStorage.key(0)!
  localStorage.setItem(key, localStorage.getItem(key)!.replace('2028-02-29', '2027-02-29'))
  expect(demo.restore?.()).toBeNull()
})

it('restaura a mesma cobrança no localStorage e só confirma ao consultar', async () => {
  let now = 0
  const demo = createDemoClient(() => now)
  const created = await demo.create({ customerId: CUSTOMER, amount: '25.90', dueDate: '2099-01-01' })
  expect(created.status).toBe('PENDENTE')
  now = 9999
  expect(await demo.get(created.id)).toEqual(created)
  now = 10000
  const received = { ...created, status: 'RECEBIDA' }
  expect(await demo.get(created.id)).toEqual(received)
  now = 0
  expect(await demo.get(created.id)).toEqual(received)
  const reloaded = createDemoClient()
  expect(reloaded.restore?.()).toEqual(received)
  await expect(reloaded.get('outro-id')).rejects.toThrow('não encontrada')
  reloaded.reset?.()
  expect(reloaded.restore?.()).toBeNull()
})
