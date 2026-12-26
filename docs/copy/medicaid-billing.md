# The Medicaid billing section

One section, `site/src/lib/components/MedicaidBilling.svelte`, on `/pricing` and the four comparison pages. A comparison page adds one line on what the other tool's own pages say about claims, recorded in that page's document. It links to the full page, [`/doula-medicaid-billing`](doula-medicaid-billing.md).

**Written 2026-12-25,** after the founder said "we should really be selling medicaid billing HARD", and then: "we're not 100% live with medicaid billing, but we shouldn't be sending people away because we don't have it yet". So the section sells it, and says before the list of what it does that it is being turned on one practice at a time. The founder has not read it aloud yet.

**The reader:** a doula who bills Medicaid or wants to, in New York first.

## What each line rests on

| The line | Where it was read |
|---|---|
| Up to $1,500 in New York City and $1,350 in the rest of the state | `site/src/lib/payerRates.json`, `medicaid-ny`: $750 and $675 for the birth, and 8 visits at $93.75 and $84.37. The section's spec works both out from the file, so a new rate fails it |
| Built to send claims | `api/internal/claim`; [#335](https://github.com/markgoho/doula-cloud/issues/335) |
| Turned on for one practice at a time | `docs/flags.md`, "Medicaid billing". The Flag was off for every practice on 2026-12-25, and no real claim had been sent ([#4533](https://github.com/markgoho/doula-cloud/issues/4533)) |
| Another state is picked by who asks | The founder's comment of 2026-12-24 on [#4536](https://github.com/markgoho/doula-cloud/issues/4536) |
| The coverage check says which plan | `GLOSSARY.md`, **Eligibility check** |
| A claim starts from the visits, with dates, codes and the expected payment | `GLOSSARY.md`, **Claim** |
| Paid, or denied and why, and the last day to fix it | `ClaimStanding.svelte` in `app/` |
| The expected payment and the last day are for a claim to the state, not to a plan | `rates.json`: every `mmc-ny-*` payer is `rate-not-published` and has no `filing` (read 2026-12-26) |
| Nothing extra for a claim, a check or a second try | [#547](https://github.com/markgoho/doula-cloud/issues/547) |
| Each doula enrolls, and a practice can bill as a group | `GLOSSARY.md`, **Program enrollment** and **Certification Statement** |

**When it changes.** Once Medicaid billing is on for everyone, cut the second paragraph's first two sentences. When a second state is added, the heading and the first paragraph change.

---

## Medicaid billing for New York doulas, included in the price

New York Medicaid pays a doula up to $1,500 for one pregnancy in New York City, and up to $1,350 in the rest of the state. You have to send claims to get it, and DoulaCloud is built to send them.

Medicaid billing isn't on yet. After DoulaCloud opens, I'll turn it on for one practice at a time. If you want it early, write to me at [hello@doula.cloud](mailto:hello@doula.cloud). If you bill Medicaid in another state, tell me which one, because that's how I'll pick the next.

Once it's on, you can:

- **Check that Medicaid covers your client** before you bill, and see which plan it is.
- **Start the claim from your visits.** The dates and the billing codes are already filled in. If the claim goes to the state and not to a health plan, you also see what it should pay.
- **See what happened to it:** paid, or denied and why. For a claim to the state, you also see the last day you can fix it.

You don't pay extra for a claim, a coverage check, or sending a denied claim again. Each doula has to be enrolled in New York Medicaid and sign a form for the state every year. A practice can bill as a group.

[How to bill New York Medicaid from DoulaCloud](doula-medicaid-billing.md)
