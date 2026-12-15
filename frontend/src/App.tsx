import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  ArrowRight, CalendarDays, CheckCircle2, CircleAlert, Clock3,
  FlaskConical, LoaderCircle, LockKeyhole, Moon, Plus, RefreshCw, Sun, Trash2, UserRound,
} from 'lucide-react'
import { ChargeError, CUSTOMER, formatBRL, normalizeAmount, todayInSaoPaulo, validateDueDate } from './charges'
import type { Charge, ChargeClient } from './charges'
import { dateAsTyped, displayAmountInput, reverseDateParts, type ErrorKey } from './i18n'
import { usePreferences } from './usePreferences'
import receipt from './receipt.svg'

type Props = { client: ChargeClient; publicDemo: boolean }

export function App({ client, publicDemo }: Props) {
  const { t, language, chooseLanguage, theme, toggleTheme } = usePreferences()
  const themeLabel = theme === 'dark' ? t.light : t.dark
  const [charge, setCharge] = useState<Charge | null>(() => client.restore?.() ?? null)
  const [amount, setAmount] = useState(() => charge?.amount ?? '')
  const [dueDate, setDueDate] = useState(() => charge?.dueDate ?? todayInSaoPaulo())
  const [dateDraft, setDateDraft] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ErrorKey | null>(null)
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
    setError(null)
    setUpdated(false)
    try {
      const result = await action()
      setCharge(result)
      setUpdated(Boolean(charge))
    } catch (cause) {
      setError(cause instanceof ChargeError ? cause.code : charge ? 'refresh' : 'create')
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
      setError('invalidAmount')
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
      setError('reset')
      return
    }
    setCharge(null)
    setError(null)
    setUpdated(false)
    setAmount('')
    setDueDate(todayInSaoPaulo())
    setDateDraft(null)
    amountField.current?.focus()
  }

  const received = charge?.status === 'RECEBIDA'
  return (
    <>
      <header className="site-header">
        <div className="container topbar">
          <div className="brand">
            <img src={import.meta.env.BASE_URL + 'mark.svg'} width="36" height="36" alt="" />
            {t.brand}
          </div>
          <div className="demo">
            <FlaskConical size={16} />
            <span>{publicDemo ? t.demo : t.localDemo}</span>
          </div>
          <div className="preferences">
            <div className="language" role="group" aria-label={t.language}>
              <button type="button" aria-label={'PT-BR · ' + t.portuguese}
                aria-pressed={language === 'pt-BR'} onClick={() => chooseLanguage('pt-BR')}>PT-BR</button>
              <button type="button" aria-label={'ENG · ' + t.english}
                aria-pressed={language === 'en'} onClick={() => chooseLanguage('en')}>ENG</button>
            </div>
            <button type="button" className="theme" aria-label={themeLabel} title={themeLabel} onClick={toggleTheme}>
              {theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}
            </button>
          </div>
        </div>
      </header>

      <main className="container">
        <h1>{t.title}</h1>
        <p className="intro">{t.intro}</p>

        <div className="workspace">
          <form className="panel form" onSubmit={submit} noValidate>
            <div className="customer">
              <span className="avatar"><UserRound size={23} /></span>
              <div><span>{t.customer}</span><strong>{CUSTOMER}</strong></div>
              <LockKeyhole className="lock" size={17} aria-label={t.fixedCustomer} />
            </div>

            <div className="field">
              <label htmlFor="amount">{t.amount}</label>
              <div className="control money">
                <span>{t.currency}</span>
                <input id="amount" ref={amountField} inputMode="decimal" autoComplete="off"
                  placeholder={t.amountPlaceholder} required value={displayAmountInput(amount, language)}
                  readOnly={busy || !!charge}
                  onChange={event => { setAmount(event.target.value); setError(null) }} />
              </div>
            </div>

            <div className="field">
              <label htmlFor="dueDate">{t.dueDate}</label>
              <div className="control date">
                <input id="dueDate" type="text" inputMode="numeric" autoComplete="off"
                  placeholder={t.datePlaceholder} value={dateDraft ?? reverseDateParts(dueDate)}
                  required readOnly={busy || !!charge}
                  onChange={event => {
                    const draft = dateAsTyped(event.target.value)
                    const iso = reverseDateParts(draft)
                    const invalid = validateDueDate(iso)
                    setDateDraft(invalid ? draft : null)
                    setDueDate(invalid ? '' : iso)
                    setError(null)
                  }} />
                <span className="calendar">
                  <CalendarDays size={20} />
                  <input type="date" aria-label={t.calendar} lang={language} min={today} value={dueDate}
                    readOnly={busy || !!charge}
                    onKeyDown={event => {
                      if (!event.currentTarget.readOnly && (event.key === 'Enter' || event.key === ' ')) {
                        event.preventDefault()
                        event.currentTarget.showPicker?.()
                      }
                    }}
                    onChange={event => {
                      setDueDate(event.target.value)
                      setDateDraft(null)
                      setError(null)
                    }} />
                </span>
              </div>
            </div>

            {!charge && error && <p role="alert"><CircleAlert size={18} />{t.errors[error]}</p>}
            {charge ? (
              <button key="reset" type="button" className="outline" disabled={busy} onClick={reset}>
                {publicDemo ? <><Trash2 size={18} /> {t.clearDemo}</> : <><Plus size={20} /> {t.newCharge}</>}
              </button>
            ) : (
              <button key="submit" type="submit" disabled={busy}>
                {busy ? <><LoaderCircle className="spin" size={20} /> {t.creating}</>
                  : <>{t.create} <ArrowRight size={20} /></>}
              </button>
            )}
          </form>

          <section className={charge ? 'panel summary' : 'panel empty'} ref={summary}
            tabIndex={-1} aria-label={t.summary} aria-live="polite">
            {charge ? (
              <>
                <div className="success">
                  <CheckCircle2 size={19} /> {t.created}
                </div>
                <div className="total">{formatBRL(charge.amount, language)}</div>
                <div className={received ? 'status received' : 'status pending'}>
                  {received ? <CheckCircle2 size={15} /> : <Clock3 size={15} />}
                  {t.status[charge.status]}
                </div>
                <dl>
                  <dt>{t.reference}</dt>
                  <dd>{charge.reference}</dd>
                </dl>
                {error ? <p role="alert"><CircleAlert size={18} />{t.errors[error]}</p> : (
                  <p className="hint">
                    {received ? t.confirmed : updated ? t.stillPending : t.hint}
                  </p>
                )}
                <button type="button" disabled={busy} onClick={() => void request(() => client.get(charge.id))}>
                  <RefreshCw className={busy ? 'spin' : ''} size={18} />
                  {busy ? t.refreshing : t.refresh}
                </button>
              </>
            ) : (
              <>
                <img src={receipt} alt="" width="280" height="200" />
                <h2>{t.emptyTitle}</h2>
                <p>{t.emptyDescription}</p>
              </>
            )}
          </section>
        </div>
      </main>
    </>
  )
}
