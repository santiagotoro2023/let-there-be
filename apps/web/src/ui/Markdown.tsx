import { Lexer, type MarkedToken, type Token, type Tokens } from 'marked'
import { createContext, memo, use, useMemo, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { IconButton } from './Button'
import { linkClass } from './Card'
import { copyText } from './copyText'
import styles from './Markdown.module.css'
import { toast } from './Toast'

/*
 * Text that somebody else wrote: models, and later release notes and documents. Only the parts below
 * are drawn. HTML in it is shown as the text it is, and pictures become links, because loading one
 * would tell a stranger that somebody reads this (docs/SECURITY.md section 9).
 */

/** The few signs that people write as a word. */
const signs: Readonly<Record<string, string>> = {
  ...{ '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': '\u00a0' },
}
const plain = (text: string): string =>
  text.replace(/&(?:amp|lt|gt|quot|#39|nbsp);/g, (one) => signs[one] ?? one)

const isSafe = (href: string): boolean => /^(?:https?:\/\/|mailto:)/i.test(href)

/**
 * Says how to get to a page of ours, if there is one at this path. Without it such a link stays text.
 */
export const LeadContext = createContext<(path: string) => (() => void) | undefined>(
  () => undefined,
)

/** Checks and opens. Whatever else it calls itself stays text. */
function Outside({ href, children }: { href: string; children: ReactNode }) {
  const lead = use(LeadContext)(href)
  if (lead) {
    return (
      <a
        className={linkClass}
        href={href}
        onClick={(event) => {
          // In a new tab, if they want that.
          if (event.ctrlKey || event.metaKey || event.shiftKey) return
          event.preventDefault()
          lead()
        }}
      >
        {children}
      </a>
    )
  }
  if (!isSafe(href)) return children
  return (
    <a className={linkClass} href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  )
}

/** A block of code, with a button that copies it. */
export function CodeBlock({ code }: { code: string }) {
  const { t } = useTranslation()
  return (
    <div className={styles.code}>
      <pre tabIndex={0}>
        <code>{code}</code>
      </pre>
      <IconButton
        icon="copy"
        size="small"
        label={t('ui.copyCode')}
        onClick={() => {
          copyText(code).then(
            () => {
              toast.done(t('ui.codeCopied'))
            },
            () => {
              toast.failed(t('ui.notCopied'), t('ui.notCopiedText'))
            },
          )
        }}
      />
    </div>
  )
}

const drawAll = (tokens: readonly Token[] | undefined): ReactNode =>
  tokens?.map((token, place) => <Part key={place} token={token} />)

function Table({ header, rows }: Tokens.Table) {
  return (
    <div className={styles.wide} tabIndex={0}>
      <table>
        <thead>
          <tr>
            {header.map(({ tokens, align }, place) => (
              <th key={place} scope="col" data-align={align ?? undefined}>
                {drawAll(tokens)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((cells, row) => (
            <tr key={row}>
              {cells.map(({ tokens, align }, place) => (
                <td key={place} data-align={align ?? undefined}>
                  {drawAll(tokens)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function List({ ordered, start, items }: Tokens.List) {
  const entries = items.map((item, place) => (
    <li key={place}>
      {item.task && `${item.checked ? '\u2611' : '\u2610'} `}
      {drawAll(item.tokens.filter(({ type }) => type !== 'checkbox'))}
    </li>
  ))
  if (!ordered) return <ul>{entries}</ul>
  return <ol start={start === '' ? 1 : start}>{entries}</ol>
}

/**
 * Below the title of the page, whatever the text calls them, and without leaving a level out: whoever
 * listens to the page finds their way by them.
 */
function levelsOf(tokens: readonly Token[]): number[] {
  const depths = tokens.map((token) =>
    token.type === 'heading' ? (token as Tokens.Heading).depth : 0,
  )
  const top = Math.min(...depths.filter((depth) => depth > 0))
  let before = 1
  return depths.map((depth) => {
    if (depth > 0) before = Math.min(before + 1, depth - top + 2, 4)
    return before
  })
}

function Heading({ level, tokens }: { level: number; tokens: Token[] }) {
  const Tag = (['h2', 'h3', 'h4'] as const)[level - 2] ?? 'h4'
  return <Tag>{drawAll(tokens)}</Tag>
}

function Part({ token: any }: { token: Token }): ReactNode {
  // The library leaves room for parts of one's own. We have none.
  const token = any as MarkedToken
  switch (token.type) {
    case 'space':
    case 'def':
      return null
    case 'paragraph':
      return <p>{drawAll(token.tokens)}</p>
    case 'heading':
      // Only inside of something else, for example a quote. The others are drawn by `Block`.
      return (
        <p>
          <strong>{drawAll(token.tokens)}</strong>
        </p>
      )
    case 'list':
      return <List {...token} />
    case 'table':
      return <Table {...token} />
    case 'code':
      return <CodeBlock code={token.text} />
    case 'blockquote':
      return <blockquote>{drawAll(token.tokens)}</blockquote>
    case 'hr':
      return <hr />
    case 'strong':
      return <strong>{drawAll(token.tokens)}</strong>
    case 'em':
      return <em>{drawAll(token.tokens)}</em>
    case 'del':
      return <del>{drawAll(token.tokens)}</del>
    case 'codespan':
      return <code>{token.text}</code>
    case 'br':
      return <br />
    case 'link':
      return <Outside href={token.href}>{drawAll(token.tokens)}</Outside>
    case 'image':
      return <Outside href={token.href}>{token.text || token.href}</Outside>
    case 'escape':
      return token.text
    case 'text':
      // In a list, a text can have parts of its own.
      return 'tokens' in token ? drawAll(token.tokens) : plain(token.text)
    default:
      return token.raw
  }
}

/** While an answer grows, only its last part changes. The others are not drawn again. */
const Block = memo(
  function Block({ token, level }: { token: Token; level: number }) {
    if (token.type === 'heading') return <Heading level={level} tokens={token.tokens ?? []} />
    return <Part token={token} />
  },
  (before, now) =>
    before.token.raw === now.token.raw &&
    before.token.type === now.token.type &&
    before.level === now.level,
)

export function Markdown({ text }: { text: string }) {
  const tokens = useMemo(() => new Lexer({ gfm: true, breaks: true }).lex(text), [text])
  const levels = levelsOf(tokens)
  return (
    <div className={styles.text}>
      {tokens.map((token, place) => (
        <Block key={place} token={token} level={levels[place] ?? 2} />
      ))}
    </div>
  )
}
