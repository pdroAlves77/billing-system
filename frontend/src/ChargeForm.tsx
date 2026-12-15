import { useRef, useState, type FormEvent } from 'react'
import {
  ArrowRight, CalendarDays, CircleAlert, LoaderCircle, LockKeyhole, RefreshCw, UserRound,
} from 'lucide-react'
import { ChargeError, CUSTOMER, formatBRL, normalizeAmount, todayInSaoPaulo, validateDueDate } from './charges'
import type { Charge, ChargeClient } from './charges'
import { dateAsTyped, displayAmountInput, reverseDateParts, type ErrorKey, type Language, type Messages } from './i18n'

type Props = {
  client: ChargeClient
  publicDemo: boolean
  t: Messages
  language: Language
  busy: boolean
  setBusy: (busy: boolean) => void
  onCreated: (charge: Charge, recovered: boolean) => void
}

export function ChargeForm({ client, publicDemo, t, language, busy, setBusy, onCreated }: Props) {
  const [amount, setAmount] = useState('')
  const [dueDate, setDueDate] = useState(() => todayInSaoPaulo())
  const [dateDraft, setDateDraft] = useState<string | null>(null)
  const [error, setError] = useState<ErrorKey | null>(null)
  const [attempt, setAttempt] = useState<{ key: string; amount: string; dueDate: string } | null>(null)
  const [simulateDrop, setSimulateDrop] = useState(false)
  const [droppedReference, setDroppedReference] = useState<string | null>(null)
  const readOnly = busy || !!droppedReference
  const normalized = normalizeAmount(amount)
  const retry = attempt?.amount === normalized && attempt.dueDate === dueDate ? attempt : null
  const inFlight = useRef(false)
  const amountField = useRef<HTMLInputElement>(null)
  const today = todayInSaoPaulo()

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (inFlight.current) return
    if (!normalized) {
      setError('invalidAmount')
      amountField.current?.focus()
      return
    }
    const dateError = validateDueDate(dueDate, retry ? undefined : todayInSaoPaulo())
    if (dateError) {
      setError(dateError)
      return
    }
    inFlight.current = true
    setBusy(true)
    setError(null)
    try {
      const operation = retry ?? { key: crypto.randomUUID(), amount: normalized, dueDate }
      setAttempt(operation)
      const result = await client.create({ customerId: CUSTOMER, amount: normalized, dueDate }, operation.key)
      if (publicDemo && simulateDrop && !droppedReference) {
        setDroppedReference(result.reference)
        setError('dropped')
        return
      }
      onCreated(result, droppedReference === result.reference)
    } catch (cause) {
      if (cause instanceof ChargeError && !droppedReference) setAttempt(null)
      setError(cause instanceof ChargeError ? cause.code : 'create')
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }

  return (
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
              readOnly={readOnly}
              onChange={event => { setAmount(event.target.value); setError(null) }} />
          </div>
        </div>

        <div className="field">
          <label htmlFor="dueDate">{t.dueDate}</label>
          <div className="control date">
            <input id="dueDate" type="text" inputMode="numeric" autoComplete="off"
              placeholder={t.datePlaceholder} value={dateDraft ?? reverseDateParts(dueDate)}
              required readOnly={readOnly}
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
                readOnly={readOnly}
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

        {publicDemo && !droppedReference && (
          <div className="simulation">
            <label>
              <input type="checkbox" checked={simulateDrop} disabled={busy}
                onChange={event => setSimulateDrop(event.target.checked)} />
              {t.simulateDrop}
            </label>
            <p className="hint">{t.browserOnly}</p>
          </div>
        )}
        {error && <p role="alert"><CircleAlert size={18} />{t.errors[error]}</p>}
        <button type="submit" disabled={busy}>
          {busy ? <><LoaderCircle className="spin" size={20} /> {t.creating}</>
            : retry ? <><RefreshCw size={18} /> {t.retry}</>
            : <>{t.create} <ArrowRight size={20} /></>}
        </button>
      </form>

      <section className="panel preview" aria-label={t.summary} aria-live="polite">
        {droppedReference ? (
          <>
            <h2>{t.savedLocally}</h2>
            <dl>
              <dt>{t.reference}</dt>
              <dd className="reference">{droppedReference}</dd>
            </dl>
            <p>{t.browserOnly}</p>
          </>
        ) : (
          <>
            <h2>{t.summary}</h2>
            <dl>
              <dt>{t.customer}</dt><dd>{CUSTOMER}</dd>
              <dt>{t.due}</dt><dd>{dueDate ? reverseDateParts(dueDate) : '—'}</dd>
              <dt>{t.value}</dt><dd className="preview-amount">{normalized ? formatBRL(normalized, language) : '—'}</dd>
            </dl>
          </>
        )}
      </section>
    </div>
  )
}
