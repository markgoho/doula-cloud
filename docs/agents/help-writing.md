# Writing Help: a section from nothing to finished

For whoever writes, changes or reviews a page of `doula.cloud/help`: a first writer, a reviewer, or the daily run. [ADR-0087](../adr/0087-help-explains-the-staff-app-to-one-reader-at-a-time-and-a-daily-run-keeps-it-true.md) holds the decisions and their reasons; [#4306](https://github.com/markgoho/doula-cloud/issues/4306) settled the rules for words. This document is the procedure.

The model to copy is On call: `content/sections/on-call.ts` and `content/shots/on-call.ts`, both under `site/src/lib/help/`. Every path below that starts with `content/` is under it too. What a section, a part, a note and a shot can hold is in the types, with an example at the top of each file: `section.ts` and `shots.ts`.

## The steps

Run every command at the repository root.

1. **Read** the struck lines in `content/struckLines.ts`, the types above, and On call's two files.
2. **Find out what each reader can see and do**, as below. Finished when you can say, for every button on the screen, which of the four readers has it, and where in the code that is decided.
3. **Look at the screen as each reader.** Give the shot list one `screen` shot for every reader who has the section, and leave the stack up while you work:

   ```sh
   bun run --cwd app help:pictures /tmp/help-look <page> --stay
   ```

   It takes about 90 seconds to come up. Run it in the background with its output in a file, and read the lines that start with `help:pictures`. From then on, each time you save the shot list, only the shots you changed are taken again, in about five seconds. Put a file at `/tmp/help-look/stop` to end it, and wait for it to finish before another run: one worktree holds one stack. It ends by itself after ten minutes with no change. A change to the app itself needs a new run. On a machine without Playwright's own browser, set `CHROMIUM_PATH` (`/opt/pw-browsers/chromium` in a cloud thread).
4. **Choose the parts**, then write the words, the shots and the markers together. Open every picture you take.
5. **Take the pictures twice from cold, and publish them.** A `--stay` run can't be published.

   ```sh
   bun run --cwd app help:pictures /tmp/help-a <page>
   bun run --cwd app help:pictures /tmp/help-b <page>
   bun run --cwd app help:pictures:compare /tmp/help-a /tmp/help-b
   ```

   Finished when the last line counts no picture as unsteady. An unsteady one has something on it that changes between runs, such as a list with no fixed order: fix that in the app, or crop it out.
6. **Run the checks.** All of them have to pass:

   ```sh
   bun run --cwd site build:help        # every rule a machine can check, with the section, the reader and the line
   bun scripts/help-labels.ts           # every bold label is in the app's text
   cd site && bunx --bun vitest --run --project server src/lib/help
   ```

   Lint runs from `site/`, which holds its configuration: `bun lint --no-script --type-aware -c oxlint.config.ts src/lib/help`, then `node_modules/.bin/eslint -c eslint.config.js <the files you changed>`.

7. **Look at the built pages**, every one, at all three widths. The second command says so when a page is too wide.

   ```sh
   bun run --cwd site help:look /tmp/help-pages <page>
   ```

   Read each page from top to bottom in one go, as its reader. At 320px, check that you can read every word in the parts' pictures and that no marker covers another.
8. **Have it reviewed** with the brief below, and fix what it finds.
9. **Open the pull request**, with a "Help review" section that lists the findings and what changed for each, and the pictures from step 7. It merges itself like any other. Nobody is asked to approve it.

## Bringing a page up to date

For a page that is live, when the app has changed since it was last true.

1. **Find the paths that hold its wording.** That is the route's folder, the files in `app/src/lib/` and the components it imports (`grep -n "#lib" <each .svelte file in the folder>`), and the packages under `api/internal/` that answer it. The words a screen shows are often in a lib file, such as `app/src/lib/cannotBeReached.ts` for On call.
2. **List what changed there**, one path to a line. A route folder has square brackets in it, which git reads as a pattern: without `:(literal)` the list comes back empty and says nothing is wrong.

   ```sh
   git log --oneline <base>..HEAD -- \
     ':(literal)app/src/routes/practices/[practiceId]/on-call' \
     app/src/lib/cannotBeReached.ts api/internal/oncall
   ```

   `<base>` is the commit the page was last checked against. An empty list for a busy screen is a mistyped path until you have seen the same command list something older.
3. **Read each diff**, not only its title, and hold every line of the page against it, for each reader: the words, notes, text alternatives, shots and markers.
4. **Change only what is false now.** Leave a true line alone, however you'd have put it. Add one only when the app now does something a reader would come looking for and the page has no answer to it. Name the commit behind every change, the new lines too, in the pull request.
5. **Take the pictures twice from cold and compare**, as in step 5 above, even when no shot changed, because the screen may have. Without a new shot you can skip `--stay`. The compare writes over the published pictures, so to see old and new side by side, copy the folder first or read the old one with `git show HEAD:<path>`.
6. **Look into every picture it replaced.** If nothing in the app explains the change, look at what fills the stack: `app/scripts/demo-practice.ts`, `app/scripts/scenarios.ts` and `app/scripts/helpPictures/`. A person added to the demo Practice gives everyone after that one another color. If the picture still matches its words, publish it and say why it changed. If you can't tell why, don't publish it.
7. **Finish with steps 6 to 9 above.**

## What each reader can see and do

| Reader | Who that is in the pictures | In the code |
|---|---|---|
| `work-alone` | Maya Okonkwo | Owner, Admin and Doula at once, with no other Staff: `hasDoulaChoice` and `hasOtherStaff` are false |
| `run-a-team` | Renata Alvarez | `isOwnerOrAdmin`. An Owner and an Admin share this page, so say where they differ |
| `on-a-team` | Priya Raman | An employee: neither Owner nor Admin, and sees the whole Practice |
| `contractor` | Lena Vasquez | `isAmbientContractor`: sees only the work the contractor was added to |

- **What is on the screen** is decided in the route under `app/src/routes/practices/[practiceId]/` and by the functions in `app/src/lib/roles.ts`.
- **What is allowed** is decided by the BFF. Find the route in the package's `mount.go` under `api/internal/`, and read its gate (`AnyStaff`, `OwnerAndAdmin`) and then the handler, because many gates are inside it. A button can be on a screen for someone the BFF refuses. On call shows a contractor **Add due date**, and only an Owner, an Admin or an employee can save one, so that reader's page says who to ask.
- **What happens after a press**, such as who gets an email, is in the handler and its outbox, not on the screen. Read it before you write it.
- **Follow every button to its end** with `steps` in a throwaway shot. Nothing is saved while pictures are taken, so read the code for what comes after the last press.
- A state the seed doesn't have (nobody on call tonight, say) can still be described in words, if the code is clear. Work behind a Flag stays out. One exception shows in the pictures: everyone has a **Medicaid billing**, Off row in Settings with that Flag off. No part of Help names it, and the app's link from that screen opens Settings.
- The code is the truth about now. The old drafts on the tickets, and the prototype, are out of date.

## Choosing the parts

- A part is a thing a person came to do or to understand, not a region of the screen. Four to six is usual.
- Its heading is the app's own word where there is one ("Births", "Add time away"). Otherwise it is what the reader wants done ("Fill a gap").
- Order them as a person looks: what the screen shows, from the top down, then the buttons beside its title.
- Leave out what the screen makes plain. On call says nothing of the **Show 3 more** button.
- A thing is explained in full once. Elsewhere, link to that part: `[Births](on-call#births)`, or to a setting's page: `[On-call rule](settings/on-call)`. Its key is its public address, so it never changes once it is live.
- A note is for what a reader looks for and can't find: a missing button, birth or name. It gives the reason, then who to ask or where to look.
- Steps are for three or more things done in order. They follow the screen, one press or one answer each, with the button's own words.
- **Small pages over long ones** (founder, 2026-12-25). Each setting is a page of its own under Settings: `sections/settings/<key>.ts`, in `pages.ts` with `...A_SETTING`, and named in the `pages` of the part of `sections/settings.ts` that has its group. Its `<page>` in the commands here is `settings/<key>`. It needs no whole screen, and two or three parts are enough.
- An address that has pages under it is a page worth reading by itself, as Settings is.
- A section a reader's menu doesn't have needs a line in `notInMenu`: that it isn't there, why, and who to ask.

## The words

Write to one busy doula, the way you'd explain it across a table. Say each paragraph aloud. If you'd be embarrassed to say it to someone, rewrite it.

- **Lead with what it means for the reader**, then what to press. "If nobody is on call, the card turns orange. Press **Add a Doula** on it to pick someone."
- **Join what belongs together.** Grade 6 or lower and 20 words to a sentence are ceilings, and On call sits well under them. When the score fails, find a shorter word before you cut a sentence in two. A row of six-word sentences is as bad as a long one.
- **Vary the lines.** If three paragraphs start with "Press", or four parts have the same shape, change one.
- **"You" is the reader.** DoulaCloud is never "we". The one "I" is the line at the foot, which the page adds.
- **A name or "the Client", "a Doula", "that person"** for anyone else, never "she" or "they" for one person.
- **A label is bold and exact**, in the words and case of the button. One the app builds from parts goes in that line's `builtLabels`, or describe it: "the menu next to them".
- **A capital on a record's name**, as the screen has it: Client, Practice, Offer, Invoice, Doula for someone at the Practice. "Sign in", contractions, no dash that adds a thought.
- **Say what it does and stop.** No praise, no slogan, no price (link to `/pricing`), no promise the app can't show.
- **A line two readers share is written once.** Give a line `readers` only where the truth differs. Then read each version on its own, because a word like "team" can leak into the solo one.
- `longSentence` takes a reason for a sentence over 20 words. The grade takes none.

## Pictures and markers

- **The whole screen** is one shot, `screen`, with `eachReader`. It holds the markers. **A part's picture** is a crop of what the words are about, and most parts have one. A part of plain controls doesn't need it.
- A cropped shot is taken in a 480-wide window, so its words stay readable on a 320px page. Set `width` only where the app has to be wider to make sense, then look at it at 320px.
- **Crop to whole things.** Name the first and the last with `crop: { to: [first, last] }`, such as a dialog's heading and its button. Cutting with `height` slices through a row. Lower `padding` when a sliver of the next thing shows.
- Two or three rows of a long list are enough. Choose the rows that show what the words say.
- **The first marker is the first part**, because the page takes the numbers from the order of the parts. Point one at the heading of what the part is about, or at the button. On a phone a number covers about 110px of the screen, so two things closer than that need different targets, or a `nudge`.
- A part with nothing to point at says `isOnScreen: false`.

**The text alternative** says what the picture shows to someone who can't see it, in the screen's own words: the heading, then the facts that matter. "Two births. Casey Estrada, due March 3: Rowan Petrosyan to March 10, then nobody on call March 11 to 17." Leave out colors, "a picture of" and anything the paragraph beside it already says. For a whole screen, say whose it is and what is on it, from the top down.

## The review

A fresh agent that didn't write it. Give it the brief below with the blanks filled in, and nothing more. Never give it your reasons, this conversation, the ticket, or what you're unsure of: a reviewer who knows why a line is there reads the reason into it.

> You are reviewing pages of DoulaCloud's public Help before anyone else reads them. You didn't write them. Work in `<worktree>`. Change nothing, and report what you find.
>
> **You have:** the section, `site/src/lib/help/content/sections/<page>.ts`; what changed in it, `git diff <base> -- <that file>` (all of it, for a new section); its pictures and markers in `site/src/lib/help/content/pictures/<page>/`; the built pages, as pictures, in `<folder from help:look>`; the lines the founder struck, `site/src/lib/help/content/struckLines.ts`; the app's code: `<the route's folder, and the api package>`; and the rules, "What each reader can see and do" to "Pictures and markers" in `docs/agents/help-writing.md`.
>
> Open every page picture first and read it as the doula it is for, before you read any code. Write down each line where you stopped, or read twice. Then check all six, line by line:
>
> 1. **True.** Every statement, text alternative and marker matches the picture or the code. Name the file and line that proves it, or that proves it wrong.
> 2. **The right reader.** Each of the four versions says only what that reader can see and do, by the screen and by the BFF. A thing the reader has and the page leaves out is a finding too, if a person would look for it.
> 3. **Steps** are in the order the screen asks for them.
> 4. **It reads like a person talking.** Not choppy, not cut up to pass a score, not the same shape again and again. Say it aloud.
> 5. **Nothing has the shape of a struck line**, in new words.
> 6. **A line that was still true was left alone.** Every change to an old line has a change in the app behind it. So has every new line, and a reader would look for what it says. For a new section, say "new".
>
> For each finding give the reader, the line, the number of the check, what is wrong and the proof. You may offer one plainer version. Don't rewrite the page, and don't report what you would merely have said another way. End with **pass** or **fail** for each part of the page. A part fails on any finding under 1, 2, 3, 5 or 6, or on a line under 4 that a person would stumble on.

**After a failed review**, fix the findings and have the parts that failed reviewed again by another fresh agent. Twice at most. If a part fails the second time, put that part back as it was, publish the rest, and open an issue labeled `help-fix` with the page, the readers, the line and both reviews' findings. In a section that isn't published yet there is nothing to put back, so leave the part out, and say so in the issue. An agent works those issues. The founder isn't asked.

## When the founder strikes or rewords a line

It can come in any words, anywhere: "that sounds weird", "nobody says gap", a screenshot with a line circled. It is an instruction. Ask nothing, unless you can't tell which line is meant.

1. **Find the line where it is stored**, once, in `content/sections/`. Search for a few of its words, since one page shows it without its marks. If its readers share it, all of them get the fix.
2. **Fix it there.** The founder's own wording goes in exactly. With no wording given, write the line again so that the objection is gone.
3. **Mark it as the founder's**: `foundersWords` on that line, with the date and what was asked, as in `foundersWords: "2027-01-04: say 'days with nobody', not 'gap'"`. From then on it stays as it is while it is true. When the app makes it false, change only the false part and keep the mark.
4. **Log it** in `content/struckLines.ts`: the whole old line in `text`, the founder's words in `why`, the new one in `replacedBy`, and the date in `on`. A line that was only taken out has no `replacedBy`. The build fails if it comes back word for word, and the reviewer looks for its shape.
5. **Look for the same shape elsewhere in Help**, and fix those lines too. They are yours, so they get no mark.
6. Run the checks in step 6 and open the pull request. It goes live with no other approval.

If the founder's wording fails a check, the founder wins over the words: give a long sentence its `longSentence`. Where the check has no way past it, use the nearest wording that passes, and tell the founder what you changed and why.
