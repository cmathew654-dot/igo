// Practitioner-grade verification checklists keyed by MatrixCell.id (human gates + active statutory duties).
// Rule tags strictly separate statutory/SRO requirements from firm WSP / operational controls.

export interface CheckItem {
  id: string
  label: string
  rule: string
}

export interface GateChecklistSpec {
  heading: string
  notePlaceholder: string
  items: CheckItem[]
}

export const GATE_CHECKLISTS: Record<string, GateChecklistSpec> = {
  // ===== C01 · Arthur Halstead — Third-Party Wire / Elder Exploitation Hold =====
  'gate-callback_pre_change_phone': {
    heading: 'Pre-change callback verification',
    notePlaceholder: 'Time called (PT), number dialed, client response, and whether recent email/phone changes were authorized…',
    items: [
      { id: 'old-num', label: 'Dialed pre-change phone on file ((415) 555-0142) — never the newly entered number', rule: 'SEC Reg S-ID' },
      { id: 'uncoached', label: 'Confirmed client is speaking freely with no third party coaching or rushing the call', rule: 'FINRA 2165' },
      { id: 'payee-amt', label: 'Verified client recognizes Crestline Advisory LLC (WY LLC, 11d) and exact $185,000 amount', rule: 'FINRA 2090' },
      { id: 'kba', label: 'Verified two non-email/non-SMS knowledge items and asked about the 72h/48h contact changes', rule: 'SEC Reg S-ID' },
      { id: 'retain', label: 'Recorded call time (PT), number dialed, outcome, and reviewer identity for 6-year retention', rule: 'FINRA 4511 · 17a-4' },
    ],
  },
  'gate-tc_disposition': {
    heading: 'Trusted Contact review',
    notePlaceholder: 'Contact attempt details, date/time (PT), or rationale for withholding notice…',
    items: [
      { id: 'on-file', label: 'Confirmed Margaret Halstead (Sister, 18+, on file since 2019) is current on account record', rule: 'FINRA 4512(a)(1)(F)' },
      { id: 'exclude-check', label: 'Assessed whether Trusted Contact may be involved in suspected exploitation (note CRM "nephew" reference)', rule: 'FINRA 2165(b)(1)(B)' },
      { id: 'decision', label: 'Recorded disposition: Notify within 2 bd of hold OR Suppress with written rationale', rule: 'Firm WSP' },
      { id: 'scope', label: 'Limited outreach strictly to contact info, health status, or legal representative — no balance/trade dump', rule: 'FINRA 4512 · Reg S-P' },
    ],
  },
  'gate-principal_review_memo': {
    heading: 'Supervisory principal review',
    notePlaceholder: 'Summary of reasonable-belief basis, escalation decision, and supervisory sign-off notes…',
    items: [
      { id: 'sod', label: 'Reviewer is an independent Registered Principal (Series 24) who did not clear operational callback gates', rule: 'FINRA 2165(c) · Firm WSP' },
      { id: 'basis', label: 'Reviewed reasonable-belief facts: age 78, 72h/48h contact changes, 18.5× median, 11d LLC, structuring check', rule: 'FINRA 2165(b)(1)' },
      { id: 'clocks', label: 'Confirmed earliest-clock deadline (15 bd FINRA / CA § 15630.2 cap) and 2 bd notice schedule', rule: 'FINRA 2165 · CA 15630.2' },
      { id: 'worm', label: 'Archived signed memo, role, and timestamp in WORM / audit-trail storage (6-year floor)', rule: 'FINRA 4511 · 17a-4(f)' },
    ],
  },
  ca15630_2_report_initial: {
    heading: 'California mandated elder-abuse report',
    notePlaceholder: 'Agency contacted, confirmation/case number, intake officer, and call time (PT)…',
    items: [
      { id: 'phone-report', label: 'Submitted immediate phone or confidential online report to county APS, local LE, or DFPI', rule: 'CA WIC § 15630.2(b)' },
      { id: 'ref-num', label: 'Recorded agency name, intake officer, timestamp (PT), and confirmation/reference number', rule: 'FINRA 4511 · 17a-4' },
      { id: 'written-2wd', label: 'Calendared follow-up written report due within 2 working days if reported by phone', rule: 'CA WIC § 15630.2(b)' },
    ],
  },
  finra2165_notify_parties: {
    heading: 'FINRA 2165 authorized-party notice',
    notePlaceholder: 'Delivery channel, recipients notified (or excluded), and timestamp (PT)…',
    items: [
      { id: 'parties-id', label: 'Identified all parties authorized to transact on the account (excluding any suspected party)', rule: 'FINRA 2165(b)(1)(B)' },
      { id: 'notice-sent', label: 'Sent oral or written notice of the temporary hold and reason within 2 business days', rule: 'FINRA 2165(b)(1)(B)' },
      { id: 'archive', label: 'Archived copy/record of notice and delivery timestamp under 6-year retention', rule: 'FINRA 4511 · 17a-4' },
    ],
  },
  finra2165_notify_tc: {
    heading: 'FINRA 2165 Trusted Contact notice',
    notePlaceholder: 'Outreach attempt to Margaret Halstead (or written suppression rationale if withheld)…',
    items: [
      { id: 'tc-check', label: 'Verified Margaret Halstead is not reasonably believed to be involved before disclosing hold', rule: 'FINRA 2165(b)(1)(B)' },
      { id: 'tc-sent', label: 'Notified Trusted Contact within 2 bd — or logged written suppression rationale (Firm WSP)', rule: 'FINRA 2165(b)(1)(B)' },
      { id: 'tc-log', label: 'Retained dated outreach record / suppression memo for 6 years', rule: 'FINRA 4511 · 17a-4' },
    ],
  },
  ca15630_2_notify_parties: {
    heading: 'CA § 15630.2 written party notice',
    notePlaceholder: 'Written notice delivery method, mailing/email address verified, and date sent…',
    items: [
      { id: 'ca-written', label: 'Prepared written delay notice citing § 15630.2 (excludes any party suspected of abuse)', rule: 'CA WIC § 15630.2' },
      { id: 'ca-sent', label: 'Dispatched written notice within 2 business days of placing the delay', rule: 'CA WIC § 15630.2' },
      { id: 'ca-ret', label: 'Archived notice copy and dispatch timestamp', rule: 'FINRA 4511 · 17a-4' },
    ],
  },
  ca15630_2_notify_agencies: {
    heading: 'CA § 15630.2 agency notices',
    notePlaceholder: 'Confirmation numbers for APS, local law enforcement, and DFPI…',
    items: [
      { id: 'aps', label: 'Notified county Adult Protective Services (APS) within 2 business days of delay', rule: 'CA WIC § 15630.2' },
      { id: 'le-dfpi', label: 'Notified local law enforcement and California DFPI within 2 business days', rule: 'CA WIC § 15630.2' },
      { id: 'log', label: 'Logged confirmation/docket reference and timestamps (PT) for all three agencies', rule: 'FINRA 4511 · 17a-4' },
    ],
  },
  ca15630_2_written_report: {
    heading: 'CA § 15630.2 written follow-up report',
    notePlaceholder: 'Written report submission confirmation, agencies sent to, and date filed…',
    items: [
      { id: 'wd2', label: 'Filed written report within 2 working days of the initial phone report', rule: 'CA WIC § 15630.2(b)' },
      { id: 'all3', label: 'Sent to county APS, local law enforcement, and DFPI (not bank-only SOC 342 form)', rule: 'CA WIC § 15630.2(b)' },
      { id: 'retain', label: 'Retained filed report copy and submission receipts for 6 years', rule: 'FINRA 4511 · 17a-4' },
    ],
  },

  // ===== C02 · Evelyn Morales — Deceased-Owner IRA, Contested Beneficiary =====
  'gate-death_certificate': {
    heading: 'Death certificate verification',
    notePlaceholder: 'Certificate serial/state, date of death, post-death activity check, and freeze confirmation…',
    items: [
      { id: 'certified', label: 'Certified copy on file with county/state raised seal or verifiable vital-records barcode (no uncertified scan)', rule: 'Firm WSP' },
      { id: 'identity-match', label: 'Full legal name, SSN/TIN last-4, and date of death match the IRA account master record', rule: 'FINRA 4512 · 2090' },
      { id: 'post-death', label: 'Flagged date of death vs. any post-death trades, ACHs, or pending RMDs; account frozen to new instructions', rule: 'FINRA 2090 · Firm WSP' },
      { id: 'archive', label: 'Legible image indexed and retained under 6-year books-and-records schedule', rule: 'FINRA 4511 · 17a-4' },
    ],
  },
  'gate-letters_testamentary': {
    heading: 'Letters testamentary & executor authority',
    notePlaceholder: 'Probate court county, docket number, issue date, executor name, and estate EIN…',
    items: [
      { id: 'court-seal', label: 'Court-issued Letters Testamentary or Administration with clerk seal and docket number', rule: 'FINRA 2090' },
      { id: 'freshness', label: 'Issuance date is current (typically ≤ 60–90 days per custodian acceptance policy)', rule: 'Firm WSP' },
      { id: 'exec-ein', label: 'Named executor/personal representative verified by gov ID alongside estate EIN (Form W-9 / SS-4)', rule: 'FINRA 4512 · CIP' },
      { id: 'no-limit', label: 'Confirmed no temporary restriction, bond deficiency, or court hold limiting IRA distribution authority', rule: 'FINRA 2090' },
    ],
  },
  'gate-beneficiary_claim_form': {
    heading: 'Beneficiary designation & claim review',
    notePlaceholder: 'Claimant vs. 2021 custodian designation notes, spousal consent check, and tax/RMD flag…',
    items: [
      { id: 'non-probate', label: 'Pulled 2021 custodian beneficiary designation — non-probate contract generally overrides a later will absent court order', rule: 'FINRA 2090 · Plan Doc' },
      { id: 'conflict-check', label: 'Reconciled Carlos Morales (sibling, 100% primary) vs. Estate claimant; checked CA community-property / spousal consent', rule: 'Firm WSP · CA Law' },
      { id: 'msg-kyc', label: 'Collected notarized or Medallion-guaranteed claim form, gov ID, and W-9 for every claimant payee', rule: 'FINRA 4512 · Firm WSP' },
      { id: 'tax-rmd', label: 'Flagged decedent year-of-death RMD status and the beneficiary payout rule (10-year rule; annual RMDs continue if she was past her required beginning date)', rule: 'Firm WSP' },
    ],
  },
  'gate-counsel_review_memo': {
    heading: 'Legal / counsel conflict opinion',
    notePlaceholder: 'Counsel name, opinion date, payee determination, and interpleader / release terms…',
    items: [
      { id: 'opinion', label: 'Signed written opinion from Legal/Compliance resolves the 2021 beneficiary designation vs. 2024 will conflict', rule: 'FINRA 3110 · Firm WSP' },
      { id: 'interpleader', label: 'Evaluated competing-claim exposure (interpleader deposit vs. joint release / indemnification agreement)', rule: 'Firm WSP' },
      { id: 'payee-lock', label: 'Confirmed exact approved payee registration, EIN/TIN, and hold-harmless terms before payout', rule: 'FINRA 2090' },
      { id: 'archive', label: 'Retained signed counsel memo and principal review link for 6 years', rule: 'FINRA 4511 · 17a-4' },
    ],
  },

  // ===== C03 · Priya Nair — Full ACAT-out, Account Takeover =====
  'gate-callback_prior_phone': {
    heading: 'Pre-change callback verification',
    notePlaceholder: 'Call time (PT), prior phone dialed, verification outcome, and client statement on Reno move/ACAT…',
    items: [
      { id: 'old-num', label: 'Dialed prior verified phone ((408) 555-0117) — never the 2-day VoIP number ((628) 555-0173)', rule: 'SEC Reg S-ID' },
      { id: 'confirm-req', label: 'Asked directly whether client authorized the email, mobile, Reno NV address change, and full ACAT-out', rule: 'FINRA 2090 · Reg S-ID' },
      { id: 'flags', label: 'Addressed carrier-swap, VoIP, and device-geo mismatch alerts explicitly on the call', rule: 'SEC Reg S-ID' },
      { id: 'log', label: 'Documented timestamp (PT), verification items passed, and client statement', rule: 'FINRA 4511 · 17a-4' },
    ],
  },
  'gate-loa_signature_verification': {
    heading: 'ACAT LOA / TIF signature check',
    notePlaceholder: 'Comparison result vs. specimen on file, Medallion request status, or discrepancy notes…',
    items: [
      { id: 'specimen', label: 'Compared LOA/TIF signature side-by-side against original new-account specimen signature', rule: 'FINRA 11870 · Firm WSP' },
      { id: 'title-tin', label: 'Verified account title, SSN/TIN, and account number match delivering firm records exactly', rule: 'FINRA 11870(d)(3)' },
      { id: 'msg', label: 'For mismatch: required Medallion Signature Guarantee (MSG) or wet-ink re-execution — never waived', rule: 'Firm WSP' },
      { id: 'recv-tif', label: 'Checked receiving BD TIF submission details match the signed client LOA', rule: 'FINRA 11870' },
    ],
  },
  'gate-acat_reclaim_desk': {
    heading: 'ACATS / reclaim desk coordination',
    notePlaceholder: 'NSCC control #, desk rep contacted, reject/reclaim reason code, and time notified (PT)…',
    items: [
      { id: 'window', label: 'Escalated inside the ACAT 1-bd validation / 3-bd delivery timeline before settlement', rule: 'FINRA 11870(b)-(e)' },
      { id: 'hold-code', label: 'Took the ACATS exception within 1 bd for the signature/fraud mismatch and staged the reject/reclaim reason code; placed a firm fraud hold', rule: 'FINRA 11870(d)(3) · Firm WSP' },
      { id: 'recv-bd', label: 'Notified receiving BD fraud desk on recorded line; blocked residual/partial sweeps', rule: 'Firm WSP' },
      { id: 'nscc-log', label: 'Recorded NSCC control number, desk contact, and timestamp (PT)', rule: 'FINRA 4511 · 17a-4' },
    ],
  },
  'gate-principal_review': {
    heading: 'Supervisory principal ATO review',
    notePlaceholder: 'Remediation summary, credential reset confirmation, and approve vs. reject decision…',
    items: [
      { id: 'sod', label: 'Independent Series 24 principal reviewed ATO indicators and operational callback evidence', rule: 'FINRA 3110' },
      { id: 'hardening', label: 'If unauthorized: confirmed login locked/reset, MFA enforced, and original contact info restored', rule: 'SEC Reg S-ID' },
      { id: 'archive', label: 'Archived supervisory determination and linked audit log for 6 years', rule: 'FINRA 4511 · 17a-4(f)' },
    ],
  },

  // ===== C04 · David & Linda Chen — Real-Estate Closing Escrow Wire =====
  'gate-escrow_callback': {
    heading: 'Independent escrow callback verification',
    notePlaceholder: 'Public directory number called, escrow officer name/title, file #, ABA/account match, and time (PT)…',
    items: [
      { id: 'dir-lookup', label: 'Obtained First American Title phone from public directory — never from emailed wire instructions', rule: 'SEC Reg S-ID · Firm WSP' },
      { id: 'wire-match', label: 'Confirmed escrow file #48291, buyers (David & Linda Chen), ABA routing, account #, and $310,000 exact amount', rule: 'Firm WSP' },
      { id: 'crm-match', label: 'Matched request against prior CRM note (Nov 6, 2026) documenting December home closing', rule: 'FINRA 2090' },
      { id: 'no-delta', label: 'Verified zero email/phone/address changes in prior 180 days; logged officer name, phone, and time (PT)', rule: 'FINRA 4511 · 17a-4' },
    ],
  },
}
