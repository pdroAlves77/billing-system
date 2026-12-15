import { useState } from 'react'
import {
  CalendarClock, CheckCircle2, ChevronLeft, ChevronRight, CircleAlert, Clock3, FlaskConical,
  ReceiptText, RefreshCw,
} from 'lucide-react'
import {
  ChargeError, filters, formatBRL, statusOf, todayInSaoPaulo, type Charge, type ChargeClient, type ChargePage, type Filter,
} from './charges'
import type { ErrorKey, Language, Messages } from './i18n'

type Locale = { t: Messages; language: Language }

function date(value: string, language: Language) {
  // Vencimento é uma data de calendário, sem conversão de fuso.
  return new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(value))
}

function timestamp(value: string, language: Language) {
  return new Intl.DateTimeFormat(language, {
    dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo',
  }).format(new Date(value))
}

function Status({ charge, today, t }: { charge: Charge; today: string; t: Messages }) {
  const status = statusOf(charge, today)
  const Icon = status === 'PAID' ? CheckCircle2 : status === 'OVERDUE' ? CalendarClock : Clock3
  return <span className={'status ' + status.toLowerCase()}><Icon size={15} />{t.status[status]}</span>
}

type ListProps = Locale & {
  data: ChargePage | null
  filter: Filter
  page: number
  size: number
  busy: boolean
  failed: boolean
  onPage: (page: number) => void
  onFilter: (filter: Filter) => void
  onOpen: (id: string) => void
}

export function ChargeList({ data, filter, page, size, busy, failed, onPage, onFilter, onOpen, t, language }: ListProps) {
  const pages = Math.ceil((data?.total ?? 0) / size)
  return (
    <section className="board" aria-label={t.title}>
      <div role="group" className="filters" aria-label={t.filterLabel}>
        {filters.map(option => (
          <button key={option} type="button" aria-pressed={filter === option} disabled={busy}
            onClick={() => onFilter(option)}>{t.filters[option]}</button>
        ))}
      </div>
      {!data && !failed && <p className="no-results" role="status">{t.loading}</p>}
      {data && (
        <>
          <div className="columns" aria-hidden="true">
            <span>{t.reference}</span><span>{t.value}</span><span>{t.due}</span>
            <span>{t.statusLabel}</span><span>{t.paidAt}</span>
          </div>
          {!data.items.length && <p className="no-results" role="status">{t.noResults}</p>}
          <ul className="rows">
            {data.items.map(charge => (
              <li key={charge.id}>
                <button type="button" className="row" disabled={busy} onClick={() => onOpen(charge.id)}>
                  <span className="reference"><ReceiptText size={17} />{charge.reference}</span>
                  <strong>{formatBRL(charge.amount, language)}</strong>
                  <span className="row-date" data-label={t.due}>{date(charge.dueDate, language)}</span>
                  <Status charge={charge} today={data.today} t={t} />
                  <span className="row-date" data-label={t.paidAt}>
                    {charge.receivedAt ? timestamp(charge.receivedAt, language) : '—'}
                  </span>
                  <ChevronRight className="chevron" size={18} />
                </button>
              </li>
            ))}
          </ul>
          <footer className="pagination">
            <span aria-live="polite">{t.total} · {data.total}</span>
            {pages > 1 && (
              <div>
                <button type="button" aria-label={t.previous} disabled={busy || page === 0}
                  onClick={() => onPage(page - 1)}><ChevronLeft size={17} /></button>
                {t.page} {page + 1} {t.of} {pages}
                <button type="button" aria-label={t.next} disabled={busy || page + 1 >= pages}
                  onClick={() => onPage(page + 1)}><ChevronRight size={17} /></button>
              </div>
            )}
          </footer>
        </>
      )}
    </section>
  )
}

type DetailProps = Locale & {
  initial: Charge
  client: ChargeClient
  recovered: boolean
  simulationEnabled: boolean
  setBusy: (busy: boolean) => void
}

export function ChargeDetails({ initial, client, recovered, simulationEnabled, setBusy, t, language }: DetailProps) {
  const [charge, setCharge] = useState(initial)
  const [action, setAction] = useState<'simulate' | 'refresh' | null>(null)
  const [error, setError] = useState<ErrorKey | null>(null)
  const paid = charge.status === 'RECEBIDA'
  const today = todayInSaoPaulo()

  async function update(kind: 'simulate' | 'refresh') {
    setBusy(true)
    setAction(kind)
    setError(null)
    try {
      setCharge(await (kind === 'simulate' ? client.simulateReceipt(charge.id) : client.get(charge.id)))
    } catch (cause) {
      setError(cause instanceof ChargeError ? cause.code : kind)
    } finally {
      setBusy(false)
      setAction(null)
    }
  }

  return (
    <div className="workspace">
      <section className="panel summary" aria-live="polite" aria-label={t.summary}>
        {recovered && <div className="success"><CheckCircle2 size={19} />{t.recovered}</div>}
        <div className="total">{formatBRL(charge.amount, language)}</div>
        <Status charge={charge} today={today} t={t} />
        <dl>
          <dt>{t.reference}</dt><dd>{charge.reference}</dd>
          <dt>{t.customer}</dt><dd>{charge.customerId}</dd>
          <dt>{t.due}</dt><dd>{date(charge.dueDate, language)}</dd>
          {charge.receivedAt && <><dt>{t.paidAt}</dt><dd>{timestamp(charge.receivedAt, language)}</dd></>}
        </dl>
        {error && <p role="alert"><CircleAlert size={18} />{t.errors[error]}</p>}
        {!paid && simulationEnabled && (
          <button type="button" disabled={!!action} onClick={() => update('simulate')}>
            <FlaskConical size={18} />{action === 'simulate' ? t.simulating : t.simulate}
          </button>
        )}
        <button type="button" className="outline" disabled={!!action} onClick={() => update('refresh')}>
          <RefreshCw className={action === 'refresh' ? 'spin' : ''} size={18} />
          {action === 'refresh' ? t.refreshing : t.refresh}
        </button>
      </section>
      <section className="panel history" aria-label={t.history}>
        <h2>{t.history}</h2>
        <ol>
          <li><ReceiptText size={19} /><div><span>{t.created}</span>
            <p>{charge.createdAt ? timestamp(charge.createdAt, language) : t.unknownDate}</p>
          </div></li>
          {statusOf(charge, today) === 'OVERDUE' && (
            <li><CalendarClock size={19} /><div><span>{t.overdue}</span><p>{date(charge.dueDate, language)}</p></div></li>
          )}
          {paid && (
            <li><CheckCircle2 size={19} /><div><span>{t.confirmed}</span>
              <p>{charge.receivedAt ? timestamp(charge.receivedAt, language) : t.unknownDate}</p>
            </div></li>
          )}
        </ol>
        <p className="hint">{t.timezone}</p>
      </section>
    </div>
  )
}
