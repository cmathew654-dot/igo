import type { AdapterMode, IdentitySignalAdapter, IdentitySignalFields, IdentitySignalRequest, IdentitySignalResponse } from '../types'
import { CASES } from '../fixtures/cases'

const PROVIDER = 'Identity check service'
const OFFLINE_FIELDS: IdentitySignalFields = {
  risk_band: 'UNKNOWN',
  phone_tenure_days: null,
  email_age_days: null,
  carrier_swap_flag: null,
  voip_flag: null,
  sim_swap_indicator: null,
  device_geo_mismatch: null,
  beneficiary_entity_match: null,
  trusted_contact_risk_overlap: null,
  synthetic_id_score: null,
  explain_codes: ['ADAPTER_TIMEOUT'],
}
const LATENCY_MS = { ANOMALY: 412, CLEAN: 238, OFFLINE: 2500 } as const

/** Pure synchronous stand-in for the identity signal so unvisited cases match live adapter output. */
export function signalFor(req: IdentitySignalRequest, mode: AdapterMode): IdentitySignalResponse {
  const fields = mode === 'OFFLINE' ? OFFLINE_FIELDS : CASES[req.case_id].signal_payloads[mode]
  return {
    ...fields,
    explain_codes: [...fields.explain_codes],
    provider: PROVIDER,
    status: mode === 'OFFLINE' ? 'TIMEOUT' : 'OK',
    latency_ms: LATENCY_MS[mode],
    request_id: req.request_id,
  }
}

/** Deterministic stand-in for the identity signal; resolves at once (latency is reported, never waited). */
export const mockAdapter: IdentitySignalAdapter = {
  provider: PROVIDER,
  async request(req, mode): Promise<IdentitySignalResponse> {
    return signalFor(req, mode)
  },
}
