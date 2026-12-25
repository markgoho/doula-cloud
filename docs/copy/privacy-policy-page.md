# `/privacy` — the Privacy Policy

The copy below is **final and verbatim**. It was written on [Publish the Terms of Service and the Privacy Policy at /terms and /privacy (#1556)](https://github.com/markgoho/doula-cloud/issues/1556), with [ADR-0054](../adr/0054-the-terms-hold-the-refund-rule-a-dispute-goes-to-court-and-only-an-owner-agrees.md) for the decisions no record held before 2026-09-28.

The text of the version of 2027-01-01 is `site/src/lib/legalTexts/PrivacyPolicy20270101.svelte` ([#1393](https://github.com/markgoho/doula-cloud/issues/1393), after [#3671](https://github.com/markgoho/doula-cloud/issues/3671), [#3178](https://github.com/markgoho/doula-cloud/issues/3178) and [#3138](https://github.com/markgoho/doula-cloud/issues/3138)), shown at `/privacy/2027-01-01`, and at `/privacy` from that date, by `site/src/lib/components/LegalPage.svelte` (#1816). The spec beside `site/src/routes/privacy/+page.svelte` asserts the sentences that do legal work by their words.

**Every claim about a company, a cookie or how long something is kept was checked against the code and the ADR that owns it before it was written.** The table under [Where each claim was checked](#where-each-claim-was-checked) names the source of each. A change to the product that makes a sentence false is a new version of this policy, in the same commit as the change.

## Where it lives, and how it is served

- URL: `https://doula.cloud/privacy`
- **Indexed and conspicuously posted.** No `noindex`, a canonical address, an entry in `sitemap.xml`, and a link from the site footer on every page. CalOPPA (Cal. Bus. & Prof. Code §22575) asks a site that collects information about a California resident to post its policy conspicuously; a Client can live in California (`signup-agreement-requirements.md` §3).
- Linked from the agreement sentence on `/signup` ([#1547](https://github.com/markgoho/doula-cloud/issues/1547)), from the Invitation screen ([#1557](https://github.com/markgoho/doula-cloud/issues/1557)) and from the Portal ([#1558](https://github.com/markgoho/doula-cloud/issues/1558)).
- Reachable with no password, no cookie and no JavaScript.

## Constraints the copy is written under

- **Each sentence is true of the product as built today** (ADR-0054). The waitlist and the visit counter are live from October 22, 2026, and the policy names Buttondown and Pirsch.
- **A new version is two edits in one commit:** this document and the page, and an entry in `api/internal/legal/history.json`, which the site and the BFF both read ([#2189](https://github.com/markgoho/doula-cloud/issues/2189)).
- **A company that receives data to run DoulaCloud is named before it does.** A business tool, such as email or an AI assistant, is described and not named (founder, 2026-12-25). The teaser ([#358](https://github.com/markgoho/doula-cloud/issues/358)) added Buttondown's form and Pirsch's script in the same commit as the version of October 22, 2026, which names them and says Pirsch holds its counts in Germany (ADR-0016).
- **No GDPR statement.** ADR-0027 puts every non-US jurisdiction out of scope.
- **No claim of a BAA with any vendor** while [#546](https://github.com/markgoho/doula-cloud/issues/546) is open.
- **The Client section is written to the Client**, in the second person, because she is the reader least likely to know that a company other than her doula holds her record.
- **The product name is a token**, through `PRODUCT_NAME`.
- **The version of October 2, 2026 is not a material change** ([#1595](https://github.com/markgoho/doula-cloud/issues/1595)). It adds GitHub and says how long Feedback is kept, which the policy's own rule ("A change to what happens to anyone's data is material") would make material for a Practice that had agreed to the version before it. No Practice had: DoulaCloud has not launched, and no Practice had agreed to the version of September 29 on the deployed app. A material change exists to email an Owner and ask her to agree again (ADR-0053), and with no Owner who agreed to anything, the version changes nothing anybody agreed to, which is the same reason `api/internal/legal`'s test gives for a first version. The version also takes effect the day it is published, because the page prints only the version in force and has no way to show one that is still pending. After launch, a version like this one is material.
- **The version of January 1, 2027 is not a material change** ([#1393](https://github.com/markgoho/doula-cloud/issues/1393), ADR-0082). It keeps a new thing, the label of the link a Practice was started from, which the policy's own rule would make material for a Practice that had agreed to the version before it. It rests on the same ground as October 2: signup is closed to the public until January 1, so the only Owners who agreed to an earlier version are those the founder let in, and it changes nothing about data already held. A material version emails each Owner and asks them to agree again, and there is nobody to ask. The Terms of the same date are material because they add a business associate agreement that an Owner has to accept; this adds nothing for an Owner to accept. If a Practice other than the founder's own test Practices exists before January 1, this is material. The encrypted copy on a Staff member's device ([#1930](https://github.com/markgoho/doula-cloud/issues/1930)) was added to this version on 2026-12-23, before it took effect, on the same ground. What a login deletion and an Erasure leave, the Medicaid hold, the record of who read a Client's details, Stedi, the payers and the NPI registry ([#4076](https://github.com/markgoho/doula-cloud/issues/4076)) were added on 2026-12-24, on the same ground: each corrects or completes what the policy already said of the product as built. What an AI assistant receives ([#4636](https://github.com/markgoho/doula-cloud/issues/4636)) was added on 2026-12-24 too, and what we keep about a connection on 2026-12-25, both before any Practice could connect one. **The version of December 25, 2026** puts Pirsch's tag on every page, on the same ground as October 2: nobody outside the founder's own test Practices has agreed to anything. Until January 1 it is the one in force, and it names one cookie, not two. Its text is `PrivacyPolicy20261225.svelte`. The version of December 26, 2026 says that we use business tools ([#4632](https://github.com/markgoho/doula-cloud/issues/4632)) and is not a material change, on the same ground. It also says what happens to a question asked at `/ask`, moved here from January 1 when the founder asked on 2026-12-25 for the Q&A to open at once ([#4585](https://github.com/markgoho/doula-cloud/issues/4585)).

---

# Privacy Policy

This policy says what Elephantine LLC, which operates DoulaCloud, holds about each person who uses DoulaCloud or visits this site: where it comes from, what it is used for, who else receives it, how long it is kept, and how you see it, correct it or have it erased. “We” and “us” mean Elephantine LLC.

This version takes effect on January 1, 2027. The history of every version is at the end of this page.

## Who decides about your data

A practice's records about its clients belong to the practice. The practice decides what it records about a client, who on its staff sees it, and when it is erased. We hold those records for the practice, and use them only to run DoulaCloud for it.

A request that a person sends to a practice through the practice's request link belongs to the practice as well. The practice decides what to do with it. We store it for the practice, and delete it as the section "If you send a request to a practice" says.

For the account of each person who owns or works at a practice, and for a visitor to this site who sends no request, we decide, and this policy says how.

## What we never do

- We do not sell anyone's data.
- We do not use it to advertise to anyone, and DoulaCloud shows no advertisements.
- No email we send is tracked for opens or clicks. A message from your doula is only a message.
- We do not study what a named person does in DoulaCloud. The record of who changed what is there for the practice to read, and all we count is how many Credits each practice bought and spent, and where practices come from.

## If you own a practice

When you create a practice, and while you run it, we hold:

- your name and email address, and the password and any second sign-in factor you set. Google Identity Platform checks your password for us, and we do not store it;
- your practice's name, its time zone, and what else you enter about it;
- if you start your practice from one of our links, the label in that link, which says which site, email or ad it came from. We keep it with your practice, to count where practices come from. We do not use it for anything else, and we do not give it to an ad company;
- the Credits your practice buys and spends. Stripe takes the payment, and we never see your card number;
- your practice's Stripe account number, and whether Stripe says it can take payments;
- your practice's public page, if you publish one. It is public by design, and shows what you put on it, including the name and email address you give as its contact;
- the date, the time and the IP address when your practice agrees to our [Terms of Service](/terms) and to this policy;
- what you tell us through Feedback, with the name and version of your browser;
- a record of each change you make, with who made it and when.

We use the rest to run DoulaCloud for your practice, to charge for Credits, to email you about your practice's account, and to answer you.

## If you work at a practice

When a practice invites you to work with it, we hold your name and email address, your password and second sign-in factor as the section above says, the practices you work at and your role at each, and what you do at each: the visits you are given, the messages you write, and the changes you make, with when you made them. We also hold what you tell us through Feedback, with the name and version of your browser.

You are one person with one account, even if you work at more than one practice. Each practice sees your name, your email address and the work you do for it. It does not see the other practices you work at, or what you do there.

You can add a picture of yourself. We cut it to a square, make it smaller and remove any location data, and keep that copy, not the file you sent. People at a practice you work at see it beside your name, and so does a client of that practice who has or had a visit with you. You can change or remove it at any time.

You can add your own phone number, so that the people you share a birth with can call you. At a practice you work at, the Owners and Admins see it, and so does a doula who is on the same client's care as you. A client never sees it. You can change or remove it at any time.

If you are an Owner or an Admin, we email you when a request to your practice is waiting. The email links to the request in DoulaCloud and says nothing of what the person typed. We send at most one an hour for each practice.

You can delete your account yourself. It is deleted at once, and your place at every practice ends. Your name, your email address and your NPI (the national number of a person who bills for care) go with it, and so do your phone number and your picture. The work you did stays in each practice's records, under “a former colleague” in place of your name. If you are the last Owner of a practice, another person must become an Owner, or the practice must be deleted, before you can delete your account.

These records keep your real name after your account is deleted:

- A claim already sent to a payer keeps your name and NPI, so that it can still be checked, corrected or withdrawn with the details the payer was given. The payer has your name. So does Stedi, the company that carries claims to payers, unless the practice mailed the claim. On the claim, the practice sees “a former colleague” and your NPI. Your name is in the copy of the practice's records that an Owner can download.
- A superbill already issued keeps your name, NPI and certification, because it is the client's receipt for your care. The practice's Owners and Admins can see it, and so can the client and anyone the client gives it to.
- If a practice bills under your own name, that name and NPI stay in the practice's billing details and in the NPI registry's answer about that NPI, because its claims and superbills carry them.
- Words that someone typed, such as a message or a contract that names you, stay as they were typed.

Your email address stays on the invitation a practice sent you, and in our records of the email we sent you.

When your place at a practice ends for any reason, the practice still has a list of the payers you were enrolled with there, with the dates and where each enrollment stood. It needs the list to send or correct claims for care you already gave. The list does not hold the ID a payer gave you.

The Feedback you sent us stays when your account is deleted, and when a practice you work at is deleted. Once your account is deleted, your Feedback no longer names you. It is deleted 24 months after you sent it.

## If you are a client of a practice

Your doula's practice uses DoulaCloud to keep its records about you. This section is written to you.

Your practice decides what it records. That can include your name, contact details, address and date of birth; what it records about your pregnancy, birth and care; your visits; your plans, such as a birth plan; the contracts you sign; your invoices and payments; and the messages and files you and your doula send each other. When you sign a contract, we record the time and the IP address it was signed from.

You sign in to your practice's portal with a link we email to you. There is no password.

You can share your care with one other person from your practice's portal. We then hold the name and email address you type for that person. The section "If someone shares their care with you" says what they see.

When you pay an invoice, the payment form comes from Stripe, and your card details go straight to Stripe. We never see or store a card number. We send Stripe the amount, and never your name or what the invoice is for. If you pay from a bank account, Stripe's form asks for your name and email address. Stripe also collects information about your device to prevent fraud.

**To see, correct or erase your record, ask your practice.** It is your practice's record, and your practice decides. If your practice does not answer you, write to us at [hello@doula.cloud](mailto:hello@doula.cloud). We cannot change a practice's record ourselves, but we will send your request to your practice and ask it to answer you.

When your practice erases your record, we remove your name, contact details, address and date of birth. We also remove your answers to its questions and its notes on your client page. The history of changes to those details becomes unreadable.

Your practice's own records of the care it gave and what it charged stay: your visits and the notes about them, your plans, your messages and files, your invoices and payments, and the contracts you signed, with your signature. They stay as they were written, even where they name you. If your practice recorded that you agreed to telehealth, it keeps the day, how you agreed and who recorded it. If it recorded a written recommendation for doula care, it keeps the name and license number of the person who signed it, and the day.

**If a Medicaid claim was sent for your care, the law requires your practice to keep part of your record longer.** Your name, date of birth, address, member ID and sex stay with the claim. So do the payer's spelling of your name and date of birth, the files and answers the payer sent back, and your practice's notes of who it spoke to at the payer and the call's reference number.

How long depends on who the claim was sent to:

- New York's own Medicaid program: 6 years. The 6 years start on the day of your last visit on the claim, the last day the claim was sent or the day it was paid, whichever is latest. Sending the claim again starts them again.
- A New York Medicaid health plan: 10 years from your last visit on the claim.

For both, there is no end date until the payer has finished with the claim. If the payer answers a claim before your practice records the day it was sent, there is no end date until your practice records that day.

At your practice, only an Owner can read what is kept. It is used only to check, correct, withdraw or resend that claim. When the time is over, an Owner can delete it, and it stays until an Owner does that. If the practice itself is deleted, our copy goes with it, and an Owner can download these records first so that the practice still has them.

Your practice tells you what is kept and for how long. We do not write to you about it.

We keep a record of who reads the most private parts of your record: your practice's notes on your client page, your payer, member ID and sex, coverage checks, claims, the files a payer sent back, and the history of changes to your details. It also shows when an Owner downloads a copy of the practice's records with those parts in it. It does not show who looked only at your name, contact details or due date.

It says who read them, when, where in DoulaCloud and which kinds of detail. It does not hold the details themselves. When a claim is sent, the reader it names is DoulaCloud. An Owner of your practice can see this record, and we can when we look into a breach. We keep each entry for 6 years, even if your record is erased or the practice is deleted, and then delete it.

You can tell us what you think of DoulaCloud through Feedback in the portal. It comes to us, never to your practice. We keep what you send, with the name and version of your browser, and erase it when your practice erases your record or is deleted. If more than one practice keeps a record of you, Feedback you sent from a portal page that is not about one practice is erased when the last of them erases your record.

## If someone shares their care with you

A client of a practice can invite you to follow their care in the practice's portal. The client gives us your name and your email address, and we email you an invite. The email does not say who sent it.

You sign in with a link we email to you, never with the client's account. You can read the client's visits, due date and birth plan, the names of their doulas, and the practice's number for urgent calls. If the client says so, you can also read their messages with the practice and write your own, under your name. You never see a contract, an invoice or a payment.

The practice can see your name, whether you have joined, and whether you can read messages. It cannot see your email address.

The client can remove you at any time. Your access ends at once, and we delete your email address. Your name stays in the practice's record of who had access, and on any message you wrote, until the practice erases the client's record. If nothing else in DoulaCloud uses your account, we delete that too.

**To be removed, ask the client.** If that is not possible, write to us at [hello@doula.cloud](mailto:hello@doula.cloud).

## If you send a request to a practice

A practice can put a link on its own website that lets you ask it for a consultation.

When you send a request, we collect what you type: your name, your email address, and your phone number and message if you give them. We also use your IP address, only to limit how many requests one address can send. We keep that address for up to a day, and it is never part of your request.

Pirsch counts your visit to the page, as the section "If you visit this site" says. It never receives what you type.

Only the owners and admins of that practice can read your request. The practice decides what to do with it, and we store it for the practice.

We email the practice to say a request is waiting. Mailgun sends that email. It carries none of what you typed, and the practice gets at most one an hour. We send you no email.

If the practice adds you as a client, your request becomes part of your client record, and the section "If you are a client of a practice" applies to it. Your name, email address and phone number go into your client record, and only your message stays with the request.

What you typed is deleted at once when the practice dismisses your request. If nobody at the practice acts on it, it is deleted 90 days after the practice received it. It is deleted when the practice is deleted.

**To ask for your request to be deleted, write to the practice.** If it does not answer you, write to us at [hello@doula.cloud](mailto:hello@doula.cloud). We will send your message to the practice and ask it to answer you.

## If you visit this site

This site sets no cookies. Every page of doula.cloud runs a short script of ours that passes the label in a link you arrived by along to the next page and to signup. It stores nothing. A page with the waitlist form also runs a script of ours, which copies any campaign tags in the address you arrived by, such as `utm_source`, into the form. Every page also runs one from Pirsch, which counts visits. Each of the three calculators under `/tools` also runs a script of ours, which does its math in your browser and sends nothing. A practice's request page also runs a script of ours, which sends your request when you press the button; with scripts off, the form sends it without one. The page at `/ask` also runs a script of ours, which sends your question when you ask it. No page runs any other script.

Pirsch, a German company, counts how many people visit each page, and holds its counts in Germany. It also counts which site a visit came from, and presses on a link to another site or a file. That includes a practice's own page and its request page. Pirsch works out that two visits came from the same person by mixing your IP address, your browser's own description of itself, the date and a secret value into a fingerprint that cannot be unscrambled. Your IP address goes in and is thrown away, never stored. The secret changes daily and differs from site to site, so nothing can recognize you tomorrow or on another site. Your rough location comes from a list Pirsch holds on its own machines, not from keeping your address. Pirsch never sees your name or your email address, and it cannot connect a visit to a signup. We count visits to learn which pages people read, and how many who read them join. A tracker blocker stops the count, and nothing on the page breaks.

Firebase Hosting, a Google service, delivers each page, and receives your IP address to do so.

If you join the waitlist, your email address and first name are kept by Buttondown, the service that runs the list, together with the campaign tags from the address you arrived by, if it had any. After you confirm your address, the list sends you a welcome email straight away, and then writes to you when DoulaCloud opens in January 2027. You can leave the list from any of its emails.

DoulaCloud does not follow you across other sites, so it treats every visit the same whether or not your browser sends a Do Not Track signal.

## If you ask a question on this site

The page at `/ask` answers questions about DoulaCloud. The answers are automated.

We keep your question, the answer, the time, and which question you asked before it. We do not ask for your name or email address, and we do not keep your IP address with your question. We use your IP address only to limit how many questions one address can ask, and keep it for up to a day.

We remove email addresses, phone numbers and long numbers from your question before it is sent or kept. We cannot find everything, so leave out names and health details.

We read questions and answers to correct mistakes and to decide what to write about next. If we write about a question, we use our own words.

We delete each question and its answer 24 months after you asked. To have one deleted sooner, email [hello@doula.cloud](mailto:hello@doula.cloud) with the words you typed.

## Who else receives data

These companies and agencies receive data, and each receives only what its job needs:

- **Google Cloud** runs DoulaCloud and stores all of its data, in the United States: the database, files such as contract documents and message attachments, and the jobs that send its email.
- **Google Identity Platform** checks the sign-in of each person who owns or works at a practice: the email address, the password and the second sign-in factor.
- **Firebase Hosting**, a Google service, delivers the DoulaCloud app and this site, and receives the IP address of each request.
- **Buttondown** keeps the waitlist: the email address and first name of each person who joins, and the campaign tags from the address they arrived by. It sends the confirmation email, the welcome email, and the one email when DoulaCloud opens.
- **Pirsch**, a German company, counts visits to every page of this site, and holds its counts in Germany. It sets no cookie and keeps no IP address.
- **Mailgun** sends DoulaCloud's email. It receives each address and message, and deletes its logs of them within 30 days.
- **Stripe** takes payments: a practice's payment for Credits, and a client's payment of an invoice. We send it the amount of a client's payment, and never the client's name. A client who pays from a bank account types a name and email address into Stripe's own form. Stripe also holds each practice's own Stripe account. Stripe processes data as [Stripe's Privacy Policy](https://stripe.com/privacy) explains.
- **OpenRouter** receives each question asked at `/ask`, with up to three you asked before it and their answers, and passes them to the companies that run the models: Google, Cloudflare and Fireworks. We send them only where the company's terms say they are not kept or used for training.
- **Stedi** is the clearinghouse that carries coverage checks and claims between a practice and a payer, such as Medicaid or a health plan. For a coverage check, it receives the client's name, date of birth and member ID, and the practice's NPI. For a claim, it also receives the client's address and sex, the visits, their diagnosis and billing codes and what they cost, and the name and NPI of each doula who gave the care. To enroll a practice with a payer, it receives the practice's tax ID, the name and contact details of the person to write to, and what else the payer asks for.
- **The payer** receives the same details, from Stedi or in the mail from the practice.
- **The national NPI registry**, which the federal government runs, receives an NPI and nothing else. We look up a person's NPI when that person saves it, and a practice's NPI before the practice enrolls with a payer. We keep the registry's answer. When a person's account is deleted, we take the NPI and the name off the answer we keep for that person. The answer we keep for a practice that bills under that name stays.
- **Your browser's push service** — Google, Apple or Mozilla, depending on your browser — carries the signal that tells your device a new message is waiting. The signal says only that something is waiting, never what it is.
- **GitHub** keeps a note of each piece of Feedback in a private repository, so that we can sort it. The note holds only:
  - the kind of Feedback;
  - the kind of page it was sent from, never that page's address;
  - the version of the app, the width of the screen, and the name and version of the browser;
  - the time it was sent;
  - the role of the person who sent it, such as Owner or Client;
  - a link that only we can open.

  It never holds the words a person typed, a person's name, or a practice's name. The note names nobody, so it stays after the Feedback is erased or deleted.

- **An AI assistant that a practice connects** receives only what this list says:
  - Only an Owner or an Admin of the practice can connect one, such as Claude, made by Anthropic, or ChatGPT, made by OpenAI. Until one of them does, no assistant is connected to the practice.
  - The company that makes the assistant receives what that person asks it to look up: the practice's name, which parts of its setup are done, the wording of its contract and plans before a client's details are added, totals, such as how much its clients owe altogether, and the addresses of pages in the app.
  - What we send never holds a client's name, contact details, messages or record, or an amount or a date that belongs to one client, unless the practice put it in its own wording.
  - What a person types to the assistant goes to that company as well, under that company's own terms.
  - It can suggest new wording for the practice's contract and plans. We hold the suggestion, and it changes nothing until a person at the practice saves it.
  - We keep which assistant is connected, who connected it and when, whether that person signed in with a second step, and when it was last used, until it is disconnected. The practice's own record of changes keeps who connected it, who disconnected it or turned assistants off, what it suggested wording for, and who saved or discarded that.

We also use everyday business tools, such as email and AI assistants. They can handle a practice's name and account details, and messages people send us. We do not put the records a practice keeps about its clients into them.

A company that receives data to run DoulaCloud is added to this list, in a new version of this policy, before it receives anyone's data.

## Cookies and storage on your device

DoulaCloud sets two cookies. `__session` keeps you signed in. A person who owns or works at a practice also gets `__Host-device`, which opens the copy of their clients kept on their device, described below. Neither is used for anything else, and both end when you sign out or your session expires.

While a person who works at a practice is signed in, the app keeps an encrypted copy of data about the clients they are working with on their device, so they can read it with no signal. It holds only the clients that person is assigned to. The app cannot open the copy once they sign out or their session expires. It deletes the copy when they sign out, and after an expired session, the next time it is opened. If a client is erased, or the person stops working with that client, the copy of that client is deleted the next time the app on that device reaches us.

When a person who owns or works at a practice signs in, Google's sign-in library keeps a record of the sign-in in the browser's own storage until they sign out. The app also keeps a form you have not sent yet, such as a new client's intake, in the browser tab's own storage until the tab is closed.

While you set up a practice, the tab's storage also keeps what you have typed, never your password, and the label of the link you arrived by. Both are removed from it when the practice is created.

This site sets no cookies.

## How long we keep data

- We keep a practice's records for as long as the practice uses DoulaCloud.
- A client's details are erased at once when the practice erases the record. The section “If you are a client of a practice” says what stays, and what is kept for a Medicaid claim.
- What is kept for a Medicaid claim stays for the 6 or 10 years that section describes, and then until an Owner of the practice deletes it, unless the practice itself is deleted first.
- Each entry in the record of who read a client's private details is deleted after 6 years.
- At the end of a practice's 30-day deletion window, which the [Terms of Service](/terms) describe, every client's details are erased as the section “If you are a client of a practice” describes, and so is everything kept for a Medicaid claim. An Owner can download the practice's records first, and what was kept for a claim is in that copy.
- The rest of a deleted practice's records stay with us: its visits, plans, messages and files, contracts, invoices and payments. Nobody at the practice can open them.
- If an Owner of the practice agreed to our business associate agreement, which a practice needs before it checks a client's Medicaid coverage or sends a claim through DoulaCloud, its visits, plans, messages and files are erased too, and so are the words, signatures and signed copies of its contracts. The amounts, dates and status of its contracts, invoices and payments stay, with no client's name in them.
- An account is deleted at once when the person it belongs to deletes it. The section “If you work at a practice” says which records keep the person's name.
- A picture is deleted at once when you remove it or delete your account.
- The storage that holds pictures and other files keeps a deleted file for up to 7 days, and it is then gone.
- A request sent to a practice is deleted when the practice dismisses it, 90 days after the practice received it if nobody acts on it, and when the practice is deleted. If the practice adds the sender as a client, only the message stays, in the client's record, until that record is erased.
- The IP address of a request, or of a question asked at `/ask`, is kept for up to a day, to limit how many one address can send.
- A question asked at `/ask`, and its answer, are deleted 24 months after it was asked.
- The database is backed up each day, and each backup is kept for 7 days. Something erased can stay in a backup for up to 7 days after it was erased, and is then gone.
- Mailgun deletes its logs of each email within 30 days.
- Feedback is deleted 24 months after it was sent, unless it is erased sooner as described above. GitHub's note of it names nobody, and stays.

These records also stay after a practice or an account is deleted: the practice's own name and details, with the label of the link it was started from, the Credits it bought and spent, the record of what was done and by whom, with each client's details made unreadable and a person who deleted their account shown as “a former colleague”, and the record of when an Owner agreed to the Terms of Service and to this policy. We keep them for our accounts and taxes, to count where practices come from, and because the record of an agreement is needed most after the person who agreed has gone.

## How we protect data

We keep a program of safeguards, as New York's SHIELD Act asks. Among them:

- every connection to DoulaCloud and to this site is encrypted;
- Google Cloud encrypts the data it stores;
- the database itself keeps each practice's records apart from every other practice's;
- each person who owns or works at a practice can add a second sign-in factor;
- the history of changes to a client's details is locked with a key of its own, which is destroyed when the record is erased.

## If there is a breach

If someone gets access to data they should not have, we tell each practice whose data is affected, without unreasonable delay, so that it can tell its clients. We also tell the people and the authorities that the law says we must.

## Children

DoulaCloud is for adults, and a child cannot have an account. A practice's record can name a baby. That information comes from the baby's parent or from the practice, and the parent can ask the practice about it as the section for clients describes.

## Where this policy applies

DoulaCloud is offered in the United States, and its data is stored there. This policy is written for the laws of the United States.

## When this policy changes

We decide for each new version whether the change is material, as the [Terms of Service](/terms) describe. A change to what happens to anyone's data is material. For a material change, we email each Owner at least 30 days before the new version takes effect.

A material change to how we use data we already hold applies to that data only after an Owner of the practice has agreed to it. Until then, that data keeps the promises this policy made when it was collected.

Every version is posted on this page, and the history below says what changed.

## Contact us

Email [hello@doula.cloud](mailto:hello@doula.cloud). That address reaches a person.

## Version history

1. January 1, 2027. Not a material change. Says a practice started from one of our links keeps the label in that link, to count where practices come from, and that every page of doula.cloud runs a script of ours that passes the label on. Says what happens when a client shares their care with one other person: what we hold about that person, what they see, and how it ends. Says the app keeps an encrypted copy of a person's own clients on their device while they are signed in, and names the cookie that opens it. Says which records keep a person's name after that person's login is deleted, what stays after a client's record is erased, what is kept for a Medicaid claim and for how long, and that we record who reads a client's most private details. Names Stedi, the payers and the national NPI registry, and corrects what Stripe receives. Says we use business tools, such as email and AI assistants, what they can handle, and that we do not put the records a practice keeps about its clients into them. Says which companies are added to the list of those that receive data. Says what the company behind an AI assistant receives if a practice connects one, and what we keep about the connection. Says what happens to a question asked at `/ask`: what we keep, for how long, and which companies receive it. Says the storage that holds files keeps a deleted one for up to 7 days, whatever the file is.
2. December 26, 2026. Not a material change. Says we use business tools, such as email and AI assistants, what they can handle, and that we do not put the records a practice keeps about its clients into them. Says which companies are added to the list of those that receive data. Says what happens to a question asked at `/ask`: what we keep, for how long, and which companies receive it.
3. December 25, 2026. Not a material change. Says Pirsch counts visits to every page of doula.cloud, a practice's own page and its request page included, where it counted only the home page before.
4. December 17, 2026. Not a material change. Says a person who works at a practice can add a picture of themselves, who sees it, and how it is deleted.
5. December 11, 2026. Not a material change. Adds what happens to a request sent to a practice through its request link, says which pages run a script and how long an IP address is kept, and no longer mentions a waitlist question the form stopped asking.
6. October 27, 2026. Not a material change. Says the waitlist keeps whether you asked to be in the pilot.
7. October 22, 2026. Not a material change. Names Buttondown, which keeps the waitlist, and Pirsch, which counts visits to the home page without a cookie.
8. October 3, 2026. Not a material change. Writes the name of the product as one word, DoulaCloud.
9. October 2, 2026. Not a material change. Says how long Feedback is kept, what erases it, and that GitHub keeps a note of each piece.
10. September 29, 2026. Not a material change. First version.

---

## Where each claim was checked

One row per claim that names a company, a cookie, a store on the device, or how long something is kept, and one per clause that does legal work. "Checked" is the code the sentence was read against on 2026-09-29, or on 2026-10-02 for the rows about Feedback, which [#1595](https://github.com/markgoho/doula-cloud/issues/1595) added.

| Section | Claim | Checked against |
| --- | --- | --- |
| Who decides about your data | The Practice decides about a Client's record, and DoulaCloud holds it for her; DoulaCloud decides about account and visitor data. | ADR-0027 (erasure is the Practice's act); ADR-0033 (a login is the person's own). |
| What we never do | No sale, no advertising. | Nothing in `api/` or `app/` sends data to an advertiser; ADR-0046. |
| What we never do | No open or click tracking in any email. | ADR-0030. Checked: `mail.MailgunSender.Send` posts only a `text` part, so there is nothing a tracking pixel could ride in, and the tracking CNAME is not installed. |
| What we never do | No study of a named person's use; the only counts are Credits bought and spent, and where Practices come from. | ADR-0046, "the app counts nothing about anyone"; ADR-0082 and #1393 for the source. |
| If you own a practice | Identity Platform checks the password, and DoulaCloud does not store it. | ADR-0026. Checked: the `staff` table holds `identity_uid`, `name` and `email`, and no password column exists. |
| If you own a practice | Stripe takes the Credit payment; no card number reaches DoulaCloud. | `docs/environment.md` "No PHI reaches Stripe": the Credit flow sends a Practice id and a count. |
| If you own a practice | The Practice Page is public and carries a named contact. | `GLOSSARY.md` **Practice Page**; `site/src/routes/p/[slug]/+page.svelte`. |
| If you own a practice | The date, time and IP address of the agreement. | ADR-0053: one `activity` row with both versions and the IP address from `clientip.From`. Built by #1547. |
| If you own a practice | Feedback keeps the browser's name and major version, never the raw header. | `api/internal/feedback/browser.go`, `ParseBrowser`. |
| If you own a practice | A record of each change, with who and when. | ADR-0022; `CLAUDE.md`'s audit-trail expectation. |
| If you own a practice | The label of the link a Practice was started from is kept with it, used only to count where Practices come from, and given to no ad company. | #1393; ADR-0082; ADR-0016. Checked 2026-12-22: the four columns added by the `practice_signup_source` migration, written by `staffauth` at creation and read only by `ops_monthly_credits`, which `GET /api/credits/monthly` in `api/cmd/ops` calls. No pixel or ad script exists. |
| If you visit this site | Every page runs a script of ours that passes the label to the next page and to signup and stores nothing. | ADR-0082, "Consequences". **Not checked against code: the script is built on another branch.** Check it before this version merges. |
| Cookies and storage | While a Practice is set up, the tab keeps the answers, never the password, and the label, removed when the Practice is created. | Checked 2026-12-22: the `signup-draft` entry in `app/src/routes/(signed-out)/signup/signupJourney.svelte.ts`. |
| How long we keep data | A deleted practice's records of care are erased where an Owner accepted the business associate agreement. | ADR-0031, amendment of 2026-12-25 on [#4696](https://github.com/markgoho/doula-cloud/issues/4696). Checked 2026-12-25: `erase_records_of_care()`, called by `api/internal/practicedeletion/outbox.go` where `claimsagreement.Covered`. |
| How long we keep data | The label stays with a deleted Practice. | Checked 2026-12-22: `api/internal/practicedeletion` sets `deleted_at` and keeps the `practices` row. |
| If you work at a practice | One person, one login across Practices; each Practice sees only its own work with her. | ADR-0008; ADR-0015; ADR-0033. The database refuses a read across Practices: row-level security on every Practice table, proved by `api/internal/rlsguardrail`. |
| If you work at a practice | Login deletion is immediate, clears the name, email address, NPI, phone number and picture, leaves the work with each Practice under "a former colleague", and refuses the last Owner. | ADR-0033. Checked 2026-12-24: `api/internal/staffauth/logindeletion.go`; `activity.DepartedStaffName` and `FORMER_COLLEAGUE`, which the screens show in place of the "Deleted Staff Member" the row holds. |
| If you work at a practice | A Claim already sent keeps the doula's name and NPI; its screen shows "a former colleague" and the NPI; the name is in the archive an Owner downloads. | #4076. Checked 2026-12-24: `claim_lines.rendering_name` and `rendering_npi` (00287); `api/internal/claim/loginleft_test.go`; `claim_line.csv` in `api/internal/export`. |
| If you work at a practice | An issued Superbill keeps the doula's name, NPI and certification; Owners, Admins and the Client can open it. A Support Person cannot. | Checked 2026-12-24: `superbill_lines.staff_name`, `staff_npi` and `staff_certification`; `api/internal/superbill/mount.go` (`staffauth.OwnerAndAdmin`) and `portal.go` (not `OpenToSupportPerson`). |
| If you work at a practice | A Practice that bills under a person's name keeps that name and NPI. | Checked 2026-12-24: `practices.billing_name` and `billing_npi`, `superbills.provider_billing_name` and `npi_registry_checks`, none of which login deletion changes. |
| If you work at a practice | Typed words stay; the email address stays on the Invitation and in the record of email sent. | ADR-0033's stated limitations. Checked 2026-12-24: `practice_invitations.address`, `email_suppressions`, `staff_email_change_outbox`. |
| If you work at a practice | Payer enrollments stay after a place at a Practice ends, without the ID the payer gave. | #4155. Checked 2026-12-24: `departed_program_enrollments`; `program_enrollment.csv`. |
| If you work at a practice | A Staff member can add a picture of themselves, which is cut square, made smaller and stripped of location data, and kept as the copy, not the file sent. It is shown to the Members of each Practice they work at and to a Client who has or had a scheduled Visit with them, and is removed on request or with the login. | ADR-0080. Checked: `api/internal/profileimage` (`Normalize`), `api/internal/staffauth/picture.go` (the read routes), `api/internal/portal/doulapicture.go`, `api/internal/staffauth/logindeletion.go` (the file is deleted before the row is redacted). |
| If you work at a practice | A Staff member can add a phone number of their own. An Owner and an Admin of a Practice they work at read it, and so does a Doula with a granted Attachment to the same Engagement. No portal read carries it. | [#2937](https://github.com/markgoho/doula-cloud/issues/2937). Checked 2026-12-25: `api/internal/oncall/phone.go`, `api/internal/staffauth/phone.go`, `api/internal/staffauth/logindeletion.go`. |
| If you work at a practice | A deleted picture stays in the bucket's soft-delete window for up to 7 days. | `terraform/` `soft_delete_policy` on `doula-cloud-attachments` (604,800 seconds); ADR-0080, "Erasure and export". |
| If you work at a practice | A Staff member can send Feedback, kept with the browser's name and version. | `staffauth.FeedbackHandler`, mounted in `api/internal/staffauth/mount.go`; `GLOSSARY.md` **Feedback** ("any Staff member at any role"); `api/internal/feedback/browser.go`, `ParseBrowser`. |
| If you work at a practice | A Staff member's Feedback stays after her Login deletion and after a Practice's Deletion, names nobody once her login is deleted, and is deleted 24 months after it was sent. | `GLOSSARY.md` **Feedback** ("A Staff member's Feedback survives her Login deletion and then names nobody"), decided on #1501 Q3. Checked: `api/internal/staffauth/logindeletion.go` touches no `feedback` row, and the `staff` row the piece points to has its name and email replaced; `api/internal/practicedeletion/outbox_test.go`, `TestWorker_FinalizeDestroysClientFeedbackAndLeavesStaffFeedback` ("Staff items survive it"); `feedback.RetentionMonths`. |
| If you are a client of a practice | What a Practice can record about her. | `GLOSSARY.md` **Client**, **Engagement**, **Visit**, **Birth Plan**, **Message**; ADR-0017 (the Practice-defined layer). |
| If you are a client of a practice | A signed Contract records the time and the IP address. | ADR-0053 names `clientip.From` as the function a Contract signature already uses. |
| If you are a client of a practice | The portal signs in by an emailed link, with no password. | ADR-0026, "Magic link, minted by the BFF". |
| If you are a client of a practice | The payment form is Stripe's; DoulaCloud sends the amount and never the Client's name or what the Invoice is for; Stripe asks for a name and email address for a bank payment, and collects device information against fraud. | ADR-0076. Checked 2026-12-24: `api/internal/payments/no_client_at_stripe_test.go`. The portal Payment Element loads Stripe.js (#1020). |
| If you are a client of a practice | Ask the Practice first; DoulaCloud forwards a request the Practice leaves unanswered. | Spec #1556, "The Client section is written to the Client". |
| If you are a client of a practice | What an Erasure removes, that the history of changes becomes unreadable, and what stays: Visits and their notes, plans, Messages and files, Invoices, Payments, signed Contracts, the telehealth consent and the written recommendation. | ADR-0027. Checked 2026-12-24: `api/internal/client/erase.go` and `datamap.go`, which names every column erased and every column kept. No Stripe Customer exists to delete (ADR-0076). |
| If you are a client of a practice | What is held for a submitted Medicaid Claim. | ADR-0031's amendments; #3907, #4072, #4073. Checked 2026-12-24: `api/internal/client/erasehold.go`, `claimidentity.go`, `payerwords.go` and `claimfiles.go`. |
| If you are a client of a practice | Six years for New York Medicaid, from the latest of the last visit, the last send and the payment; ten years from the last visit for a New York Medicaid plan; no end date while the payer has not finished, or has answered a Claim with no record of the day it went. | Checked 2026-12-24: `retention` in `api/internal/payerrates/rates.json`; `decided`, `waiting` and `stillOpen` in `erasehold.go` (#4006, #4381). |
| If you are a client of a practice | Only an Owner reads held records; they are used for the same Claim only; an Owner finishes, and no timer does; the Practice tells the Client, and DoulaCloud sends nothing. | ADR-0031; #4195. Checked 2026-12-24: the `erasure-hold` routes in `api/internal/client/mount.go` (`staffauth.OwnerOnly`). |
| If you are a client of a practice | The record of who read a Client's sealed details: what it holds, who can read it, and six years. | ADR-0022's amendment; #3995; P8 of `docs/compliance/security-policies.md`. Checked 2026-12-24: `api/internal/sealedread` (`RetentionYears`, `Sweeper`); `SealedReadsHandler`, Owner-only. |
| If you are a client of a practice | A Client can send Feedback from the portal; it goes to DoulaCloud, never to her Practice. | `clientauth.FeedbackHandler`, mounted as `POST /api/portal/feedback` in `api/internal/clientauth/mount.go` ("any signed-in Client sends a piece of Feedback from any portal screen"); `PortalFeedback` in `app/src/routes/portal/(authenticated)/+layout.svelte`. `GLOSSARY.md` **Feedback**: "no Staff member reads it and a Practice's export leaves it out". |
| If you are a client of a practice | Her Feedback is erased when her record is erased, and when her Practice is deleted; a piece sent from a portal page with no single Engagement goes when the last Practice with a record of her erases it. | `client.Erase` calls `eraseFeedback` (`erase_client_feedback`, 00121) for the record and for each record merged into it (`api/internal/client/erase.go`); the Portal Account branch calls `erase_portal_account_feedback` only when `portal_account_reaches_a_live_client` is false. Practice Deletion reaches both through the same cascade: `api/internal/practicedeletion/outbox_test.go`, `TestWorker_FinalizeDestroysClientFeedbackAndLeavesStaffFeedback`. Decided on #1525 and #1501 Q3. |
| If someone shares their care with you | The Client gives the name and address; the invite names nobody; the person signs in with their own login; what they read, and that no Contract, Invoice or Payment reaches them. | ADR-0083. Checked 2026-12-23: `api/internal/supportperson`, `api/internal/portalinvite/outbox.go` (`supportInviteText`), `api/internal/clientauth` (`OpenToSupportPerson`) and the test that walks every portal route. |
| If someone shares their care with you | The Practice sees the name, the state and the Messages setting, never the address. | ADR-0083. Checked 2026-12-23: `api/internal/engagement/detail.go`. |
| If someone shares their care with you | Removal is immediate, clears the address, keeps the name, and deletes a login nothing else uses. | ADR-0083. Checked 2026-12-23: `api/internal/supportperson` and its tests. |
| If you visit this site | The site sets no cookies. A page with the waitlist form runs our utm-filling script, every page runs Pirsch's, the three calculators and the request page run a script of ours, and apart from the label script below no page runs another. | `site/src/routes/+layout.ts` (`csr = false`); `site/src/routes/+layout.svelte` (the Pirsch tag in `<svelte:head>`); `site/src/lib/components/WaitlistCard.svelte` (the inline script), which the home page and other marketing pages render; the `csr = true` in `site/src/routes/tools/*/+page.ts` and `site/src/routes/p/[slug]/request/+page.ts` (`grep -rn "export const csr" site/src/routes`, checked 2026-12-22). The calculators fetch nothing: `grep -rn "fetch(" site/src/routes/tools` finds none. ADR-0016; ADR-0051; ADR-0070; ADR-0082. |
| If you send a request to a practice | What is collected: name, email address, optional phone number and message; the IP address only for rate limiting, kept up to a day. | `api/internal/consultationrequest` (`Fields`, the limits, `BucketRetention = 24 * time.Hour` in `sweep.go`); `rate_limit_buckets` and `rate_limit_refusals` are swept for this endpoint's names; ADR-0070, "The abuse boundary". |
| If you send a request to a practice | Only the practice's Owners and Admins read it; the practice decides and DoulaCloud stores it for her. | ADR-0070, "Who sees it" (`staffauth.OwnerAndAdmin`) and "Privacy" (the founder's ruling of 2026-12-11). |
| If you send a request to a practice | Mailgun sends the practice an email carrying none of what was typed, at most one an hour; the sender gets no email. | ADR-0070, "Notification"; `api/internal/consultationrequest/notify.go` and its test; ADR-0009's content rule. |
| If you send a request to a practice | If the practice adds the sender as a client, only the message stays on the request. | ADR-0070, "Two acts"; `consultation_requests_state_shape` (00187), state `added`. |
| If you send a request to a practice | Deleted at once on dismissal, 90 days after receipt if nobody acts, and when the practice is deleted. | ADR-0070, "Retention and deletion"; `consultationrequest.Retention`; the `dismissed` and `expired` rows of `consultation_requests_state_shape`; `00191` (Practice deletion). |
| If you send a request to a practice | To ask for deletion, write to the practice, then to us. | The same route the client section gives (ADR-0027: erasure is the practice's act); ADR-0070, "Privacy". |
| If you ask a question on this site | What is kept: the question, the answer, the time and the question before it; no name, no email address, and no IP address beside it. The IP address only for rate limiting, kept up to a day. | Checked 2026-12-25: the `qa_questions` table, which has no column for who asked; `api/internal/question/mount.go` (the limits) and `sweep.go`. |
| If you ask a question on this site | Email addresses, phone numbers and long numbers are removed before a question is sent or kept. | Checked 2026-12-25: `scrub` in `api/internal/question/scrub.go`, called before either model and before the record, and its test. |
| If you ask a question on this site | A person reads questions and answers; a question is deleted after 24 months, or sooner by email. | ADR-0085. Checked 2026-12-25: `sweep_qa_questions`, and Questions in ops, which finds a question by its words and deletes it. |
| If you visit this site | `/ask` runs a script of ours that sends the question; it sets no cookie and stores nothing in the browser. | Checked 2026-12-25: `site/src/lib/components/Ask.svelte`. |
| Who else receives data | OpenRouter receives each question with up to three earlier ones and their answers, and passes them to Google, Cloudflare and Fireworks, only where they are not kept or used for training. | ADR-0085. Checked 2026-12-25: `api/internal/question/openrouter.go`, which names those hosts on every call and sends `zdr: true` and `data_collection: "deny"`. |
| How long we keep data | A request, and the IP address of a request. | The rows above; ADR-0070. |
| If you visit this site | Pirsch counts visits to every page, from a daily-salted hash of IP address, user agent and date; the IP is not stored; no cookie; counts held in Germany. It also records the referring site, outbound link presses and file downloads. | ADR-0016, amended 2026-12-25; [Pirsch's script documentation](https://docs.pirsch.io/get-started/frontend-integration), read 2026-12-25; Pirsch's privacy documentation as recorded on [#363](https://github.com/markgoho/doula-cloud/issues/363). |
| If you visit this site | Firebase Hosting delivers each page and receives the IP address. | `firebase.json` hosting targets. Buttondown appends `?email_address=<address>` to its signup redirects; both redirects end in `#_`, so the address lands in the fragment, which the browser does not send, and Firebase Hosting never receives it ([#1897](https://github.com/markgoho/doula-cloud/issues/1897); the comments in `site/src/routes/check-your-inbox/+page.svelte` and `site/src/routes/on-the-list/+page.svelte`). Firebase Hosting's request logs are not exported to Cloud Logging for this project (checked 2026-10-24 on #1897). |
| If you visit this site | Buttondown keeps the waitlist, with the four campaign tags; the list writes once, in January. | ADR-0014 (Buttondown; one confirmation, one January broadcast); ADR-0016 (the four hidden fields); `site/src/lib/waitlist.ts` (`WAITLIST_FORM_ACTION`). |
| If you visit this site | Do Not Track. | CalOPPA §22575(b)(5) asks a policy to say how the site responds to a Do Not Track signal. |
| Who else receives data | Google Cloud runs the service and stores all data in the United States. | `terraform/cloud_sql.tf` (`region = "us-central1"`); `docs/environment.md` (the attachments bucket in `us-central1`; the Cloud Tasks queue). |
| Who else receives data | Google Identity Platform checks each Staff sign-in. | ADR-0026. |
| Who else receives data | Firebase Hosting delivers the app and the site. | `firebase.json`. |
| Who else receives data | Buttondown keeps the waitlist; Pirsch counts visits to every page. | ADR-0014; ADR-0016. |
| Who else receives data | Mailgun sends every email and deletes its logs within 30 days. | ADR-0012; ADR-0030 (logs held 1 to 30 days by plan); ADR-0027 ("Mailgun self-purges within 3–30 days"). |
| Who else receives data | Stripe takes both kinds of payment, holds each Practice's own account, and is never sent a Client's name. | ADR-0007; ADR-0032; ADR-0076; `docs/environment.md` "Stripe: two surfaces, one key". |
| Who else receives data | Stedi carries coverage checks, Claims and payer enrollments, and the payer receives them. | Checked 2026-12-24: `api/internal/clearinghouse/clearinghouse.go` (`EligibilityRequest`, `ClaimSubmission`, `Provider`, `EnrollmentRequest`); `STEDI_MODE` is `production` in `terraform/cloud_run.tf`. |
| Who else receives data | The NPI registry receives an NPI and nothing else. | #3917, #4296, #4297. Checked 2026-12-24: the lookup sends the number alone; `npi_registry_checks` and `staff_npi_checks` keep the answer; `redactOwnNPIChecks` in `api/internal/staffauth/npicheck.go` takes the NPI and names off a person's own when the login is deleted. |
| Who else receives data | The browser's push service carries a signal with no content. | ADR-0002 (a content-free Web Push wakes the service worker, which fetches the content from the BFF). |
| Who else receives data | GitHub keeps a note of each piece of Feedback in a private repository: its kind, the route pattern, the app build, the screen width, the browser, the time sent, the role, and a link only we can open; never the words typed, the full address, the sender or the Practice. The note stays after the piece is erased or deleted. | The outbox that files it (#1524) is built: `api/internal/feedback/issue_outbox.go`, `issueTitle` (kind and route pattern only) and `issueBody` (the field list #1501 Q1 settled; `issueClaimQuery` never selects the free text). The route pattern is SvelteKit's `route.id`, which the app sends and which never holds a resolved id; both send routes refuse one that is not a pattern (`ValidRouteID` in `api/internal/feedback/feedback.go`, #1697). The link opens the piece in ops, `<OPS_BASE_URL>/feedback/<id>`, which only a Platform operator can read, and each read is recorded (ADR-0062, 00156, `ops_feedback_piece`). An Erasure closes the issue and labels it `erased` (`erasedLabel`, #1525); retention leaves it untouched (`deleteExpired`). This row replaced, in the version of October 2, 2026, the first version's row that said GitHub was not on the list because the outbox was not built. |
| Who else receives data | Business tools, such as email and AI assistants, can handle a practice's name and account details and messages people send us, and never the records a practice keeps about its clients. | The founder chose on 2026-12-25 to describe these tools and not to name Anthropic, and to promise a name only for a company that receives data to run DoulaCloud. The connector in ops (ADR-0062, "Amendment, 2026-12-24: Claude reads ops"; `api/cmd/ops/connector.go`) gives practice names and account facts and no client, which a test holds, and takes an address to let sign up. The founder's Claude can also read the mailbox that `hello@doula.cloud` reaches, so the policy does not say that these tools never get a person's name or words. Nothing in code stops the founder from putting a client's record into one: the last sentence holds only while nobody does. Checked 2026-12-25. |
| Who else receives data | What an AI assistant that a practice connects receives, what it can suggest, and what we keep about it. | Checked 2026-12-25 against `api/internal/assistant`: `connect` is behind `staffauth.OwnerAndAdmin`, and `assistants` in `assistant.go` lists Claude and ChatGPT and no other. The tools in `server.go` are the whole of what it can ask for: `lookups.go` gives the Practice's name, which setup steps are done, the Contract terms and the plan questions, totals and page addresses, and withholds an amount one Client owes. `TestTools_NoLookupAnswersWithAnythingAboutAClient` seeds a Client and finds none of the facts in any answer, and `api/assistant_guardrail_test.go` holds every other route to refusing its token. A suggestion is a row in `assistant_suggestions` until a person saves or discards it. A connection is a row in `assistant_connections`, deleted when a person disconnects it, an Owner turns assistants off, or the Membership, role or login it stands on ends; one that is only idle stays listed in Settings until then. Its tokens are kept as hashes. Activity keeps the connect, the disconnect, the switch, each suggestion, and its save or discard; an ending that follows a role change or a removal is recorded as that change. |
| Cookies and storage on your device | Two cookies, `__session` and, for Staff only, `__Host-device`, ending at sign-out or expiry. | ADR-0004; ADR-0026 ("the same `__session` cookie"); `api/internal/authn/authn.go` and `devicecookie.go` (both cookies' `MaxAge` is the session's lifetime). Checked 2026-12-23. |
| Cookies and storage on your device | An encrypted copy of the clients a person is assigned to, which the app cannot open after sign-out or expiry, deleted then or at the next open, and per client at the next contact. | #1930; ADR-0059 as amended 2026-12-23; `app/src/lib/deviceStore.ts` and `deviceCopy.ts`; `api/internal/devicecopy`. Checked 2026-12-23. |
| Cookies and storage on your device | Google's sign-in library keeps the sign-in in browser storage until sign-out. | `app/src/lib/firebase.ts` calls `getAuth`, whose default persistence is the browser's local storage; `signOut` clears it. |
| Cookies and storage on your device | What a Staff member has typed and not sent is encrypted on the device, deleted when it is sent and at sign-out, opened after an expired session by the same person only, and deleted a day after its tab was closed. | #1934; ADR-0059 as amended 2026-12-25; `app/src/lib/typedForms.ts` (`CLOSED_TAB_MS`) and `forgetAtSignOut` in `deviceStore.ts`. Checked 2026-12-25. The versions before January 1, 2027 say the tab's own storage, which was so then. |
| Cookies and storage on your device | A new Client's unfinished form is kept on our servers for the person who typed it alone, until it is saved or discarded or their Membership ends. | #1715; `api/internal/client/drafts.go` and the `client_drafts` table. Checked 2026-12-25. |
| Cookies and storage on your device | A Visit, a Visit's notes or a Message written with no signal is encrypted on the device and sent when the signal returns; after an expired session it stays, unreadable, until the same person signs in; at sign-out the person chooses to stay or to delete it. | #1933; ADR-0059 as amended 2026-10-24 and 2026-12-25; `app/src/lib/unsentWrites.svelte.ts` and `unsentAtSignOut.svelte.ts`. Checked 2026-12-25. |
| How long we keep data | A deleted file, of any kind, stays in the bucket's soft-delete window for up to 7 days. | `terraform/storage.tf`: `soft_delete_policy` on `doula-cloud-attachments` (604,800 seconds), which holds every file the app stores. Checked 2026-12-25 (#3718). |
| How long we keep data | Daily backups, each kept 7 days. | `terraform/cloud_sql.tf`: `backup_configuration` enabled, `retained_backups = 7`. ADR-0027 states that shredding is not retroactive across the backup window. |
| How long we keep data | Feedback is deleted 24 months after it was sent, unless erased sooner; GitHub's note stays. | `feedback.RetentionMonths = 24` and `IssueWorker.deleteExpired` in `api/internal/feedback/issue_outbox.go`, which compares against `sent_at` and queues nothing for the issue. Decided on #1501 Q4; built by #1525. |
| How long we keep data | A Practice's Deletion erases every Client's details and everything held for a Claim, and leaves the rest locked. | ADR-0031. Checked 2026-12-24: `api/internal/practicedeletion/outbox.go`; `held_claim_record.csv` in the archive. |
| How long we keep data | What stays after deletion, and why. | ADR-0031; ADR-0033; ADR-0053 (the agreement row survives both). |
| How we protect data | A safeguards program. | New York General Business Law §899-bb (SHIELD Act), `signup-agreement-requirements.md` §3. |
| How we protect data | Encrypted connections; encrypted storage; each Practice kept apart by the database; a second factor; a Client's history locked with its own key. | HTTPS on Firebase Hosting and Cloud Run; Google Cloud's default encryption at rest; `api/internal/rlsguardrail`; ADR-0026 (TOTP); ADR-0027 (`client_data_keys`). |
| If there is a breach | The Practice is told, so that it can tell its Clients; the law's other notices are given. | New York General Business Law §899-aa: a business that holds data it does not own tells the owner. |
| Children | For adults; a record can name a baby. | ADR-0015 (the baby on an Engagement). |
| Where this policy applies | United States only, with no GDPR statement. | ADR-0027, ADR-0031 and ADR-0033 put every non-US jurisdiction out of scope. |
| When this policy changes | 30 days' notice of a material change; a material change to data already held applies only after an Owner agrees. | ADR-0053; `changed-terms-notice-and-assent.md` §7 (FTC, _Gateway Learning_, and its 2024 restatement). |
| Contact us | An address that reaches a person. | Spec #1556. |
