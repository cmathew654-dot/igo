import type { ReactNode } from 'react'
import type { Regime, Role } from '../types'
import { Segmented } from './controls'
import { REGIMES, ROLES } from './labels'
import type { Dispatch } from './view'
import { Wordmark } from './Wordmark'

export function Header({ regime, role, dispatch, brandOpen, onBrandHover, onReset, onExport, modeToggle }: {
  regime: Regime
  role: Role
  dispatch: Dispatch
  brandOpen: 'payoff' | 'hover' | null
  onBrandHover: (on: boolean) => void
  onReset: () => void
  onExport: () => void
  modeToggle?: ReactNode
}) {
  return (
    <header className="desk-head" data-testid="header">
      <h1 className="brand">
        <span
          className="brand-mark"
          tabIndex={0}
          onMouseEnter={() => onBrandHover(true)}
          onMouseLeave={() => onBrandHover(false)}
          onFocus={() => onBrandHover(true)}
          onBlur={() => onBrandHover(false)}
        >
          <Wordmark open={brandOpen !== null} anchor="start" tempo={brandOpen === 'payoff' ? 'payoff' : 'hover'} />
        </span>
      </h1>
      <span className="head-pill">Synthetic · Browser-Local · Zero External Writes</span>
      <div className="head-controls">
        {modeToggle}
        <Segmented
          name="regime"
          legend="Firm regime"
          value={regime}
          options={REGIMES.map((r) => ({ value: r.value, label: r.label, title: r.long }))}
          onChange={(regime) => dispatch({ type: 'SET_REGIME', regime })}
          testid={(r) => `regime-${r}`}
        />
        <Segmented
          name="role"
          legend="Reviewer"
          value={role}
          options={ROLES.map((r) => ({ value: r.value, label: r.label, title: r.long }))}
          onChange={(role) => dispatch({ type: 'SET_ROLE', role })}
          testid={(r) => `role-${r}`}
        />
        <button type="button" className="btn btn-quiet" onClick={onReset} data-testid="btn-reset">
          Reset <kbd>R</kbd>
        </button>
        <button type="button" className="btn" onClick={onExport} data-testid="btn-export">
          Export Packet <kbd>E</kbd>
        </button>
      </div>
    </header>
  )
}
