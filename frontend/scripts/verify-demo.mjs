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

  // A cobrança vence hoje em São Paulo. A consulta dos 10 segundos já será amanhã.
  const start = Date.parse('2030-06-01T02:59:59Z')
  await page.clock.setFixedTime(start)
  await page.goto(origin)
  await page.getByText('Demonstração · nenhum pagamento real', { exact: true }).waitFor()
  const html = page.locator('html')
  const theme = page.locator('.theme')
  const otherTheme = colorScheme === 'light' ? 'dark' : 'light'
  const storedCharge = () => page.evaluate(() => localStorage.getItem('payments.demo.charge.v1'))
  const languages = page.locator('.language')
  const english = languages.getByText('ENG', { exact: true })
  const portuguese = languages.getByText('PT-BR', { exact: true })
  assert.equal(await html.getAttribute('lang'), 'pt-BR')
  assert.equal(await html.getAttribute('data-theme'), colorScheme)
  assert.equal(await page.title(), 'Cobrança avulsa · Pagamentos')
  assert.equal(await portuguese.getAttribute('aria-pressed'), 'true')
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
    assert.equal(await storedCharge(), null)
  }
  for (const invalid of ['30000-01-01', '2030-05-30']) {
    await dueDate.fill(invalid)
    await create.click()
    await page.getByRole('alert').waitFor()
    assert.equal(await storedCharge(), null)
  }
  await english.click()
  await page.getByText('Choose today or a future date.').waitFor()
  assert.equal(await page.getByLabel('Charge amount').inputValue(), '25.90')
  await portuguese.click()
  await dateText.fill('31052030')
  assert.equal(await dateText.inputValue(), '31-05-2030')
  assert.equal(await dueDate.inputValue(), '2030-05-31')
  await create.click()
  await page.getByText('R$ 25,90', { exact: true }).waitFor()
  const reference = await page.locator('dd').innerText()
  assert.match(reference, /^[0-9a-f-]{36}$/)

  const refresh = page.getByRole('button', { name: 'Atualizar status' })
  await refresh.click()
  await page.getByText('PENDENTE', { exact: true }).waitFor()
  await page.reload()
  await page.getByText(reference).waitFor()
  await page.clock.setFixedTime(start + 10_000)
  await page.getByText('PENDENTE', { exact: true }).waitFor()
  const pending = await storedCharge()
  // Percorre os dois idiomas e temas sem consultar de novo a cobrança.
  await theme.focus()
  await page.keyboard.press('Space')
  assert.equal(await html.getAttribute('data-theme'), otherTheme)
  assert.equal(await theme.evaluate(el => getComputedStyle(el).outlineStyle), 'solid')
  await english.click()
  await page.getByText('Demo mode. No real payments.', { exact: true }).waitFor()
  await page.getByText('BRL 25.90', { exact: true }).waitFor()
  await page.getByText('Pending', { exact: true }).waitFor()
  assert.equal(await storedCharge(), pending)
  assert.equal(await page.getByLabel('Due date').inputValue(), '31-05-2030')
  assert.equal(await page.title(), 'One-time charge · Payments')
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)

  await page.reload()
  await page.getByText('Pending', { exact: true }).waitFor()
  assert.equal(await html.getAttribute('lang'), 'en')
  assert.equal(await html.getAttribute('data-theme'), otherTheme)
  await page.getByRole('button', { name: 'Refresh status' }).click()
  await page.getByText('Payment received', { exact: true }).waitFor()
  await page.reload()
  await page.getByText('Payment received', { exact: true }).waitFor()
  await page.getByText(reference).waitFor()
  await portuguese.click()
  await page.getByText('RECEBIDA', { exact: true }).waitFor()
  assert.equal(await dueDate.inputValue(), '2030-05-31')
  assert.equal(await dueDate.getAttribute('min'), '2030-06-01')

  // Mesmo sem acesso ao armazenamento, não deve haver tentativa de usar a API.
  await page.evaluate(() => { Storage.prototype.getItem = () => { throw new Error('indisponível') } })
  await refresh.click()
  await page.getByRole('alert').waitFor()
  await page.getByText(reference).waitFor()
  await english.click()
  await page.getByRole('alert').filter({ hasText: 'Charge not found' }).waitFor()
  await page.getByRole('button', { name: 'Clear demo' }).click()
  await page.reload()
  await page.getByRole('button', { name: 'Create a charge' }).waitFor()
  assert.equal(await page.getByLabel('Charge amount').inputValue(), '')
  assert.equal(await storedCharge(), null)
  assert.equal(await html.getAttribute('data-theme'), otherTheme)
  assert.equal(await english.getAttribute('aria-pressed'), 'true')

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
  console.log('R$ 25,90 · PENDENTE → RECEBIDA · referência preservada · 0 chamadas à API')
  console.log('Marcador ausente no build, no log de compilação e no console do navegador.')
  await page.close()
}
