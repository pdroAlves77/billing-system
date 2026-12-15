import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { preview } from 'vite'

// Marcador sintético sem valor de autenticação. Capture a saída antes de exibi-la.
const marker = 'MARCADOR_FICTICIO_' + process.pid
const build = spawnSync(process.execPath, [process.env.npm_execpath, 'run', 'build:demo'], {
  env: { ...process.env, VITE_TEST_MARKER: marker, TEST_MARKER: marker },
  encoding: 'utf8',
})
const output = build.stdout + build.stderr
assert(!output.includes(marker), 'Marcador encontrado no log do build')
assert.equal(build.status, 0, 'Falha no build. Execute npm run build:demo para diagnosticar.')

for (const entry of readdirSync('dist-demo', { recursive: true, withFileTypes: true })) {
  if (!entry.isFile()) continue
  const data = readFileSync(join(entry.parentPath, entry.name))
  for (const forbidden of [marker, '/charges', '127.0.0.1:8080', 'localhost:8080']) {
    assert(!data.includes(forbidden), 'Marcador ou endereço da API encontrado no build')
  }
}

const origin = 'http://127.0.0.1:4173'
const server = await preview({ mode: 'demo', preview: { host: '127.0.0.1', port: 4173, strictPort: true } })
let browser
try {
  browser = await chromium.launch()
  await verifyFlow(1366, 768, 'light')
  await verifyFlow(390, 844, 'dark')
} finally {
  await browser?.close()
  await server.close()
}

async function verifyFlow(width, height, colorScheme) {
  const mobile = width < 600
  const page = await browser.newPage({
    locale: 'en-US', timezoneId: 'Asia/Tokyo', colorScheme,
    viewport: { width, height }, isMobile: mobile, hasTouch: mobile,
  })
  page.setDefaultTimeout(5000)
  const messages = []
  page.on('console', message => messages.push(message.text()))
  page.on('pageerror', error => messages.push(error.message))

  const network = await page.context().newCDPSession(page)
  const requests = []
  await network.send('Network.enable')
  network.on('Network.requestWillBeSent', ({ request }) => {
    if (request.url.startsWith('http')) requests.push(request)
  })

  // A cobrança vence hoje em São Paulo. O reenvio já será amanhã.
  const start = Date.parse('2030-06-01T02:59:59Z')
  await page.clock.setFixedTime(start)
  await page.goto(origin)
  await page.getByText('Demonstração · nenhum pagamento real', { exact: true }).waitFor()
  const html = page.locator('html')
  const theme = page.locator('.theme')
  const otherTheme = colorScheme === 'light' ? 'dark' : 'light'
  const entries = () => page.evaluate(() => JSON.parse(localStorage.getItem('payments.demo.charges.v2')))
  const button = name => page.getByRole('button', { name, exact: true })
  const row = reference => page.locator('.row').filter({ hasText: reference })
  const fits = async () => assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  const visible = text => page.getByText(text, { exact: true }).first().waitFor()
  const languages = page.locator('.language')
  const english = languages.getByText('ENG', { exact: true })
  const portuguese = languages.getByText('PT-BR', { exact: true })
  assert.equal(await html.getAttribute('lang'), 'pt-BR')
  assert.equal(await html.getAttribute('data-theme'), colorScheme)
  assert.equal(await page.title(), 'Cobranças · Pagamentos')
  assert.equal(await portuguese.getAttribute('aria-pressed'), 'true')
  await visible('Dados fictícios salvos neste navegador, sem chamadas à API.')
  await row('DEMO-1005').waitFor()
  await fits()
  const initial = await entries()
  assert.equal(initial.length, 5)
  await button('Vencidas').click()
  await row('DEMO-1003').waitFor()
  assert.equal(await page.locator('.row').count(), 1)
  assert.equal(await row('DEMO-1001').count(), 0)
  await row('DEMO-1003').click()
  await visible('Vencimento em aberto')
  await button('Atualizar status').click()
  await visible('Vencida')
  assert.deepEqual(await entries(), initial)
  await button('Voltar às cobranças').click()
  await button('Pagas').click()
  await row('DEMO-1001').waitFor()
  assert.equal(await row('DEMO-1003').count(), 0)
  await button('Pendentes').click()
  await row('DEMO-1002').waitFor()
  assert.equal(await row('DEMO-1003').count(), 0)
  await button('Nova cobrança').click()
  const dateText = page.getByLabel('Data de vencimento')
  assert.equal(await dateText.inputValue(), '31-05-2030')

  await page.getByLabel('Valor da cobrança').fill('25,90')
  const dueDate = page.getByLabel('Escolher vencimento no calendário')
  assert.equal(await dueDate.inputValue(), '2030-05-31')
  const create = page.getByRole('button', { name: 'Criar cobrança' })
  for (const invalid of ['01-01-30000', '29-02-2030']) {
    await dateText.fill(invalid)
    await create.click()
    await page.getByRole('alert').filter({ hasText: 'data de vencimento válida' }).waitFor()
    assert.deepEqual(await entries(), initial)
  }
  for (const invalid of ['30000-01-01', '2030-05-30']) {
    await dueDate.fill(invalid)
    await create.click()
    await page.getByRole('alert').waitFor()
    assert.deepEqual(await entries(), initial)
  }
  await english.click()
  await page.getByText('Choose today or a future date.').waitFor()
  assert.equal(await page.getByLabel('Charge amount').inputValue(), '25.90')
  await portuguese.click()
  await dateText.fill('31052030')
  assert.equal(await dateText.inputValue(), '31-05-2030')
  assert.equal(await dueDate.inputValue(), '2030-05-31')
  await page.getByRole('checkbox', { name: 'Simular perda de conexão' }).check()
  await visible('Simulação no navegador, sem chamadas à API.')
  await create.click()
  await page.getByRole('alert').filter({ hasText: 'Conexão perdida' }).waitFor()
  await visible('1 cobrança salva no navegador')
  const reference = await page.locator('dd').innerText()
  assert.match(reference, /^[0-9a-f-]{36}$/)
  const afterDrop = await entries()
  assert.equal(afterDrop.length, initial.length + 1)
  assert.equal(afterDrop[0].charge.reference, reference)
  await fits()
  await theme.focus()
  await page.keyboard.press('Space')
  assert.equal(await html.getAttribute('data-theme'), otherTheme)
  assert.equal(await theme.evaluate(el => getComputedStyle(el).outlineStyle), 'solid')
  await english.click()
  await visible('1 charge saved in this browser')
  assert.equal(await page.title(), 'Charges · Payments')

  await page.clock.setFixedTime(start + 10_000)
  await button('Try again').click()
  await visible('Same reference · 1 charge')
  await visible(reference)
  await visible('BRL 25.90')
  await visible('History')
  await visible('Charge created')
  await button('Refresh status').click()
  await visible('Overdue')
  assert.deepEqual(await entries(), afterDrop)
  await fits()

  await page.reload()
  await row(reference).waitFor()
  assert.equal(await html.getAttribute('lang'), 'en')
  assert.equal(await html.getAttribute('data-theme'), otherTheme)
  assert.equal(await row(reference).count(), 1)
  await button('Overdue').click()
  await row(reference).click()
  await visible('Past due and unpaid')
  assert.equal((await entries())[0].charge.receivedAt, null)
  await button('Simulate confirmation').click()
  await visible('Simulated payment confirmed')
  await visible('Paid')
  const paid = await entries()
  assert.equal(paid[0].charge.receivedAt, new Date(start + 10_000).toISOString())
  assert.equal(paid[0].charge.id, afterDrop[0].charge.id)
  assert.equal(paid.length, afterDrop.length)
  await button('Back to charges').click()
  await row('DEMO-1003').waitFor()
  assert.equal(await row(reference).count(), 0)
  await button('Paid').click()
  await row(reference).waitFor()
  await fits()
  assert.match(await row(reference).innerText(), /Paid/)
  await page.reload()
  await portuguese.click()
  await button('Pagas').click()
  await row(reference).waitFor()
  assert.equal(await row(reference).count(), 1)
  await row(reference).click()
  await visible('Pagamento confirmado na simulação')
  await visible('Histórico')
  await visible(reference)
  assert.deepEqual(await entries(), paid)
  await english.click()
  await button('New charge').click()
  await page.getByRole('checkbox', { name: 'Simulate a dropped connection' }).waitFor()
  assert.equal(await page.getByLabel('Charge amount').inputValue(), '')
  await page.getByLabel('Charge amount').fill('25.90')
  await button('Create a charge').click()
  await visible('Pending')
  const next = (await entries())[0]
  assert.notEqual(next.key, paid[0].key)
  assert.notEqual(next.charge.reference, reference)

  // Mesmo sem acesso ao armazenamento, não deve haver tentativa de usar a API.
  await page.evaluate(() => { Storage.prototype.getItem = () => { throw new Error('indisponível') } })
  await button('Refresh status').click()
  await page.getByRole('alert').waitFor()
  await visible(next.charge.reference)

  assert(!messages.some(message => message.includes(marker)), 'Marcador no console do navegador')
  assert(requests.length > 0)
  for (const request of requests) {
    const url = new URL(request.url)
    assert.equal(url.origin, origin)
    assert.equal(request.method, 'GET')
    assert(!url.pathname.includes('/charges'))
  }
  console.log('Chromium', width, height, 'PT-BR / ENG · claro / escuro · preferências preservadas')
  console.log('Network (Chromium):', [...new Set(requests.map(r => new URL(r.url).pathname))])
  console.log('Perda de conexão · 1 cobrança · mesma referência · vencida → paga · F5 · 0 chamadas à API')
  console.log('Marcador ausente no build, no log de compilação e no console do navegador.')
  await page.close()
}
