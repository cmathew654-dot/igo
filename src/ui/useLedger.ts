import { useCallback, useEffect, useRef, useState } from 'react'
import type { ChainVerdict, LedgerDraft, LedgerEntry } from '../types'
import { sealDrafts, tamperOneChar, verifyChain } from '../ledger/chain'
import { prefersReducedMotion } from './labels'

const STEP_MS = 20
const SWEEP_CAP_MS = 600

/**
 * Seals the reducer's log into a SHA-256 chain. LOAD_CASE / RESET restart the log at seq 0 with a new
 * opening stamp, so the chain is keyed on that stamp and re-sealed from scratch when it changes.
 */
export function useLedger(log: LedgerDraft[], onTampered: () => void) {
  const key = `${log[0].case_id}:${log[0].at_utc}`
  const [chain, setChain] = useState<{ key: string; entries: LedgerEntry[] }>({ key: '', entries: [] })
  const [tamperSeq, setTamperSeq] = useState<{ key: string; seq: number } | null>(null)
  const [verdict, setVerdict] = useState<{ key: string; v: ChainVerdict } | null>(null)
  const [sweep, setSweep] = useState<{ key: string; run: number } | null>(null)
  const timer = useRef<number | undefined>(undefined)

  useEffect(() => {
    let live = true
    const base = chain.key === key && chain.entries.length <= log.length ? chain.entries : []
    sealDrafts(log, base).then((entries) => live && setChain({ key, entries }))
    return () => {
      live = false
    }
    // chain is read as the starting point only; re-running on it would loop
  }, [log, key])

  useEffect(() => () => clearTimeout(timer.current), [])

  const sealed = chain.key === key ? chain.entries : []
  const entries = tamperSeq?.key === key ? tamperOneChar(sealed, tamperSeq.seq) : sealed

  const verify = useCallback(async () => {
    const v = await verifyChain(entries)
    clearTimeout(timer.current)
    setVerdict(null)
    const delay = prefersReducedMotion() ? 0 : Math.min(entries.length * STEP_MS, SWEEP_CAP_MS) + 180
    setSweep({ key, run: Date.now() })
    timer.current = window.setTimeout(() => setVerdict({ key, v }), delay)
    return v
  }, [entries, key])

  const tamper = useCallback(async () => {
    if (sealed.length === 0) return
    const seq = Math.floor(sealed.length / 2)
    const t = tamperOneChar(sealed, seq)
    setTamperSeq({ key, seq })
    clearTimeout(timer.current)
    setSweep(null)
    setVerdict({ key, v: await verifyChain(t) })
    onTampered()
  }, [sealed, key, onTampered])

  /** Drops the injected edit and re-verifies the untouched chain (verify() would still see the tampered closure). */
  const restore = useCallback(async () => {
    setTamperSeq(null)
    clearTimeout(timer.current)
    setSweep(null)
    setVerdict({ key, v: await verifyChain(sealed) })
  }, [sealed, key])

  return {
    entries,
    verdict: verdict?.key === key ? verdict.v : null,
    sweepRun: sweep?.key === key ? sweep.run : null,
    stepMs: entries.length ? Math.min(STEP_MS, SWEEP_CAP_MS / entries.length) : STEP_MS,
    head: sealed.length ? sealed[sealed.length - 1].entry_hash : null,
    verify,
    tamper,
    restore,
  }
}

export type Ledger = ReturnType<typeof useLedger>
