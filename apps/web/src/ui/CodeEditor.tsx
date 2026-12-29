import {
  defaultHighlightStyle,
  HighlightStyle,
  StreamLanguage,
  syntaxHighlighting,
} from '@codemirror/language'
import { nginx } from '@codemirror/legacy-modes/mode/nginx'
import { shell } from '@codemirror/legacy-modes/mode/shell'
import { yaml } from '@codemirror/legacy-modes/mode/yaml'
import { lintGutter, setDiagnostics } from '@codemirror/lint'
import { Compartment, EditorState } from '@codemirror/state'
import { tags } from '@lezer/highlight'
import { basicSetup, EditorView } from 'codemirror'
import { useEffect, useRef } from 'react'
import { nonce } from './nonce'
import { rem } from './scale'

const languages = { nginx, shell, yaml }

export interface CodeEditorProps {
  label: string
  value: string
  onChange?: (value: string) => void
  language?: keyof typeof languages | 'plain'
  /** Marked on their line, with the message on hover. The page also lists them. */
  errors?: readonly { line: number; message: string }[]
  readOnly?: boolean
  height?: number | string
}

/* Weight and lightness instead of a rainbow: colours in this app mean a state or an action. */
const ink = HighlightStyle.define([
  { tag: tags.comment, color: 'var(--ink-3)', fontStyle: 'italic' },
  { tag: tags.meta, color: 'var(--ink-3)' },
  {
    tag: [tags.keyword, tags.atom, tags.propertyName, tags.definition(tags.propertyName)],
    fontWeight: '600',
  },
  { tag: [tags.string, tags.number, tags.bool], color: 'var(--ink-2)' },
])

const look = EditorView.theme(
  {
    '&': {
      height: '100%',
      color: 'var(--ink)',
      fontSize: 'var(--text-code)',
      backgroundColor: 'var(--fill-field)',
      border: '1px solid var(--line-field)',
      borderRadius: 'var(--corner-control)',
    },
    '&.cm-focused': { outline: '2px solid var(--accent-ink)', outlineOffset: '1px' },
    '.cm-scroller': { fontFamily: 'var(--font-code)', lineHeight: '1.25rem' },
    '.cm-content': { padding: '0.5rem 0', caretColor: 'var(--ink)' },
    '.cm-cursor': { borderLeftColor: 'var(--ink)' },
    '.cm-gutters': { color: 'var(--ink-3)', backgroundColor: 'transparent', border: '0' },
    '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'var(--fill-field)' },
    '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground':
      { backgroundColor: 'var(--fill-selected)' },
    '.cm-selectionMatch, .cm-matchingBracket': { backgroundColor: 'var(--fill-selected)' },
    '.cm-lintRange-error': {
      backgroundImage: 'none',
      textDecoration: 'underline wavy var(--bad)',
      textUnderlineOffset: '0.1875rem',
    },
    '.cm-tooltip, .cm-panels': {
      color: 'var(--ink)',
      backgroundColor: 'var(--floating)',
      border: '1px solid var(--line-control)',
    },
    '.cm-lint-marker-error': {
      width: '0.5rem',
      height: '0.5rem',
      margin: '0.375rem 0.1875rem',
      borderRadius: 'var(--corner-round)',
      backgroundColor: 'var(--bad)',
      content: 'none',
    },
    '.cm-diagnostic-error': { borderLeft: '0' },
  },
  { dark: true },
)

export function CodeEditor(props: CodeEditorProps) {
  const {
    label,
    value,
    onChange,
    language = 'plain',
    errors,
    readOnly = false,
    height = 320,
  } = props
  const holder = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView>(null)
  const start = useRef(value)
  const change = useRef(onChange)
  const writable = useRef(new Compartment())
  useEffect(() => {
    change.current = onChange
  }, [onChange])

  useEffect(() => {
    const element = holder.current
    if (!element) return
    const editor = new EditorView({
      parent: element,
      doc: start.current,
      extensions: [
        EditorView.cspNonce.of(nonce),
        basicSetup,
        look,
        syntaxHighlighting(ink),
        syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
        lintGutter(),
        writable.current.of([]),
        EditorView.contentAttributes.of({ 'aria-label': label }),
        ...(language === 'plain' ? [] : [StreamLanguage.define(languages[language])]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) change.current?.(update.state.doc.toString())
        }),
      ],
    })
    view.current = editor
    return () => {
      // Another language builds the editor again. What was typed stays.
      start.current = editor.state.doc.toString()
      editor.destroy()
      view.current = null
    }
  }, [label, language])

  useEffect(() => {
    view.current?.dispatch({
      effects: writable.current.reconfigure([
        EditorState.readOnly.of(readOnly),
        EditorView.editable.of(!readOnly),
      ]),
    })
  }, [readOnly, label, language])

  useEffect(() => {
    const editor = view.current
    if (!editor || editor.state.doc.toString() === value) return
    editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: value } })
  }, [value])

  useEffect(() => {
    const editor = view.current
    if (!editor) return
    const { doc } = editor.state
    editor.dispatch(
      setDiagnostics(
        editor.state,
        (errors ?? [])
          .filter(({ line }) => line >= 1 && line <= doc.lines)
          .map(({ line, message }) => {
            const { from, to } = doc.line(line)
            return { from, to, message, severity: 'error' as const }
          }),
      ),
    )
  }, [errors, value, label, language])

  return <div ref={holder} style={{ height: rem(height) }} />
}
