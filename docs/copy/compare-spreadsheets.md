# `/compare/spreadsheets`: DoulaCloud or a spreadsheet

**Written 2026-12-25 under [ADR-0088](../adr/0088-a-site-page-starts-with-the-readers-problem-in-words-doulas-share.md).** The founder has not read this version aloud yet.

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
| Meta description | When a spreadsheet and a group text are enough for a doula, where they come apart, and what moving one birth to DoulaCloud takes. DoulaCloud opens in January 2027. |

## On the day DoulaCloud opens

| Here | From that day |
|---|---|
| ", and it opens in January 2027" | Cut, in the first screen and in the meta description |
| **Join the waitlist** | **Take my first three births free**, to signup |
| The waitlist panel | Heading "Try it on your next three births". "You can set up your practice without a credit card. Add your next client and start there." The same button |

---

# Your spreadsheet works until someone else needs it

You set it up, so you know the due dates are on the second tab, the signed contract is in your email and the plan for Saturday is somewhere in a group text.

Your backup doesn't know that. DoulaCloud keeps one record for each birth, and a backup you add to your practice can open it.

DoulaCloud is software for running a doula practice, and it opens in January 2027.

**[Join the waitlist]**, to the form at the foot of the page

## When to keep the spreadsheet

If you take on a few births a year, work alone and can find what you need, keep it. It's free, and you already know how it works.

You can also set it up any way you like. In DoulaCloud, you can add your own questions to a client's record, but you can't rearrange the screens.

## Where it comes apart

- **Your client calls while you're at another birth.** You're typing the hospital, the birth plan and the last visit into a text for your backup.
- **You trade a weekend.** The group text says one thing and the calendar says another.
- **A payment is due.** The spreadsheet has the date, and you still have to send the invoice and check whether it was paid.
- **Your client asks what was in the contract.** You go looking for it, because your client can't see your files.

## The same things in DoulaCloud

- **Your backup has one screen to read:** your client's phone number, new messages, your notes from the last visit, and the birth plan. [On call and backups](doula-on-call-schedule.md)
- **For each birth, you see who's on call** and which days nobody is.
- **You set every payment when the contract is signed,** and your client pays the invoice online. [Getting paid](doula-payment-schedule.md)
- **Your client signs in** and sees the contract, birth plan, visits, messages and invoices.

## Move one birth, not all of them

You can't import a spreadsheet. Start with your next client, and let the births you have now finish where they are.

The first birth takes the longest, because you write your contract then. For the next client, you use the same wording.

If you go back to the spreadsheet, you can download your records. They come as spreadsheets, with your signed contracts as PDFs.

## What it doesn't do

DoulaCloud doesn't send texts, remind a client about a late invoice, or sync with your calendar. A client can't book a visit or fill in an intake form, and there's no app in an app store. It runs in the browser, on your phone or your computer.

## What it costs

A Credit is $20, and one Credit covers one birth. Your first three births are free. There's no monthly fee, and adding another doula to your practice doesn't change what you pay. Sales tax is added where it applies.

Six births in your first year is $60, because three of them are free. [How paying by the birth works](pay-per-birth-page.md)

Put your name down and I'll write to you when it opens. You're only joining the waitlist. When it opens, you can set up your practice without a credit card.

[The waitlist card, headed "Join the waitlist"]

---

## Why each part is there

| Part | What it is doing |
|---|---|
| When to keep the spreadsheet | The other choice, treated fairly. Some readers should stop here |
| Where it comes apart | Four moments when someone other than the reader needs to find something. No blame falls on the reader |
| Move one birth, not all of them | The largest worry about switching is the setup, so the page asks for one birth and says how to go back |
