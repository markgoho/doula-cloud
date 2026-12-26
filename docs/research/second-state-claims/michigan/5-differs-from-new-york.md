# Michigan 5: What differs in kind from New York

Written on December 24, 2026 and checked against the code again on December 26, 2026.

For [Claims code says which of its rules are New York's (#4542)](https://github.com/markgoho/doula-cloud/issues/4542) and the tickets beside it. A difference in kind needs new behavior. A new price or a new number does not, so prices and counts are not here. Rule numbers point to [`3-claim-rules.md`](3-claim-rules.md).

## The gaps already ticketed

| Ticket | In Michigan |
|---|---|
| [A Claim line for a payer that pays by 15 minutes says how many units the Visit was (#4529)](https://github.com/markgoho/doula-cloud/issues/4529) | Not needed. A visit is one unit. |
| [A birth is claimed under the code for the kind of birth it was (#4530)](https://github.com/markgoho/doula-cloud/issues/4530) | Not needed. One birth code. |
| [The claim check counts every kind of limit in the rates file (#4531)](https://github.com/markgoho/doula-cloud/issues/4531) | Not needed. 12 visits and 1 birth in a pregnancy, and one visit a day (MI11), are kinds the check counts. |
| [A Visit is claimed as the payer's own service, not only New York's two (#4532)](https://github.com/markgoho/doula-cloud/issues/4532) | **Needed.** The code knows New York's `perinatal` and `birth`. Michigan's visit is called `visit` in the rates file, so no Michigan visit can be claimed until this is done. |
| [Claims code says which of its rules are New York's (#4542)](https://github.com/markgoho/doula-cloud/issues/4542) | Closed on December 25, 2026. It moved the diagnosis codes, the birth attestation, the places of service and who is billed first into the rates file. What is left of it for Michigan is marked below. |

## New behavior

1. **The diagnosis changes with the birth.** Z33.1 before it and on it, Z39.2 after it (MI4, MI5). New York uses other codes. **Now data:** the rates file holds one code for each side of the birth.
2. **The birth's proof is different.** New York asks whether a licensed practitioner attended. Michigan asks whether the Doula was there in person, or on site, all the way through (MI20). **Half is now data:** New York's question is asked only where the rates file says so. Asking Michigan's own question would be new.
3. **A video visit is written the other way round.** Michigan wants the in-person place plus modifier 95, next to HD, so a line can carry two modifiers (MI26). Two modifiers work today. The place code is the open part: the rates file gives a video visit one fixed code, and Michigan wants the one for where the visit would have been. Phone visits and births by video are refused before a Claim is made (MI27, MI28).
4. **Other insurance comes first.** The Practice has to find out whether it covers doula care, bill it if so, and put it on the Medicaid Claim either way (MI47 to MI50). New York bills Medicaid first and needs none of this. The code refuses a Claim to any payer whose file does not say it is billed first, so Michigan gets none until this is built.
5. **Where a birth is paid changes on a date.** Hospital only through December 31, 2026. Hospital or home from January 1, 2027. Never a birth center (MI22 to MI24). A list of allowed places has no dates today. It needs them only if DoulaCloud bills a Michigan birth from before January 1, 2027.
6. **The limit belongs to the Client, not the Practice.** Visits by doulas elsewhere use it up, and the first claims in win (MI13). DoulaCloud can count its own and warn. Only the payer knows the total.
7. **More visits can be approved ahead.** Up to 6, with an approval to record and put on the Claim (MI14).
8. **The clock runs from the visit, not the denial.** Everything ends 12 months after the date of service, corrections and voids included, except giving money back (MI37 to MI39, MI46). New York's 60 days from a denial and its delay codes have no match. A late exception starts with a caseworker, then a comment on the Claim (MI40, MI41).
9. **Some corrections are not allowed.** A wrong NPI or Medicaid number takes a void and a new Claim. A Claim with every line rejected takes a new Claim (MI44, MI45).
10. **The Practice has to choose the clearinghouse at the state,** and only one can receive the remittances (MI56, MI57). A remittance can also hold claims DoulaCloud never sent (MI58). Matching has to leave those alone.
11. **A video visit's record needs two more facts:** why it was by video, and how the Client was helped to use it (MI30).

## What New York needs and Michigan does not

- The yearly notarized certification. None was found.
- A rate region from the Client's ZIP code. One rate covers the state.
- A recommendation with an end date.
- Paper for certain claims.

Each of these is a fact in the rates file that Michigan's row leaves out, so none is asked.

## Looks different, but is only data

The codes, the modifier, the rates, 12 visits, the 20-minute minimum, the payer ids, each plan's deadline, and how long records are kept (7 years for the state, 10 for the plans, 11 for Priority Health).
