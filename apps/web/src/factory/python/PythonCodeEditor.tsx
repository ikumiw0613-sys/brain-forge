import { useEffect, useRef } from 'react'
import { Compartment, EditorState } from '@codemirror/state'
import { EditorView, highlightActiveLine, highlightActiveLineGutter, hoverTooltip, keymap, lineNumbers, showTooltip } from '@codemirror/view'
import type { Tooltip } from '@codemirror/view'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { bracketMatching, indentOnInput, indentUnit } from '@codemirror/language'
import { autocompletion, closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete'
import type { Completion, CompletionContext } from '@codemirror/autocomplete'
import { python } from '@codemirror/lang-python'
import { oneDark } from '@codemirror/theme-one-dark'
import { indentationMarkers } from '@replit/codemirror-indentation-markers'

export type PythonCompletionItem = Readonly<{
  label: string
  apply?: string
  detail: string
  info?: string
  signature?: string
  params?: readonly { name: string; required: boolean; meaning: string }[]
  type?: 'function' | 'method' | 'variable' | 'property'
}>

function findCompletionDoc(
  items: readonly PythonCompletionItem[] | undefined,
  token: string,
): PythonCompletionItem | null {
  if (!items || !token) return null
  return items.find(i => i.label === token)
    ?? items.find(i => i.label.endsWith(`.${token}`))
    ?? null
}

function buildDocTooltipDom(item: PythonCompletionItem, activeParamIdx = -1): HTMLElement {
  const dom = document.createElement('div')
  dom.className = 'rf-cm-doc-tooltip'
  const head = document.createElement('div')
  head.className = 'rf-cm-doc-sig'
  head.textContent = item.signature ?? item.label
  dom.appendChild(head)

  const desc = document.createElement('div')
  desc.className = 'rf-cm-doc-desc'
  desc.textContent = item.info ?? item.detail
  dom.appendChild(desc)

  if (item.params && item.params.length > 0) {
    const list = document.createElement('ul')
    list.className = 'rf-cm-doc-params'
    item.params.forEach((p, idx) => {
      const li = document.createElement('li')
      if (idx === activeParamIdx) li.dataset.active = 'true'
      li.textContent = `${p.name}（${p.required ? '必須' : '省略可'}）: ${p.meaning}`
      list.appendChild(li)
    })
    dom.appendChild(list)
  }
  return dom
}

export function PythonCodeEditor({ code, onChange, label, describedBy, readOnly = false, completions }: {
  code: string
  onChange: (code: string) => void
  label: string
  describedBy?: string
  readOnly?: boolean
  completions?: readonly PythonCompletionItem[]
}) {
  const parent = useRef<HTMLDivElement>(null)
  const editor = useRef<EditorView | null>(null)
  const changeHandler = useRef(onChange)
  const completionsRef = useRef(completions)
  const editable = useRef(new Compartment())
  changeHandler.current = onChange
  completionsRef.current = completions

  useEffect(() => {
    const view = new EditorView({
      parent: parent.current!,
      state: EditorState.create({
        doc: code,
        extensions: [
          lineNumbers(), highlightActiveLine(), highlightActiveLineGutter(), history(),
          python(), oneDark, indentUnit.of('    '), EditorState.tabSize.of(4), indentationMarkers(),
          indentOnInput(), bracketMatching(), closeBrackets(),
          ...(completions ? [
            autocompletion({
              override: [(context: CompletionContext) => {
                const items = completionsRef.current
                if (!items || items.length === 0) return null
                const word = context.matchBefore(/[\w.]+/)
                if (!word || (word.from === word.to && !context.explicit)) return null
                const options: Completion[] = items.map(item => ({
                  label: item.label,
                  apply: item.apply ?? item.label,
                  detail: item.detail,
                  info: item.info,
                  type: item.type ?? 'method',
                }))
                return { from: word.from, options, validFor: /^[\w.]*$/ }
              }],
            }),
            hoverTooltip((view, pos) => {
              const line = view.state.doc.lineAt(pos)
              const rel = pos - line.from
              const text = line.text
              let start = rel
              let end = rel
              while (start > 0 && /[\w.]/.test(text[start - 1])) start -= 1
              while (end < text.length && /[\w]/.test(text[end])) end += 1
              const token = text.slice(start, end)
              const docItem = findCompletionDoc(completionsRef.current, token)
              if (!docItem) return null
              return {
                pos: line.from + start,
                end: line.from + end,
                above: true,
                create: () => ({ dom: buildDocTooltipDom(docItem) }),
              }
            }),
            showTooltip.compute(['doc', 'selection'], (state): Tooltip | null => {
              const sel = state.selection.main
              if (!sel.empty) return null
              const line = state.doc.lineAt(sel.head)
              const before = line.text.slice(0, sel.head - line.from)
              const match = /([a-zA-Z_][\w.]*)\(([^()]*)$/.exec(before)
              if (!match) return null
              const docItem = findCompletionDoc(completionsRef.current, match[1])
              if (!docItem || !docItem.params || docItem.params.length === 0) return null
              const activeParam = match[2].split(',').length - 1
              return {
                pos: sel.head,
                above: true,
                strictSide: true,
                create: () => ({ dom: buildDocTooltipDom(docItem, activeParam) }),
              }
            }),
          ] : []),
          keymap.of([...closeBracketsKeymap, indentWithTab, ...defaultKeymap, ...historyKeymap]),
          editable.current.of([EditorState.readOnly.of(readOnly), EditorView.editable.of(!readOnly)]),
          EditorView.contentAttributes.of({
            'aria-label': label,
            ...(describedBy ? { 'aria-describedby': describedBy } : {}),
            spellcheck: 'false',
            autocapitalize: 'off',
          }),
          EditorView.updateListener.of(update => {
            if (update.docChanged) changeHandler.current(update.state.doc.toString())
          }),
        ],
      }),
    })
    editor.current = view
    return () => { view.destroy(); editor.current = null }
    // The view lives for the lifetime of this editor; updates are applied below.
  }, [])

  useEffect(() => {
    const view = editor.current
    if (view && view.state.doc.toString() !== code) {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: code } })
    }
  }, [code])

  useEffect(() => {
    editor.current?.dispatch({ effects: editable.current.reconfigure([
      EditorState.readOnly.of(readOnly), EditorView.editable.of(!readOnly),
    ]) })
  }, [readOnly])

  return <div ref={parent} className="weight-code-editor" />
}
