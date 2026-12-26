# Security policies and procedures

**Drafted 2026-12-15. Decisions recorded 2026-12-17.**

**Adopted by:** Mark Goho for Elephantine LLC (operating DoulaCloud) **on:** 2026-12-17 **Effective:** 2026-12-17

These are the written policies 45 CFR 164.316(a) requires of a business associate, for the electronic protected health information (ePHI) DoulaCloud holds for a Practice that is a covered entity. They apply to every Practice's data alike. They rest on the [risk analysis](risk-analysis.md); a risk it records is answered here or in its management plan.

"DoulaCloud" means Elephantine LLC's service. "The founder" is its one member (ADR-0049). "Agent" means an AI agent the founder runs; it holds no access of its own.

## P1. Security official (164.308(a)(2))

The founder is the security official and the privacy contact. He is responsible for developing, implementing and reviewing every policy here. He is also the only workforce member, so sections that ask for separation of duties instead say which technical control stands in for a second person.

**Backup (decided 2026-12-17):** none is named. If the founder is unavailable for more than a day, the away notice in ADR-0049 applies. The risk analysis records this as an accepted gap.

## P2. Risk analysis and management (164.308(a)(1)(ii)(A), (B))

- The [risk analysis](risk-analysis.md) is reviewed once a year, before any new system holds ePHI, after any incident, and when a vendor or its terms change. Each review is a dated commit.
- Each finding is fixed or accepted in writing, with a date.
- A new service the build uses is checked against Google's covered-products list before it touches ePHI (#3461, "PHI boundary"), and a new vendor goes through the [vendor check](vendor-check.md) first.

## P3. Sanctions (164.308(a)(1)(ii)(C))

The workforce is one person. The sanction for a workforce member who breaks these policies is removal of access and, for an agent, removal of the credential or tool it misused, recorded in the incident record. If the founder ever engages a person for named work (ADR-0049), she signs these policies first, and the sanction is end of engagement and revocation.

## P4. Information system activity review (164.308(a)(1)(ii)(D))

- **Application audit trail:** every state change records who and when in the Activity log (ADR-0022); operator acts record an `operator_acts` row (ADR-0062); sign-in and recovery events record person-scoped auth events (ADR-0026).
- **Weekly review (founder):** uptime and alert history (`terraform/monitoring.tf`), failed-login and rate-limit signals, outbox failures, and Cloud Audit logs for `iam.googleapis.com` and `cloudsql.googleapis.com` changes. A review is recorded as one line: date, what was looked at, anything found.
- **Anything unusual becomes an incident** under the [breach procedure](breach-procedure.md).

## P5. Workforce access (164.308(a)(3), (a)(4))

- **Least access, by role.** The API runs as `doula-api-runtime@`, the ops app as `doula-ops-runtime@`, deploys as `github-action-733741680@`, drift checks as `terraform-plan@`. Each holds only the grants in `terraform/`; a grant added by hand is a red `plan` (ADR-0034).
- **Database roles.** `app_runtime_login`, `ops_runtime_login` and `site_builder_login` each belong to one role and never to `cloudsqlsuperuser`. The check in `docs/infrastructure.md`, "Verifying the logins", runs after any login change and before launch.
- **Clearance and termination.** The founder holds the standing `roles/owner`. A person engaged for named work gets a time-boxed, narrowest-role grant and a dated line in the weekly review record (P4), and the grant is removed the day the work ends. An operator login is disabled in the operators tenant its `operator_sessions` rows deleted and its connector key turned off when the person leaves.
- **Agents.** An agent works through the founder's session or a service identity named above. No agent holds a production credential in a prompt, a file in the repo, or a scratch file. Production writes happen only by the paths ADR-0034 allows.

## P6. Access control for the application (164.312(a), (d))

- **Unique identity.** Every Staff member and operator has their own login. A Client signs in by her own link and code (ADR-0026).
- **Second factor.** Staff use TOTP, never SMS. Operators are in a tenant where TOTP is mandatory with a password; since 2026-12-25 an operator may use a passkey instead, which always asks for the face, fingerprint or device PIN and so is multi-factor under NIST SP 800-63B-4 (ADR-0062). **Decided 2026-12-17 (R-6), built (#3717):** a Practice that has sent an eligibility check or claim requires TOTP for every Staff member, enforced on the server as a block with no Owner override, from the first transaction on. The per-Practice "require MFA for all staff" switch (ADR-0026) stays for every other Practice; the settings screen shows the billing requirement as set automatically and offers no switch to turn it off.
- **Sessions.** Opaque random token, HttpOnly `__session`, 12 hours renewed on use, ended by a row delete (ADR-0004). A password reset ends every session.
- **Automatic logoff** is the 12-hour idle-renewed session above. Emergency access to ePHI during a Cloud SQL or API outage is by the restore path in P10, run by the founder.
- **Encryption at rest** is Google's default for Cloud SQL, Cloud Storage and backups (a Google-managed key). Customer-managed keys are not used; the risk analysis records this as accepted unless the founder decides otherwise.

## P7. Transmission security (164.312(e))

- Every browser path is TLS. The BFF is reached only over HTTPS. The app and ops are served by Cloud Run behind an Application Load Balancer, not by Firebase Hosting (R-1, #3716, live since 2026-12-19).
- No page tells another origin its path or query (#4012). The app and ops send `Referrer-Policy: no-referrer`, so a request to our own origin does not name its page either, and the request log does not hold it. The marketing site sends `strict-origin-when-cross-origin`.
- A page of the app or ops runs only our own scripts and, in the app, Stripe's (#4702). `app/contentSecurityPolicy.ts` lists what a page may load and call, and no other site may draw one in a frame. A new outside service a page calls is added there, or the browser refuses it.
- Cloud SQL requires a trusted client certificate (`terraform/cloud_sql.tf`).
- Mailgun uses opportunistic TLS and carries no content, so nothing in the message is ePHI (ADR-0012).
- Stedi traffic is HTTPS and JSON only. DoulaCloud never builds or parses X12 (research, "The line that keeps it so"). That is a rule, not a preference: it keeps DoulaCloud a business associate and not a clearinghouse.
- **Content rule for outbound ports** (R-8): no Client name, Practice name, member ID, claim or remittance data to Mailgun, Web Push, GitHub or Stripe. The ports have no free-text parameter for it, and a test per port fails when ePHI is passed.

## P8. Integrity and audit controls (164.312(b), (c))

- ePHI is changed only through the BFF, which writes the Activity entry in the same transaction as the change (ADR-0022).
- **Reads of private details** (#3995, built 2026-12-23). Reading a sealed or claim-carried value writes a `sealed_reads` row in the same transaction, so the value is not returned unless the row is written. The row says who read it, when, whose record, where in the product and which fields. It never holds the value.
  - **What is recorded:** a Client's notes; a Payer's member ID and sex, on screen, in a coverage check and in a Claim; the records held after an Erasure; a payer's returned files; the sealed facts in an Activity list; and each Client whose values are in a Practice's archive. Where no Staff member asked, as when a queued Claim is sent, the reader is DoulaCloud.
  - **What counts as one read:** one request, for one Client, in one place. An Activity list is one row a day for each reader, Client and set of fields.
  - **What is not recorded:** the ordinary Client record (name, contact details, dates), which every Staff member who may open it uses all day, and a screen redrawn from the device's own copy.
  - **Who reads it:** the Practice's Owner, on the Client's Details, for all fields or one. The founder reads it through database administration during an incident (P11), and ops has no screen for it.
  - **How long:** six years from the read (164.316(b)(2)(i)), then a scheduled sweep deletes it. No Staff member can change or delete a row. It survives a Client's Erasure and a Practice's Deletion, and the Practice's archive carries it as `sealed_read.csv`.
- Schema changes are goose migrations reviewed on a pull request and applied on a trunk push only.
- Database backups are the integrity fallback (P10). The weekly review in P4 is the audit review.

## P9. Awareness and reminders (164.308(a)(5))

The founder re-reads these policies and the breach procedure at each annual review. Reminders for the founder's own workstation: current OS and browser updates; full-disk encryption on; screen lock; no ePHI on a workstation or in a scratch file, a screenshot, a ticket, a PR, a chat transcript or a commit. Synthetic data only outside production (ADR-0034's local stack, Stedi sandbox). Malware protection is the OS's own, kept on. Password management: the founder's password manager holds every vendor login; Google account has 2-step verification and recovery codes stored apart from the laptop.

A ticket, PR or transcript that does contain a real person's data is an incident (P11).

## P10. Contingency plan (164.308(a)(7))

- **Data backup:** daily automated Cloud SQL backups, 7 retained, plus point-in-time recovery for 7 days; `retain_backups_on_delete` keeps backups after an instance is gone (`docs/infrastructure.md`, "Recovery point"). Attachments live in `doula-cloud-attachments`, which keeps a deleted or overwritten object in soft delete for 7 days (`soft_delete_policy`, 604,800 seconds, `terraform/storage.tf`), matching the backup window; a deleted object is restorable within that window (`gcloud storage restore`). A deleted object therefore leaves a copy for up to 7 days, the same limitation as backups (R-11), and the Terms' return-or-destroy clause covers it. `doula-cloud-site-data` has no soft delete or versioning. A test restore on 2026-12-25 took 2.2 seconds and gave back the same bytes (#3718).
- **Disaster recovery:** restore Cloud SQL to a new instance from a backup or a moment inside 7 days, point the DSN secrets at it, redeploy. A point-in-time clone drill ran on 2026-11-01 and took 26 min 10 s (#2363). Restoring a deleted object is from the bucket's 7-day soft-delete window.
- **Emergency mode:** the service is one region and one founder. In an outage the Practice's own records are the Practice's export (ADR-0048); Claims have a filing window shown in the product. Nothing here promises round-the-clock recovery (ADR-0049).
- **Testing:** a restore drill once a year, dated in the review record.
- **Criticality:** Cloud SQL, Cloud Run, Identity Platform and Cloud Storage are required for any use; Mailgun, Web Push and Stedi degrade a feature, not the record.

## P11. Security incident procedures (164.308(a)(6))

Any suspected unauthorized access, use, disclosure, modification or destruction of ePHI, any lost credential, and any outage that may have exposed data is a security incident. The [breach procedure](breach-procedure.md) is the response and reporting procedure. The BAA with each Practice promises it.

## P12. Facility and device controls (164.310)

- **Facilities:** Google's data centers under its BAA. DoulaCloud has no office or server room.
- **Workstations (164.310(b), (c)):** the founder's laptops and WSL host are the only ones. Full-disk encryption, a lock timeout, no shared use.
- **Device and media (164.310(d)):** ePHI is never put on removable media. A workstation that is sold or disposed of is wiped, and its gcloud and GitHub sessions are revoked first.

## P13. Vendors and subcontractors (164.308(b), 164.502(e)(1)(ii))

No ePHI goes to a vendor without a written agreement that meets 164.504(e), or a documented reason none is needed. The [vendor check](vendor-check.md) is the register. The sole exceptions are the content-free and amount-only channels it lists. A subcontractor BAA is signed by Elephantine LLC, not by the founder personally.

**Stripe's card security, once a year** (PCI DSS 12.8.4 and 12.8.5). *Drafted 2026-12-26, for the founder to confirm.* The yearly review in P2 also downloads Stripe's current PCI attestation and its Responsibility Matrix from the Stripe Dashboard, and records the date of each.

## P14. Changes, new features and data lifecycle

- Every feature carries the cross-cutting expectations in `CLAUDE.md` (audit trail, security, performance); a feature that adds an outbound channel or a field that carries ePHI updates the risk analysis in the same pull request.
- **Vulnerabilities** (PCI DSS 6.3.1 and 6.3.3, for the page that shows Stripe's card form; [#4688](https://github.com/markgoho/doula-cloud/issues/4688)). *Drafted 2026-12-26, for the founder to confirm.* Findings come from Dependabot's security alerts on this repository and from the notices of a vendor the service uses. Each one keeps the rank its advisory gives it: critical, high, medium or low. One with no rank is treated as high until it is read. A fix for a critical one is live within a month of its release, and so is a high one's when the code it is in runs in the service. The others go in with the next update of that dependency. One that is not fixed is accepted in writing, as P2 says.
- **Return or destruction** at the end of a Practice (164.504(e)(2)(ii)(J)): ADR-0048's archive is the return; ADR-0031's erasure cascade is the destruction, and for a Practice whose Owner accepted the agreement it takes the records of care too ([#4696](https://github.com/markgoho/doula-cloud/issues/4696)), with the exceptions the Practice BAA names (backups for up to 7 days; the claim-carried fields held under #1094 until the payer's retention period ends).
- **Requests from a Practice:** access, amendment and an accounting of disclosures (164.524, 164.526, 164.528) are met through the product. The access deadline in the 2026 amendment (91 FR 74848) is **15 calendar days**, effective 2027-01-19, compliance 2027-07-19; the Practice BAA is written to it from the start (research file).

## P15. Evaluation (164.308(a)(8)) and documentation (164.316)

- Once a year and after any significant change, the founder evaluates whether these policies still meet the Security Rule and records the review in a dated commit.
- Policies and records are kept in this repository for six years from creation or last effective date (164.316(b)(2)(i)); they are available to the founder, who is the only person who implements them (164.316(b)(2)(ii)).
- Each policy change is a pull request; the git history is the version record (164.316(b)(2)(iii)).

## What is not here yet

- The changes the [log review](log-review.md) leaves open, listed in the risk analysis under R-9.
