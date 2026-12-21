# IGO — In Good Order

**Live demo:** [https://cmathew654-dot.github.io/igo/](https://cmathew654-dot.github.io/igo/)

Post-onboarding servicing holds, NIGO third-party wires, contested beneficiaries, and ACAT takeovers usually end up buried in flat, single-account alert queues across separate CRMs. **IGO (In Good Order)** brings Fidelity, Schwab, and Raymond James sample cases into one household-level triage workbench with statutory hold clocks, FINRA-grounded verification checklists, and a tamper-evident audit trail.

## What's inside

- **Cross-CRM operations overview & radar:** Household-level triage across Fidelity, Schwab, and Raymond James with upcoming deadlines and one-click navigation into each case.
- **Four wealth servicing cases (`C01`–`C04`):** Urgent third-party wire, deceased-owner IRA with contested beneficiary, full ACAT-out account takeover, and clean real-estate closing comparison.
- **Dual-regime statutory clocks:** Tracks NYSE business-day deadlines across **FINRA Rule 2165** and **CA WIC § 15630.2** (dual, BD-only, and RIA-only regime switching).
- **FINRA-grounded checklists & gated actions:** Interactive verification checklists paired with typed-reason gating and dual-control reviewer roles (Ops Analyst, Principal S24, CCO).
- **Tamper-evident audit ledger & exam packet:** SHA-256 hash-chained activity log with one-click integrity verification, tamper simulation, and exportable exam packet.

## Local development

```bash
pnpm install
pnpm dev
```

## Verification

```bash
pnpm exec tsc -b
pnpm test
pnpm build
pnpm e2e
```
