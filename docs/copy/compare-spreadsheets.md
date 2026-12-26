# `/compare/spreadsheets`: DoulaCloud or a spreadsheet

**Written 2026-12-25 under [ADR-0088](../adr/0088-a-site-page-starts-with-the-readers-problem-in-words-doulas-share.md).** Rewritten in part later that day: the founder wants nothing on a comparison page that leads a reader away, so "When to keep the spreadsheet" and "What it doesn't do" are gone, and [the Medicaid billing section](medicaid-billing.md) is in. What it doesn't do is on [`pay-per-birth-page.md`](pay-per-birth-page.md). The founder has not read this version aloud yet.

**The reader:** a doula who runs the business on a spreadsheet, free apps and a group text. **Where the page starts:** what this reader tried, and why it gives out. **Where it ends:** at `/pay-per-birth`, or the waitlist.

The price is printed from `creditPrice` in `site/src/lib/legal.ts`, never typed, and so is the cost of the first year's six births.

## What the page may say, checked against trunk on 2026-12-25

| The fact | Where it was read |
|---|---|
| A backup in the practice reads one Handoff screen: the phone number, new messages, the last Visit's note and the birth plan | [`doula-on-call-schedule.md`](doula-on-call-schedule.md) |
| Every payment is set on a signed Contract, and the client pays online | [`doula-payment-schedule.md`](doula-payment-schedule.md) |
| The contract's wording is kept and used for the next client | `GLOSSARY.md`, **Contract Template** |
| The records come as CSV files, which a spreadsheet opens, and signed contracts as PDFs | [`qa-facts.md`](qa-facts.md); `api/internal/export/entities.go` |
| Nothing is imported | [`pay-per-birth-page.md`](pay-per-birth-page.md) |

## Other strings

| Where | Words |
|---|---|
| `<title>` | DoulaCloud or a spreadsheet for doulas — DoulaCloud |
| Meta description | Where a spreadsheet and a group text come apart for a doula, and what moving one birth to DoulaCloud takes. DoulaCloud opens in January 2027. |

## On the day DoulaCloud opens

| Here | From that day |
|---|---|
| ", and it opens in January 2027" | Cut, in the first screen and in the meta description |
| **Join the waitlist** | **Take my first three births free**, to signup |
| The waitlist panel | Heading "Try it on your next three births". "You can set up your practice without a credit card. Add your next client and start there." The same button |

---

# Your spreadsheet works until someone else needs it

You set it up, so you know the due dates are on the second tab, the signed contract is in your email and the plan for Saturday is somewhere in a group text.

Your backup doesn't know that. DoulaCloud keeps one record for each birth, and a backup you put on the birth can open it.

DoulaCloud is software for running a doula practice, and it opens in January 2027.

**[Join the waitlist]**, to the form at the foot of the page

## Where it comes apart

- **Your client calls while you're at another birth.** You're typing the hospital, the birth plan and the last visit into a text for your backup.
- **You trade a weekend.** The group text says one thing and the calendar says another.
- **A payment is due.** The spreadsheet has the date, and you still have to send the invoice and check whether it was paid.
- **Your client asks what was in the contract.** You go looking for it, because your client can't see your files.

## The same things in DoulaCloud

- **Your backup has one screen to read:** your client's phone number, new messages, your notes from the last visit, and the birth plan. [On call and backups](doula-on-call-schedule.md)
- **For each birth, you see who's on call** and which days nobody is.
- **Once the contract is signed, you set every payment,** and your client pays the invoice online. [Getting paid](doula-payment-schedule.md)
- **Your client signs in** and sees the contract, birth plan, visits, messages and invoices.

## Medicaid billing for New York doulas, included in the price

New York Medicaid pays a doula up to $1,500 for one pregnancy in New York City, and up to $1,350 in the rest of the state. You have to send claims to get it, and DoulaCloud is built to send them.

Medicaid billing isn't on yet. After DoulaCloud opens, I'll turn it on for one practice at a time. If you want it early, write to me at [hello@doula.cloud](mailto:hello@doula.cloud). If you bill Medicaid in another state, tell me which one, because that's how I'll pick the next.

Once it's on, you can:

- **Check that Medicaid covers your client** before you bill, and see which plan it is.
- **Start the claim from your visits.** The dates and the billing codes are already filled in. If the claim goes to the state and not to a health plan, you also see what it should pay.
- **See what happened to it:** paid, or denied and why. For a claim to the state, you also see the last day you can fix it.

You don't pay extra for a claim, a coverage check, or sending a denied claim again. Each doula has to be enrolled in New York Medicaid and sign a form for the state every year. A practice can bill as a group.

[How to bill New York Medicaid from DoulaCloud](doula-medicaid-billing.md)

## Move one birth, not all of them

You can't import a spreadsheet, and you don't have to type it all in. Start with your next client, and let the births you have now finish where they are.

The first birth takes the longest, because you write your contract then. For the next client, you use the same wording.

If you go back to the spreadsheet, you can download your records. They come as spreadsheets, with your signed contracts as PDFs.

## What it costs

A Credit is $20, and one Credit covers one birth. Your first three births are free. There's no monthly fee, and adding another doula to your practice doesn't change what you pay. Sales tax is added where it applies.

Six births in your first year is $60, because three of them are free. [How paying by the birth works](pay-per-birth-page.md)

Put your name down and I'll write to you when it opens. You're only joining the waitlist. When it opens, you can set up your practice without a credit card.

[The waitlist card, headed "Join the waitlist"]

---

## Why each part is there

| Part | What it is doing |
|---|---|
| Where it comes apart | Four moments when someone other than the reader needs to find something. No blame falls on the reader |
| Move one birth, not all of them | The largest worry about switching is the setup, so the page asks for one birth and says how to go back |
