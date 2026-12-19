# Statute verification: igo build spec statutory table

Retrieved on: 2026-12-18 (all sources below). Primary sources only for verdicts.

## Divergences from spec

1. **WIC § 15630.1 does not cover broker-dealers or RIAs.** Its "financial institution" means only FDIC depository institutions, their institution-affiliated parties, and credit unions. BDs and IAs report under **§ 15630.2(b)**, which uses the same clock but has different recipients: a written report goes to **APS AND local law enforcement AND DFPI**, all three. SOC 342 is the § 15630.1 bank form.
2. **§ 15630.2 delay clock:** written notice to authorized parties and notice to APS, law enforcement and DFPI are both due **within 2 business days after the delay**. The delay expires at **15 business days**, or at **25 business days from the first delay** if APS, law enforcement or DFPI asks for an extension. A court may extend it further on petition, and the firm itself may file that petition. The firm cannot self-extend. Early release requires the firm to consult all three agencies and receive no objection.
3. **FINRA 4512:** the Trusted Contact retention is **six years after update / six years after account closure** (SM .01). The "2 yrs easily accessible" figure has no source in 4512, and the 17a-4 easily-accessible rules do not reach TC data (TC is not a 17a-3(a)(17) item). The "non-disclosure carve-out" sits in **Rule 2165(b)(1)(B)**, not in 4512.
4. **FINRA 2165** matches the spec on 65+/18+ impairment, transactions since 2022-03-17, 2 bd notice, and 15 + 10 + 30 = 55 bd. Two gaps: (d) does **not** expressly require "logging the rationale when suppressing notice", and the rule does **not** define "business day".
5. **Calendar:** the spec's 10-holiday list is the NYSE list. The NYSE and Fed calendars differ on **2026-04-03, 2026-07-03, 2026-10-12, 2026-11-11, 2027-03-26, 2027-06-18, 2027-10-11, 2027-11-11 and 2027-12-24**, so the spec has to pick one calendar or use the union.

---

## 1. FINRA Rule 2165 (Financial Exploitation of Specified Adults)

**Verdict vs spec: MATCHES on definitions, scope and the 15/+10/+30 structure. DIFFERS on two details:**
- (a) Rule 2165(d) lists the notifications that must be recorded. It does not, in the fetched text, separately require a written rationale for *withholding* notice. If the spec requires a rationale log, that is a firm control layered on top of the rule.
- (b) "Business day" is not defined in Rule 2165.

- **Specified Adult (a)(1):** "a natural person age 65 and older" or a natural person "age 18 and older who the member reasonably believes has a mental or physical impairment" that renders the person unable to protect their own interests.
- **Scope:** "A member may place a temporary hold on a disbursement of funds or securities from the Account of a Specified Adult". The 22-05 amendments added transactions in securities. Reg Notice 22-05: "The amendments to Rule 2165 become effective March 17, 2022", and they "permit member firms to place temporary holds on securities transactions as well." (Rule originally adopted under SR-FINRA-2016-039, effective Feb 5, 2018. Amended under SR-FINRA-2021-016, effective Mar 17, 2022.)
- **Notification (b)(1)(B):** notice orally or in writing (electronic allowed) "not later than two business days after the date that the member first placed the temporary hold". Recipients are all parties authorized to transact business on the Account and the Trusted Contact Person(s).
  - Carve-out for authorized parties: "unless a party is unavailable or the member reasonably believes that the party has engaged" in the suspected exploitation.
  - Carve-out for the Trusted Contact Person: "unless the Trusted Contact Person is unavailable or the member reasonably believes" the TCP has engaged in the exploitation.
- **Internal review (b)(1)(C):** "The member immediately initiates an internal review of the facts and circumstances".
- **(b)(2):** "The temporary hold authorized by this Rule will expire not later than 15 business days after the date that the member first placed the temporary hold", unless a state regulator, agency or court terminates or extends it, or the member extends it under (b)(3).
- **(b)(3):** the hold "may be extended by the member for no longer than 10 business days" following the date in (b)(2). The only condition is that the internal review supports the member's reasonable belief.
- **(b)(4):** the hold "may be extended by the member for no longer than 30 business days" following the date in (b)(3). Two conditions must **both** hold:
  - the internal review supports the reasonable belief, AND
  - the member "has reported or provided notification of the member's reasonable belief to a state regulator" or agency of competent jurisdiction, or to a court of competent jurisdiction.
  - The +30 runs from the **end of the +10 period**, which makes the self-extension maximum 15+10+30 = **55 business days**. Reg Notice 22-05 describes it as "an additional 30 business days, beyond the current maximum of 25 business days". A state regulator, agency or court may still terminate or extend the hold.
- **(c):** written supervisory procedures must identify "the title of each person authorized to place, terminate or extend a temporary hold". That person must be in a supervisory, compliance or legal role.
- **(d) Records:** "Members shall retain records related to compliance with this Rule, which shall be readily available to FINRA, upon request." The listed records are:
  - the request and the hold;
  - the reasonable-belief finding;
  - the name and title of the person who authorized the hold;
  - the (b)(1)(B) notifications;
  - the internal review;
  - the reasons for and support of any extension, including communications with the regulator, agency or court.
  
  No retention period is stated in (d). The 6-year default comes from FINRA 4511(b) (see item 2/3).
- **Business day:** not defined in Rule 2165.
- Sources: https://www.finra.org/rules-guidance/rulebooks/finra-rules/2165 and https://www.finra.org/rules-guidance/notices/22-05. Effective 2022-03-17. Retrieved 2026-12-18.

**Clock parameters to encode (2165):**
- `notify_2165` = 2 business days, anchored on the date the hold was first placed
- `hold_initial` = 15 business days, anchored on the date the hold was first placed
- `hold_ext1` = up to 10 business days, anchored on the end of `hold_initial` (cumulative 25). Gate: internal review supports the belief.
- `hold_ext2` = up to 30 business days, anchored on the end of `hold_ext1` (cumulative 55). Gate: internal review supports the belief AND the firm has reported to a state regulator, agency or court.
- A regulator, agency or court can terminate or extend the hold at any time. That case is uncapped by the rule.

## 2. FINRA Rule 4512(a)(1)(F): Trusted Contact

**Verdict vs spec: DIFFERS.**
- The "reasonable efforts" duty matches.
- Retention matches only in part. The rule says 6 years after the information is updated, and 6 years after closure for the last version.
- "2 yrs easily accessible" is not sourced.
- The non-disclosure carve-out is located in 2165, not 4512.

- **4512(a)(1)(F):** the member must maintain the "name of and contact information for a trusted contact person age 18 or older", subject to SM .06. This does not apply to institutional accounts.
- **SM .06(a):** at account opening the member must disclose in writing (electronic allowed) that it may contact the TCP about possible financial exploitation and to confirm certain customer information.
- **SM .06(b):** the absence of a TCP "shall not prevent a member from opening or maintaining an account for a customer", provided "the member makes reasonable efforts to obtain the name of and contact information for a trusted contact person."
- **SM .06(c):** for accounts subject to SEA Rule 17a-3(a)(17) periodic updates, the member must make reasonable efforts to obtain or update TC information.
- **Retention, SM .01:**
  - "members shall preserve a record of any customer account information that subsequently is updated for at least six years" after the update;
  - for a closed account, the last-updated version (or the original, if never updated) is kept "for at least six years after the date the account is closed."
- **17a-4 linkage:**
  - TC information is **not** among the 17a-3(a)(17) account-record items. The fetched 17 CFR 240.17a-3(a)(17) text has no trusted-contact item, so 17a-4(e)(5) does not govern it.
  - 17a-4(e)(5) is "until at least six years after the earlier of the date the account was closed or the date on which the information was collected, provided, replaced, or updated". It applies to 17a-3(a)(17) data, and (e) requires an "easily accessible place" for the whole period.
  - "First two years in an easily accessible place" appears in 17a-4(a) (6-year records) and 17a-4(b) (3-year records). Neither covers TC data.
  - So the "2 yrs easily accessible" piece does **not** come from any rule that reaches TC records.
- **Non-disclosure carve-out:** 4512 has none. The "unavailable / reasonably believed to be engaged in exploitation" carve-out is in FINRA 2165(b)(1)(B). CA WIC 15630.2(h)(1) has a similar "unless the trusted contact person is suspected" carve-out.
- Sources:
  - https://www.finra.org/rules-guidance/rulebooks/finra-rules/4512 (TC amendments effective 2018-02-05; retrieved 2026-12-18)
  - eCFR API, 17 CFR 240.17a-3 and 240.17a-4, current as of 2026-12-01, retrieved 2026-12-18

## 3. FINRA 4511 + SEC Rule 17a-4

**Verdict vs spec: MATCHES.** The 6-year default applies to 2165(d) records, which state no period of their own. One correction: production storage can be **either** WORM **or** the audit-trail system. Both options are lawful since the 2022 amendments.

- **4511(b):** "Members shall preserve for a period of at least six years those FINRA books and records for which there is no specified period". 4511(c): records must be preserved "in a format and media that complies with SEA Rule 17a-4."
- **17a-4(f)(2)(i)(A), audit-trail alternative:** "Preserve a record for the duration of its applicable retention period in a manner that maintains a complete time-stamped audit trail" that includes all modifications and deletions, the date and time of actions, the identity of the actor, and enough to re-create the original.
- **17a-4(f)(2)(i)(B), WORM:** "Preserve the records exclusively in a non-rewriteable, non-erasable format". A firm using (B) must also keep the (f)(3)(iii) audit system for inputs and changes.
- **2022 amendments:** "Electronic Recordkeeping Requirements for Broker-Dealers, Security-Based Swap Dealers, and Major Security-Based Swap Participants", 87 FR 66412 (published 2022-11-03), effective 2023-01-03.
- Sources:
  - https://www.finra.org/rules-guidance/rulebooks/finra-rules/4511
  - eCFR API, 17 CFR 240.17a-4 (current 2026-12-01)
  - federalregister.gov API, document 2022-22670
  - All retrieved 2026-12-18.

## 4. CA WIC § 15630.2 (SB 496, Stats. 2019, Ch. 272)

**Verdict vs spec: DIFFERS on the clock detail. MATCHES on coverage.**

Coverage:
- The statute covers broker-dealers (Corp. Code § 25004) **and** investment advisers (Corp. Code § 25009).
- It is a mandated-reporting statute in its own right (subd. (b)).
- "Qualified individual" is **not** a term in § 15630.2. It comes from the NASAA Model Act.

Spec gaps:
- The spec omits the **agency-requested extension capped at 25 business days from first delay**.
- The spec omits the **court extension (no statutory cap)**, which the firm may petition for.
- The spec omits the **2-business-day written notices**.
- The spec omits that early release requires consulting APS, law enforcement and DFPI and receiving **no objection**.
- The spec's "no FINRA-style self-extension" is correct.

Text and definitions:
- **Definitions (a):**
  - (a)(4): "'Mandated reporter of suspected financial abuse of an elder or dependent adult' means a broker-dealer or an investment adviser."
  - (a)(2): "Broker-dealer" has the meaning in Corp. Code § 25004.
  - (a)(3): "Investment adviser" has the meaning in Corp. Code § 25009.
- **Elder (WIC § 15610.27):** "'Elder' means any person residing in this state, 65 years of age or older."
- **Dependent adult (WIC § 15610.23(a)):** "a person, regardless of whether the person lives independently, between the ages of 18 and 64 years who resides in this state and who has physical or mental limitations that restrict his or her ability to carry out normal activities or to protect his or her rights". Subd. (b) adds 18–64 inpatients of a 24-hour health facility.
- **Reporting (b)(1):** report "by telephone or through a confidential internet reporting tool ... immediately, or as soon as practicably possible. If reported by telephone, a written report shall be sent, or an internet report shall be made ... within two working days to the local adult protective services agency, the local law enforcement agency, and the Department of Financial Protection and Innovation."
  - If the elder lives in a long-term care facility, the report goes to the local ombudsman, local law enforcement and DFPI ((b)(3)).
- **Delay trigger (j)(1)(A):** "They have a reasonable belief, after initiating an internal review of the requested disbursement or transaction and the suspected financial abuse, that the requested disbursement or transaction may result in the financial abuse of an elder or dependent adult." The delay may cover "a requested disbursement from, or a requested transaction involving, an account of an elder or dependent adult or an account to which an elder or dependent adult is a beneficiary".
- **Notice to parties (j)(1)(B):** "Immediately, but no later than two business days after the requested disbursement or transaction is delayed, they provide written notification of the delay and the reason for the delay to all parties authorized to transact business on the account, unless a party is reasonably believed to have engaged in suspected financial abuse of the elder or dependent."
- **Notice to agencies (j)(1)(C):** "Immediately, but no later than two business days after the requested disbursement or transaction is delayed, they notify the local county adult protective services agency, local law enforcement agency, and the Department of Financial Protection and Innovation about the delay."
- **(j)(1)(D):** the firm must provide relevant updates to APS, law enforcement and DFPI. No deadline is stated.
- **Expiry (j)(2):** "Any delay ... shall expire upon either of the following, whichever is sooner:"
  - "(A) A determination by the mandated reporter that the requested disbursement or transaction will not result in financial abuse of the elder or dependent adult provided that the mandated reporter first consults with the local county adult protective services agency, local law enforcement agency, and the Department of Financial Protection and Innovation, and receives no objection from those entities."
  - "(B) Fifteen business days after the date on which the mandated reporter first delayed the requested disbursement or transaction, unless the adult protective services agency, local law enforcement agency, or the Department of Financial Protection and Innovation requests that the mandated reporter extend the delay, in which case the delay shall expire no more than 25 business days after the date on which the mandated reporter first delayed the requested disbursement or transaction, unless sooner terminated by the adult protective services agency, local law enforcement agency, the Department of Financial Protection and Innovation, or an order of a court of competent jurisdiction."
- **Court (j)(3):** "A court of competent jurisdiction may enter an order extending the delay of the requested disbursement or transaction or may order other protective relief based on the petition of the adult protective services agency, the mandated reporter who initiated the delay, or any other interested party." No statutory cap.
- **Self-extension:** none. The only extensions are an agency request (to 25 bd) or a court order.
- **Trusted contact (h)(1):** the firm *may* notify a previously designated TCP "unless the trusted contact person is suspected of the financial abuse."
- **"Business day" / "working day":** neither is defined in § 15630.2.
- **Chaptering and history:**
  - Added by SB 496 (Moorlach), Stats. 2019, Ch. 272: "Approved by Governor September 06, 2019. Filed with Secretary of State September 06, 2019."
  - No urgency clause appears in the digest, so the section took effect 2020-01-01 under the standard January 1 rule.
  - Current history note: "(Amended by Stats. 2022, Ch. 452, Sec. 210. (SB 1498) Effective January 1, 2023.)" That amendment renamed DBO to DFPI.
- **Source and retrieval caveat:**
  - leginfo.legislature.ca.gov returned HTTP 403 / a Cloudflare challenge to direct fetch and curl.
  - The text was therefore read from Internet Archive captures of the official leginfo pages: § 15630.2 captured 2026-01-08, Article 3 captured 2025-11-02, Article 2 (§§ 15610.23, 15610.27) captured 2025-10-02, and the SB 496 bill page captured 2025-06-23.
  - **UNCLEAR only as to any amendment enacted in the 2026 session (effective 2027-01-01).** That could not be checked against live leginfo.

**Clock parameters to encode (15630.2):**
- `report_initial` = immediately / as soon as practicably possible, anchored on knowledge or reasonable suspicion. Phone or confidential internet tool.
- `report_written_after_phone` = 2 **working** days, anchored on the phone report. Goes to APS + local law enforcement + DFPI (LTC case: ombudsman + law enforcement + DFPI).
- `delay_notice_parties` = 2 business days, anchored on delay start. Written. Excludes the suspected party.
- `delay_notice_agencies` = 2 business days, anchored on delay start. Goes to APS + law enforcement + DFPI.
- `delay_expiry` = 15 business days, anchored on delay start (the date first delayed).
- `delay_agency_ext_max` = 25 business days, anchored on delay start. Only on an APS, law enforcement or DFPI request.
- `delay_court_ext` = no statutory cap. Court order only, on petition by APS, the firm or an interested party.
- `early_release` = firm determination + consultation with APS, law enforcement and DFPI + no objection.

## 5. CA WIC § 15630.1 (Financial Elder Abuse Reporting Act of 2005)

**Verdict vs spec: DIFFERS. This section does not apply to a non-bank broker-dealer or a standalone RIA.** Its timing matches the spec, but its recipients are "APS **or** law enforcement", not the three agencies in § 15630.2. BDs and IAs carry the mandated duty under § 15630.2(b) (item 4). Voluntary reporting under § 15631 applies only to persons who are not mandated reporters, so it is not the BD/IA route.

- **(a):** "'mandated reporter of suspected financial abuse of an elder or dependent adult' means all officers and employees of financial institutions."
- **(b) "financial institution" means any of the following:**
  - "(1) A depository institution, as defined in Section 3(c) of the Federal Deposit Insurance Act (12 U.S.C. Sec. 1813(c))."
  - "(2) An institution-affiliated party, as defined in Section 3(u) of the Federal Deposit Insurance Act (12 U.S.C. Sec. 1813(u))."
  - "(3) A federal credit union or state credit union, as defined in Section 101 of the Federal Credit Union Act (12 U.S.C. Sec. 1752), including, but not limited to, an institution-affiliated party of a credit union ..."
- **Plainly:** a non-bank broker-dealer is not covered, and a standalone registered investment adviser is not covered. A BD or IA would fall under this section only if it independently qualifies as an FDIC "institution-affiliated party" of a bank or credit union.
- **Timing (d)(1):** report "by telephone or through a confidential Internet reporting tool ... immediately, or as soon as practicably possible. If reported by telephone, a written report shall be sent, or an Internet report shall be made ... within two working days to the local adult protective services agency or the local law enforcement agency." If the elder lives in a long-term care facility, the report goes to the local ombudsman or local law enforcement ((d)(3)).
- **SOC 342:**
  - CDSS form SOC 342 (6/22), "For Use By Financial Institutions, Report of Suspected Dependent Adult/Elder Financial Abuse".
  - The instructions cite WIC 15630.1: "Officers and employees of financial institutions are mandated reporters".
  - The form says other persons use SOC 341.
  - It does not mention broker-dealers, investment advisers, § 15630.2 or DFPI.
- **§ 15631 (voluntary):** "Any person who is not a mandated reporter under Section 15630, who knows, or reasonably suspects, that an elder or a dependent adult has been the victim of abuse ... may report the abuse to the county adult protective services agency or local law enforcement agency."
- **History note:** "(Amended by Stats. 2017, Ch. 408, Sec. 1. (AB 611) Effective January 1, 2018.)"
- **Source and retrieval:**
  - Live leginfo was blocked (HTTP 403 / Cloudflare). The text was read from Internet Archive captures of the leginfo § 15630.1 page (2023-06-07) and the Article 3 page (2025-11-02). Both show the same Stats. 2017 text.
  - CDSS SOC 342: https://cdss.ca.gov/portals/9/fmuforms/q-t/soc342.pdf
  - Retrieved 2026-12-18.

**Clock parameters to encode (15630.1, bank / credit-union reporters only, not BD/RIA):**
- `report_initial` = immediately / as soon as practicably possible, anchored on knowledge or reasonable suspicion. Phone or confidential internet tool.
- `report_written_after_phone` = 2 **working** days, anchored on the phone report. Form SOC 342 goes to county APS **or** local law enforcement (LTC case: ombudsman or law enforcement).

## 6. SEC Regulation S-ID (17 CFR 248.201–202)

**Verdict vs spec: MATCHES in substance, with one nuance.**

- **Coverage, § 248.201(a):** the rule applies to a FCRA financial institution or creditor that is "(1) A broker, dealer or any other person that is registered or required to be registered under the Securities Exchange Act of 1934", a registered investment company, or "(3) An investment adviser that is registered or required to be registered under the Investment Advisers Act of 1940". Any such entity that offers or maintains covered accounts must have a written Identity Theft Prevention Program (§ 248.201(d)).
- **Red flag, Appendix A, Supplement A, item 19:** "Shortly following the notice of a change of address for a covered account, the institution or creditor receives a request for a new, additional, or replacement means of accessing the account or for the addition of an authorized user on the account."
- **Nuance:**
  - The standard flag is "address change then new access means or authorized user". "Address change then transfer request" is not the exact wording.
  - § 248.202, the change-of-address validation duty, applies only to **card issuers**.
- Source: eCFR API, 17 CFR part 248 subpart C (current 2026-12-01). Retrieved 2026-12-18.

## 7. NYSE vs Federal Reserve holidays, 2026–2027

**Verdict vs spec: DIFFERS.**
- The spec's 10-holiday list equals the NYSE list.
- The Fed / Fedwire calendar adds Columbus Day and Veterans Day.
- The Fed calendar has no Good Friday.
- The Fed does not observe Saturday holidays on the preceding Friday. The Federal Reserve Banks stay open that day; only the Board closes.

**NYSE (closed):**
- 2026: Jan 1, Jan 19, Feb 16, Apr 3 (Good Friday), May 25, Jun 19, **Jul 3** (Independence Day observed), Sep 7, Nov 26, Dec 25.
- 2027: Jan 1, Jan 18, Feb 15, **Mar 26** (Good Friday), May 31, **Jun 18** (Juneteenth observed), **Jul 5** (Independence Day observed), Sep 6, Nov 25, **Dec 24** (Christmas observed).
- No closure on 2027-12-31 for New Year's 2028.
- Early 1:00 pm closes: 2026-11-27, 2026-12-24, 2027-11-26.
- Source: https://www.nyse.com/markets/hours-calendars, retrieved 2026-12-18.

**Federal Reserve Banks / Fedwire (closed):**
- 2026: Jan 1, Jan 19, Feb 16, May 25, Jun 19, Sep 7, **Oct 12** (Columbus), **Nov 11** (Veterans), Nov 26, Dec 25.
  - Jul 4 falls on a Saturday: "the Federal Reserve Banks are open, but the Board of Governors is closed on July 3, 2026".
- 2027: Jan 1, Jan 18, Feb 15, May 31, **Jul 5** (Sunday rule), Sep 6, **Oct 11**, **Nov 11**, Nov 25.
  - Jun 19 and Dec 25 fall on Saturdays, so the Banks are open Fri Jun 18 and Fri Dec 24, and Dec 31, 2027 too.
- General rule: "For holidays falling on Saturday, Federal Reserve Banks and Branches will be open the preceding Friday; however, the Board of Governors will be closed." Also: "For holidays falling on Sunday, all Federal Reserve offices will be closed the following Monday."
- frbservices.org (the Fedwire operator) repeats the Saturday rule: "For holidays falling on Saturday, Federal Reserve Banks and Branches will be open the preceding Friday." Its Fedwire table also shows Independence Day 2026 processing ending Jul 3, 11:30 pm ET.
- Sources: https://www.federalreserve.gov/aboutthefed/k8.htm and https://www.frbservices.org/about/holiday-schedules (page modified 2026-12-14). Retrieved 2026-12-18.

**Dates where the calendars differ:**

| Date | NYSE | Fed Banks / Fedwire | Reason |
|-|-|-|-|
| 2026-04-03 Fri | closed | open | Good Friday |
| 2026-07-03 Fri | closed | open | Jul 4 on Saturday (only the Board is closed) |
| 2026-10-12 Mon | open | closed | Columbus Day |
| 2026-11-11 Wed | open | closed | Veterans Day |
| 2027-03-26 Fri | closed | open | Good Friday |
| 2027-06-18 Fri | closed | open | Juneteenth on Saturday |
| 2027-10-11 Mon | open | closed | Columbus Day |
| 2027-11-11 Thu | open | closed | Veterans Day |
| 2027-12-24 Fri | closed | open | Christmas on Saturday |

2027-07-05 Mon (Jul 4 on Sunday) is closed on both calendars. 2027-12-31 is open on both.

## 8. NASAA Model Act to Protect Vulnerable Adults from Financial Exploitation (adopted 2016-01-22)

**Verdict: reference only.** CA § 15630.2 tracks this model's 15/25-day structure but anchors the clock on the delay date, not the request date.

- **Delay periods, § 7:**
  - Written notice to authorized parties and notice to the Agencies within "two business days after the requested disbursement".
  - Internal-review results reported to the Agencies "within seven business days after the requested disbursement".
  - The delay expires at "fifteen business days after the date on which the broker-dealer or investment adviser first delayed disbursement", or "no more than twenty-five business days" after that date if an Agency requests an extension.
  - A court may extend further on petition (§ 7(3)).
  - The model covers disbursements only, not transactions.
- Source: https://www.nasaa.org/wp-content/uploads/2011/07/NASAA-Model-Seniors-Act-adopted-Jan-22-2016.pdf, retrieved 2026-12-18.
