# Claim.MD, Office Ally, Availity: what a clearinghouse does, and what DoulaCloud would build

**Checked 2026-12-13**, for [#335](https://github.com/markgoho/doula-cloud/issues/335) and [#809](https://github.com/markgoho/doula-cloud/issues/809). Builds on [`ny-medicaid-claims-route.md`](ny-medicaid-claims-route.md) (#803, checked 2026-09-05) and [`medicaid-doula-fees.md`](medicaid-doula-fees.md) (checked 2026-12-12). Every source below was read on 2026-12-13 unless a line says otherwise.

Two conventions, the same as #803's: **Confirmed** means a primary source says it, and the source is cited. **Inference** means it was reasoned to from a cited source and is not stated anywhere read. A search-result summary, a blog, or a third party's integration guide is a lead, never a cited fact; where only a lead exists, the line says "not read".

## The short version

- A clearinghouse is a company that turns a provider's billing data into the one electronic format the law requires, checks it, sends it to the right insurer over a connection it already holds, and brings the answers back. Its real asset is **thousands of already-working payer connections and the paperwork behind each**, not the software.
- **Office Ally is not free for Medicaid.** Office Ally's own downloadable payer list marks New York Medicaid's claims as Non-Par, enrollment required, "Annual re-certification is required", and marks every state's fee-for-service Medicaid program Non-Par except Utah. Under Office Ally's Data Sheet that is **$44.95 a month per Tax ID and rendering NPI pair** that sends any such claim. This settles #803's first open question, and it settles it the expensive way.
- **Claim.MD and Stedi both sell to software companies like DoulaCloud**, publish their prices, have no per-provider fee, and carry NY Medicaid. Claim.MD also carries all five Monroe County Managed Care plans. Claim.MD has a documented "vendor-managed account" model, and Healthie runs on it today. Stedi is API-first and costs $0.10 to $0.30 a claim with no monthly minimum.
- **Availity is a different kind of thing**: a portal paid for by the health plans that use it, so providers send those plans' claims free. It is the route several plans prefer, Fidelis Care among them, and its developer API needs a sales contract.
- **The founder's hypothesis** that nothing about a clearinghouse is out of reach holds for approval in one state and fails on scale (about 200 payer connections) and on Maryland. The test is in §6.
- **Recommendation (inference), following the founder's 2026-12-13 direction to send claims through a clearinghouse with DoulaCloud owning the interface:** Claim.MD's vendor-managed account model, one account per Practice, DoulaCloud attached as vendor. Stedi is the alternative to price against it. Under either, DoulaCloud does not enroll with any state; the clearinghouse is the trading partner. §7 compares the four candidates.

## 1. A primer, for someone who has never billed insurance

**A claim** is a bill sent to an insurer instead of to the person who got the care. On paper it is the **CMS-1500** form, the red-ink form every professional (non-hospital) provider uses. Electronically it is the **837P**: "P" for professional, "837" for its transaction number in the **X12** standard, a fixed text format that US healthcare has used since the 1990s. Federal law names the 837P as *the* standard for a professional claim: "Health Care Claim: Professional (837), May 2006, ASC X12N/005010X222" (45 CFR 162.1102(b)(2)(iii), https://www.law.cornell.edu/cfr/text/45/162.1102). A doula's New York claim is one of these: the client's Medicaid ID and date of birth, the date of the visit, code T1032 or T1033, diagnosis Z32.2 or Z32.3, a charge, and the doula's NPI. #803 §(g) maps every field.

**HIPAA** is the federal law that sets these formats and protects health information. Under it, three kinds of organization are **covered entities**: "(1) A health plan. (2) A health care clearinghouse. (3) A health care provider who transmits any health information in electronic form in connection with a transaction covered by this subchapter" (45 CFR 160.103, https://www.law.cornell.edu/cfr/text/45/160.103). A doula who sends one electronic claim is a covered entity.

**What a clearinghouse is, legally.** 45 CFR 160.103: "Health care clearinghouse means a public or private entity, including a billing service, repricing company, community health management information system or community health information system, and 'value-added' networks and switches, that does either of the following functions: (1) Processes or facilitates the processing of health information received from another entity in a nonstandard format or containing nonstandard data content into standard data elements or a standard transaction. (2) Receives a standard transaction from another entity and processes or facilitates the processing of health information into nonstandard format or nonstandard data content for the receiving entity." In plain words: anyone who turns a provider's own data into an 837, or turns an insurer's standard reply back into something readable, is a clearinghouse. It is a definition by what you do. There is no federal license, registration or approval to become one (see the hypothesis section for the one state that adds one).

A provider may hand this work to someone else: "A covered entity may use a business associate, including a health care clearinghouse, to conduct a transaction covered by this part" (45 CFR 162.923(c), https://www.law.cornell.edu/cfr/text/45/162.923). A **business associate** is a company that handles protected health information for a covered entity, and the two sign a **BAA** (business associate agreement).

**What a clearinghouse does, practically.** The vocabulary, in the order a claim meets it:

| Term | What it is |
| --- | --- |
| **Payer** | The insurer: a state Medicaid program, a Medicaid **Managed Care** plan (a private insurer the state pays to run Medicaid for its members), or a commercial insurer. |
| **Payer ID** | The short code a clearinghouse uses to route a claim to a payer, e.g. `MCDNY`. Each clearinghouse has its own list. |
| **Trading partner / TPA** | Anyone who swaps electronic files with a payer. The payer signs a **Trading Partner Agreement** with each, and usually tests their files first. |
| **Transaction (EDI) enrollment** | Telling a payer "send this provider's files through this clearinghouse". Separate from the provider's enrollment as a provider (credentialing). Some payers need it for claims; every payer needs it for remittances. |
| **Format translation** | Turning a form, a spreadsheet or JSON (a common web data format) into a valid 837P. |
| **Claim scrubbing / edits** | Checking the claim before it leaves: missing fields, a bad member ID, a code that doesn't fit the payer's rules. Cheaper to catch here than as a denial. |
| **999** | The payer's "your file was readable" (or not) receipt, for the whole batch. |
| **277CA** | The payer's per-claim "accepted into our system" or "rejected" receipt. |
| **835 / ERA** | The **Electronic Remittance Advice**: what the payer paid on each claim, what it denied, and why (as standard reason codes). |
| **EFT** | Electronic Funds Transfer: the money itself, sent straight to the provider's bank. A clearinghouse never holds it. |
| **270 / 271** | An eligibility question ("is this person covered today, and by which plan?") and its answer. For New York doula work this is what says whether a claim goes to eMedNY or to a Managed Care plan (#803 §(e)). |
| **276 / 277** | A claim-status question and its answer. |
| **Par / Non-Par** | A clearinghouse's own price split: a "Par" payer pays the clearinghouse to receive its claims, so sending to it is free; a "Non-Par" payer doesn't, so the provider pays. (Office Ally's Data Sheet uses exactly this split; see §3.) |

A claim's life, then: the doula's data → translated and scrubbed → 837P to the payer over the clearinghouse's connection → 999 → 277CA → days or weeks later an 835, and the money by EFT. A denial on the 835 starts the correct-and-resubmit clock (60 days in New York, two tries, #803 §(i)).

## 2. The moat: what a clearinghouse has that a small software company doesn't

Sorted by whether it is genuinely hard or merely tedious. All confirmed unless marked.

**Genuinely hard (cannot be bought with determination alone):**

1. **Payers that pay the clearinghouse.** A clearinghouse is free to a provider only for payers who pay it. Availity says so directly: "Because these health plans sponsor Essentials, we don't have to charge providers for transactions from those plans" (https://www.availity.com/blog/what-you-need-to-know-about-availity-essentials-plus/). Office Ally's split is the same: Par claims free, Non-Par $44.95 a month per pair (https://cms.officeally.com/products/service-center-data-sheet, revised 06/01/2026). A payer pays a clearinghouse because thousands of its providers already use it. A newcomer cannot have that.
2. **Being where the payer has told its providers to go.** Fidelis Care, one of the five Monroe County plans #809 names, describes electronic submission only through clearinghouses: "Fidelis Care's preferred clearinghouse for electronic claims submission is Availity", plus a free Inovalon portal, or "another clearinghouse", and no direct route (https://fideliscare.org/Provider/Helpful-Tools/Electronic-Transactions). A payer that has chosen clearinghouses as its front door may never sign a direct trading partner agreement with a small new submitter. **Inference:** this is what makes "connect directly to every payer" not just slow but, for some payers, closed.
3. **Maryland's certification.** COMAR 10.25.07 "requires government and private payors that accept electronic health care transactions originating in Maryland to only accept transactions from MHCC-certified EHNs" ("electronic health networks", which the page says are "also referred to as 'clearinghouses'"). Certification lasts two years and "requires a network to be accredited or certified by a nationally recognized organization" covering privacy, business practices, technical performance and security (https://mhcc.maryland.gov/node/1195). Maryland pays doulas (`medicaid-doula-fees.md`). The cost of that accreditation was not found; see Open questions.

**Merely tedious (determination does get you through, one payer at a time):**

4. **Thousands of connections.** Office Ally's payer list carries 5,949 professional-claim rows for 5,211 distinct payer IDs (count of rows with transaction "Professional Claims 837P" in the file downloaded from https://x01.officeally.com/payerlist-download). Claim.MD's published list has 4,184 payers, 3,888 of them taking CMS-1500 claims (https://www.claim.md/payer_list.json). Each one is a trading partner agreement, a connection method, and a test cycle someone already did.
5. **Per-payer enrollment handling.** Each payer has its own forms, signatures and timing. Stedi's own figure: "typically takes 24-48 hours, though it can take up to 30 days for some payers" (https://www.stedi.com/docs/healthcare/transaction-enrollment-faq). Stedi signs enrollment PDFs "on your behalf, when possible", but "the provider must also complete attestation" for CMS (https://www.stedi.com/docs/healthcare/transaction-enrollment). New York needs a notarized, wet-signed certification per provider per submitter, every year (#803 §(a)); Office Ally's list repeats it for `MCDNY`: "Annual re-certification is required."
6. **Testing and certification per payer.** Indiana Medicaid: everyone exchanging data "must be tested and approved by the IHCP before production transmission begins", and billing services and clearinghouses must sign its Trading Partner Agreement (https://www.in.gov/medicaid/providers/business-transactions/electronic-data-interchange-edi-solutions/software-testing-procedures/). eMedNY has its own Provider Testing Environment (#803 §(a) item 6).
7. **Companion guides.** Each payer publishes a "companion guide" saying how it reads the 837: which optional fields it requires, which it rejects. eMedNY's runs to version 3.1.2 (#803 sources). Reading two hundred of these, and noticing when they change, is the job.
8. **Compliance and security.** HIPAA's Security Rule applies to a clearinghouse as a covered entity. Claim.MD advertises HITRUST certification (#803 §(k)). No payer read today demands SOC 2 or HITRUST from a direct submitter; only Maryland's rule demands national accreditation. Availity says its vendor partners "meet its security and information exchange policy requirements", without saying what they are (search-result summary of developer.availity.com; not read).

**What a clearinghouse does *not* have, and DoulaCloud can (inference):** knowledge of doula claims. A clearinghouse checks that a T1032 line is a valid 837P line. It does not know that New York pays eight perinatal visits and one birth per pregnancy, that a visit under 30 minutes is not billable, or that the client switched to a Managed Care plan in April. That is the "helping doulas comply" half of the founder's sentence, and nobody sells it.

## 3. The three vendors

### Claim.MD

**What it sells, to whom.** A web clearinghouse for providers and billing companies, plus an integration path for software vendors: "SFTP for easy batch implementation" and a REST API for real-time transactions, standard X12 5010 837P/837I in, and CSV, Excel and XML as alternatives (https://www.claim.md/services-software-vendors).

**Pricing.** Read from the raw HTML of https://www.claim.md/pricing.html, column by column, because a summarizing fetch misaligned the table:

| Plan | Monthly | Claims included | Extra claim | ERA included | Extra ERA | Eligibility included | Extra eligibility |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Unlimited | $120.00 | Unlimited | (none) | Unlimited | "Charges calculated per claim response (CLP)" | 1,000 | $0.10 to $0.04, tiered |
| Small Volume | $60.00 | 100 | $0.50 | 100 | $0.50 | 100 | $0.50 |
| Basic | $30.00 | none | $0.30 | none | $0.30 | none | $0.30 |

Setup fee "none" and per-provider fee "none" on every plan. "One included" billing-provider Tax ID; additional Tax IDs "$30/mo - $6/mo Tiered Pricing" are listed only under Unlimited. Attachments $0.60; paper or faxed claims $1.00 for five pages, $0.20 a page after.

**Correction to #803:** #803's table gave Small Volume's extra claim as $0.30 and Unlimited's as $0.50. The page's columns put $0.50 under Small Volume and $0.30 under Basic, with no per-claim overage on Unlimited.

**Can a doula sign up directly?** The pricing page sells by Tax ID with no restriction by provider type, and Claim.MD carries NY Medicaid. **Inference:** yes; nothing read restricts by taxonomy (374J00000X is the doula taxonomy). Not confirmed with Claim.MD.

**Payers.** NY Medicaid (`NYMCD`) with 1500 claims, ERA and eligibility; and every Monroe County plan #809 names: Excellus BCBS Rochester (`00804`), Fidelis Care New York (`11315`), Molina Healthcare of New York (`16146`), MVP Health Plan of NY (`14165`), United Health Care (`87726`), plus Healthfirst (`80141`) (https://www.claim.md/payer_list.json). The JSON carries no enrollment flag; whether each needs enrollment is not stated (https://www.claim.md/payer/NYMCD/NY%20Medicaid.html shows none either).

**BAA.** Claim.MD's own license page refused automated reading (#803 §(k)). Healthie's setup article says the Practice's admin, when setting up, accepts "Claim.MD's terms and sign[s] a BAA" (https://help.gethealthie.com/article/1240-healthie-and-claimmd-integration). So Claim.MD does sign BAAs with practices. Terms not read.

**The software-vendor program, which is the part that matters.** Confirmed from Claim.MD's docs:

- **Two account models.** "You must determine if your users will have their own Claim.MD accounts with direct access to the portal", each with its own API key; or one shared account where "only the software vendors staff may have credentials into the Claim.MD portal" (https://docs.claim.md/docs/test-account-quickstart-guide).
- **What a shared-account vendor must build.** The software must support uploading files, receiving claim status, and receiving ERAs, must show rejections and denials to users, and must let users resubmit corrected claims; providers still complete enrollment "either through staff or through the enrollment API" (same page).
- **Vendor-managed accounts and who pays.** A practice's administrator can attach a vendor in Vendor Settings with an access level (No Access, Limited, All Support, Full). Choosing a "bill vendor" means "billing responsibility transfers to that vendor once the change is approved", and "providers will no longer manage invoices directly within the Claim.MD portal" (https://docs.claim.md/docs/vendor-settings.md).
- **Enrollment by API.** "Using this endpoint, you submit a request to start an enrollment for a provider"; it returns a one-time URL meant to be shown to the customer (https://docs.claim.md/docs/how-can-i-initiate-a-provider-enrollment-using-the-claimmd-api.md).
- **Precedent.** Healthie: "we handle your Claim.MD account creation and billing for you"; "Healthie offers the same plans & pricing that Claim.MD offers directly, and we do not add on any additional fees"; an existing customer must transfer the account to Healthie as vendor, at Full access; the Practice then enrolls with each payer under Provider Enrollment (https://help.gethealthie.com/article/1240-healthie-and-claimmd-integration). Doulado runs on Claim.MD too: a `'Claim.MD Key'` settings field in its client bundle, found on 2026-09-09 (#809 comment; not re-read today).
- **Customer of record (inference from the above):** the Practice, holding its own account and signing its own BAA, with DoulaCloud as the attached vendor and optionally the payer of the invoice. The shared-account model would make DoulaCloud the customer of record instead.
- **What a vendor pays Claim.MD, and whether there is a certification step:** not published in anything read. Open question.

### Office Ally

**What it sells, to whom.** Service Center, a web claims portal: "Start for Free*", "Transactional fees may apply"; a free practice-management product (Practice Mate); an EHR at $44.95 a month per provider; and an "EDI Clearinghouse" and "Payer Gateway" at "Customized Pricing", whose integration options are "Realtime via Rest APIs," "Realtime via SOAP/MIME," "Batch via SFTP" (https://cms.officeally.com/products/pricing).

**Pricing that matters here** (Data Sheet, revised 06/01/2026, https://cms.officeally.com/products/service-center-data-sheet): "There is no cost for submitting Par claims." "The Non-Par Claim processing fee is $44.95 and is calculated and charged per unique Tax ID + Rendering NPI combination if any Non-Par claims are submitted within the month." Eligibility $10.00 for the first 100 a month, then $0.10 each. Attachments $0.55; printed-and-mailed claims $0.75. Office Ally may move an account to Enterprise pricing on volume or "number of Rendering NPIs", and may "pass through any third-party fees, without markup".

**The finding that changes #803.** Office Ally's own payer list (the Excel file at https://x01.officeally.com/payerlist-download, columns PAYER NAME, PAYER ID, TRANSACTION, AVAILABLE, NON PAR, ENROLLMENT, SECONDARY, ATTACHMENT, WC / AUTO, NOTES) says, for New York:

| Payer | Payer ID | 837P Non-Par | 837P enrollment | Note |
| --- | --- | --- | --- | --- |
| Medicaid New York | `MCDNY` | Yes | Yes | "Annual re-certification is required." |
| Fidelis Care New York | `11315` | No | No | |
| BCBS New York - Excellus (Rochester Region) | `00804` | Yes | No | |
| MVP Health Care (Mohawk Valley) | `14165` | Yes | No | |
| Molina Healthcare of New York (formerly Total Care) | `16146` | Yes | No | |
| UnitedHealthcare Community Plan / NY | `87726` | Yes | No | |

`NYMCD`, the ID #803 used, is on this list only for eligibility (270/271) and claim status (276/277). The claims ID is `MCDNY`. Across all state fee-for-service Medicaid rows named "Medicaid <State>", every one is Non-Par except Utah (`SKUT0`). Medi-Cal (`MC051`) is Non-Par too.

**So, priced (inference, arithmetic on confirmed rates):** a solo New York doula billing NY Medicaid, Excellus, MVP, Molina or UnitedHealthcare through Office Ally pays **$44.95 a month** in any month with such a claim; a fourteen-doula group billing under a group Tax ID with each doula as the rendering NPI pays up to **14 × $44.95 = $629.30 a month**. Only Fidelis claims are free. #803 showed this number and said not to build on it until the flag was read; the flag is now read.

**Can a doula sign up directly?** The portal sells to any provider account. **Inference:** yes. Not confirmed.

**BAA.** Published, and binds on enrollment: "This Business Associate Agreement ('Agreement') by and between you (hereinafter known as 'Covered Entity') and Office Ally, Inc.", effective when the user accepts the User Agreement (https://cms.officeally.com/baa). Incidents are reported "without unreasonable delay and in no event more than thirty (30) days" after discovery; subcontractors must "agree to the same or more stringent restrictions".

**Software-vendor program.** None published. The Partnerships page lists four unrelated partners and nothing for software vendors (https://cms.officeally.com/partnerships). The working pattern, from Healthie's article: the Practice holds the Office Ally account, emails Office Ally support for SFTP credentials naming its software, connects them in the software, and pays Office Ally's fees itself: "These fees are separate from your Healthie subscription and are not covered by Healthie" (https://help.gethealthie.com/article/340-office-ally-integration). The "EDI Clearinghouse" product with REST APIs is quote-only.

### Availity

**What it is, and what "payer-owned multi-payer portal" means.** Availity "launches in Jacksonville, Florida" in 2001 as a "joint venture of a national and a regional Florida-based health plan"; Elevance Health (formerly Anthem) "made an investment" in 2009; Francisco Partners joined in 2017, replaced by Novo Holdings in 2021 (https://www.availity.com/history/). It describes itself as connecting "two million providers, health plans, and their technology partners" (same page). Which plans own what share today was not found in a primary source.

"Multi-payer portal" means one website where a provider checks eligibility, submits claims and reads remittances for many insurers with one login. "Payer-sponsored" means the insurers pay for it: "Because these health plans sponsor Essentials, we don't have to charge providers for transactions from those plans." Essentials Plus extends the same portal to non-sponsoring plans for **$25 a month**, with unlimited transactions to sponsoring payers and 250 to non-sponsoring ones (https://www.availity.com/blog/what-you-need-to-know-about-availity-essentials-plus/; the post is from 2022, so the price may have moved).

**Why it matters for doulas.** It is free to send a sponsoring plan's claims through it, and plans steer providers there: Fidelis names it as its preferred clearinghouse (above). Whether NY Medicaid fee-for-service or the other Monroe County plans are on Availity, and whether each is sponsored, was not read today.

**Can a doula sign up directly?** **Inference:** yes, Essentials registration is for any provider; not confirmed.

**Developer program.** A Demo plan sandbox, then: "first place your subscription request for the Standard Plan on the Developer Portal", "submit your request via the Contact Sales option", the "Team will reach out to you for contract", and Trading Partner Management "will help you complete contracting and activate your subscription" (https://developer.availity.com/partner/gettingstarted). No published price, no stated security review, and no statement of who the customer of record is. **Inference:** Availity is a reasonable second connection for plans that steer to it, not a first one for a small vendor, because nothing about its API cost or terms is knowable without a sales call.

## 4. Other options, briefly

**Stedi** (API-first clearinghouse; the closest to what a developer would pick).
- Pricing, pay as you go: claim submission $0.30 down to $0.10, ERAs $0.20 to $0.08, eligibility $0.30 to $0.08, 277CA acknowledgments and the transaction enrollment API free; "There is no monthly minimum, no per-provider fees, and no per-payer fees"; a signed BAA is part of the pay-as-you-go plan; free sandbox (https://www.stedi.com/pricing).
- Software vendors: two models, a shared account where "the EHR creates one Stedi account and uses it to process transactions for all providers and practices", or, recommended, "each provider or practice creates their own Stedi account for free" and the software connects through a Stedi app (https://www.stedi.com/blog/how-stedi-integrates-with-ehrs). The software sends JSON and Stedi converts it to X12.
- Enrollment: Stedi "handles the entire enrollment process", signs PDF forms when the payer allows a delegate, and cannot complete CMS attestation for the provider; "Electronic Remittance Advice (ERA) enrollment is exclusive to one clearinghouse" (https://www.stedi.com/docs/healthcare/transaction-enrollment).
- NY: "Medicaid New York", `MCDNY`, with 270, 837P and 835 supported (https://www.stedi.com/healthcare/network?search=new%20york%20medicaid), and seven of the twelve New York Managed Care plans checked in §7. Enrollment requirement not shown on the page.

**Change Healthcare / Optum, Waystar, TriZetto, Inovalon.** Quote-only for this workload (#803 §(b)). One fact worth knowing about concentration: after the 2024 Change Healthcare cyberattack, HHS's Office for Civil Rights opened investigations into Change Healthcare and UnitedHealth Group, and stated that "the covered entity is ultimately responsible" for breach notifications even where the clearinghouse performs them (https://www.hhs.gov/hipaa/for-professionals/special-topics/change-healthcare-cybersecurity-incident-frequently-asked-questions/index.html). **Inference:** one clearinghouse is one point of failure; a design that can switch clearinghouses is worth something.

**State free portals.** New York's ePACES is free, carries 837P, 270/271 and 276/277, and is "ideal for providers with small-to-medium claim volumes" (#803 §(b), §(d)1). It reaches fee-for-service Medicaid only, not Managed Care plans. Fidelis offers "free online claims submission through Inovalon's claims portal" (Fidelis page above). Other plans' own portals were not read today.

**Doula-specific billing services.**
- **Doulado** (practice software, billing agent model): $19 a month Starter, $29 a month HIPAA; claims, ERAs and eligibility checks carry extra per-item fees whose amounts the homepage doesn't print; "We can submit claims to over 6000 payers nationwide" (https://doulado.co/). The per-item price was recorded as $1.00 flat on #809 on 2026-09-09 (not re-read today), on Claim.MD underneath.
- **Intermediaries that take a cut.** MACPAC (the federal Medicaid advisory commission): "Some intermediary organizations provide billing and claiming assistance to doulas ... In some instances, the organizations assess an administrative fee ranging from 8 to 20 percent, which is deducted from the payment rate, or in some cases charged to the MCO." The cooperative alternative: "the Rhode Island Birthworkers Co-op charges doulas a monthly fee that covers the cost of software used to store beneficiary information and for billing services, including checking Medicaid eligibility, submitting claims, and claim denials and error follow-up." Florida plans contract with The Doula Network for credentialing and billing support (https://www.macpac.gov/wp-content/uploads/2023/11/Doulas-in-Medicaid-Case-Study-Findings.pdf, November 2023).
- **Loula** (California) at 17% of collections and **Happy Mama** at 10 to 12.5%, structured as care networks that contract the doula rather than as billing agents, were recorded on #809 on 2026-09-09. Neither company's own page was found today (`loula.com` redirects to a domain-sale page), so these stay leads.

The structural point (from #809, resting on 42 CFR 447.10(f)): a percentage of collections is open to a care network that is itself the billing provider, and closed to a billing agent for an independent doula. DoulaCloud is the second kind.

## 5. What DoulaCloud would build, from least to most

Costs are the vendors' published rates. "Per Engagement" uses New York's maximum of nine claims a pregnancy (eight T1032 and one T1033, #803 §(f)), each with one ERA line.

### (a) Nothing: point the doula at ePACES, a plan portal or Office Ally, and help them fill it in

- **The doula does:** enrolls in Medicaid, gets an ETIN, keys every claim by hand in ePACES (fee-for-service) or in each plan's portal or a clearinghouse portal (Managed Care), reads remittances there.
- **DoulaCloud needs:** nothing. No BAA beyond Google Cloud's.
- **Costs the doula:** $0 on ePACES and Fidelis's Inovalon portal; on Office Ally, $44.95 a month per Tax ID + rendering NPI in any month with a Non-Par claim (NY Medicaid and four of the five Monroe plans).
- **Genuinely ours:** a printable "superbill" with the claim's fields filled in.
- **Verdict (inference):** the "free claims portal" premise does not survive for Medicaid. It is free for the doula only through ePACES and payer-sponsored portals, and those are separate logins per payer.

### (b) Generate a correct claim from data the doula already entered, and hand it off

- **The doula does:** downloads an 837P file (or a filled CMS-1500) and uploads it to eMedNY eXchange under their own ETIN, or into a clearinghouse portal of their own; downloads the 835 and, optionally, uploads it back.
- **DoulaCloud needs:** an 837P writer, and an 835 reader if remittances come back. No enrollment, no TPA, no $750 (#803 §(d)2).
- **Inference, worth an answer before building:** turning a doula's form data into a standard 837P for them fits the first limb of the §160.103 clearinghouse definition word for word. If so, DoulaCloud is a clearinghouse in the HIPAA sense while doing it. #803 §(k) argued no new BAA is needed because the file is handed to the covered entity; that holds for *who else touches the data*, not for whether DoulaCloud itself is a covered entity. See Open questions.
- **Genuinely ours:** all of the doula-specific rules (§2, last paragraph), the per-pregnancy counter, the payer on the client, the duration test. This is "claim readiness", and it is needed under every option.

### (c) Integrate a clearinghouse API so claims go out from DoulaCloud

- **The doula does:** opens (or lets DoulaCloud open) a Claim.MD or Stedi account in the Practice's own name, accepts its terms and BAA, completes payer enrollment through the clearinghouse's enrollment links, and in New York signs the annual notarized certification naming the clearinghouse's ETIN (#803 §(a) item 4; Office Ally's "Annual re-certification is required" says the same for its route). After that, clicks "send".
- **DoulaCloud needs:** a vendor relationship with the clearinghouse; a BAA with it if DoulaCloud's own systems send PHI to it on the Practice's behalf (inference: DoulaCloud is already the Practice's business associate, and the clearinghouse becomes DoulaCloud's subcontractor or the Practice's own business associate depending on whose account it is); the screens Claim.MD requires of a vendor (upload, status, ERA, show rejections and denials, resubmit). **No state Medicaid enrollment of its own** (inference: the clearinghouse is the trading partner and holds the ETIN; DoulaCloud never connects to a payer).
- **Costs (published rates):** Claim.MD Basic: $30 a month per Tax ID, plus $0.30 a claim and $0.30 an ERA, so at most 9 × $0.60 = $5.40 a pregnancy plus the $30 floor; Unlimited is $120 a month flat for a whole agency (one Tax ID). Stedi: at the highest published tier, 9 × ($0.30 + $0.20) = $4.50 a pregnancy, no floor. Against a $20.00 Credit (#547), either fits. **Inference:** Stedi's no-floor pricing suits a solo doula who bills a few Medicaid clients a year; Claim.MD Unlimited suits an agency.
- **Genuinely ours:** readiness from (b), plus the workflow around the 999, 277CA and 835: what failed, what to fix, the 60-day clock. **Already built and cheap:** the connections, the enrollment paperwork routing, X12 syntax, scrubbing.

### (d) Become a clearinghouse or service bureau ourselves

- **The doula does:** the same as (c), except the annual New York certification names DoulaCloud's ETIN.
- **DoulaCloud needs, per state:** provider-program enrollment as a service bureau where the state requires it (New York: $750 application, ETIN, TPA, PTE testing, #803 §(a)); a trading partner agreement and test cycle with each fee-for-service program and each Managed Care plan that will take a direct submitter; an SFTP, SOAP or web-service connection to each; tracking each companion guide; in Maryland, MHCC certification and a national accreditation every two years; an ERA enrollment per provider per payer. Plus entity formation (#809 comment).
- **Genuinely ours:** everything, including everything listed in §2 under "tedious".
- **Verdict (inference):** this is the option that buys the moat instead of renting it, and the rent is $0.10 to $0.50 a claim.

## 6. Testing the founder's hypothesis

> "There's nothing special about clearinghouses that we can't do with determination: it doesn't cost a million dollars or take 3 years to get approved; it's reading the laws and helping doulas comply."

Tested as a hypothesis, with the evidence against sought as hard as the evidence for.

**(1) Is there a license or approval to be a clearinghouse?**
- **For:** no federal one. HIPAA defines a clearinghouse by function (45 CFR 160.103) and has no registration step anywhere in the definitions or in §162.923. New York's gate is enrollment as a service bureau, $750 and paperwork (#803 §(a)). Indiana's is a signed TPA and a test (in.gov page above).
- **Against:** Maryland. Payers there may "only accept transactions from MHCC-certified EHNs", and certification needs national accreditation, renewed every two years (https://mhcc.maryland.gov/node/1195). That is a state approval to be a clearinghouse, in a state that pays doulas. The search summary also named EHNAC and HITRUST as the recognized bodies (not read in a primary source).

**(2) Will every payer take a direct connection from a small new submitter?**
- **Fee-for-service Medicaid:** generally yes, by trading partner agreement (New York, Indiana, both read). New York is the worked example: a software vendor is named as a possible trading partner (#803 §(a)).
- **New York's Managed Care plans, the worked example:**
  - Fidelis Care: clearinghouses or Inovalon's portal only, no direct route described (read).
  - MVP: "MVP offers several options for submitting claims electronically", payer ID 14165; the page linking to EDI details returned "not found" (https://www.mvphealthcare.com/contact-us/for-provider-claims, read). A 2017 MVP notice about a no-cost direct connection through PNT Data and a TransShuttle portal hosted by AXIOM appeared in search results; not read.
  - Excellus, Molina of New York, UnitedHealthcare Community Plan of New York: not read today. Excellus's trading partner agreement appeared only on a third party's page.
  - A CareSource policy permitting direct connections only for "contracted trading partners or clearinghouses, states, and CMS" appeared in search results; not read.
- **Verdict on (2), inference:** at least one of the five Monroe plans (Fidelis) describes no direct route, and the largest of the rest were not confirmed either way. "Every payer will take us directly" is unproven at best.

**(3) What one payer connection costs to set up.** New York, the only one fully read: $750, ETIN, TPA, PTE testing, a notarized certification per provider per year, an SFTP, SOAP or CORE web-service connection (#803 §(a), §(d)3). Indiana: signed TPA, testing, written production approval, and a list of the providers you submit for. No payer read today demands SOC 2 or HITRUST from a direct submitter; Maryland's state rule is the one accreditation demand found.

**(4) What it costs to keep running.** Annual notarized re-certification per provider (NY; Office Ally's `MCDNY` note); Maryland's two-year recertification; companion guide changes (eMedNY's TPI companion guide was at version 3.1.2 in July 2026); and payer-driven re-papering: a search result reported TMHP (Texas Medicaid) requiring every EDI submitter to sign a new trading partner agreement by May 15, 2027 or be deactivated (not read; Texas isn't on the doula list, but it is the shape of the work).

**(5) The scale, as a count.**
- 30 jurisdictions publish a Medicaid doula rate (`medicaid-doula-fees.md`): **30 fee-for-service programs**.
- Their Managed Care plans: the CMS 2024 enrollment file (https://download.medicaid.gov/data/managed-care-enrollment-by-program-and-plan2024-table4.csv) lists comprehensive managed care plans in 26 of those 30 jurisdictions. Removing duplicate names and dual-eligible, long-term-care and special-needs plans by name leaves **about 170 plans**, New York's share being 12 or 13 (Capital District Physicians' Health Plan, Excellus, Fidelis, Healthfirst, HealthPlus, Highmark Western & Northeastern NY, HIP/EmblemHealth, Independent Health, MetroPlus, Molina, MVP, UnitedHealthcare). This is a crude upper bound: name-matching is rough, a plan sometimes shares a gateway with its parent (Centene, Elevance, UnitedHealth, Molina and CVS/Aetna recur), and doula care sits outside managed care in some states (Colorado, per `medicaid-doula-fees.md`).
- So: **30 Medicaid programs + about 170 Managed Care plans ≈ 200 payer connections**, before a single commercial insurer, each with its own agreement, test, companion guide and enrollment, and some of which (Fidelis) point to clearinghouses instead.

**Verdict (inference).**
- **Holds:** no federal license; no million dollars; no three years for one state. New York alone is weeks of paperwork and $750. And the half of the sentence about "reading the laws and helping doulas comply" is true and is exactly the part nobody sells (§2, last paragraph).
- **Does not hold:** "nothing special". What is special is not one hard thing but about 200 tedious things, each renewed on someone else's schedule, plus two that determination does not buy: payers that pay the clearinghouse (so a provider's claims are free there and cannot be free at DoulaCloud), and payers that send providers to named clearinghouses. Maryland adds a state approval with outside accreditation.
- **The hypothesis is right about approval and wrong about scale.** It describes being *a* clearinghouse in one state, not being *the doula's* clearinghouse for every payer a Practice meets.

## 7. Which clearinghouse, and which program (recommendation, inference)

**The founder's direction, 2026-12-13:** claims go through a clearinghouse, and DoulaCloud owns the interface. The doula isn't kept from seeing the clearinghouse, but doesn't need to think about it. That is option (c). This section answers the question it leaves: which clearinghouse, and which of its programs, fits a DoulaCloud that submits on its Practices' behalf.

**Recommendation (inference): Claim.MD's vendor-managed account model, one account per Practice, with DoulaCloud attached as the vendor and, if #547 wants it, as the "bill vendor". Stedi is the alternative to price out against it.** Build claim readiness first; it is needed either way and blocked by nothing (#809's sequencing comment). Put the clearinghouse behind one interface in DoulaCloud's code so a second can be added later (the Change Healthcare outage is the reason).

### The candidates, side by side

Confirmed facts are from §3 and §4, with sources there; anything marked "not stated" was not in a page read.

| | Claim.MD | Stedi | Office Ally | Availity |
| --- | --- | --- | --- | --- |
| **Program for a software vendor** | Documented: API or SFTP; vendor-managed accounts with access levels; "bill vendor" option; enrollment API | Documented: JSON API, SFTP, webhooks; "shared" or "dedicated" accounts | None published; the Practice asks support for SFTP credentials; REST "EDI Clearinghouse" is quote-only | Developer portal; Standard Plan by sales contract |
| **Customer of record** | The Practice (dedicated account), or DoulaCloud (single shared account) | The Practice ("each provider or practice creates their own Stedi account for free"), or DoulaCloud (shared) | The Practice | Not stated |
| **Who signs payer enrollment** | The Practice, through a one-time enrollment URL the API returns, or "staff" | Stedi signs PDF forms "on your behalf, when possible"; the provider signs where a payer forbids a delegate, and does CMS attestation | The Practice, through Office Ally's forms | Not stated |
| **Price per claim** | Basic $0.30 ($30/mo floor per Tax ID); Small Volume 100 included, then $0.50 ($60/mo); Unlimited included ($120/mo) | $0.30 down to $0.10; no minimum, no per-provider fee | $0 to a Par payer; Non-Par $44.95/mo per Tax ID + rendering NPI | Free to sponsoring plans on the portal; API price not stated |
| **Price per ERA** | Basic $0.30; Small Volume $0.50 after 100; Unlimited included | $0.20 down to $0.08 | No fee stated | Not stated |
| **Price per eligibility check** | Basic $0.30; Small Volume $0.50 after 100; Unlimited 1,000 included, then $0.10 to $0.04 | $0.30 down to $0.08 | $10/mo for 1 to 100, then $0.10 | Not stated |
| **BAA** | Signed by the Practice's admin at setup (per Healthie's article); text not read | "Signed BAA" on pay-as-you-go | Public; binds on enrollment | Not stated |
| **Certification step for the vendor** | Not stated; the vendor's software must show status, ERAs, rejections and denials, and allow resubmission | Not stated; free sandbox | Healthie's integration asks for 5 claims to start | Contract with Trading Partner Management before production |
| **Fee-for-service Medicaid, the 30 paying jurisdictions** | All 30 carry 1500 claims (payer list JSON; enrollment flag not published) | New York confirmed (`MCDNY`); the other 29 not checked | All 30; all Non-Par except Utah; enrollment required in 17 (CA, CO, DC, IL, LA, MD, MA, MI, MN, NV, NH, NJ, NY, OR, SD, UT, WA) | Not checked |
| **Lets DoulaCloud skip enrolling with each state?** | Yes (inference) | Yes (inference) | Yes (inference) | Yes (inference) |

The per-state Office Ally count comes from the downloaded payer list's "Medicaid <State>" rows and Medi-Cal's `MC051`. The Claim.MD count comes from https://www.claim.md/payer_list.json, matching each state's own Medicaid row (e.g. `NYMCD`, `SKOH0` for Ohio, `57016` for California).

### New York's Managed Care plans in detail

The twelve mainstream plans from the CMS 2024 file (§6), by each clearinghouse's own list. Office Ally columns are "Non-Par / enrollment required" for 837P.

| Plan | Claim.MD (payer ID) | Stedi (payer ID) | Office Ally (ID, Non-Par / enrollment) |
| --- | --- | --- | --- |
| Capital District Physicians' Health Plan | `SX065` | not checked | `SX065`, Yes / No |
| Excellus | `00804` Rochester (also `00805`, `00806`) | `10323` | `00804`, Yes / No |
| Fidelis Care | `11315` | `11315` | `11315`, **No / No** |
| Healthfirst | `80141` | not checked | `80141`, Yes / No |
| HealthPlus (Anthem/Empire) | `00803` "NY BCBS - Empire" (whether this carries the Medicaid plan is not stated) | `803` "Anthem Blue Cross Blue Shield of New York" (same caveat) | no mainstream row found |
| Highmark Western & Northeastern NY | `55204` | `55204`, plus `246` "Medicaid and CHP" | `55204`, Yes / **Yes** |
| HIP / EmblemHealth | `55247` | not checked | `55247`, Yes / No |
| Independent Health | `95308` | not checked | `95308`, Yes / **Yes** |
| MetroPlus | `13265` | not checked | `13265`, Yes / No |
| Molina Healthcare of New York | `16146` | `16146` ("Affinity by Molina Healthcare") | `16146`, Yes / No |
| MVP | `14165` | `14165` | `14165`, Yes / No |
| UnitedHealthcare Community Plan of NY | `87726`, also `NYU01` | `87726` | `87726`, Yes / No |

Sources: https://www.claim.md/payer_list.json; Stedi's network search (https://www.stedi.com/healthcare/network?search=fidelis, `?search=excellus`, `?search=MVP`, `?search=molina%20new%20york`, `?search=unitedhealthcare%20community%20plan`); Office Ally's Excel list. Claim.MD is the only one of the three confirmed to carry all twelve. Office Ally would bill $44.95 a month per Tax ID + rendering NPI for eleven of them.

### Avoiding state-by-state enrollment

**Inference, with one caveat.** Under every candidate, the clearinghouse is the trading partner: it holds the ETIN, the trading partner agreement and the connection. eMedNY requires the clearinghouse, not its customers' software, to be enrolled ("Clearinghouses, Service Bureaus or any entity that intends to exchange electronic data with NYS Medicaid must be enrolled", #803 §(a)). DoulaCloud sends data only to the clearinghouse, so it never exchanges data with a state, and so need not enroll with any. The doula still enrolls as a provider in each program, and in New York signs the annual notarized certification naming the clearinghouse's ETIN.

The caveat: eMedNY's definition of a service bureau is "An entity which submits claims, and/or verifies patient eligibility for providers enrolled in the Medicaid Program" (#803 §(a) item 1). Whether a vendor that submits *to a clearinghouse* is a service bureau in New York's eyes was not found in anything read. It is open question 8. Maryland's EHN rule raises the same question (open question 5).

### Why Claim.MD first, and what would flip it to Stedi

- **For Claim.MD:** it is the only candidate confirmed to carry all 30 fee-for-service programs and all twelve New York plans. Its vendor-managed account and "bill vendor" option is exactly the "DoulaCloud owns the interface" shape: the Practice holds the account and the BAA, DoulaCloud drives it and can pay the invoice, and the enrollment API's one-time URL can sit inside a DoulaCloud screen. Two products already run on it (Healthie, and per #809, Doulado).
- **For Stedi:** lower per-claim prices, no monthly floor (Claim.MD's Basic is $30 a month per Tax ID even for a solo doula with one Medicaid client a year), a JSON API that does the X12 translation (which may also keep DoulaCloud out of the §160.103 definition, open question 6), and Stedi signs enrollment forms itself where payers allow it, which is closer to "the doula doesn't need to think about it". **What would flip the choice:** Stedi confirming the five unchecked New York plans and the other 29 fee-for-service programs, and saying how it handles eMedNY's notarized certification.
- **Not Office Ally:** $44.95 a month per Tax ID + rendering NPI for every Medicaid program but Utah and eleven of twelve New York plans, and no published vendor program.
- **Not Availity, first:** nothing about its API price or terms is knowable without a contract, and Fidelis is the only New York plan confirmed to steer there. A reasonable second connection later, for plans that sponsor it.
- **Shared or dedicated account:** dedicated (inference from ADR-0048): a leaving Practice keeps its clearinghouse account, enrollments and ERA history, and bills the next day without DoulaCloud. A shared account makes every Practice's enrollments DoulaCloud's.
- **Cost per Engagement**, at New York's maximum of nine claims and nine ERA lines: Claim.MD Basic 9 × $0.60 = $5.40 plus the $30 monthly floor; Stedi at its highest published tier 9 × $0.50 = $4.50. Both fit inside a $20.00 Credit (#547); who pays them is #547's question.

**The strongest argument against.** Two, one against the choice of vendor and one against the route.

Against Claim.MD: its vendor price, any certification step, and which payers need enrollment are all unpublished, and its BAA text was not readable; the recommendation rests on published coverage and a competitor's precedent, and a sales call could overturn it. Stedi's published terms are more complete.

Against the route: option (c) does not remove the doula's paperwork, only the keying: each Practice still enrolls with each payer through the clearinghouse, signs New York's notarized certification every year, and accepts a second vendor's terms and BAA. The pilot agency asked for DoulaCloud to be "like Claim.MD" (#809 comment), meaning to take that paperwork off them, and only (d) or a human billing service does that. If the Practice's real pain is the enrollment and certification work rather than the typing, (c) solves the smaller problem. The counter (inference): (d) moves the same paperwork to one founder for every Practice and every payer, which ADR-0049 ("no night needs him") argues against, and the notarized certification is the doula's signature under every route, so no option removes it.

## Open questions only a call or a sales contact could answer

1. **Claim.MD:** What does a software vendor pay, and is there a certification or approval step before production? Is a vendor-billed account priced the same as direct? Will it sign a BAA with DoulaCloud as well as with each Practice? Which NY payers (`NYMCD`, the five Monroe plans) require enrollment, and how long does each take? Does its NY Medicaid route use Claim.MD's own ETIN, so the doula's annual certification names Claim.MD?
2. **Stedi:** Does it carry CDPHP, Healthfirst, HIP/EmblemHealth, Independent Health and MetroPlus, and the fee-for-service Medicaid programs of the 29 other paying jurisdictions, for 837P and 835, and which need enrollment? Does its `803` and Claim.MD's `00803` carry Anthem's HealthPlus Medicaid claims? How does it handle eMedNY's notarized, wet-signed certification? What does its shared-account model mean for who the covered entity's BAA is with?
3. **Office Ally:** Is there any Par arrangement for NY Medicaid or any doula-relevant Medicaid program? Does an SFTP integration from a third-party software change pricing? Its REST API "EDI Clearinghouse" price.
4. **Availity:** Standard Plan API price and contract terms; whether NY Medicaid fee-for-service and each Monroe plan are on Availity and sponsored; whether its API takes an 837P from a vendor for a provider's account.
5. **Maryland MHCC:** What EHN certification and the required accreditation cost and take, and whether a software vendor that only passes data to a certified clearinghouse needs certification itself.
6. **HHS or a HIPAA attorney:** Under options (b) and (c), is DoulaCloud a "health care clearinghouse" under 45 CFR 160.103 (it turns nonstandard data into a standard transaction in (b); in (c) the clearinghouse may do the translation from JSON), and does that change any obligation beyond those it already has as a business associate?
7. **Excellus, Molina, MVP, UnitedHealthcare Community Plan (NY):** Would each accept a direct trading partner agreement from a small software vendor, or only from named clearinghouses?
8. **eMedNY Provider Enrollment, (800) 343-9000:** Is a software vendor that submits a Practice's claims to an enrolled clearinghouse, never to eMedNY, itself a "service bureau" that must enroll? The same question for each other paying state.
9. **The pilot agency (#802, #994):** Which part of billing costs them the most time today: keying claims, enrollment and certification paperwork, or chasing denials? The answer picks between (c) and (d).

## Contradictions with what the repo already says

1. **#803 §(b) and §(d)4 give Office Ally's NY Medicaid claims payer ID as `NYMCD`.** Office Ally's payer list uses `NYMCD` only for eligibility and claim status; claims go to `MCDNY`. Claim.MD and Stedi use `NYMCD` and `MCDNY` respectively. Payer IDs are per clearinghouse.
2. **#803 Open question 1 (Par or Non-Par) is answered: Non-Par, enrollment required.** #803's "$629.30 a month for fourteen doulas" is therefore the real figure for that shape, not a hypothetical.
3. **#803's Claim.MD table has the overage columns shifted.** Small Volume's extra claim is $0.50, Basic's is $0.30, and Unlimited has no per-claim overage (§3 above).
4. **#809's position 3 says "Office Ally publishes a business associate agreement that binds on enrollment at any scale"** as an argument for the clearinghouse route. Still true, but Office Ally is the most expensive of the three for Medicaid; the BAA argument now applies equally to Claim.MD (BAA at setup, per Healthie) and Stedi (signed BAA on the pay-as-you-go plan).

## Sources

All read 2026-12-13.

- 45 CFR 160.103 — https://www.law.cornell.edu/cfr/text/45/160.103
- 45 CFR 162.923 — https://www.law.cornell.edu/cfr/text/45/162.923
- 45 CFR 162.1102 — https://www.law.cornell.edu/cfr/text/45/162.1102
- Claim.MD pricing — https://www.claim.md/pricing.html
- Claim.MD services for software vendors — https://www.claim.md/services-software-vendors
- Claim.MD payer list (JSON) — https://www.claim.md/payer_list.json
- Claim.MD NY Medicaid payer page — https://www.claim.md/payer/NYMCD/NY%20Medicaid.html
- Claim.MD API quickstart — https://docs.claim.md/docs/test-account-quickstart-guide
- Claim.MD vendor settings — https://docs.claim.md/docs/vendor-settings.md
- Claim.MD enrollment API — https://docs.claim.md/docs/how-can-i-initiate-a-provider-enrollment-using-the-claimmd-api.md
- Healthie: Claim.MD integration — https://help.gethealthie.com/article/1240-healthie-and-claimmd-integration
- Healthie: Office Ally integration — https://help.gethealthie.com/article/340-office-ally-integration
- Office Ally pricing — https://cms.officeally.com/products/pricing
- Office Ally Service Center Data Sheet, revised 06/01/2026 — https://cms.officeally.com/products/service-center-data-sheet
- Office Ally payer list (Excel download) — https://x01.officeally.com/payerlist-download
- Office Ally BAA — https://cms.officeally.com/baa
- Office Ally partnerships — https://cms.officeally.com/partnerships
- Availity history — https://www.availity.com/history/
- Availity Essentials Plus (2022 post) — https://www.availity.com/blog/what-you-need-to-know-about-availity-essentials-plus/
- Availity developer portal, getting started — https://developer.availity.com/partner/gettingstarted
- Stedi pricing — https://www.stedi.com/pricing
- Stedi transaction enrollment — https://www.stedi.com/docs/healthcare/transaction-enrollment
- Stedi transaction enrollment FAQ — https://www.stedi.com/docs/healthcare/transaction-enrollment-faq
- Stedi: how Stedi integrates with EHRs — https://www.stedi.com/blog/how-stedi-integrates-with-ehrs
- Stedi payer network, NY Medicaid — https://www.stedi.com/healthcare/network?search=new%20york%20medicaid
- Fidelis Care electronic transactions — https://fideliscare.org/Provider/Helpful-Tools/Electronic-Transactions
- MVP: sending claims electronically — https://www.mvphealthcare.com/contact-us/for-provider-claims
- Indiana Medicaid software testing procedures — https://www.in.gov/medicaid/providers/business-transactions/electronic-data-interchange-edi-solutions/software-testing-procedures/
- Maryland Health Care Commission, Electronic Health Networks — https://mhcc.maryland.gov/node/1195
- CMS Managed Care Enrollment by Program and Plan, 2024 — https://download.medicaid.gov/data/managed-care-enrollment-by-program-and-plan2024-table4.csv
- MACPAC, Doulas in Medicaid: Case Study Findings (November 2023) — https://www.macpac.gov/wp-content/uploads/2023/11/Doulas-in-Medicaid-Case-Study-Findings.pdf
- HHS OCR, Change Healthcare Cybersecurity Incident FAQ — https://www.hhs.gov/hipaa/for-professionals/special-topics/change-healthcare-cybersecurity-incident-frequently-asked-questions/index.html
- Doulado homepage — https://doulado.co/
