import type { AdapterMode, CaseClass, HoldStage, ObligationStatus, Posture, Regime, Role } from '../types'

export const REGIMES: Array<{ value: Regime; label: string; long: string }> = [
  { value: 'DUAL_REG_BD_CA', label: 'Dual · BD + CA', long: 'Dual registrant: FINRA broker-dealer and California RIA' },
  { value: 'BROKER_DEALER_FINRA', label: 'BD · FINRA', long: 'FINRA broker-dealer only' },
  { value: 'STANDALONE_RIA_CA', label: 'RIA · CA', long: 'Standalone California RIA, no FINRA membership' },
]

export const ROLES: Array<{ value: Role; label: string; long: string }> = [
  { value: 'OPS_ANALYST', label: 'Ops Analyst', long: 'Operations analyst' },
  { value: 'REGISTERED_PRINCIPAL_24', label: 'Principal · S24', long: 'Registered principal (Series 24)' },
  { value: 'CCO_COMPLIANCE', label: 'CCO', long: 'Chief compliance officer' },
]

export const ADAPTER_MODES: Array<{ value: AdapterMode; label: string }> = [
  { value: 'ANOMALY', label: 'Anomaly' },
  { value: 'CLEAN', label: 'Clean' },
  { value: 'OFFLINE', label: 'Offline / Timeout' },
]

export const roleLabel = (r: Role) => ROLES.find((x) => x.value === r)!.label
export const roleLong = (r: Role) => ROLES.find((x) => x.value === r)!.long

export const CASE_CLASS_LABEL: Record<CaseClass, string> = {
  SPECIFIED_ADULT_EXPLOITATION_HOLD: 'Specified-adult exploitation hold',
  NON_2165_ESTATE_HOLD: 'Estate hold (not a 2165 hold)',
  ATO_FRAUD_OPS_HOLD: 'Account-takeover ops hold',
  ADULT_65_PLUS_INFO_ONLY: 'Adult 65+ · information only',
}

export const POSTURE_LABEL: Record<Posture, string> = {
  BONE: 'Under review',
  HOLD: 'On hold',
  WARN: 'Action due',
  CLEARED: 'Cleared',
}

// keyed by string: the exam packet carries these as plain strings
export const HOLD_STAGE_LABEL: Record<HoldStage | string, string> = {
  NONE: 'No hold placed',
  INITIAL: 'Hold placed (initial period)',
  INTERNAL_EXTENSION: 'Hold extended (internal review)',
  AGENCY_EXTENSION: 'Hold extended (agency reported)',
  RELEASED: 'Hold released',
}

export const APPLIES_TO_LABEL: Record<string, string> = {
  BROKER_DEALER: 'Broker-dealer',
  INVESTMENT_ADVISER: 'Investment adviser',
  FINANCIAL_INSTITUTION: 'Financial institution',
  FIRM: 'Firm',
}

export const TC_STATUS_LABEL: Record<string, string> = { PENDING: 'notice pending', NOTIFIED: 'notified', SUPPRESSED: 'notice suppressed' }

export const GATE_KIND_LABEL = { CALLBACK: 'Callback', DOCUMENT: 'Document', REVIEW: 'Review', ATTESTATION: 'Attestation' } as const

export const STATUS_LABEL: Record<ObligationStatus, string> = {
  NOT_TRIGGERED: 'Starts at hold',
  OPEN: 'Open',
  DUE_SOON: 'Due soon',
  MET: 'Met',
  SUPPRESSED: 'Suppressed',
  EXPIRED: 'Expired',
}

/** "2:10 PM PT" from formatIsoPT's "Wed Dec 16, 2026 · 2:10 PM PT". */
export const timeOnly = (pt: string) => pt.split(' · ')[1] ?? pt

export const bdLeft = (due: number, scrub: number) => {
  const d = due - scrub
  return d > 0 ? `${d} bd left` : d === 0 ? 'Due today' : `${-d} bd past`
}

export const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
