import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  ArrowRight, CalendarDays, CheckCircle2, CircleAlert, Clock3,
  FlaskConical, LoaderCircle, LockKeyhole, Plus, RefreshCw, UserRound,
} from 'lucide-react'
import { CUSTOMER, formatBRL, normalizeAmount, todayInSaoPaulo, validateDueDate } from './charges'
import type { Charge, ChargeClient } from './charges'
import receipt from './receipt.svg'

type Props = { client: ChargeClient; publicDemo: boolean }

export function App({ client, publicDemo }: Props) {
  const [charge, setCharge] = useState<Charge | null>(() => client.restore?.() ?? null)
  const [amount, setAmount] = useState(() => charge?.amount.replace('.', ',') ?? '')
  const [dueDate, setDueDate] = useState(() => charge?.dueDate ?? todayInSaoPaulo())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [updated, setUpdated] = useState(false)
  const inFlight = useRef(false)
  const summary = useRef<HTMLElement>(null)
  const amountField = useRef<HTMLInputElement>(null)
  const today = todayInSaoPaulo()

  useEffect(() => {
    if (charge) summary.current?.focus()
  }, [charge?.id])

  async function request(action: () => Promise<Charge>) {
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setError('')
    setUpdated(false)
    try {
      const result = await action()
      setCharge(result)
      setUpdated(Boolean(charge))
    } catch (cause) {
      if (charge) {
        setError('Não foi possível atualizar o status. Tente novamente.')
      } else {
        setError(cause instanceof Error && !(cause instanceof TypeError)
          ? cause.message
          : 'Não foi possível criar a cobrança. Verifique a conexão e tente novamente.')
      }
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (charge || inFlight.current) return
    const normalized = normalizeAmount(amount)
    if (!normalized) {
      setError('Informe um valor positivo, com até 17 dígitos inteiros e duas casas decimais.')
      amountField.current?.focus()
      return
    }
    const dateError = validateDueDate(dueDate, todayInSaoPaulo())
    if (dateError) {
      setError(dateError)
      return
    }
    void request(() => client.create({ customerId: CUSTOMER, amount: normalized, dueDate }))
  }

  function reset() {
    try {
      client.reset?.()
    } catch {
      setError('Não foi possível limpar a cobrança neste navegador.')
      return
    }
    setCharge(null)
    setError('')
    setUpdated(false)
    setAmount('')
    setDueDate(todayInSaoPaulo())
    amountField.current?.focus()
  }

  const received = charge?.status === 'RECEBIDA'
  return (
    <>
      <header className="site-header">
        <div className="container topbar">
          <div className="brand">
            <img src={import.meta.env.BASE_URL + 'mark.svg'} width="36" height="36" alt="" />
            Pagamentos
          </div>
          <div className="demo">
            <FlaskConical size={16} />
            <span>{publicDemo ? 'Demonstração' : 'Modo demonstração'} · nenhum pagamento real</span>
          </div>
        </div>
      </header>

      <main className="container">
        <h1>Cobrança avulsa</h1>
        <p className="intro">Crie uma cobrança em reais e acompanhe o status do pagamento.</p>

        <div className="workspace">
          <form className="panel form" onSubmit={submit} noValidate>
            <div className="customer">
              <span className="avatar"><UserRound size={23} /></span>
              <div><span>Cliente</span><strong>{CUSTOMER}</strong></div>
              <LockKeyhole className="lock" size={17} aria-label="Cliente fixo" />
            </div>

            <div className="field">
              <label htmlFor="amount">Valor da cobrança</label>
              <div className="control money">
                <span>R$</span>
                <input id="amount" ref={amountField} inputMode="decimal" autoComplete="off"
                  placeholder="0,00" required value={amount} readOnly={busy || !!charge}
                  onChange={event => { setAmount(event.target.value); setError('') }} />
              </div>
            </div>

            <div className="field">
              <label htmlFor="dueDate">Data de vencimento</label>
              <div className="control date">
                <input id="dueDate" type="date" required min={today} value={dueDate}
                  readOnly={busy || !!charge}
                  onChange={event => { setDueDate(event.target.value); setError('') }} />
                <span aria-hidden="true">{dueDate ? dueDate.split('-').reverse().join('/') : 'dd/mm/aaaa'}</span>
                <CalendarDays size={20} />
              </div>
            </div>

            {!charge && error && <p role="alert"><CircleAlert size={18} />{error}</p>}
            {charge ? (
              <button key="reset" type="button" className="outline" disabled={busy} onClick={reset}>
                <Plus size={20} /> Nova cobrança
              </button>
            ) : (
              <button key="submit" type="submit" disabled={busy}>
                {busy ? <><LoaderCircle className="spin" size={20} /> Criando cobrança…</>
                  : <>Criar cobrança <ArrowRight size={20} /></>}
              </button>
            )}
          </form>

          <section className={charge ? 'panel summary' : 'panel empty'} ref={summary}
            tabIndex={-1} aria-label="Resumo da cobrança" aria-live="polite">
            {charge ? (
              <>
                <div className="success">
                  <CheckCircle2 size={19} /> Cobrança criada
                </div>
                <div className="total">{formatBRL(charge.amount)}</div>
                <div className={received ? 'status received' : 'status pending'}>
                  {received ? <CheckCircle2 size={15} /> : <Clock3 size={15} />}
                  {charge.status}
                </div>
                <dl>
                  <dt>Referência</dt>
                  <dd>{charge.reference}</dd>
                </dl>
                {error ? <p role="alert"><CircleAlert size={18} />{error}</p> : (
                  <p className="hint">
                    {received ? 'Recebimento confirmado na demonstração.'
                      : updated ? 'Consulta concluída. A cobrança ainda está pendente.'
                      : 'Aguarde 10 segundos e atualize o status para ver o recebimento simulado.'}
                  </p>
                )}
                <button type="button" disabled={busy} onClick={() => void request(() => client.get(charge.id))}>
                  <RefreshCw className={busy ? 'spin' : ''} size={18} />
                  {busy ? 'Atualizando…' : 'Atualizar status'}
                </button>
              </>
            ) : (
              <>
                <img src={receipt} alt="" width="280" height="200" />
                <h2>Sua cobrança aparecerá aqui</h2>
                <p>Após a criação, você poderá consultar o valor, a referência e o status.</p>
              </>
            )}
          </section>
        </div>
      </main>
    </>
  )
}
