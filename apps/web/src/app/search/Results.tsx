import { useNavigate, useRouterState } from '@tanstack/react-router'
import { useEffect, useEffectEvent, useId, useRef, useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon, KeyHint, Spinner } from '../../ui'
import { useLastPlaces } from '../places'
import { setPreferences, usePreferences, usePreferenceState } from '../preferences'
import { find, type Entry, type Group } from './find'
import { closeSearch } from './open'
import styles from './Search.module.css'
import { useSources, type Source } from './useSources'

const lastPlaces = 6

/** Which services have answered since the last letter. */
function useAnswers(query: string, sources: readonly Source[]): (source: Source) => boolean {
  const [passed, setPassed] = useState({ query: '', time: 0 })
  const times = [...new Set(sources.map(({ after }) => after))].join(' ')
  useEffect(() => {
    if (!query) return
    const waiting = times.split(' ').map((after) =>
      window.setTimeout(() => {
        setPassed({ query, time: Number(after) })
      }, Number(after)),
    )
    return () => {
      waiting.forEach((one) => {
        window.clearTimeout(one)
      })
    }
  }, [query, times])
  return ({ after }) => after === 0 || (passed.query === query && passed.time >= after)
}

/** The field and what it finds. */
export function Results() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const path = useRouterState({ select: ({ location }) => location.pathname })
  const last = useLastPlaces()
  const list = useId()
  const holder = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const [chosen, setChosen] = useState<string>()
  /** Enter came before the first answer. */
  const [early, setEarly] = useState<string>()
  const sources = useSources()
  const { favourites } = usePreferences()
  const mayKeep = !usePreferenceState().isLocked('favourites')
  const words = query.trim()
  const answered = useAnswers(words, sources)

  const everything = sources.flatMap(({ entries }) => entries)
  const groups: Group[] = words
    ? sources
        .filter(answered)
        .map(({ id, title, entries }) => ({ id, title, entries: find(entries, words) }))
    : [
        {
          id: 'last',
          title: t('search.last'),
          entries: last
            .filter((place) => place !== path)
            .flatMap((place) => everything.find(({ to }) => to === place) ?? [])
            .slice(0, lastPlaces),
        },
        {
          id: 'favourites',
          title: t('search.favourites'),
          entries: favourites.flatMap((id) => everything.find((entry) => entry.id === id) ?? []),
        },
        {
          id: 'actions',
          title: t('ui.actions'),
          entries: (sources.find(({ id }) => id === 'actions')?.entries ?? []).filter(
            ({ id }) => !favourites.includes(id),
          ),
        },
      ]
  const shown = groups.filter(({ entries }) => entries.length > 0)
  const waiting = words ? sources.filter((source) => !answered(source)) : []
  const keyOf = (group: Group, entry: Entry) => `${group.id} ${entry.id}`
  const lines = shown.flatMap((group) =>
    group.entries.map((entry) => ({ key: keyOf(group, entry), entry })),
  )
  // The chosen line stays chosen while others are added below it.
  const place = Math.max(
    0,
    lines.findIndex(({ key }) => key === chosen),
  )
  const current = lines[place]

  useEffect(() => {
    holder.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [current?.key])

  const go = ({ to, view, run }: Entry) => {
    closeSearch()
    if (run) run()
    else if (to) void navigate({ to, search: view ? { view } : {} })
  }
  /** What somebody does often stands in the search before they type. */
  const keep = ({ id }: Entry) => {
    const others = favourites.filter((one) => one !== id)
    setPreferences({
      favourites: others.length < favourites.length ? others : [...favourites, id].slice(-50),
    })
  }
  const goEarly = useEffectEvent(() => {
    if (current && early === words) go(current.entry)
  })
  useEffect(() => {
    goEarly()
  }, [current?.key])
  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (step && lines.length > 0) {
      event.preventDefault()
      setChosen(lines[(place + step + lines.length) % lines.length]?.key)
    } else if (event.key === 'Enter' && current) {
      event.preventDefault()
      if (event.ctrlKey || event.metaKey) {
        if (!current.entry.original) return
        window.open(current.entry.original, '_blank', 'noreferrer')
        closeSearch()
      } else go(current.entry)
    } else if (event.key.toLowerCase() === 'd' && (event.ctrlKey || event.metaKey) && current) {
      // The browser would make a bookmark of the page behind.
      event.preventDefault()
      if (mayKeep) keep(current.entry)
    } else if (event.key === 'Enter' && words) {
      event.preventDefault()
      setEarly(words)
    }
  }

  return (
    <>
      <div className={styles.field}>
        <Icon name="search" />
        <input
          type="text"
          role="combobox"
          className={styles.input}
          aria-label={t('search.title')}
          placeholder={t('search.placeholder')}
          aria-expanded={lines.length > 0}
          aria-controls={list}
          aria-autocomplete="list"
          aria-activedescendant={current && `${list} ${current.key}`.replaceAll(' ', '-')}
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setChosen(undefined)
          }}
          onKeyDown={onKeyDown}
        />
        <KeyHint keys={['Esc']} />
      </div>
      <div ref={holder} className={styles.results}>
        <div id={list} role="listbox" aria-label={t('search.results')}>
          {shown.map((group) => (
            <div key={group.id} role="group" aria-label={group.title}>
              <p className={styles.group} aria-hidden="true">
                {group.title}
              </p>
              {group.entries.map((entry) => {
                const key = keyOf(group, entry)
                return (
                  // The field keeps the focus and has the keyboard.
                  <div
                    key={key}
                    id={`${list} ${key}`.replaceAll(' ', '-')}
                    role="option"
                    tabIndex={-1}
                    aria-selected={key === current?.key}
                    className={styles.entry}
                    onMouseMove={() => {
                      if (key !== chosen) setChosen(key)
                    }}
                    onClick={() => {
                      go(entry)
                    }}
                  >
                    <Icon name={entry.icon} size={16} />
                    <span className={styles.title}>{entry.title}</span>
                    {entry.second && <span className={styles.second}>{entry.second}</span>}
                    {favourites.includes(entry.id) && (
                      <>
                        <Icon name="bookmark" size={16} />
                        <span className="visuallyHidden">{t('search.isFavourite')}</span>
                      </>
                    )}
                    {entry.keys && <KeyHint keys={entry.keys} />}
                  </div>
                )
              })}
            </div>
          ))}
        </div>
        <div role="status">
          {waiting.map(({ id, title }) => (
            <p key={id} className={styles.waiting}>
              <Spinner />
              {t('search.searching', { name: title })}
            </p>
          ))}
          {words && lines.length === 0 && waiting.length === 0 && (
            <p className={styles.waiting}>{t('search.nothing', { words })}</p>
          )}
        </div>
      </div>
      {current && (
        <p className={styles.foot}>
          <KeyHint keys={['↵']} /> {t('search.open')}
          {current.entry.original && (
            <>
              <KeyHint keys={['Ctrl', '↵']} /> {t('search.openOriginal')}
            </>
          )}
          {mayKeep && (
            <button
              type="button"
              className={styles.keep}
              // The field keeps the focus and has the keyboard.
              tabIndex={-1}
              onMouseDown={(event) => {
                event.preventDefault()
              }}
              onClick={() => {
                keep(current.entry)
              }}
            >
              <KeyHint keys={['Ctrl', 'D']} />
              {t(favourites.includes(current.entry.id) ? 'search.forget' : 'search.keep')}
            </button>
          )}
        </p>
      )}
    </>
  )
}
