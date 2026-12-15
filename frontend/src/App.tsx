import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, CircleAlert, FlaskConical, Moon, Plus, Sun } from 'lucide-react'
import { ChargeError, type Charge, type ChargeClient, type ChargePage, type Filter } from './charges'
import { ChargeForm } from './ChargeForm'
import { ChargeList, ChargeDetails } from './Dashboard'
import type { ErrorKey } from './i18n'
import { usePreferences } from './usePreferences'

type Props = { client: ChargeClient; publicDemo: boolean }
type View = 'list' | 'create' | { charge: Charge; recovered: boolean }
const pageSize = 8

export function App({ client, publicDemo }: Props) {
  const { t, language, chooseLanguage, theme, toggleTheme } = usePreferences()
  const themeLabel = theme === 'dark' ? t.light : t.dark
  const [view, setView] = useState<View>('list')
  const [filter, setFilter] = useState<Filter>('ALL')
  const [page, setPage] = useState(0)
  const [data, setData] = useState<ChargePage | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ErrorKey | null>(null)
  const [reload, setReload] = useState(0)
  const heading = useRef<HTMLHeadingElement>(null)
  const listing = view === 'list'

  useEffect(() => {
    if (!listing) return
    let active = true
    setError(null)
    setData(null)
    client.list(filter, page, pageSize).then(result => {
      if (!active) return
      if (page > 0 && !result.items.length) {
        setPage(page - 1)
      } else {
        setData(result)
      }
    }).catch(cause => {
      if (active) setError(cause instanceof ChargeError ? cause.code : 'list')
    })
    return () => { active = false }
  }, [client, filter, page, listing, reload])

  function navigate(next: View) {
    setError(null)
    setView(next)
    heading.current?.focus()
  }

  async function open(id: string) {
    setBusy(true)
    try {
      navigate({ charge: await client.get(id), recovered: false })
    } catch (cause) {
      setError(cause instanceof ChargeError ? cause.code : 'refresh')
    } finally {
      setBusy(false)
    }
  }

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
        {!listing && (
          <button type="button" className="back" disabled={busy} onClick={() => navigate('list')}>
            <ArrowLeft size={17} />{t.back}
          </button>
        )}
        <div className="page-heading">
          <div>
            <h1 tabIndex={-1} ref={heading}>{listing ? t.title : view === 'create' ? t.newCharge : t.details}</h1>
            {listing && <p className="intro">{publicDemo ? t.demoIntro : t.intro}</p>}
          </div>
          {view !== 'create' && (
            <button type="button" className="primary" disabled={busy} onClick={() => {
              setFilter('ALL')
              setPage(0)
              navigate('create')
            }}><Plus size={19} />{t.newCharge}</button>
          )}
        </div>
        {listing && (
          <>
            {error && (
              <div role="alert" className="load-error">
                <CircleAlert size={18} />{t.errors[error]}
                <button type="button" onClick={() => setReload(reload + 1)}>{t.retry}</button>
              </div>
            )}
            <ChargeList t={t} language={language} data={data} filter={filter} page={page}
              size={pageSize} busy={busy} failed={!!error}
              onPage={setPage} onFilter={next => { setFilter(next); setPage(0) }} onOpen={open} />
          </>
        )}
        {view === 'create' && (
          <ChargeForm client={client} publicDemo={publicDemo} language={language} t={t} busy={busy} setBusy={setBusy}
            onCreated={(charge, recovered) => navigate({ charge, recovered })} />
        )}
        {typeof view === 'object' && (
          <ChargeDetails client={client} t={t} language={language} initial={view.charge}
            recovered={view.recovered} simulationEnabled={publicDemo || !!data?.simulationEnabled}
            setBusy={setBusy} />
        )}
      </main>
    </>
  )
}
