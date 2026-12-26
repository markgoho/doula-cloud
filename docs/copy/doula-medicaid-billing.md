# `/doula-medicaid-billing`: Medicaid billing

**Written 2026-12-25 under [ADR-0088](../adr/0088-a-site-page-starts-with-the-readers-problem-in-words-doulas-share.md),** after the founder asked for a full page on Medicaid billing. The founder has not read it aloud yet.

**The reader:** a doula in New York who sends Medicaid claims without a biller. **Where the page starts:** feels the problem. **Where it ends:** ready to try it, at the waitlist until DoulaCloud opens and at signup from then. An owner who bills as a group and a doula in another state each get one section.

The price is printed from `creditPrice` in `site/src/lib/legal.ts`, never typed.

**The voice.** The founder's, in the first person. No pronoun stands for a doula or a Client.

**Why this address and title.** On 2026-12-25 a search for "doula Medicaid billing software New York" gave state manuals and no software. The address and the `<title>` say those words, and the `h1` keeps the reader's problem. The headings are the questions the state's manuals answer in pieces: what it pays, how long there is to bill, what is needed first.

## What the page may say, checked against trunk and the state's own pages on 2026-12-25

| The fact | Where it was read |
|---|---|
| $1,500 in New York City and $1,350 in the rest of the state, for the birth and up to 8 visits | `site/src/lib/payerRates.json`, `medicaid-ny`. The page's spec works both out from the file |
| 90 days after the visit to send a claim; 60 days to correct a denied one; no payment after the second resubmission | eMedNY, *Information for All Providers: General Billing*, version 2025-1, June 9, 2025, page 2. A claim can go after 90 days with a reason the state accepts, which the page leaves out |
| Most people on New York Medicaid are in a plan | The state's enrollment figures for November 2024: 4.67 million of 6.98 million in mainstream managed care, as the Fiscal Policy Institute gives them ([February 2025](https://fiscalpolicy.org/medicaid-enrollment-getting-the-facts-straight)) |
| A client in a plan is billed to the plan, and the doula needs a contract with it | Doula Services Policy Manual, section 15; [`ny-medicaid-claims-route.md`](../research/ny-medicaid-claims-route.md), (e) |
| The state's billing site is free, and claims are typed into it | The same research file, (d), ePACES |
| DoulaCloud can send to the state and to a plan, Fidelis Care and Healthfirst among them | `api/internal/payerrates/rates.json`, `medicaid-ny` and `mmc-ny-*`, `transactionSupport` |
| The 12 plans, each of which took a test claim on 2026-12-24 | `rates.json`, the `mmc-ny-*` payers; [#4392](https://github.com/markgoho/doula-cloud/issues/4392) |
| The BAA is in the Terms of 2026-12-26, and an owner agrees to it before the first check or claim | `site/src/lib/legalTexts/TermsOfService20261226.svelte` |
| Credits, free ones included, don't expire | `GLOSSARY.md`, **Credit** |
| No expected amount and no last day for a plan | `rates.json`: every `mmc-ny-*` payer is `rate-not-published` and has no `filing` |
| Coverage and the plan | `GLOSSARY.md`, **Eligibility check** |
| What is missing is named before a claim is sent, a ZIP code among it | `api/internal/claim/check.go` |
| Paid, paid in part or not paid, the reason, the next step and the last day | `api/internal/claim/status.go`; `ClaimStanding.svelte` in `app/` |
| It isn't on yet, and goes on for one practice at a time | `docs/flags.md`, "Medicaid billing" |
| Each doula enrolls, for no fee, and signs a notarized form each year; a practice can enroll as a group | `ny-medicaid-claims-route.md`, (c) and (d); `GLOSSARY.md`, **Program enrollment** and **Certification Statement** |
| One screen shows where each doula stands | `DoulasByPrograms.svelte` in `app/` |
| Medicaid pays the doula or the group | Doula Services Policy Manual, section 13.1 |
| A client can't be charged for covered care, and no invoice can be made | Doula Services Policy Manual, 13.2.3; `docs/flags.md` |
| Claims, checks and second tries are included | [#547](https://github.com/markgoho/doula-cloud/issues/547) |

**Not on the page:** whether a 1099 contractor can be in a group. The state's manual doesn't say, so the page says "each enrolled doula".

## Other strings

| Where | Words |
|---|---|
| `<title>` | Medicaid billing software for doulas in New York — DoulaCloud |
| Meta description | You'll start a New York Medicaid claim from the visits you've written down, and see if it was paid. DoulaCloud opens in January 2027, and Medicaid billing comes after. |

## When it changes

| The day | What changes |
|---|---|
| DoulaCloud opens | "It opens in January 2027, and after that I'll turn on Medicaid billing" becomes "I'm turning on Medicaid billing". The button becomes **Take my first three births free**, to signup, and the last panel is the same offer. "DoulaCloud opens in January 2027, and" goes from the meta description, and "will work in any state" becomes "work in any state" |
| Medicaid billing is on for everyone | "and it isn't on yet", the line about one practice at a time and "Once it's on for your practice" go |
| A second state is added | The title, the first screen and the section on other states |

---

# The baby is two months old, and Medicaid still hasn't paid you

It's 10 p.m. and you're on the state's billing site, looking up your claims. The visit dates are in your notebook. You're trying to work out which visit didn't get paid, and why.

With DoulaCloud, you'll start a claim from the visits you've already written down. If it isn't paid, you'll see why, and what to do next. Medicaid billing is for New York first, and it isn't on yet.

DoulaCloud is software for running a doula practice. It opens in January 2027, and after that I'll turn on Medicaid billing for one practice at a time.

**[Join the waitlist]**, to the form at the foot of the page

## What New York Medicaid pays, and how long you have to bill it

New York Medicaid pays for the birth and up to 8 visits. That's up to $1,500 for one pregnancy in New York City, and up to $1,350 in the rest of the state. For a claim to the state, you have to send it in time:

- You have **90 days** after a visit or a birth to send the claim for it.
- If the claim is denied, you have **60 days** to fix it and send it again.
- You can send it again **twice**. After that, the state doesn't have to pay it.

Each of those visits has its own 90 days, and you're counting them while you're on call for someone else.

Most people on New York Medicaid are in a Medicaid plan, such as Fidelis Care or Healthfirst. For them, look in your contract with the plan for what it pays and how long you have.

[Add up what New York Medicaid pays for a pregnancy](/tools/medicaid-doula-fees/new-york)

## Why it's hard to keep track of a claim

The state's billing site is free, and you type every claim into it yourself. It can't see your visit notes. A spreadsheet has your dates, but it can't tell you that a claim was denied.

A billing service sends the claims for you and charges you for it. You still have to send it the dates.

When your client is in a Medicaid plan, the claim goes to the plan and not to the state. So you look for the answer there.

## How you'll bill Medicaid from DoulaCloud

Once it's on for your practice, this is what you do:

1. **Check your client's Medicaid.** You see if your client is covered, and by which plan.
2. **Choose the visits.** The dates and the billing codes are filled in. For a claim to the state, so is what the state should pay.
3. **Fix what's missing.** DoulaCloud tells you before you send it, such as when your client's ZIP code isn't there.
4. **Send it** to the state, or to your client's plan.
5. **See the answer.** It says paid, paid in part or not paid. If it wasn't paid, you see the reason and what to do next. For a claim to the state, you also see the last day to do it.

For a plan, DoulaCloud can't show what it should pay or the last day.

## Which Medicaid plans you can bill

Once Medicaid billing is on for your practice, you can send claims to New York Medicaid and to these 12 plans:

- CDPHP
- EmblemHealth
- Excellus BlueCross BlueShield
- Fidelis Care
- Healthfirst
- HealthPlus (Anthem)
- Highmark
- Independent Health
- MetroPlus
- Molina
- MVP Health Care
- UnitedHealthcare Community Plan

## What you need before your first claim

Each doula [enrolls in New York Medicaid](https://www.health.ny.gov/health_care/medicaid/program/doula/enrollment.htm?utm_source=doula.cloud&utm_medium=referral), and you don't pay the state to do it. Each doula also signs a form every year, in front of a notary, so the state will take claims sent online.

To bill a Medicaid plan, you also need a contract with that plan.

If you send claims online, you usually have to follow HIPAA, the federal health privacy law. If you do, and you send them from DoulaCloud, you also need a business associate agreement (BAA) with me, which covers your clients' health information. It's in the Terms of Service, and an owner of your practice agrees to it before the first coverage check or claim.

If you work with other doulas, your practice can enroll as a group and bill for each enrolled doula in it. In DoulaCloud, one screen shows where each doula stands with New York Medicaid and each plan.

## What DoulaCloud doesn't do

DoulaCloud can't make Medicaid pay you sooner, and it doesn't enroll you. Medicaid pays you or your group, and the money doesn't go through DoulaCloud.

It doesn't send claims to private insurance. You can make a superbill, the itemized receipt your client sends to the insurance company.

New York doesn't let you charge a client for care that Medicaid covers. So DoulaCloud doesn't let you invoice a client whose care Medicaid pays for.

## What it costs

A Credit is $20. One Credit covers one birth, with the visits before and after it, and once Medicaid billing is on for your practice, you get that with it. You don't pay extra for a claim, a coverage check, or sending a denied claim again.

Your first three births are free, and you can save them until Medicaid billing is on for you. There's no monthly fee, and sales tax is added where it applies.

[Pricing](pricing-page.md)

## If you bill Medicaid in another state

Tell me which state at [hello@doula.cloud](mailto:hello@doula.cloud). That's how I'll pick the next one. The contracts, the birth plans, the visit notes and the invoices will work in any state.

[See what Medicaid pays a doula in your state](/tools/medicaid-doula-fees)

Put your name down and I'll write to you when DoulaCloud opens. You won't need a credit card to set up your practice.

Medicaid billing comes after that, for one practice at a time. If you want it early, tell me at [hello@doula.cloud](mailto:hello@doula.cloud).

[The waitlist card, headed "Join the waitlist"]

---

## Why each part is there

| Part | What it is doing |
|---|---|
| The headline and the 10 p.m. scene | The moment the problem is felt: the work is long done and the money isn't there. No blame falls on the reader |
| What it pays, and how long you have | What is at stake and what makes it worse. A doula who only came for the dates leaves with them |
| Why it's hard to keep track of a claim | The ways doulas do it now and the one thing they share: the visits are in one place and the claim is in another |
| How you'll bill Medicaid from DoulaCloud | The other way, in the order it happens |
| Which Medicaid plans you can bill | A doula comes looking for one plan by name, so they are a list |
| What you need, and what DoulaCloud doesn't do | The limits, before the price, so nobody finds them later |
| The last panel | The last worry, which is when billing starts |

**Never on this page:** that DoulaCloud gets a claim paid, or gets it paid sooner; a date for turning billing on; another tool's name.
