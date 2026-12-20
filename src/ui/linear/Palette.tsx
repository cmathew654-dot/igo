import { useState } from 'react'

export interface Command {
  id: string
  label: string
  hint?: string
  run: () => void
}

/** Cmd/Ctrl+K: a filterable list of existing desk actions. Arrows move, Enter runs, Escape (App's key handler) closes. */
export function Palette({ commands, onClose }: { commands: Command[]; onClose: () => void }) {
  const [q, setQ] = useState('')
  const [at, setAt] = useState(0)
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  const list = commands.filter((c) => words.every((w) => `${c.label} ${c.hint ?? ''}`.toLowerCase().includes(w)))
  const i = Math.min(at, Math.max(list.length - 1, 0))
  const run = (c: Command | undefined) => {
    if (!c) return
    onClose()
    c.run()
  }
  return (
    <div className="pal-scrim" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="pal" role="dialog" aria-modal="true" aria-label="Command palette" data-testid="palette">
        <input
          className="pal-input"
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-controls="pal-list"
          aria-activedescendant={list[i] ? `pal-${list[i].id}` : undefined}
          aria-label="Type a command"
          placeholder="Type a command or search…"
          value={q}
          data-testid="palette-input"
          onChange={(e) => {
            setQ(e.target.value)
            setAt(0)
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              const n = list.length || 1
              setAt((i + (e.key === 'ArrowDown' ? 1 : n - 1)) % n)
            } else if (e.key === 'Enter') {
              e.preventDefault()
              run(list[i])
            }
          }}
        />
        <ul className="pal-list" id="pal-list" role="listbox" aria-label="Commands">
          {list.map((c, n) => (
            <li
              key={c.id}
              id={`pal-${c.id}`}
              role="option"
              aria-selected={n === i}
              className="pal-opt"
              data-testid={`palette-${c.id}`}
              onPointerMove={() => setAt(n)}
              onClick={() => run(c)}
            >
              <span>{c.label}</span>
              {c.hint && <kbd>{c.hint}</kbd>}
            </li>
          ))}
          {list.length === 0 && <li className="pal-empty">No matching command</li>}
        </ul>
      </div>
    </div>
  )
}
