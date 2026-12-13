import { useEffect, useRef, useState } from 'react'
import { quickCopy } from '../../quick-copy'
import { useConfirm, useUi } from '../../ui'
import type { DiarySnippet } from './use-custom-snippets'

/** Snippet management is its own dialog instead of a fourth inline disclosure level. */
export function SnippetManager({
  open,
  snippets,
  onSave,
  onClose,
}: {
  open: boolean
  snippets: DiarySnippet[]
  onSave: (value: DiarySnippet[]) => void
  onClose: () => void
}) {
  const { locale } = useUi(),
    confirm = useConfirm(),
    c = quickCopy[locale],
    ref = useRef<HTMLDialogElement>(null)
  const [editId, setEditId] = useState(''),
    [name, setName] = useState(''),
    [body, setBody] = useState('')
  useEffect(() => {
    if (open) ref.current?.showModal()
    else ref.current?.close()
  }, [open])
  return (
    <dialog ref={ref} className="snippet-dialog" aria-labelledby="quick-snippets-title" onClose={onClose}>
      <h2 id="quick-snippets-title">{c.manageTitle}</h2>
      <p className="muted">{c.local}</p>
      <div className="authoring-field">
        <label htmlFor="quick-snippet-edit">{c.manage}</label>
        <select
          id="quick-snippet-edit"
          value={editId}
          onChange={event => {
            const item = snippets.find(item => item.id === event.target.value)
            setEditId(event.target.value)
            setName(item?.name ?? '')
            setBody(item?.content ?? '')
          }}
        >
          <option value="">{c.newSnippet}</option>
          {snippets.map(item => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </div>
      <div className="authoring-field">
        <label htmlFor="quick-snippet-name">{c.name}</label>
        <input id="quick-snippet-name" value={name} maxLength={100} onChange={event => setName(event.target.value)} />
      </div>
      <div className="authoring-field">
        <label htmlFor="quick-snippet-body">{c.snippets}</label>
        <textarea id="quick-snippet-body" rows={4} value={body} onChange={event => setBody(event.target.value)} />
      </div>
      <div className="actions">
        <button
          type="button"
          disabled={!name.trim() || !body.trim()}
          onClick={() => {
            const item = { id: editId || crypto.randomUUID(), name: name.trim(), content: body }
            onSave(editId ? snippets.map(value => (value.id === editId ? item : value)) : [item, ...snippets])
            setEditId(item.id)
          }}
        >
          {c.saveSnippet}
        </button>
        {editId && (
          <button
            type="button"
            className="secondary danger-button"
            onClick={async () => {
              const ok = await confirm({
                title: c.deleteSnippet,
                body: name.trim(),
                confirm: c.deleteSnippet,
                tone: 'danger',
              })
              if (!ok) return
              onSave(snippets.filter(item => item.id !== editId))
              setEditId('')
              setName('')
              setBody('')
            }}
          >
            {c.deleteSnippet}
          </button>
        )}
        <button type="button" className="secondary" onClick={onClose}>
          {c.done}
        </button>
      </div>
    </dialog>
  )
}
