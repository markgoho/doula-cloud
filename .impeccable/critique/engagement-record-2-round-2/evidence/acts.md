# Acts evidence, Engagement record

HEAD `0312aa22d7997105e129aff0ed886a7e8c370256`. Script: `app/scripts/climb-evidence/acts.ts`, run against http://localhost:5273 on 2026-12-12T13:39:31.483Z in 492s. Every non-GET to /api/ was fulfilled or aborted by the script (default 403 `{code: FORBIDDEN}`); nothing saved reached the BFF (the one POST let through is the Clients list's own read, `POST .../clients/list`, which carries the typed name in its body and saves nothing). The only other requests the script itself sends to the BFF are section 10's and section 12's dry probes, each with a body no field accepts (section 12 sends an Idempotency-Key on each). Raw readings: `acts.json` beside this file. Shots: `shots/`.

Conventions: "presses" counts from arriving on the record; picking a line is 1 even when that line was already open. Focus is `document.activeElement` (tag and computed name). "pageUnchangedAfterCancel" compares `main`'s innerText before opening and after Cancel. Role and width are on every reading.

## 1. 3b: every form, open / Cancel / Escape (and Lena on Morgan Grier: "Ask an Owner or Admin to void this Contract")

### Summaries

**5a: what appears before anything is sent**

- Mark care complete (renata, 1280): opener "Mark care complete"; presses 1; focus after open h2 "Mark care complete"; kind dialog(dialog); requests sent on the press: none
- Take off (inside the Doulas dialog) (renata, 1280): opener "Take off"; presses 2; focus after open h3 "Take Priya Raman off this work?"; kind dialog(dialog); requests sent on the press: none
- Void this Contract (Camille) (renata, 1280): opener "Void this Contract"; presses 2; focus after open h3 "Void this Contract?"; kind section; requests sent on the press: none
- Void this Contract (Imani, open request) (renata, 1280): opener "Void this Contract"; presses 2; focus after open h3 "Void this Contract for good?"; kind section; requests sent on the press: none
- Offer Withdraw (Tamsin) (renata, 1280): opener "Withdraw"; presses 2; focus after open h3 "Withdraw this Offer?"; kind section; requests sent on the press: none
- Remove payment (Morgan Grier) (renata, 1280): opener "Remove payment to Lena Vasquez"; presses 2; focus after open textarea "Reason"; kind dialog(dialog); requests sent on the press: none
- gap Clear (renata, 1280): opener "Clear Priya Raman's time out of reach from Sat Dec 12, 8:22am"; presses 2; focus after open h3 "Clear this time out of reach?"; kind section; requests sent on the press: none
- Invoice Void (Imani, Dee) (dee, 1280): opener "Void"; presses 2; focus after open h3 "Void INV-0003?"; kind section; requests sent on the press: none
- Invoice Write off (Imani, Dee) (dee, 1280): opener "Write off"; presses 2; focus after open h3 "Write off INV-0003?"; kind section; requests sent on the press: none
- Invoice Void (Camille INV-0036, Dee) (dee, 1280): opener "Void"; presses 3; focus after open h3 "Void INV-0036?"; kind section; requests sent on the press: none
- Invoice Write off (Camille INV-0036, Dee) (dee, 1280): opener "Write off"; presses 3; focus after open h3 "Write off INV-0036?"; kind section; requests sent on the press: none

**7f: presses to the focused first field (1280x800)**

- Record a time out of reach (renata, 1280): opener "Record a time out of reach"; presses 2; focus after open h3 "Record a time out of reach"; kind section; requests sent on the press: none
- Birth outcome first answer (Priya, 7f) (priya, 1280): opener ""; presses 2; focus after open input "The baby was born alive"; kind form; requests sent on the press: none
- Change the Draft Contract (Odalys) (renata, 1280): opener "Change the Draft Contract"; presses 2; focus after open h3 "Change the Draft Contract"; kind form; requests sent on the press: none
- Care Plan Add (priya, 1280): opener "Add: Mood after the last birth"; presses 2; focus after open textarea "Mood after the last birth"; kind form; requests sent on the press: none
- Offer this work (Tamsin) (renata, 1280): opener "Offer this work"; presses 2; focus after open input "Someone already at this Practice"; kind dialog(dialog); requests sent on the press: none
- Mark fee paid (Reese) (renata, 1280): opener "Mark fee paid to Lena Vasquez"; presses 2; focus after open input "Date paid"; kind dialog(dialog); requests sent on the press: none
- Details email link (7f) (renata, 1280): opener "camille.boyd@sim.doula.cloud"; presses 2; focus after open a "camille.boyd@sim.doula.cloud"; kind section; requests sent on the press: none

Full dialog text, buttons and their computed backgrounds are below under the same keys (`form.text`, `form.buttons[].bg`).

### due date Change

```json
{
 "client": "Millie Boyd",
 "pane": "header",
 "reader": "renata",
 "width": 1280,
 "opener": "Change the due date",
 "openerTag": "button",
 "presses": 1,
 "focusAfterOpen": {
  "tag": "input",
  "type": "text",
  "name": "Month",
  "value": "01",
  "top": 399,
  "bottom": 450
 },
 "form": {
  "kind": "dialog(dialog)",
  "heading": "Change the due date",
  "text": "Change the due date New due date For example, 4 23 2027 for April 23, 2027. Month Day Year Save the due date Cancel",
  "labels": [
   "New due date",
   "Month",
   "Day",
   "Year"
  ],
  "fields": [
   "input[text] \"Month\"",
   "input[text] \"Day\"",
   "input[text] \"Year\""
  ],
  "buttons": [
   {
    "name": "Save the due date",
    "tag": "button",
    "cls": "primary size-sm svelte-x4wtex",
    "bg": "oklch(0.4 0.11 258)",
    "color": "oklch(0.985 0.005 255)",
    "type": "submit"
   },
   {
    "name": "Cancel",
    "tag": "button",
    "cls": "secondary size-sm svelte-x4wtex",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "sentOnOpen": [],
 "hasCancel": true,
 "focusAfterCancel": {
  "tag": "button",
  "type": "button",
  "name": "Change the due date",
  "value": "",
  "top": 251,
  "bottom": 295
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "input",
   "type": "text",
   "name": "Month",
   "value": "01",
   "top": 399,
   "bottom": 450
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Change the due date",
   "value": "",
   "top": 251,
   "bottom": 295
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": false,
  "pageUnchanged": true
 },
 "sentInAll": []
}
```

### Mark care complete

```json
{
 "client": "Millie Boyd",
 "pane": "header",
 "reader": "renata",
 "width": 1280,
 "opener": "Mark care complete",
 "openerTag": "button",
 "presses": 1,
 "focusAfterOpen": {
  "tag": "h2",
  "name": "Mark care complete",
  "top": 254,
  "bottom": 291
 },
 "form": {
  "kind": "dialog(dialog)",
  "heading": "Mark care complete",
  "text": "Mark care complete Do this when your work with Millie Boyd is over, after the last postpartum Visit. Record what happened to the pregnancy first. If the Practice never learned, that is an answer too. Record what happened Cancel",
  "labels": [],
  "fields": [],
  "buttons": [
   {
    "name": "Record what happened",
    "tag": "a",
    "cls": "primary svelte-4c99mh",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.4 0.11 258)",
    "type": ""
   },
   {
    "name": "Cancel",
    "tag": "button",
    "cls": "secondary size-sm svelte-x4wtex",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "sentOnOpen": [],
 "hasCancel": true,
 "focusAfterCancel": {
  "tag": "button",
  "type": "button",
  "name": "Mark care complete",
  "value": "",
  "top": 251,
  "bottom": 295
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "h2",
   "name": "Mark care complete",
   "top": 254,
   "bottom": 291
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Mark care complete",
   "value": "",
   "top": 251,
   "bottom": 295
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": false,
  "pageUnchanged": true
 },
 "sentInAll": []
}
```

### Doulas' Change

```json
{
 "client": "Millie Boyd",
 "pane": "header",
 "reader": "renata",
 "width": 1280,
 "opener": "Change the Doulas",
 "openerTag": "button",
 "presses": 1,
 "focusAfterOpen": {
  "tag": "h2",
  "name": "Doulas on this work",
  "top": 174,
  "bottom": 210
 },
 "form": {
  "kind": "dialog(dialog)",
  "heading": "Doulas on this work",
  "text": "Doulas on this work Priya Raman Take off Bethany Kroll Take off Put a Doula on Who joins Priya Raman and Bethany Kroll? A contractor is not listed: a contractor takes on work by accepting an Offer. Choose a Doula Renata Alvarez (you) Joss Adeyemi Charlene Boateng Delia Marchetti Kimiko Nakashima Rowan Petrosyan Aditi Sundaram Marisol Terrazas Add this Doula Cancel",
  "labels": [
   "Who joins Priya Raman and Bethany Kroll?"
  ],
  "fields": [
   "select[select-one] \"Who joins Priya Raman and Bethany Kroll?\""
  ],
  "buttons": [
   {
    "name": "Take off",
    "tag": "button",
    "cls": "link svelte-x4wtex",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.4 0.11 258)",
    "type": "button"
   },
   {
    "name": "Take off",
    "tag": "button",
    "cls": "link svelte-x4wtex",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.4 0.11 258)",
    "type": "button"
   },
   {
    "name": "Add this Doula",
    "tag": "button",
    "cls": "primary size-sm svelte-x4wtex",
    "bg": "oklch(0.4 0.11 258)",
    "color": "oklch(0.985 0.005 255)",
    "type": "submit"
   },
   {
    "name": "Cancel",
    "tag": "button",
    "cls": "secondary size-sm svelte-x4wtex",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "sentOnOpen": [],
 "hasCancel": true,
 "focusAfterCancel": {
  "tag": "button",
  "type": "button",
  "name": "Change the Doulas",
  "value": "",
  "top": 280,
  "bottom": 324
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "h2",
   "name": "Doulas on this work",
   "top": 174,
   "bottom": 210
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Change the Doulas",
   "value": "",
   "top": 280,
   "bottom": 324
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": false,
  "pageUnchanged": true
 },
 "sentInAll": []
}
```

### Take off (inside the Doulas dialog)

```json
{
 "client": "Millie Boyd",
 "pane": "header",
 "reader": "renata",
 "width": 1280,
 "opener": "Take off",
 "openerTag": "button",
 "presses": 2,
 "focusAfterOpen": {
  "tag": "h3",
  "name": "Take Priya Raman off this work?",
  "top": 174,
  "bottom": 205
 },
 "form": {
  "kind": "dialog(dialog)",
  "heading": "Doulas on this work",
  "text": "Doulas on this work Take Priya Raman off this work? We will email Priya Raman to say so. Priya Raman still has 2 Visits that haven't happened yet. They stay with Priya Raman until you reassign them. Take Priya Raman off Cancel Bethany Kroll Take off Put a Doula on Who joins Priya Raman and Bethany Kroll? A contractor is not listed: a contractor takes on work by accepting an Offer. Choose a Doula Renata Alvarez (you) Joss Adeyemi Charlene Boateng Delia Marchetti Kimiko Nakashima Rowan Petrosyan Aditi Sundaram Marisol Terrazas Add this Doula Cancel",
  "labels": [
   "Who joins Priya Raman and Bethany Kroll?"
  ],
  "fields": [
   "select[select-one] \"Who joins Priya Raman and Bethany Kroll?\""
  ],
  "buttons": [
   {
    "name": "Take Priya Raman off",
    "tag": "button",
    "cls": "destructive size-md svelte-x4wtex fills-narrow",
    "bg": "oklch(0.506 0.193 28)",
    "color": "oklch(0.985 0.005 255)",
    "type": "button"
   },
   {
    "name": "Cancel",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Take off",
    "tag": "button",
    "cls": "link svelte-x4wtex",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.4 0.11 258)",
    "type": "button"
   },
   {
    "name": "Add this Doula",
    "tag": "button",
    "cls": "primary size-sm svelte-x4wtex",
    "bg": "oklch(0.4 0.11 258)",
    "color": "oklch(0.985 0.005 255)",
    "type": "submit"
   },
   {
    "name": "Cancel",
    "tag": "button",
    "cls": "secondary size-sm svelte-x4wtex",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "sentOnOpen": [],
 "hasCancel": true,
 "focusAfterCancel": {
  "tag": "button",
  "type": "button",
  "name": "Take off",
  "value": "",
  "top": 231,
  "bottom": 275
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": true,
 "escape": {
  "focusBeforeEscape": {
   "tag": "h3",
   "name": "Take Priya Raman off this work?",
   "top": 174,
   "bottom": 205
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Take off",
   "value": "",
   "top": 231,
   "bottom": 275
  },
  "dialogOpenAfterEscape": true,
  "formStillThere": true,
  "pageUnchanged": true
 },
 "sentInAll": []
}
```

### Put a Doula on (Tamsin header)

```json
{
 "client": "Tamsin Reyes",
 "pane": "header",
 "reader": "renata",
 "width": 1280,
 "opener": "Put a Doula on",
 "openerTag": "button",
 "presses": 1,
 "focusAfterOpen": {
  "tag": "h2",
  "name": "Put a Doula on",
  "top": 262,
  "bottom": 299
 },
 "form": {
  "kind": "dialog(dialog)",
  "heading": "Put a Doula on",
  "text": "Put a Doula on Who is the Doula? A contractor is not listed: a contractor takes on work by accepting an Offer. Choose a Doula Renata Alvarez (you) Joss Adeyemi Charlene Boateng Bethany Kroll Delia Marchetti Kimiko Nakashima Rowan Petrosyan Priya Raman Aditi Sundaram Marisol Terrazas Save the Doula Cancel",
  "labels": [
   "Who is the Doula?"
  ],
  "fields": [
   "select[select-one] \"Who is the Doula?\""
  ],
  "buttons": [
   {
    "name": "Save the Doula",
    "tag": "button",
    "cls": "primary size-sm svelte-x4wtex",
    "bg": "oklch(0.4 0.11 258)",
    "color": "oklch(0.985 0.005 255)",
    "type": "submit"
   },
   {
    "name": "Cancel",
    "tag": "button",
    "cls": "secondary size-sm svelte-x4wtex",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "sentOnOpen": [],
 "hasCancel": true,
 "focusAfterCancel": {
  "tag": "button",
  "type": "button",
  "name": "Put a Doula on",
  "value": "",
  "top": 280,
  "bottom": 324
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "h2",
   "name": "Put a Doula on",
   "top": 262,
   "bottom": 299
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Put a Doula on",
   "value": "",
   "top": 280,
   "bottom": 324
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": false,
  "pageUnchanged": true
 },
 "sentInAll": []
}
```

### Put another Doula on this birth (on call)

```json
{
 "client": "Millie Boyd",
 "pane": "on-call",
 "reader": "renata",
 "width": 1280,
 "opener": "Put another Doula on this birth",
 "openerTag": "button",
 "presses": 2,
 "focusAfterOpen": {
  "tag": "h2",
  "name": "Doulas on this work",
  "top": 174,
  "bottom": 210
 },
 "form": {
  "kind": "dialog(dialog)",
  "heading": "Doulas on this work",
  "text": "Doulas on this work Priya Raman Take off Bethany Kroll Take off Put a Doula on Who joins Priya Raman and Bethany Kroll? A contractor is not listed: a contractor takes on work by accepting an Offer. Choose a Doula Renata Alvarez (you) Joss Adeyemi Charlene Boateng Delia Marchetti Kimiko Nakashima Rowan Petrosyan Aditi Sundaram Marisol Terrazas Add this Doula Cancel",
  "labels": [
   "Who joins Priya Raman and Bethany Kroll?"
  ],
  "fields": [
   "select[select-one] \"Who joins Priya Raman and Bethany Kroll?\""
  ],
  "buttons": [
   {
    "name": "Take off",
    "tag": "button",
    "cls": "link svelte-x4wtex",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.4 0.11 258)",
    "type": "button"
   },
   {
    "name": "Take off",
    "tag": "button",
    "cls": "link svelte-x4wtex",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.4 0.11 258)",
    "type": "button"
   },
   {
    "name": "Add this Doula",
    "tag": "button",
    "cls": "primary size-sm svelte-x4wtex",
    "bg": "oklch(0.4 0.11 258)",
    "color": "oklch(0.985 0.005 255)",
    "type": "submit"
   },
   {
    "name": "Cancel",
    "tag": "button",
    "cls": "secondary size-sm svelte-x4wtex",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "sentOnOpen": [],
 "hasCancel": true,
 "focusAfterCancel": {
  "tag": "button",
  "type": "button",
  "name": "Put another Doula on this birth",
  "value": "",
  "top": 588,
  "bottom": 638
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "h2",
   "name": "Doulas on this work",
   "top": 174,
   "bottom": 210
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Put another Doula on this birth",
   "value": "",
   "top": 588,
   "bottom": 638
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": false,
  "pageUnchanged": true
 },
 "sentInAll": []
}
```

### Record a time out of reach

```json
{
 "client": "Millie Boyd",
 "pane": "on-call",
 "reader": "renata",
 "width": 1280,
 "opener": "Record a time out of reach",
 "openerTag": "button",
 "presses": 2,
 "focusAfterOpen": {
  "tag": "h3",
  "name": "Record a time out of reach",
  "top": 658,
  "bottom": 690
 },
 "form": {
  "kind": "section",
  "heading": "On call",
  "text": "On call Nobody on call now: Priya Raman cannot be reached until 10:00am. Bethany Kroll On call for no other birth today Bethany covers until 10:00am Put another Doula on this birth Record a time out of reach Doula who cannot be reached Choose a Doula Priya Raman Bethany Kroll From Until Who is covering Leave this unanswered where nobody is covering yet. Every Owner and Admin is told, to arrange cover. Only a Doula on this birth can cover. Choose the Doula first Reason Optional. Owners, Admins and the Doulas on this birth can read it; the Client never does. Record this time Cancel Doulas on this birth Priya Raman On call Fri Dec 11 to Thu Dec 31 Change days on-call days for Priya Raman Bethany Kroll On call Fri Jan 1, 2027 to Fri Jan 15, 2027 Change days on-call days for Bethany Kroll On call from 37 weeks. When a Doula cannot be reached Priya Raman Sat Dec 12, 8:22am to 10:00am Nobody co",
  "labels": [
   "Doula who cannot be reached",
   "From",
   "Until",
   "Who is covering",
   "Reason"
  ],
  "fields": [
   "select[select-one] \"Doula who cannot be reached\"",
   "input[datetime-local] \"From\"",
   "input[datetime-local] \"Until\"",
   "select[select-one] \"Who is covering\"",
   "input[text] \"Reason\""
  ],
  "buttons": [
   {
    "name": "Bethany covers until 10:00am",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Put another Doula on this birth",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Record this time",
    "tag": "button",
    "cls": "primary size-md svelte-x4wtex fills-narrow",
    "bg": "oklch(0.4 0.11 258)",
    "color": "oklch(0.985 0.005 255)",
    "type": "submit"
   },
   {
    "name": "Cancel",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Change days for Priya Raman",
    "tag": "button",
    "cls": "secondary size-sm svelte-x4wtex",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Change days for Bethany Kroll",
    "tag": "button",
    "cls": "secondary size-sm svelte-x4wtex",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Change Priya Raman's time out of reach from Sat Dec 12, 8:22",
    "tag": "button",
    "cls": "secondary size-sm svelte-x4wtex",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Clear Priya Raman's time out of reach from Sat Dec 12, 8:22a",
    "tag": "button",
    "cls": "secondary size-sm svelte-x4wtex",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "sentOnOpen": [],
 "hasCancel": true,
 "focusAfterCancel": {
  "tag": "button",
  "type": "button",
  "name": "Record a time out of reach",
  "value": "",
  "top": 28,
  "bottom": 78
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "h3",
   "name": "Record a time out of reach",
   "top": 98,
   "bottom": 130
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Record a time out of reach",
   "value": "",
   "top": 28,
   "bottom": 78
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": false,
  "pageUnchanged": true
 },
 "sentInAll": []
}
```

### gap Change

```json
{
 "client": "Millie Boyd",
 "pane": "on-call",
 "reader": "renata",
 "width": 1280,
 "opener": "Change Priya Raman's time out of reach from Sat Dec 12, 8:22am",
 "openerTag": "button",
 "presses": 2,
 "focusAfterOpen": {
  "tag": "h3",
  "name": "Change this time out of reach",
  "top": 763,
  "bottom": 794
 },
 "form": {
  "kind": "section",
  "heading": "On call",
  "text": "On call Nobody on call now: Priya Raman cannot be reached until 10:00am. Bethany Kroll On call for no other birth today Bethany covers until 10:00am Put another Doula on this birth Record a time out of reach Doulas on this birth Priya Raman On call Fri Dec 11 to Thu Dec 31 Change days on-call days for Priya Raman Bethany Kroll On call Fri Jan 1, 2027 to Fri Jan 15, 2027 Change days on-call days for Bethany Kroll On call from 37 weeks. When a Doula cannot be reached Priya Raman Sat Dec 12, 8:22am to 10:00am Nobody covering At a wedding four hours away Change Clear Priya Raman's time out of reach Change this time out of reach Doula who cannot be reached Choose a Doula Priya Raman Bethany Kroll From Until Who is covering Leave this unanswered where nobody is covering yet. Every Owner and Admin is told, to arrange cover. Only a Doula on this birth can cover. Nobody yet Bethany Kroll Reason O",
  "labels": [
   "Doula who cannot be reached",
   "From",
   "Until",
   "Who is covering",
   "Reason"
  ],
  "fields": [
   "select[select-one] \"Doula who cannot be reached\"",
   "input[datetime-local] \"From\"",
   "input[datetime-local] \"Until\"",
   "select[select-one] \"Who is covering\"",
   "input[text] \"Reason\""
  ],
  "buttons": [
   {
    "name": "Bethany covers until 10:00am",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Put another Doula on this birth",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Record a time out of reach",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Change days for Priya Raman",
    "tag": "button",
    "cls": "secondary size-sm svelte-x4wtex",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Change days for Bethany Kroll",
    "tag": "button",
    "cls": "secondary size-sm svelte-x4wtex",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Change Priya Raman's time out of reach from Sat Dec 12, 8:22",
    "tag": "button",
    "cls": "secondary size-sm svelte-x4wtex",
    "bg": "oklch(0.905 0.012 258)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Clear Priya Raman's time out of reach from Sat Dec 12, 8:22a",
    "tag": "button",
    "cls": "secondary size-sm svelte-x4wtex",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Save this time",
    "tag": "button",
    "cls": "primary size-md svelte-x4wtex fills-narrow",
    "bg": "oklch(0.4 0.11 258)",
    "color": "oklch(0.985 0.005 255)",
    "type": "submit"
   },
   {
    "name": "Cancel",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "sentOnOpen": [],
 "hasCancel": true,
 "focusAfterCancel": {
  "tag": "button",
  "type": "button",
  "name": "Change Priya Raman's time out of reach from Sat Dec 12, 8:22am",
  "value": "",
  "top": 698,
  "bottom": 742
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "h3",
   "name": "Change this time out of reach",
   "top": 763,
   "bottom": 794
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Change Priya Raman's time out of reach from Sat Dec 12, 8:22am",
   "value": "",
   "top": 698,
   "bottom": 742
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": false,
  "pageUnchanged": true
 },
 "sentInAll": []
}
```

### Change days

```json
{
 "client": "Millie Boyd",
 "pane": "on-call",
 "reader": "renata",
 "width": 1280,
 "opener": "Change days for Priya Raman",
 "openerTag": "button",
 "presses": 2,
 "focusAfterOpen": {
  "tag": "h3",
  "name": "Change Priya Raman's on-call days",
  "top": 443,
  "bottom": 474
 },
 "form": {
  "kind": "section",
  "heading": "On call",
  "text": "On call Nobody on call now: Priya Raman cannot be reached until 10:00am. Bethany Kroll On call for no other birth today Bethany covers until 10:00am Put another Doula on this birth Record a time out of reach Doulas on this birth Priya Raman On call Fri Dec 11 to Thu Dec 31 Change days on-call days for Priya Raman Change Priya Raman's on-call days First day on call Leave it empty to start when the window does. Last day on call Leave it empty to end when the window does. Save on-call days Cancel Bethany Kroll On call Fri Jan 1, 2027 to Fri Jan 15, 2027 Change days on-call days for Bethany Kroll On call from 37 weeks. When a Doula cannot be reached Priya Raman Sat Dec 12, 8:22am to 10:00am Nobody covering At a wedding four hours away Change Clear Priya Raman's time out of reach",
  "labels": [
   "First day on call",
   "Last day on call"
  ],
  "fields": [
   "input[date] \"First day on call\"",
   "input[date] \"Last day on call\""
  ],
  "buttons": [
   {
    "name": "Bethany covers until 10:00am",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Put another Doula on this birth",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Record a time out of reach",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Change days for Priya Raman",
    "tag": "button",
    "cls": "secondary size-sm svelte-x4wtex",
    "bg": "oklch(0.905 0.012 258)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Save on-call days",
    "tag": "button",
    "cls": "primary size-md svelte-x4wtex fills-narrow",
    "bg": "oklch(0.4 0.11 258)",
    "color": "oklch(0.985 0.005 255)",
    "type": "submit"
   },
   {
    "name": "Cancel",
    "tag": "button",
    "cls": "secondary size-sm svelte-x4wtex",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Change days for Bethany Kroll",
    "tag": "button",
    "cls": "secondary size-sm svelte-x4wtex",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Change Priya Raman's time out of reach from Sat Dec 12, 8:22",
    "tag": "button",
    "cls": "secondary size-sm svelte-x4wtex",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Clear Priya Raman's time out of reach from Sat Dec 12, 8:22a",
    "tag": "button",
    "cls": "secondary size-sm svelte-x4wtex",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "sentOnOpen": [],
 "hasCancel": true,
 "focusAfterCancel": {
  "tag": "button",
  "type": "button",
  "name": "Change days for Priya Raman",
  "value": "",
  "top": 377,
  "bottom": 421
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "h3",
   "name": "Change Priya Raman's on-call days",
   "top": 442,
   "bottom": 473
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Change days for Priya Raman",
   "value": "",
   "top": 377,
   "bottom": 421
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": false,
  "pageUnchanged": true
 },
 "sentInAll": []
}
```

### gap Clear

```json
{
 "client": "Millie Boyd",
 "pane": "on-call",
 "reader": "renata",
 "width": 1280,
 "opener": "Clear Priya Raman's time out of reach from Sat Dec 12, 8:22am",
 "openerTag": "button",
 "presses": 2,
 "focusAfterOpen": {
  "tag": "h3",
  "name": "Clear this time out of reach?",
  "top": 643,
  "bottom": 674
 },
 "form": {
  "kind": "section",
  "heading": "On call",
  "text": "On call Nobody on call now: Priya Raman cannot be reached until 10:00am. Bethany Kroll On call for no other birth today Bethany covers until 10:00am Put another Doula on this birth Record a time out of reach Doulas on this birth Priya Raman On call Fri Dec 11 to Thu Dec 31 Change days on-call days for Priya Raman Bethany Kroll On call Fri Jan 1, 2027 to Fri Jan 15, 2027 Change days on-call days for Bethany Kroll On call from 37 weeks. When a Doula cannot be reached Priya Raman Sat Dec 12, 8:22am to 10:00am Nobody covering At a wedding four hours away Change Clear Priya Raman's time out of reach Clear this time out of reach? Priya Raman is counted as reachable again for these hours. Any cover named for these hours comes off. Clear it Cancel",
  "labels": [],
  "fields": [],
  "buttons": [
   {
    "name": "Bethany covers until 10:00am",
    "tag": "button",
    "cls": "primary size-md svelte-x4wtex fills-narrow",
    "bg": "oklch(0.4 0.11 258)",
    "color": "oklch(0.985 0.005 255)",
    "type": "button"
   },
   {
    "name": "Put another Doula on this birth",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Record a time out of reach",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Change days for Priya Raman",
    "tag": "button",
    "cls": "secondary size-sm svelte-x4wtex",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Change days for Bethany Kroll",
    "tag": "button",
    "cls": "secondary size-sm svelte-x4wtex",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Change Priya Raman's time out of reach from Sat Dec 12, 8:22",
    "tag": "button",
    "cls": "secondary size-sm svelte-x4wtex",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Clear Priya Raman's time out of reach from Sat Dec 12, 8:22a",
    "tag": "button",
    "cls": "secondary size-sm svelte-x4wtex",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Clear it",
    "tag": "button",
    "cls": "destructive size-md svelte-x4wtex fills-narrow",
    "bg": "oklch(0.506 0.193 28)",
    "color": "oklch(0.985 0.005 255)",
    "type": "button"
   },
   {
    "name": "Cancel",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "sentOnOpen": [],
 "hasCancel": true,
 "focusAfterCancel": {
  "tag": "button",
  "type": "button",
  "name": "Clear Priya Raman's time out of reach from Sat Dec 12, 8:22am",
  "value": "",
  "top": 698,
  "bottom": 742
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "h3",
   "name": "Clear this time out of reach?",
   "top": 643,
   "bottom": 674
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Clear Priya Raman's time out of reach from Sat Dec 12, 8:22am",
   "value": "",
   "top": 698,
   "bottom": 742
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": false,
  "pageUnchanged": true
 },
 "sentInAll": []
}
```

### Birth outcome correction (Jamie)

```json
{
 "client": "Jamie Bishop",
 "pane": "birth-outcome",
 "reader": "renata",
 "width": 1280,
 "opener": "Correct what was recorded",
 "openerTag": "button",
 "presses": 2,
 "focusAfterOpen": {
  "tag": "input",
  "type": "radio",
  "name": "The baby was born alive",
  "value": "live_birth",
  "top": 456,
  "bottom": 496
 },
 "form": {
  "kind": "form",
  "heading": "What happened to the pregnancy?",
  "text": "What happened to the pregnancy? The baby was born alive Still the answer if the baby died later. A neonatal death is a separate, later event. The pregnancy ended without a living baby Care after a loss carries on here, as the same work. Not known how the pregnancy ended For a Client who left before the end. No date is recorded with this answer. When did the pregnancy end? The day the pregnancy ended, which is often not the day you are recording it. For example, 11 3 2026 for November 3, 2026. Month Day Year Save the correction Cancel",
  "labels": [
   "What happened to the pregnancy?",
   "The baby was born alive",
   "The pregnancy ended without a living baby",
   "Not known how the pregnancy ended",
   "When did the pregnancy end?",
   "Month",
   "Day",
   "Year"
  ],
  "fields": [
   "input[radio] \"The baby was born alive\"",
   "input[radio] \"The pregnancy ended without a living baby\"",
   "input[radio] \"Not known how the pregnancy ended\"",
   "input[text] \"Month\"",
   "input[text] \"Day\"",
   "input[text] \"Year\""
  ],
  "buttons": [
   {
    "name": "Save the correction",
    "tag": "button",
    "cls": "primary size-sm svelte-x4wtex",
    "bg": "oklch(0.4 0.11 258)",
    "color": "oklch(0.985 0.005 255)",
    "type": "submit"
   },
   {
    "name": "Cancel",
    "tag": "button",
    "cls": "secondary size-sm svelte-x4wtex",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "sentOnOpen": [],
 "hasCancel": true,
 "focusAfterCancel": {
  "tag": "button",
  "type": "button",
  "name": "Correct what was recorded",
  "value": "",
  "top": 620,
  "bottom": 664
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "input",
   "type": "radio",
   "name": "The baby was born alive",
   "value": "live_birth",
   "top": 428,
   "bottom": 468
  },
  "focusAfterEscape": {
   "tag": "input",
   "type": "radio",
   "name": "The baby was born alive",
   "value": "live_birth",
   "top": 428,
   "bottom": 468
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": true,
  "pageUnchanged": false
 },
 "sentInAll": []
}
```

### Change the Draft Contract (Odalys)

```json
{
 "client": "Odalys Reyes",
 "pane": "contract",
 "reader": "renata",
 "width": 1280,
 "opener": "Change the Draft Contract",
 "openerTag": "button",
 "presses": 2,
 "focusAfterOpen": {
  "tag": "h3",
  "name": "Change the Draft Contract",
  "top": 151,
  "bottom": 182
 },
 "form": {
  "kind": "form",
  "heading": "Change the Draft Contract",
  "text": "Change the Draft Contract Practice name Client name Scope of service Work start date Work end date Save Contract Cancel",
  "labels": [
   "Practice name",
   "Client name",
   "Scope of service",
   "Work start date",
   "Work end date"
  ],
  "fields": [
   "input[text] \"Practice name\"",
   "input[text] \"Client name\"",
   "input[text] \"Scope of service\"",
   "input[date] \"Work start date\"",
   "input[date] \"Work end date\""
  ],
  "buttons": [
   {
    "name": "Save Contract",
    "tag": "button",
    "cls": "primary size-md svelte-x4wtex fills-narrow",
    "bg": "oklch(0.4 0.11 258)",
    "color": "oklch(0.985 0.005 255)",
    "type": "submit"
   },
   {
    "name": "Cancel",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "sentOnOpen": [],
 "hasCancel": true,
 "focusAfterCancel": {
  "tag": "button",
  "type": "button",
  "name": "Change the Draft Contract",
  "value": "",
  "top": 470,
  "bottom": 520
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "h3",
   "name": "Change the Draft Contract",
   "top": 151,
   "bottom": 182
  },
  "focusAfterEscape": {
   "tag": "h3",
   "name": "Change the Draft Contract",
   "top": 151,
   "bottom": 182
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": true,
  "pageUnchanged": false
 },
 "sentInAll": []
}
```

### Void this Contract (Camille)

```json
{
 "client": "Millie Boyd",
 "pane": "contract",
 "reader": "renata",
 "width": 1280,
 "opener": "Void this Contract",
 "openerTag": "button",
 "presses": 2,
 "focusAfterOpen": {
  "tag": "h3",
  "name": "Void this Contract?",
  "top": 615,
  "bottom": 646
 },
 "form": {
  "kind": "section",
  "heading": "Contract",
  "text": "Contract Draft , done Oct 8 by Renata Alvarez Sent , done Oct 10 by Renata Alvarez Signed , done Oct 17 as Camille Boyd Fee $1,500.00 Download signed Contract (PDF) Read the Contract text Void this Contract? Voiding ends this Contract for good. Nothing more can be invoiced under it. An Invoice already sent stays owed until it is paid, or until an Owner or Admin writes it off. A new Contract starts again from a Draft. Void this Contract Cancel",
  "labels": [],
  "fields": [],
  "buttons": [
   {
    "name": "Download signed Contract (PDF)",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Read the Contract text",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Void this Contract",
    "tag": "button",
    "cls": "destructive size-md svelte-x4wtex fills-narrow",
    "bg": "oklch(0.506 0.193 28)",
    "color": "oklch(0.985 0.005 255)",
    "type": "button"
   },
   {
    "name": "Cancel",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "sentOnOpen": [],
 "hasCancel": true,
 "focusAfterCancel": {
  "tag": "button",
  "type": "button",
  "name": "Void this Contract",
  "value": "",
  "top": 715,
  "bottom": 759
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "h3",
   "name": "Void this Contract?",
   "top": 615,
   "bottom": 646
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Void this Contract",
   "value": "",
   "top": 715,
   "bottom": 759
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": false,
  "pageUnchanged": true
 },
 "sentInAll": []
}
```

### Decline void request (Imani)

```json
{
 "client": "Imani Brooks",
 "pane": "contract",
 "reader": "renata",
 "width": 1280,
 "opener": "Decline",
 "openerTag": "button",
 "presses": 2,
 "focusAfterOpen": {
  "tag": "textarea",
  "name": "Reason for declining",
  "value": "",
  "top": 701,
  "bottom": 812
 },
 "form": {
  "kind": "section",
  "heading": "Priya Raman asked to void this Contract",
  "text": "Priya Raman asked to void this Contract Dec 11 Imani moved in with her mother in Ohio after the baby came, so I will not be seeing her. Voiding ends this Contract for good. Nothing more can be invoiced under it. An Invoice already sent stays owed until it is paid, or until an Owner or Admin writes it off. A new Contract starts again from a Draft. Reason for declining You can enter up to 120 characters You have 120 characters remaining Decline Cancel",
  "labels": [
   "Reason for declining"
  ],
  "fields": [
   "textarea[textarea] \"Reason for declining\""
  ],
  "buttons": [
   {
    "name": "Decline",
    "tag": "button",
    "cls": "primary size-md svelte-x4wtex fills-narrow",
    "bg": "oklch(0.4 0.11 258)",
    "color": "oklch(0.985 0.005 255)",
    "type": "button"
   },
   {
    "name": "Cancel",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "sentOnOpen": [],
 "hasCancel": true,
 "focusAfterCancel": {
  "tag": "button",
  "type": "button",
  "name": "Decline",
  "value": "",
  "top": 270,
  "bottom": 320
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "textarea",
   "name": "Reason for declining",
   "value": "",
   "top": 303,
   "bottom": 414
  },
  "focusAfterEscape": {
   "tag": "textarea",
   "name": "Reason for declining",
   "value": "",
   "top": 303,
   "bottom": 414
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": true,
  "pageUnchanged": false
 },
 "sentInAll": []
}
```

### Void this Contract (Imani, open request)

```json
{
 "client": "Imani Brooks",
 "pane": "contract",
 "reader": "renata",
 "width": 1280,
 "opener": "Void this Contract",
 "openerTag": "button",
 "presses": 2,
 "focusAfterOpen": {
  "tag": "h3",
  "name": "Void this Contract for good?",
  "top": 574,
  "bottom": 605
 },
 "form": {
  "kind": "section",
  "heading": "Priya Raman asked to void this Contract",
  "text": "Priya Raman asked to void this Contract Dec 11 Imani moved in with her mother in Ohio after the baby came, so I will not be seeing her. Void this Contract for good? Voiding ends this Contract for good. Nothing more can be invoiced under it. An Invoice already sent stays owed until it is paid, or until an Owner or Admin writes it off. A new Contract starts again from a Draft. Void this Contract Cancel",
  "labels": [],
  "fields": [],
  "buttons": [
   {
    "name": "Void this Contract",
    "tag": "button",
    "cls": "destructive size-md svelte-x4wtex fills-narrow",
    "bg": "oklch(0.506 0.193 28)",
    "color": "oklch(0.985 0.005 255)",
    "type": "button"
   },
   {
    "name": "Cancel",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "sentOnOpen": [],
 "hasCancel": true,
 "focusAfterCancel": {
  "tag": "button",
  "type": "button",
  "name": "Void this Contract",
  "value": "",
  "top": 668,
  "bottom": 718
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "h3",
   "name": "Void this Contract for good?",
   "top": 574,
   "bottom": 605
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Void this Contract",
   "value": "",
   "top": 668,
   "bottom": 718
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": false,
  "pageUnchanged": true
 },
 "sentInAll": []
}
```

### Add a Visit

```json
{
 "client": "Millie Boyd",
 "pane": "visits",
 "reader": "priya",
 "width": 1280,
 "opener": "Add a Visit",
 "openerTag": "button",
 "presses": 2,
 "focusAfterOpen": {
  "tag": "h4",
  "name": "Add a Visit",
  "top": 467,
  "bottom": 498
 },
 "form": {
  "kind": "form",
  "heading": "Add a Visit",
  "text": "Add a Visit Scheduled date and time (optional) Save Visit Cancel",
  "labels": [
   "Scheduled date and time (optional)"
  ],
  "fields": [
   "input[datetime-local] \"Scheduled date and time (optional)\""
  ],
  "buttons": [
   {
    "name": "Save Visit",
    "tag": "button",
    "cls": "primary size-md svelte-x4wtex fills-narrow",
    "bg": "oklch(0.4 0.11 258)",
    "color": "oklch(0.985 0.005 255)",
    "type": "submit"
   },
   {
    "name": "Cancel",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "sentOnOpen": [],
 "hasCancel": true,
 "focusAfterCancel": {
  "tag": "button",
  "type": "button",
  "name": "Add a Visit",
  "value": "",
  "top": 403,
  "bottom": 453
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "h4",
   "name": "Add a Visit",
   "top": 467,
   "bottom": 498
  },
  "focusAfterEscape": {
   "tag": "h4",
   "name": "Add a Visit",
   "top": 467,
   "bottom": 498
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": true,
  "pageUnchanged": false
 },
 "sentInAll": []
}
```

### Visit Change (most recent past)

```json
{
 "client": "Millie Boyd",
 "pane": "visits",
 "reader": "priya",
 "width": 1280,
 "opener": "Change the Visit on Sat Nov 28, 3:00pm",
 "openerTag": "button",
 "presses": 2,
 "focusAfterOpen": {
  "tag": "textarea",
  "name": "Notes",
  "value": "Third prenatal visit. Walked the way to the hospital entrance and went back over",
  "top": 563,
  "bottom": 752
 },
 "form": {
  "kind": "form",
  "heading": "Change the Visit",
  "text": "Change the Visit Scheduled date and time Leave it empty if the Visit is not scheduled. Notes Save changes Cancel",
  "labels": [
   "Scheduled date and time",
   "Notes"
  ],
  "fields": [
   "input[datetime-local] \"Scheduled date and time\"",
   "textarea[textarea] \"Notes\""
  ],
  "buttons": [
   {
    "name": "Save changes",
    "tag": "button",
    "cls": "primary size-md svelte-x4wtex fills-narrow",
    "bg": "oklch(0.4 0.11 258)",
    "color": "oklch(0.985 0.005 255)",
    "type": "submit"
   },
   {
    "name": "Cancel",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "sentOnOpen": [],
 "hasCancel": true,
 "focusAfterCancel": {
  "tag": "button",
  "type": "button",
  "name": "Change the Visit on Sat Nov 28, 3:00pm",
  "value": "",
  "top": 350,
  "bottom": 394
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "textarea",
   "name": "Notes",
   "value": "Third prenatal visit. Walked the way to the hospital entrance and went back over",
   "top": 535,
   "bottom": 724
  },
  "focusAfterEscape": {
   "tag": "textarea",
   "name": "Notes",
   "value": "Third prenatal visit. Walked the way to the hospital entrance and went back over",
   "top": 535,
   "bottom": 724
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": true,
  "pageUnchanged": false
 },
 "sentInAll": []
}
```

### Visit Write notes (upcoming)

```json
{
 "client": "Millie Boyd",
 "pane": "visits",
 "reader": "priya",
 "width": 1280,
 "opener": "Write notes on the Visit on Tue Dec 15, 11:00am",
 "openerTag": "button",
 "presses": 2,
 "focusAfterOpen": {
  "tag": "textarea",
  "name": "Notes",
  "value": "",
  "top": 746,
  "bottom": 857
 },
 "form": {
  "kind": "form",
  "heading": "Change the Visit",
  "text": "Change the Visit Scheduled date and time Leave it empty if the Visit is not scheduled. Notes Save changes Cancel",
  "labels": [
   "Scheduled date and time",
   "Notes"
  ],
  "fields": [
   "input[datetime-local] \"Scheduled date and time\"",
   "textarea[textarea] \"Notes\""
  ],
  "buttons": [
   {
    "name": "Save changes",
    "tag": "button",
    "cls": "primary size-md svelte-x4wtex fills-narrow",
    "bg": "oklch(0.4 0.11 258)",
    "color": "oklch(0.985 0.005 255)",
    "type": "submit"
   },
   {
    "name": "Cancel",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "sentOnOpen": [],
 "hasCancel": true,
 "focusAfterCancel": {
  "tag": "button",
  "type": "button",
  "name": "Write notes on the Visit on Tue Dec 15, 11:00am",
  "value": "",
  "top": 53,
  "bottom": 97
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "textarea",
   "name": "Notes",
   "value": "",
   "top": 238,
   "bottom": 349
  },
  "focusAfterEscape": {
   "tag": "textarea",
   "name": "Notes",
   "value": "",
   "top": 238,
   "bottom": 349
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": true,
  "pageUnchanged": false
 },
 "sentInAll": []
}
```

### Reassign (Renata; Priya has none)

```json
{
 "client": "Millie Boyd",
 "pane": "visits",
 "reader": "renata",
 "width": 1280,
 "opener": "Reassign the Visit on Tue Dec 15, 11:00am",
 "openerTag": "button",
 "presses": 2,
 "focusAfterOpen": {
  "tag": "h4",
  "name": "Reassign the Visit",
  "top": 496,
  "bottom": 527
 },
 "form": {
  "kind": "form",
  "heading": "Reassign the Visit",
  "text": "Reassign the Visit Who takes this Visit instead? Somebody marked \"cannot be named yet\" is a contractor who has not accepted an Offer for this work. Send an Offer, then name that doula on a Visit. Choose a Doula Renata Alvarez (you) Joss Adeyemi Charlene Boateng Trish Halvorsen (cannot be named yet) Bethany Kroll Delia Marchetti Kimiko Nakashima Fern Okada (cannot be named yet) Rowan Petrosyan Yolanda Prieto (cannot be named yet) Aditi Sundaram Marisol Terrazas Lena Vasquez (cannot be named yet) Reassign the Visit Cancel",
  "labels": [
   "Who takes this Visit instead?"
  ],
  "fields": [
   "select[select-one] \"Who takes this Visit instead?\""
  ],
  "buttons": [
   {
    "name": "Reassign the Visit",
    "tag": "button",
    "cls": "primary size-md svelte-x4wtex fills-narrow",
    "bg": "oklch(0.4 0.11 258)",
    "color": "oklch(0.985 0.005 255)",
    "type": "submit"
   },
   {
    "name": "Cancel",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "sentOnOpen": [],
 "hasCancel": true,
 "focusAfterCancel": {
  "tag": "button",
  "type": "button",
  "name": "Reassign the Visit on Tue Dec 15, 11:00am",
  "value": "",
  "top": 542,
  "bottom": 586
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "h4",
   "name": "Reassign the Visit",
   "top": 496,
   "bottom": 527
  },
  "focusAfterEscape": {
   "tag": "h4",
   "name": "Reassign the Visit",
   "top": 496,
   "bottom": 527
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": true,
  "pageUnchanged": false
 },
 "sentInAll": []
}
```

### Care Plan pencil

```json
{
 "client": "Millie Boyd",
 "pane": "care-plan",
 "reader": "priya",
 "width": 1280,
 "opener": "Change: Earlier births and how they went",
 "openerTag": "button",
 "presses": 2,
 "focusAfterOpen": {
  "tag": "textarea",
  "name": "Earlier births and how they went",
  "value": "One, three years ago at the same hospital. Induced at 41 weeks, 26 hours, epidur",
  "top": 595,
  "bottom": 706
 },
 "form": {
  "kind": "form",
  "heading": "",
  "text": "Earlier births and how they went Save Cancel",
  "labels": [
   "Earlier births and how they went"
  ],
  "fields": [
   "textarea[textarea] \"Earlier births and how they went\""
  ],
  "buttons": [
   {
    "name": "Save",
    "tag": "button",
    "cls": "primary size-sm svelte-x4wtex",
    "bg": "oklch(0.4 0.11 258)",
    "color": "oklch(0.985 0.005 255)",
    "type": "submit"
   },
   {
    "name": "Cancel",
    "tag": "button",
    "cls": "secondary size-sm svelte-x4wtex",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "sentOnOpen": [],
 "hasCancel": true,
 "focusAfterCancel": {
  "tag": "button",
  "type": "button",
  "name": "Change: Earlier births and how they went",
  "value": "",
  "top": 541,
  "bottom": 585
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "textarea",
   "name": "Earlier births and how they went",
   "value": "One, three years ago at the same hospital. Induced at 41 weeks, 26 hours, epidur",
   "top": 595,
   "bottom": 706
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Change: Earlier births and how they went",
   "value": "",
   "top": 541,
   "bottom": 585
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": false,
  "pageUnchanged": true
 },
 "sentInAll": []
}
```

### Care Plan Add

```json
{
 "client": "Millie Boyd",
 "pane": "care-plan",
 "reader": "priya",
 "width": 1280,
 "opener": "Add: Mood after the last birth",
 "openerTag": "button",
 "presses": 2,
 "focusAfterOpen": {
  "tag": "textarea",
  "name": "Mood after the last birth",
  "value": "",
  "top": 642,
  "bottom": 752
 },
 "form": {
  "kind": "form",
  "heading": "",
  "text": "Mood after the last birth Save Cancel",
  "labels": [
   "Mood after the last birth"
  ],
  "fields": [
   "textarea[textarea] \"Mood after the last birth\""
  ],
  "buttons": [
   {
    "name": "Save",
    "tag": "button",
    "cls": "primary size-sm svelte-x4wtex",
    "bg": "oklch(0.4 0.11 258)",
    "color": "oklch(0.985 0.005 255)",
    "type": "submit"
   },
   {
    "name": "Cancel",
    "tag": "button",
    "cls": "secondary size-sm svelte-x4wtex",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "sentOnOpen": [],
 "hasCancel": true,
 "focusAfterCancel": {
  "tag": "button",
  "type": "button",
  "name": "Add: Mood after the last birth",
  "value": "",
  "top": 588,
  "bottom": 632
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "textarea",
   "name": "Mood after the last birth",
   "value": "",
   "top": 642,
   "bottom": 752
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Add: Mood after the last birth",
   "value": "",
   "top": 588,
   "bottom": 632
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": false,
  "pageUnchanged": true
 },
 "sentInAll": []
}
```

### Change the Birth Plan

```json
{
 "client": "Millie Boyd",
 "pane": "birth-plan",
 "reader": "priya",
 "width": 1280,
 "opener": "Change the Birth Plan",
 "openerTag": "button",
 "presses": 2,
 "focusAfterOpen": {
  "tag": "h3",
  "name": "Change the Birth Plan",
  "top": 0,
  "bottom": 31
 },
 "form": {
  "kind": "form",
  "heading": "Change the Birth Plan",
  "text": "Change the Birth Plan When labor starts People to notify when labor starts Partner Doula Midwife OB Family Planned birth location Not answered yet Home Birth center Hospital Who will be with you Preferences for atmosphere (music, lighting, etc.) Moving and positions in labor Comfort and pain relief What helps you when you are in pain Preferred pain relief Not answered yet Unmedicated Epidural Open to options in the moment Anything else about pain relief Anything you want to avoid If plans change If a cesarean is needed If you are moved to another hospital Who speaks for you if you cannot After the birth Skin to skin Not answered yet Yes No Not sure yet Cord clamping Feeding plan Not answered yet Breast Bottle Both Save Birth Plan Cancel",
  "labels": [
   "People to notify when labor starts",
   "Partner",
   "Doula",
   "Midwife",
   "OB",
   "Family",
   "Planned birth location",
   "Who will be with you",
   "Preferences for atmosphere (music, lighting, etc.)",
   "Moving and positions in labor",
   "What helps you when you are in pain",
   "Preferred pain relief",
   "Anything else about pain relief",
   "Anything you want to avoid",
   "If a cesarean is needed",
   "If you are moved to another hospital",
   "Who speaks for you if you cannot",
   "Skin to skin",
   "Cord clamping",
   "Feeding plan"
  ],
  "fields": [
   "input[checkbox] \"Partner\"",
   "input[checkbox] \"Doula\"",
   "input[checkbox] \"Midwife\"",
   "input[checkbox] \"OB\"",
   "input[checkbox] \"Family\"",
   "select[select-one] \"Planned birth location\"",
   "textarea[textarea] \"Who will be with you\"",
   "textarea[textarea] \"Preferences for atmosphere (music, lighting, etc.)\"",
   "textarea[textarea] \"Moving and positions in labor\"",
   "textarea[textarea] \"What helps you when you are in pain\"",
   "select[select-one] \"Preferred pain relief\"",
   "textarea[textarea] \"Anything else about pain relief\"",
   "textarea[textarea] \"Anything you want to avoid\"",
   "textarea[textarea] \"If a cesarean is needed\"",
   "textarea[textarea] \"If you are moved to another hospital\"",
   "input[text] \"Who speaks for you if you cannot\"",
   "select[select-one] \"Skin to skin\"",
   "input[text] \"Cord clamping\"",
   "select[select-one] \"Feeding plan\""
  ],
  "buttons": [
   {
    "name": "Save Birth Plan",
    "tag": "button",
    "cls": "primary size-md svelte-x4wtex fills-narrow",
    "bg": "oklch(0.4 0.11 258)",
    "color": "oklch(0.985 0.005 255)",
    "type": "submit"
   },
   {
    "name": "Cancel",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "sentOnOpen": [],
 "hasCancel": true,
 "focusAfterCancel": {
  "tag": "button",
  "type": "button",
  "name": "Change the Birth Plan",
  "value": "",
  "top": 708,
  "bottom": 758
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "h3",
   "name": "Change the Birth Plan",
   "top": 0,
   "bottom": 31
  },
  "focusAfterEscape": {
   "tag": "h3",
   "name": "Change the Birth Plan",
   "top": 0,
   "bottom": 31
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": true,
  "pageUnchanged": false
 },
 "sentInAll": []
}
```

### Messages reply field (Priya)

```json
{
 "client": "Millie Boyd",
 "pane": "messages",
 "reader": "priya",
 "width": 1280,
 "opener": "Message Millie",
 "openerTag": "textarea",
 "presses": 2,
 "focusAfterOpen": {
  "tag": "textarea",
  "name": "Message Millie",
  "value": "",
  "top": 735,
  "bottom": 785
 },
 "form": {
  "kind": "form",
  "heading": "",
  "text": "Attach a file Send A JPG, PNG, GIF, WEBP or PDF, up to 10MB",
  "labels": [
   "Attach a file"
  ],
  "fields": [
   "input[file] \"Attach a file\"",
   "textarea[textarea] \"Message Millie\""
  ],
  "buttons": [
   {
    "name": "Send",
    "tag": "button",
    "cls": "primary size-md svelte-x4wtex fills-narrow",
    "bg": "oklch(0.4 0.11 258)",
    "color": "oklch(0.985 0.005 255)",
    "type": "submit"
   }
  ]
 },
 "sentOnOpen": [],
 "hasCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "textarea",
   "name": "Message Millie",
   "value": "",
   "top": 735,
   "bottom": 785
  },
  "focusAfterEscape": {
   "tag": "textarea",
   "name": "Message Millie",
   "value": "",
   "top": 735,
   "bottom": 785
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": true,
  "pageUnchanged": true
 },
 "sentInAll": []
}
```

### Create Invoice (Camille, Dee)

```json
{
 "client": "Millie Boyd",
 "pane": "invoices",
 "reader": "dee",
 "width": 1280,
 "error": "TimeoutError: waitFor: Timeout 6000ms exceeded.\nCall log:\n\u001b[2m  - waiting for locator('section#invoices').getByRole('button', { name: /create invoice/i }).filter({ visible: true }).first() to be visib"
}
```

### Create Invoice (Imani, Dee)

```json
{
 "client": "Imani Brooks",
 "pane": "invoices",
 "reader": "dee",
 "width": 1280,
 "error": "TimeoutError: waitFor: Timeout 6000ms exceeded.\nCall log:\n\u001b[2m  - waiting for locator('section#invoices').getByRole('button', { name: /create invoice/i }).filter({ visible: true }).first() to be visib"
}
```

### Record payment (Camille INV-0036, Dee)

```json
{
 "client": "Millie Boyd",
 "pane": "invoices",
 "reader": "dee",
 "width": 1280,
 "opener": "Record payment",
 "openerTag": "button",
 "presses": 3,
 "focusAfterOpen": {
  "tag": "input",
  "type": "date",
  "name": "Date received",
  "value": "2026-12-12",
  "top": 245,
  "bottom": 292
 },
 "form": {
  "kind": "dialog(dialog)",
  "heading": "Record a payment of $750.00",
  "text": "Record a payment of $750.00 Date received Method Check Bank transfer Cash Other Note (optional) Continue Cancel",
  "labels": [
   "Date received",
   "Method",
   "Check",
   "Bank transfer",
   "Cash",
   "Other",
   "Note (optional)"
  ],
  "fields": [
   "input[date] \"Date received\"",
   "input[radio] \"Check\"",
   "input[radio] \"Bank transfer\"",
   "input[radio] \"Cash\"",
   "input[radio] \"Other\"",
   "textarea[textarea] \"Note (optional)\""
  ],
  "buttons": [
   {
    "name": "Continue",
    "tag": "button",
    "cls": "primary size-md svelte-x4wtex fills-narrow",
    "bg": "oklch(0.4 0.11 258)",
    "color": "oklch(0.985 0.005 255)",
    "type": "submit"
   },
   {
    "name": "Cancel",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "sentOnOpen": [],
 "hasCancel": true,
 "focusAfterCancel": {
  "tag": "button",
  "type": "button",
  "name": "Record payment",
  "value": "",
  "top": 761,
  "bottom": 800
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "input",
   "type": "date",
   "name": "Date received",
   "value": "2026-12-12",
   "top": 245,
   "bottom": 292
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Record payment",
   "value": "",
   "top": 761,
   "bottom": 800
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": false,
  "pageUnchanged": true
 },
 "sentInAll": []
}
```

### Record payment (Imani overdue, Dee)

```json
{
 "client": "Imani Brooks",
 "pane": "invoices",
 "reader": "dee",
 "width": 1280,
 "opener": "Record payment",
 "openerTag": "button",
 "presses": 2,
 "focusAfterOpen": {
  "tag": "input",
  "type": "date",
  "name": "Date received",
  "value": "2026-12-12",
  "top": 245,
  "bottom": 292
 },
 "form": {
  "kind": "dialog(dialog)",
  "heading": "Record a payment of $950.00",
  "text": "Record a payment of $950.00 Date received Method Check Bank transfer Cash Other Note (optional) Continue Cancel",
  "labels": [
   "Date received",
   "Method",
   "Check",
   "Bank transfer",
   "Cash",
   "Other",
   "Note (optional)"
  ],
  "fields": [
   "input[date] \"Date received\"",
   "input[radio] \"Check\"",
   "input[radio] \"Bank transfer\"",
   "input[radio] \"Cash\"",
   "input[radio] \"Other\"",
   "textarea[textarea] \"Note (optional)\""
  ],
  "buttons": [
   {
    "name": "Continue",
    "tag": "button",
    "cls": "primary size-md svelte-x4wtex fills-narrow",
    "bg": "oklch(0.4 0.11 258)",
    "color": "oklch(0.985 0.005 255)",
    "type": "submit"
   },
   {
    "name": "Cancel",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "sentOnOpen": [],
 "hasCancel": true,
 "focusAfterCancel": {
  "tag": "button",
  "type": "button",
  "name": "Record payment",
  "value": "",
  "top": 701,
  "bottom": 740
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "input",
   "type": "date",
   "name": "Date received",
   "value": "2026-12-12",
   "top": 245,
   "bottom": 292
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Record payment",
   "value": "",
   "top": 701,
   "bottom": 740
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": false,
  "pageUnchanged": true
 },
 "sentInAll": []
}
```

### Refund payment (Camille INV-0001, Dee)

```json
{
 "client": "Millie Boyd",
 "pane": "invoices",
 "reader": "dee",
 "width": 1280,
 "opener": "Refund payment",
 "openerTag": "button",
 "presses": 3,
 "focusAfterOpen": {
  "tag": "input",
  "type": "number",
  "name": "Amount to refund (USD)",
  "value": "",
  "top": 275,
  "bottom": 322
 },
 "form": {
  "kind": "dialog(dialog)",
  "heading": "Refund a payment of $750.00",
  "text": "Refund a payment of $750.00 The money goes back to Millie. The Invoice stays paid. Amount to refund (USD) Up to $750.00 is left to refund on this payment. $ How was the money refunded? Check Bank transfer Cash Other Note (optional) Continue Cancel",
  "labels": [
   "Amount to refund (USD)",
   "How was the money refunded?",
   "Check",
   "Bank transfer",
   "Cash",
   "Other",
   "Note (optional)"
  ],
  "fields": [
   "input[number] \"Amount to refund (USD)\"",
   "input[radio] \"Check\"",
   "input[radio] \"Bank transfer\"",
   "input[radio] \"Cash\"",
   "input[radio] \"Other\"",
   "textarea[textarea] \"Note (optional)\""
  ],
  "buttons": [
   {
    "name": "Continue",
    "tag": "button",
    "cls": "primary size-md svelte-x4wtex fills-narrow",
    "bg": "oklch(0.4 0.11 258)",
    "color": "oklch(0.985 0.005 255)",
    "type": "submit"
   },
   {
    "name": "Cancel",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "sentOnOpen": [],
 "hasCancel": true,
 "focusAfterCancel": {
  "tag": "button",
  "type": "button",
  "name": "Refund payment",
  "value": "",
  "top": 701,
  "bottom": 740
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "input",
   "type": "number",
   "name": "Amount to refund (USD)",
   "value": "",
   "top": 275,
   "bottom": 322
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Refund payment",
   "value": "",
   "top": 701,
   "bottom": 740
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": false,
  "pageUnchanged": true
 },
 "sentInAll": []
}
```

### Reverse payment (Camille INV-0001, Dee)

```json
{
 "client": "Millie Boyd",
 "pane": "invoices",
 "reader": "dee",
 "width": 1280,
 "opener": "Reverse payment",
 "openerTag": "button",
 "presses": 3,
 "focusAfterOpen": {
  "tag": "textarea",
  "name": "Reason",
  "value": "",
  "top": 354,
  "bottom": 465
 },
 "form": {
  "kind": "dialog(dialog)",
  "heading": "Reverse a payment of $750.00",
  "text": "Reverse a payment of $750.00 Use this when the money never arrived, like a check that bounced. Millie owes this Invoice again. Reason Continue Cancel",
  "labels": [
   "Reason"
  ],
  "fields": [
   "textarea[textarea] \"Reason\""
  ],
  "buttons": [
   {
    "name": "Continue",
    "tag": "button",
    "cls": "primary size-md svelte-x4wtex fills-narrow",
    "bg": "oklch(0.4 0.11 258)",
    "color": "oklch(0.985 0.005 255)",
    "type": "submit"
   },
   {
    "name": "Cancel",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "sentOnOpen": [],
 "hasCancel": true,
 "focusAfterCancel": {
  "tag": "button",
  "type": "button",
  "name": "Reverse payment",
  "value": "",
  "top": 701,
  "bottom": 740
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "textarea",
   "name": "Reason",
   "value": "",
   "top": 354,
   "bottom": 465
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Reverse payment",
   "value": "",
   "top": 701,
   "bottom": 740
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": false,
  "pageUnchanged": true
 },
 "sentInAll": []
}
```

### Billing question Change (Camille, Dee)

```json
{
 "client": "Millie Boyd",
 "pane": "invoices",
 "reader": "dee",
 "width": 1280,
 "error": "TimeoutError: waitFor: Timeout 6000ms exceeded.\nCall log:\n\u001b[2m  - waiting for locator('section#invoices').getByRole('button', { name: /^Change/ }).filter({ visible: true }).first() to be visible\u001b[22m\n"
}
```

### Billing question Change (Imani, Dee)

```json
{
 "client": "Imani Brooks",
 "pane": "invoices",
 "reader": "dee",
 "width": 1280,
 "error": "TimeoutError: waitFor: Timeout 6000ms exceeded.\nCall log:\n\u001b[2m  - waiting for locator('section#invoices').getByRole('button', { name: /^Change/ }).filter({ visible: true }).first() to be visible\u001b[22m\n"
}
```

### Invoice Void (Imani, Dee)

```json
{
 "client": "Imani Brooks",
 "pane": "invoices",
 "reader": "dee",
 "width": 1280,
 "opener": "Void",
 "openerTag": "button",
 "presses": 2,
 "focusAfterOpen": {
  "tag": "h3",
  "name": "Void INV-0003?",
  "top": 660,
  "bottom": 689
 },
 "form": {
  "kind": "section",
  "heading": "Invoices",
  "text": "Invoices Owed $950.00 $950.00 overdue since Nov 30 Billed $950.00 of the $950.00 fee Not billed yet $0.00 left to bill on the $950.00 fee Invoice Due Amount Status Paid Method Details INV-0003 Nov 30 $950.00 Overdue Invoice INV-0003, $950.00 Details Sent Oct 31 Record payment Void INV-0003? Imani no longer owes this. The $950.00 goes back to Not billed yet, so you can bill it again. Use this for a bill sent by mistake or for the wrong amount. Void this Invoice Cancel",
  "labels": [],
  "fields": [],
  "buttons": [
   {
    "name": "Details",
    "tag": "button",
    "cls": "bare size-lg svelte-x4wtex icon-only",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Record payment",
    "tag": "button",
    "cls": "primary size-md svelte-x4wtex fills-narrow",
    "bg": "oklch(0.4 0.11 258)",
    "color": "oklch(0.985 0.005 255)",
    "type": "button"
   },
   {
    "name": "Void this Invoice",
    "tag": "button",
    "cls": "destructive size-md svelte-x4wtex fills-narrow",
    "bg": "oklch(0.506 0.193 28)",
    "color": "oklch(0.985 0.005 255)",
    "type": "button"
   },
   {
    "name": "Cancel",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "sentOnOpen": [],
 "hasCancel": true,
 "focusAfterCancel": {
  "tag": "button",
  "type": "button",
  "name": "Void",
  "value": "",
  "top": 701,
  "bottom": 740
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "h3",
   "name": "Void INV-0003?",
   "top": 660,
   "bottom": 689
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Void",
   "value": "",
   "top": 701,
   "bottom": 740
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": false,
  "pageUnchanged": true
 },
 "sentInAll": []
}
```

### Invoice Write off (Imani, Dee)

```json
{
 "client": "Imani Brooks",
 "pane": "invoices",
 "reader": "dee",
 "width": 1280,
 "opener": "Write off",
 "openerTag": "button",
 "presses": 2,
 "focusAfterOpen": {
  "tag": "h3",
  "name": "Write off INV-0003?",
  "top": 660,
  "bottom": 689
 },
 "form": {
  "kind": "section",
  "heading": "Invoices",
  "text": "Invoices Owed $950.00 $950.00 overdue since Nov 30 Billed $950.00 of the $950.00 fee Not billed yet $0.00 left to bill on the $950.00 fee Invoice Due Amount Status Paid Method Details INV-0003 Nov 30 $950.00 Overdue Invoice INV-0003, $950.00 Details Sent Oct 31 Record payment Write off INV-0003? Imani no longer owes this, and you stop asking for it. The $950.00 stays billed: use this when you will not collect it. Write off $950.00 Cancel",
  "labels": [],
  "fields": [],
  "buttons": [
   {
    "name": "Details",
    "tag": "button",
    "cls": "bare size-lg svelte-x4wtex icon-only",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Record payment",
    "tag": "button",
    "cls": "primary size-md svelte-x4wtex fills-narrow",
    "bg": "oklch(0.4 0.11 258)",
    "color": "oklch(0.985 0.005 255)",
    "type": "button"
   },
   {
    "name": "Write off $950.00",
    "tag": "button",
    "cls": "destructive size-md svelte-x4wtex fills-narrow",
    "bg": "oklch(0.506 0.193 28)",
    "color": "oklch(0.985 0.005 255)",
    "type": "button"
   },
   {
    "name": "Cancel",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "sentOnOpen": [],
 "hasCancel": true,
 "focusAfterCancel": {
  "tag": "button",
  "type": "button",
  "name": "Write off",
  "value": "",
  "top": 701,
  "bottom": 740
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "h3",
   "name": "Write off INV-0003?",
   "top": 660,
   "bottom": 689
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Write off",
   "value": "",
   "top": 701,
   "bottom": 740
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": false,
  "pageUnchanged": true
 },
 "sentInAll": []
}
```

### Invoice Void (Camille INV-0036, Dee)

```json
{
 "client": "Millie Boyd",
 "pane": "invoices",
 "reader": "dee",
 "width": 1280,
 "opener": "Void",
 "openerTag": "button",
 "presses": 3,
 "focusAfterOpen": {
  "tag": "h3",
  "name": "Void INV-0036?",
  "top": 661,
  "bottom": 690
 },
 "form": {
  "kind": "section",
  "heading": "Invoices",
  "text": "Invoices Owed $750.00 Due Dec 26 Billed $1,500.00 of the $1,500.00 fee Not billed yet $0.00 left to bill on the $1,500.00 fee Invoice Due Amount Status Paid Method Details INV-0036 Dec 26 $750.00 Owed Invoice INV-0036, $750.00 Details Sent Nov 21 Record payment Void INV-0036? Millie no longer owes this. The $750.00 goes back to Not billed yet, so you can bill it again. Use this for a bill sent by mistake or for the wrong amount. Void this Invoice Cancel INV-0001 Oct 31 $750.00 Paid Oct 18 Bank transfer Invoice INV-0001, $750.00 Details",
  "labels": [],
  "fields": [],
  "buttons": [
   {
    "name": "Details",
    "tag": "button",
    "cls": "bare size-lg svelte-x4wtex icon-only",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Record payment",
    "tag": "button",
    "cls": "primary size-md svelte-x4wtex fills-narrow",
    "bg": "oklch(0.4 0.11 258)",
    "color": "oklch(0.985 0.005 255)",
    "type": "button"
   },
   {
    "name": "Void this Invoice",
    "tag": "button",
    "cls": "destructive size-md svelte-x4wtex fills-narrow",
    "bg": "oklch(0.506 0.193 28)",
    "color": "oklch(0.985 0.005 255)",
    "type": "button"
   },
   {
    "name": "Cancel",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "oklch(0.905 0.012 258)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Details",
    "tag": "button",
    "cls": "bare size-lg svelte-x4wtex icon-only",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "sentOnOpen": [],
 "hasCancel": true,
 "focusAfterCancel": {
  "tag": "button",
  "type": "button",
  "name": "Void",
  "value": "",
  "top": 677,
  "bottom": 716
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "h3",
   "name": "Void INV-0036?",
   "top": 661,
   "bottom": 690
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Void",
   "value": "",
   "top": 677,
   "bottom": 716
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": false,
  "pageUnchanged": true
 },
 "sentInAll": []
}
```

### Invoice Write off (Camille INV-0036, Dee)

```json
{
 "client": "Millie Boyd",
 "pane": "invoices",
 "reader": "dee",
 "width": 1280,
 "opener": "Write off",
 "openerTag": "button",
 "presses": 3,
 "focusAfterOpen": {
  "tag": "h3",
  "name": "Write off INV-0036?",
  "top": 661,
  "bottom": 690
 },
 "form": {
  "kind": "section",
  "heading": "Invoices",
  "text": "Invoices Owed $750.00 Due Dec 26 Billed $1,500.00 of the $1,500.00 fee Not billed yet $0.00 left to bill on the $1,500.00 fee Invoice Due Amount Status Paid Method Details INV-0036 Dec 26 $750.00 Owed Invoice INV-0036, $750.00 Details Sent Nov 21 Record payment Write off INV-0036? Millie no longer owes this, and you stop asking for it. The $750.00 stays billed: use this when you will not collect it. Write off $750.00 Cancel INV-0001 Oct 31 $750.00 Paid Oct 18 Bank transfer Invoice INV-0001, $750.00 Details",
  "labels": [],
  "fields": [],
  "buttons": [
   {
    "name": "Details",
    "tag": "button",
    "cls": "bare size-lg svelte-x4wtex icon-only",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Record payment",
    "tag": "button",
    "cls": "primary size-md svelte-x4wtex fills-narrow",
    "bg": "oklch(0.4 0.11 258)",
    "color": "oklch(0.985 0.005 255)",
    "type": "button"
   },
   {
    "name": "Write off $750.00",
    "tag": "button",
    "cls": "destructive size-md svelte-x4wtex fills-narrow",
    "bg": "oklch(0.506 0.193 28)",
    "color": "oklch(0.985 0.005 255)",
    "type": "button"
   },
   {
    "name": "Cancel",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Details",
    "tag": "button",
    "cls": "bare size-lg svelte-x4wtex icon-only",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "sentOnOpen": [],
 "hasCancel": true,
 "focusAfterCancel": {
  "tag": "button",
  "type": "button",
  "name": "Write off",
  "value": "",
  "top": 677,
  "bottom": 716
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "h3",
   "name": "Write off INV-0036?",
   "top": 661,
   "bottom": 690
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Write off",
   "value": "",
   "top": 677,
   "bottom": 716
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": false,
  "pageUnchanged": true
 },
 "sentInAll": []
}
```

### Offer this work (Tamsin)

```json
{
 "client": "Tamsin Reyes",
 "pane": "offers",
 "reader": "renata",
 "width": 1280,
 "opener": "Offer this work",
 "openerTag": "button",
 "presses": 2,
 "focusAfterOpen": {
  "tag": "input",
  "type": "radio",
  "name": "Someone already at this Practice",
  "value": "staff",
  "top": 196,
  "bottom": 236
 },
 "form": {
  "kind": "dialog(dialog)",
  "heading": "Offer this work",
  "text": "Offer this work Offer this work to Choosing a contractor asks for the fee. Someone already at this Practice Someone new, by email Client's first initial General area Due date Terms Send Offer Cancel",
  "labels": [
   "Offer this work to",
   "Someone already at this Practice",
   "Someone new, by email",
   "Client's first initial",
   "General area",
   "Due date",
   "Terms"
  ],
  "fields": [
   "input[radio] \"Someone already at this Practice\"",
   "input[radio] \"Someone new, by email\"",
   "input[text] \"Client's first initial\"",
   "input[text] \"General area\"",
   "input[date] \"Due date\"",
   "textarea[textarea] \"Terms\""
  ],
  "buttons": [
   {
    "name": "Send Offer",
    "tag": "button",
    "cls": "primary size-md svelte-x4wtex fills-narrow",
    "bg": "oklch(0.4 0.11 258)",
    "color": "oklch(0.985 0.005 255)",
    "type": "submit"
   },
   {
    "name": "Cancel",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "sentOnOpen": [],
 "hasCancel": true,
 "focusAfterCancel": {
  "tag": "button",
  "type": "button",
  "name": "Offer this work",
  "value": "",
  "top": 408,
  "bottom": 458
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "input",
   "type": "radio",
   "name": "Someone already at this Practice",
   "value": "staff",
   "top": 196,
   "bottom": 236
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Offer this work",
   "value": "",
   "top": 408,
   "bottom": 458
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": false,
  "pageUnchanged": true
 },
 "sentInAll": []
}
```

### Offer Withdraw (Tamsin)

```json
{
 "client": "Tamsin Reyes",
 "pane": "offers",
 "reader": "renata",
 "width": 1280,
 "opener": "Withdraw",
 "openerTag": "button",
 "presses": 2,
 "focusAfterOpen": {
  "tag": "h3",
  "name": "Withdraw this Offer?",
  "top": 671,
  "bottom": 702
 },
 "form": {
  "kind": "section",
  "heading": "Offers",
  "text": "Offers 1 Offer open, sent Dec 12. Offer this work Awaiting a decision until Dec 19 Yolanda Prieto $450.00 offered Dec 12 Read the terms Withdraw this Offer? Yolanda Prieto can no longer accept this work. You can offer it again. Withdraw the Offer Cancel Withdrawn Dec 12 Lena Vasquez $450.00 offered Dec 12 Read the terms Declined Dec 12 Yolanda Prieto $450.00 offered Dec 12 Read the terms Declined Dec 12 Fern Okada $450.00 offered Dec 12 Read the terms Expired Nov 19 Fern Okada $450.00 offered Nov 12 Read the terms Expired Nov 19 Trish Halvorsen $450.00 offered Nov 12 Read the terms",
  "labels": [],
  "fields": [],
  "buttons": [
   {
    "name": "Offer this work",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Withdraw the Offer",
    "tag": "button",
    "cls": "destructive size-md svelte-x4wtex fills-narrow",
    "bg": "oklch(0.506 0.193 28)",
    "color": "oklch(0.985 0.005 255)",
    "type": "button"
   },
   {
    "name": "Cancel",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "sentOnOpen": [],
 "hasCancel": true,
 "focusAfterCancel": {
  "tag": "button",
  "type": "button",
  "name": "Withdraw",
  "value": "",
  "top": 671,
  "bottom": 715
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "h3",
   "name": "Withdraw this Offer?",
   "top": 671,
   "bottom": 702
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Withdraw",
   "value": "",
   "top": 671,
   "bottom": 715
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": false,
  "pageUnchanged": true
 },
 "sentInAll": []
}
```

### Mark fee paid (Reese)

```json
{
 "client": "Reese Bishop",
 "pane": "doula-fees",
 "reader": "renata",
 "width": 1280,
 "opener": "Mark fee paid to Lena Vasquez",
 "openerTag": "button",
 "presses": 2,
 "focusAfterOpen": {
  "tag": "input",
  "type": "date",
  "name": "Date paid",
  "value": "2026-12-12",
  "top": 235,
  "bottom": 285
 },
 "form": {
  "kind": "dialog(dialog)",
  "heading": "Record paying Lena Vasquez $450.00",
  "text": "Record paying Lena Vasquez $450.00 Date paid Method Check Bank transfer Cash Other Note (optional) Continue Cancel",
  "labels": [
   "Date paid",
   "Method",
   "Check",
   "Bank transfer",
   "Cash",
   "Other",
   "Note (optional)"
  ],
  "fields": [
   "input[date] \"Date paid\"",
   "input[radio] \"Check\"",
   "input[radio] \"Bank transfer\"",
   "input[radio] \"Cash\"",
   "input[radio] \"Other\"",
   "textarea[textarea] \"Note (optional)\""
  ],
  "buttons": [
   {
    "name": "Continue",
    "tag": "button",
    "cls": "primary size-md svelte-x4wtex fills-narrow",
    "bg": "oklch(0.48 0.12 258)",
    "color": "oklch(0.985 0.005 255)",
    "type": "submit"
   },
   {
    "name": "Cancel",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "sentOnOpen": [],
 "hasCancel": true,
 "focusAfterCancel": {
  "tag": "button",
  "type": "button",
  "name": "Mark fee paid to Lena Vasquez",
  "value": "",
  "top": 584,
  "bottom": 628
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "input",
   "type": "date",
   "name": "Date paid",
   "value": "2026-12-12",
   "top": 235,
   "bottom": 285
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Mark fee paid to Lena Vasquez",
   "value": "",
   "top": 584,
   "bottom": 628
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": false,
  "pageUnchanged": true
 },
 "sentInAll": []
}
```

### Remove payment (Morgan Grier)

```json
{
 "client": "Morgan Grier",
 "pane": "doula-fees",
 "reader": "renata",
 "width": 1280,
 "opener": "Remove payment to Lena Vasquez",
 "openerTag": "button",
 "presses": 2,
 "focusAfterOpen": {
  "tag": "textarea",
  "name": "Reason",
  "value": "",
  "top": 323,
  "bottom": 434
 },
 "form": {
  "kind": "dialog(dialog)",
  "heading": "Remove the $450.00 paid to Lena Vasquez",
  "text": "Remove the $450.00 paid to Lena Vasquez Reason Continue Cancel",
  "labels": [
   "Reason"
  ],
  "fields": [
   "textarea[textarea] \"Reason\""
  ],
  "buttons": [
   {
    "name": "Continue",
    "tag": "button",
    "cls": "primary size-md svelte-x4wtex fills-narrow",
    "bg": "oklch(0.4 0.11 258)",
    "color": "oklch(0.985 0.005 255)",
    "type": "submit"
   },
   {
    "name": "Cancel",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "sentOnOpen": [],
 "hasCancel": true,
 "focusAfterCancel": {
  "tag": "button",
  "type": "button",
  "name": "Remove payment to Lena Vasquez",
  "value": "",
  "top": 693,
  "bottom": 737
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "textarea",
   "name": "Reason",
   "value": "",
   "top": 323,
   "bottom": 434
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Remove payment to Lena Vasquez",
   "value": "",
   "top": 693,
   "bottom": 737
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": false,
  "pageUnchanged": true
 },
 "sentInAll": []
}
```

### Birth outcome first answer (Priya, 7f)

```json
{
 "client": "Millie Boyd",
 "pane": "birth-outcome",
 "reader": "priya",
 "width": 1280,
 "opener": "",
 "openerTag": "input",
 "presses": 2,
 "focusAfterOpen": {
  "tag": "input",
  "type": "radio",
  "name": "The baby was born alive",
  "value": "live_birth",
  "top": 456,
  "bottom": 496
 },
 "form": {
  "kind": "form",
  "heading": "What happened to the pregnancy?",
  "text": "What happened to the pregnancy? The baby was born alive Still the answer if the baby died later. A neonatal death is a separate, later event. The pregnancy ended without a living baby Care after a loss carries on here, as the same work. Not known how the pregnancy ended For a Client who left before the end. No date is recorded with this answer. When did the pregnancy end? The day the pregnancy ended, which is often not the day you are recording it. For example, 11 3 2026 for November 3, 2026. Month Day Year Record this outcome",
  "labels": [
   "What happened to the pregnancy?",
   "The baby was born alive",
   "The pregnancy ended without a living baby",
   "Not known how the pregnancy ended",
   "When did the pregnancy end?",
   "Month",
   "Day",
   "Year"
  ],
  "fields": [
   "input[radio] \"The baby was born alive\"",
   "input[radio] \"The pregnancy ended without a living baby\"",
   "input[radio] \"Not known how the pregnancy ended\"",
   "input[text] \"Month\"",
   "input[text] \"Day\"",
   "input[text] \"Year\""
  ],
  "buttons": [
   {
    "name": "Record this outcome",
    "tag": "button",
    "cls": "primary size-sm svelte-x4wtex",
    "bg": "oklch(0.4 0.11 258)",
    "color": "oklch(0.985 0.005 255)",
    "type": "submit"
   }
  ]
 },
 "sentOnOpen": [],
 "hasCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "input",
   "type": "radio",
   "name": "The baby was born alive",
   "value": "live_birth",
   "top": 456,
   "bottom": 496
  },
  "focusAfterEscape": {
   "tag": "input",
   "type": "radio",
   "name": "The baby was born alive",
   "value": "live_birth",
   "top": 456,
   "bottom": 496
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": true,
  "pageUnchanged": false
 },
 "sentInAll": []
}
```

### Details email link (7f)

```json
{
 "client": "Millie Boyd",
 "pane": "details",
 "reader": "renata",
 "width": 1280,
 "opener": "camille.boyd@sim.doula.cloud",
 "openerTag": "a",
 "presses": 2,
 "focusAfterOpen": {
  "tag": "a",
  "name": "camille.boyd@sim.doula.cloud",
  "top": 478,
  "bottom": 522
 },
 "form": {
  "kind": "section",
  "heading": "Details",
  "text": "Details MB Millie Boyd camille.boyd@sim.doula.cloud (585) 555-0142 418 Meigs Street, Apt 2, Rochester, NY 14607 Portal invite: Accepted View Client Change Millie's details Care Birth Postpartum Started Oct 3",
  "labels": [],
  "fields": [],
  "buttons": [
   {
    "name": "camille.boyd@sim.doula.cloud",
    "tag": "a",
    "cls": "primary svelte-4c99mh",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.48 0.12 258)",
    "type": ""
   },
   {
    "name": "Call Millie Boyd, (585) 555-0142",
    "tag": "a",
    "cls": "primary svelte-4c99mh",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.4 0.11 258)",
    "type": ""
   },
   {
    "name": "View Client",
    "tag": "a",
    "cls": "primary svelte-4c99mh",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.4 0.11 258)",
    "type": ""
   },
   {
    "name": "Change Millie's details",
    "tag": "a",
    "cls": "primary svelte-4c99mh",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.4 0.11 258)",
    "type": ""
   },
   {
    "name": "Birth",
    "tag": "button",
    "cls": "svelte-1dk3m4j",
    "bg": "oklch(0.4 0.11 258)",
    "color": "oklch(0.985 0.005 255)",
    "type": "button"
   },
   {
    "name": "Postpartum",
    "tag": "button",
    "cls": "svelte-1dk3m4j",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "sentOnOpen": [],
 "hasCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "a",
   "name": "camille.boyd@sim.doula.cloud",
   "top": 478,
   "bottom": 522
  },
  "focusAfterEscape": {
   "tag": "a",
   "name": "camille.boyd@sim.doula.cloud",
   "top": 478,
   "bottom": 522
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": false,
  "pageUnchanged": true
 },
 "sentInAll": []
}
```

### Ask an Owner or Admin to void this Contract (Lena on Morgan Grier)

```json
{
 "client": "Morgan Grier",
 "reader": "lena",
 "width": 1280,
 "opener": "Ask an Owner or Admin to void this Contract",
 "openerTag": "button",
 "presses": 2,
 "focusAfterOpen": {
  "tag": "h3",
  "name": "Ask to void this Contract",
  "top": 401,
  "bottom": 432
 },
 "form": {
  "kind": "section",
  "heading": "Contract",
  "text": "Contract Your fee What this Practice pays you for this birth. The Client's Contract is below. Your fee $450.00 You accepted the Offer on Dec 12, 2026. Paid $450.00 on Dec 12, 2026, by check Your terms Backup for the birth, on call after Marisol's days, one prenatal Visit. The Client's Contract Draft , done Oct 26 by Renata Alvarez Sent , done Oct 26 by Renata Alvarez Signed , done Oct 27 as Morgan Grier Read the Client’s Contract text Ask to void this Contract Tell an Owner or Admin why this Contract should end. Only they can void it. Voiding ends this Contract for good. Nothing more can be invoiced under it. An Invoice already sent stays owed until it is paid, or until an Owner or Admin writes it off. A new Contract starts again from a Draft. Reason You can enter up to 120 characters You have 120 characters remaining Send request Cancel",
  "labels": [
   "Reason"
  ],
  "fields": [
   "textarea[textarea] \"Reason\""
  ],
  "buttons": [
   {
    "name": "Read the Client’s Contract text",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Send request",
    "tag": "button",
    "cls": "primary size-md svelte-x4wtex fills-narrow",
    "bg": "oklch(0.4 0.11 258)",
    "color": "oklch(0.985 0.005 255)",
    "type": "button"
   },
   {
    "name": "Cancel",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "sentOnOpen": [],
 "hasCancel": true,
 "focusAfterCancel": {
  "tag": "button",
  "type": "button",
  "name": "Ask an Owner or Admin to void this Contract",
  "value": "",
  "top": 715,
  "bottom": 759
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "h3",
   "name": "Ask to void this Contract",
   "top": 401,
   "bottom": 432
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Ask an Owner or Admin to void this Contract",
   "value": "",
   "top": 715,
   "bottom": 759
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": false,
  "pageUnchanged": true
 },
 "sentInAll": []
}
```

## 1b. 3b at 375x740 as Priya

### Add a Visit @375

```json
{
 "client": "Millie Boyd",
 "pane": "visits",
 "reader": "priya",
 "width": 375,
 "opener": "Add a Visit",
 "openerTag": "button",
 "presses": 2,
 "focusAfterOpen": {
  "tag": "h4",
  "name": "Add a Visit",
  "top": 184,
  "bottom": 212
 },
 "form": {
  "kind": "form",
  "heading": "Add a Visit",
  "text": "Add a Visit Scheduled date and time (optional) Save Visit Cancel",
  "labels": [
   "Scheduled date and time (optional)"
  ],
  "fields": [
   "input[datetime-local] \"Scheduled date and time (optional)\""
  ],
  "buttons": [
   {
    "name": "Save Visit",
    "tag": "button",
    "cls": "primary size-md svelte-x4wtex fills-narrow",
    "bg": "oklch(0.4 0.11 258)",
    "color": "oklch(0.985 0.005 255)",
    "type": "submit"
   },
   {
    "name": "Cancel",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "sentOnOpen": [],
 "hasCancel": true,
 "focusAfterCancel": {
  "tag": "button",
  "type": "button",
  "name": "Add a Visit",
  "value": "",
  "top": 168,
  "bottom": 212
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "h4",
   "name": "Add a Visit",
   "top": 184,
   "bottom": 212
  },
  "focusAfterEscape": {
   "tag": "h4",
   "name": "Add a Visit",
   "top": 184,
   "bottom": 212
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": true,
  "pageUnchanged": false
 },
 "sentInAll": []
}
```

### Visit Change (most recent past) @375

```json
{
 "client": "Millie Boyd",
 "pane": "visits",
 "reader": "priya",
 "width": 375,
 "opener": "Change the Visit on Sat Nov 28, 3:00pm",
 "openerTag": "button",
 "presses": 2,
 "focusAfterOpen": {
  "tag": "textarea",
  "name": "Notes",
  "value": "Third prenatal visit. Walked the way to the hospital entrance and went back over",
  "top": 125,
  "bottom": 392
 },
 "form": {
  "kind": "form",
  "heading": "Change the Visit",
  "text": "Change the Visit Scheduled date and time Leave it empty if the Visit is not scheduled. Notes Save changes Cancel",
  "labels": [
   "Scheduled date and time",
   "Notes"
  ],
  "fields": [
   "input[datetime-local] \"Scheduled date and time\"",
   "textarea[textarea] \"Notes\""
  ],
  "buttons": [
   {
    "name": "Save changes",
    "tag": "button",
    "cls": "primary size-md svelte-x4wtex fills-narrow",
    "bg": "oklch(0.4 0.11 258)",
    "color": "oklch(0.985 0.005 255)",
    "type": "submit"
   },
   {
    "name": "Cancel",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "sentOnOpen": [],
 "hasCancel": true,
 "focusAfterCancel": {
  "tag": "button",
  "type": "button",
  "name": "Change the Visit on Sat Nov 28, 3:00pm",
  "value": "",
  "top": 472,
  "bottom": 516
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "textarea",
   "name": "Notes",
   "value": "Third prenatal visit. Walked the way to the hospital entrance and went back over",
   "top": 125,
   "bottom": 392
  },
  "focusAfterEscape": {
   "tag": "textarea",
   "name": "Notes",
   "value": "Third prenatal visit. Walked the way to the hospital entrance and went back over",
   "top": 125,
   "bottom": 392
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": true,
  "pageUnchanged": false
 },
 "sentInAll": []
}
```

### Visit Write notes (upcoming) @375

```json
{
 "client": "Millie Boyd",
 "pane": "visits",
 "reader": "priya",
 "width": 375,
 "opener": "Write notes on the Visit on Tue Dec 15, 11:00am",
 "openerTag": "button",
 "presses": 2,
 "focusAfterOpen": {
  "tag": "textarea",
  "name": "Notes",
  "value": "",
  "top": 586,
  "bottom": 685
 },
 "form": {
  "kind": "form",
  "heading": "Change the Visit",
  "text": "Change the Visit Scheduled date and time Leave it empty if the Visit is not scheduled. Notes Save changes Cancel",
  "labels": [
   "Scheduled date and time",
   "Notes"
  ],
  "fields": [
   "input[datetime-local] \"Scheduled date and time\"",
   "textarea[textarea] \"Notes\""
  ],
  "buttons": [
   {
    "name": "Save changes",
    "tag": "button",
    "cls": "primary size-md svelte-x4wtex fills-narrow",
    "bg": "oklch(0.4 0.11 258)",
    "color": "oklch(0.985 0.005 255)",
    "type": "submit"
   },
   {
    "name": "Cancel",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "sentOnOpen": [],
 "hasCancel": true,
 "focusAfterCancel": {
  "tag": "button",
  "type": "button",
  "name": "Write notes on the Visit on Tue Dec 15, 11:00am",
  "value": "",
  "top": 352,
  "bottom": 396
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "textarea",
   "name": "Notes",
   "value": "",
   "top": 574,
   "bottom": 673
  },
  "focusAfterEscape": {
   "tag": "textarea",
   "name": "Notes",
   "value": "",
   "top": 574,
   "bottom": 673
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": true,
  "pageUnchanged": false
 },
 "sentInAll": []
}
```

### Care Plan pencil @375

```json
{
 "client": "Millie Boyd",
 "pane": "care-plan",
 "reader": "priya",
 "width": 375,
 "opener": "Change: Earlier births and how they went",
 "openerTag": "button",
 "presses": 2,
 "focusAfterOpen": {
  "tag": "textarea",
  "name": "Earlier births and how they went",
  "value": "One, three years ago at the same hospital. Induced at 41 weeks, 26 hours, epidur",
  "top": 331,
  "bottom": 499
 },
 "form": {
  "kind": "form",
  "heading": "",
  "text": "Earlier births and how they went Save Cancel",
  "labels": [
   "Earlier births and how they went"
  ],
  "fields": [
   "textarea[textarea] \"Earlier births and how they went\""
  ],
  "buttons": [
   {
    "name": "Save",
    "tag": "button",
    "cls": "primary size-sm svelte-x4wtex",
    "bg": "oklch(0.4 0.11 258)",
    "color": "oklch(0.985 0.005 255)",
    "type": "submit"
   },
   {
    "name": "Cancel",
    "tag": "button",
    "cls": "secondary size-sm svelte-x4wtex",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "sentOnOpen": [],
 "hasCancel": true,
 "focusAfterCancel": {
  "tag": "button",
  "type": "button",
  "name": "Change: Earlier births and how they went",
  "value": "",
  "top": 286,
  "bottom": 330
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "textarea",
   "name": "Earlier births and how they went",
   "value": "One, three years ago at the same hospital. Induced at 41 weeks, 26 hours, epidur",
   "top": 331,
   "bottom": 499
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Change: Earlier births and how they went",
   "value": "",
   "top": 286,
   "bottom": 330
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": false,
  "pageUnchanged": true
 },
 "sentInAll": []
}
```

### Care Plan Add @375

```json
{
 "client": "Millie Boyd",
 "pane": "care-plan",
 "reader": "priya",
 "width": 375,
 "opener": "Add: Mood after the last birth",
 "openerTag": "button",
 "presses": 2,
 "focusAfterOpen": {
  "tag": "textarea",
  "name": "Mood after the last birth",
  "value": "",
  "top": 573,
  "bottom": 672
 },
 "form": {
  "kind": "form",
  "heading": "",
  "text": "Mood after the last birth Save Cancel",
  "labels": [
   "Mood after the last birth"
  ],
  "fields": [
   "textarea[textarea] \"Mood after the last birth\""
  ],
  "buttons": [
   {
    "name": "Save",
    "tag": "button",
    "cls": "primary size-sm svelte-x4wtex",
    "bg": "oklch(0.4 0.11 258)",
    "color": "oklch(0.985 0.005 255)",
    "type": "submit"
   },
   {
    "name": "Cancel",
    "tag": "button",
    "cls": "secondary size-sm svelte-x4wtex",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "sentOnOpen": [],
 "hasCancel": true,
 "focusAfterCancel": {
  "tag": "button",
  "type": "button",
  "name": "Add: Mood after the last birth",
  "value": "",
  "top": 528,
  "bottom": 572
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "textarea",
   "name": "Mood after the last birth",
   "value": "",
   "top": 573,
   "bottom": 672
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Add: Mood after the last birth",
   "value": "",
   "top": 528,
   "bottom": 572
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": false,
  "pageUnchanged": true
 },
 "sentInAll": []
}
```

### Change the Birth Plan @375

```json
{
 "client": "Millie Boyd",
 "pane": "birth-plan",
 "reader": "priya",
 "width": 375,
 "opener": "Change the Birth Plan",
 "openerTag": "button",
 "presses": 2,
 "focusAfterOpen": {
  "tag": "h3",
  "name": "Change the Birth Plan",
  "top": 0,
  "bottom": 28
 },
 "form": {
  "kind": "form",
  "heading": "Change the Birth Plan",
  "text": "Change the Birth Plan When labor starts People to notify when labor starts Partner Doula Midwife OB Family Planned birth location Not answered yet Home Birth center Hospital Who will be with you Preferences for atmosphere (music, lighting, etc.) Moving and positions in labor Comfort and pain relief What helps you when you are in pain Preferred pain relief Not answered yet Unmedicated Epidural Open to options in the moment Anything else about pain relief Anything you want to avoid If plans change If a cesarean is needed If you are moved to another hospital Who speaks for you if you cannot After the birth Skin to skin Not answered yet Yes No Not sure yet Cord clamping Feeding plan Not answered yet Breast Bottle Both Save Birth Plan Cancel",
  "labels": [
   "People to notify when labor starts",
   "Partner",
   "Doula",
   "Midwife",
   "OB",
   "Family",
   "Planned birth location",
   "Who will be with you",
   "Preferences for atmosphere (music, lighting, etc.)",
   "Moving and positions in labor",
   "What helps you when you are in pain",
   "Preferred pain relief",
   "Anything else about pain relief",
   "Anything you want to avoid",
   "If a cesarean is needed",
   "If you are moved to another hospital",
   "Who speaks for you if you cannot",
   "Skin to skin",
   "Cord clamping",
   "Feeding plan"
  ],
  "fields": [
   "input[checkbox] \"Partner\"",
   "input[checkbox] \"Doula\"",
   "input[checkbox] \"Midwife\"",
   "input[checkbox] \"OB\"",
   "input[checkbox] \"Family\"",
   "select[select-one] \"Planned birth location\"",
   "textarea[textarea] \"Who will be with you\"",
   "textarea[textarea] \"Preferences for atmosphere (music, lighting, etc.)\"",
   "textarea[textarea] \"Moving and positions in labor\"",
   "textarea[textarea] \"What helps you when you are in pain\"",
   "select[select-one] \"Preferred pain relief\"",
   "textarea[textarea] \"Anything else about pain relief\"",
   "textarea[textarea] \"Anything you want to avoid\"",
   "textarea[textarea] \"If a cesarean is needed\"",
   "textarea[textarea] \"If you are moved to another hospital\"",
   "input[text] \"Who speaks for you if you cannot\"",
   "select[select-one] \"Skin to skin\"",
   "input[text] \"Cord clamping\"",
   "select[select-one] \"Feeding plan\""
  ],
  "buttons": [
   {
    "name": "Save Birth Plan",
    "tag": "button",
    "cls": "primary size-md svelte-x4wtex fills-narrow",
    "bg": "oklch(0.4 0.11 258)",
    "color": "oklch(0.985 0.005 255)",
    "type": "submit"
   },
   {
    "name": "Cancel",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "sentOnOpen": [],
 "hasCancel": true,
 "focusAfterCancel": {
  "tag": "button",
  "type": "button",
  "name": "Change the Birth Plan",
  "value": "",
  "top": 663,
  "bottom": 707
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "h3",
   "name": "Change the Birth Plan",
   "top": 0,
   "bottom": 28
  },
  "focusAfterEscape": {
   "tag": "h3",
   "name": "Change the Birth Plan",
   "top": 0,
   "bottom": 28
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": true,
  "pageUnchanged": false
 },
 "sentInAll": []
}
```

### Messages reply field (Priya) @375

```json
{
 "client": "Millie Boyd",
 "pane": "messages",
 "reader": "priya",
 "width": 375,
 "opener": "Message Millie",
 "openerTag": "textarea",
 "presses": 2,
 "focusAfterOpen": {
  "tag": "textarea",
  "name": "Message Millie",
  "value": "",
  "top": 684,
  "bottom": 728
 },
 "form": {
  "kind": "form",
  "heading": "",
  "text": "Attach a file Send A JPG, PNG, GIF, WEBP or PDF, up to 10MB",
  "labels": [
   "Attach a file"
  ],
  "fields": [
   "input[file] \"Attach a file\"",
   "textarea[textarea] \"Message Millie\""
  ],
  "buttons": [
   {
    "name": "Send",
    "tag": "button",
    "cls": "primary size-md svelte-x4wtex fills-narrow",
    "bg": "oklch(0.4 0.11 258)",
    "color": "oklch(0.985 0.005 255)",
    "type": "submit"
   }
  ]
 },
 "sentOnOpen": [],
 "hasCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "textarea",
   "name": "Message Millie",
   "value": "",
   "top": 684,
   "bottom": 728
  },
  "focusAfterEscape": {
   "tag": "textarea",
   "name": "Message Millie",
   "value": "",
   "top": 684,
   "bottom": 728
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": true,
  "pageUnchanged": true
 },
 "sentInAll": []
}
```

## 3. 8f: Contract pane, Void this Contract

### Millie Boyd contract pane controls in DOM order (renata 1280)

```json
[
 {
  "name": "Download signed Contract (PDF)",
  "tag": "button",
  "bg": "rgba(0, 0, 0, 0)",
  "color": "oklch(0.23 0.025 260)",
  "top": 755,
  "left": 281
 },
 {
  "name": "Read the Contract text",
  "tag": "button",
  "bg": "rgba(0, 0, 0, 0)",
  "color": "oklch(0.23 0.025 260)",
  "top": 755,
  "left": 636
 },
 {
  "name": "Void this Contract",
  "tag": "button",
  "bg": "rgba(0, 0, 0, 0)",
  "color": "oklch(0.4 0.11 258)",
  "top": 846,
  "left": 281
 }
]
```

### Millie Boyd contract pane text

```json
"Contract Draft , done Oct 8 by Renata Alvarez Sent , done Oct 10 by Renata Alvarez Signed , done Oct 17 as Camille Boyd Fee $1,500.00 Download signed Contract (PDF) Read the Contract text Void this Contract"
```

### Imani Brooks contract pane controls in DOM order (renata 1280)

```json
[
 {
  "name": "Void this Contract",
  "tag": "button",
  "bg": "oklch(0.506 0.193 28)",
  "color": "oklch(0.985 0.005 255)",
  "top": 668,
  "left": 281
 },
 {
  "name": "Decline",
  "tag": "button",
  "bg": "rgba(0, 0, 0, 0)",
  "color": "oklch(0.23 0.025 260)",
  "top": 668,
  "left": 495
 },
 {
  "name": "Download signed Contract (PDF)",
  "tag": "button",
  "bg": "rgba(0, 0, 0, 0)",
  "color": "oklch(0.23 0.025 260)",
  "top": 1107,
  "left": 281
 },
 {
  "name": "Read the Contract text",
  "tag": "button",
  "bg": "rgba(0, 0, 0, 0)",
  "color": "oklch(0.23 0.025 260)",
  "top": 1107,
  "left": 636
 }
]
```

### Imani Brooks contract pane text

```json
"Contract Priya Raman asked to void this Contract Dec 11 Imani moved in with her mother in Ohio after the baby came, so I will not be seeing her. Voiding ends this Contract for good. Nothing more can be invoiced under it. An Invoice already sent stays owed until it is paid, or until an Owner or Admin writes it off. A new Contract starts again from a Draft. Void this Contract Decline Draft , done Aug 30 by Renata Alvarez Sent , done Aug 30 by Renata Alvarez Signed , done Aug 31 as Imani Brooks Fee $950.00 Download signed Contract (PDF) Read the Contract text"
```

## 5. T3 / T4 / T5 reach (no save)

### T3 after Visits line (priya 375x740)

```json
{
 "presses": 1,
 "scrollY": 463,
 "earlierHeading": {
  "top": 641,
  "bottom": 669
 },
 "mostRecentPastEntry": {
  "top": 685,
  "bottom": 1027
 },
 "mostRecentPastEntryText": "Sat Nov 28, 3:00pm Prenatal, Priya Raman Change Third prenatal visit. Walked the way to the hospital entrance and went back over the Birth Plan, line by line. Her sister Dana joined for the last half hour and asked how she can help in the first week at home. We agreed Dana will do the meals and the ",
 "itsChange": {
  "top": 760,
  "bottom": 804
 },
 "viewportHeight": 740
}
```

### T3 after the entry Change (press 2)

```json
{
 "presses": 2,
 "focus": {
  "tag": "textarea",
  "name": "Notes",
  "value": "Third prenatal visit. Walked the way to the hospital entrance and went back over",
  "top": 125,
  "bottom": 392
 }
}
```

### T3 Add a Visit (press 2)

```json
{
 "presses": 2,
 "focus": {
  "tag": "h4",
  "name": "Add a Visit",
  "top": 184,
  "bottom": 212
 }
}
```

### T4 Message the Client (press 1, priya 375x740)

```json
{
 "presses": 1,
 "url": "http://localhost:5273/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/7992e3ae-46f2-427b-a0d5-47a57e7b13b9#messages",
 "focus": {
  "tag": "textarea",
  "name": "Message Millie",
  "value": "",
  "top": 684,
  "bottom": 728
 },
 "newestMessage": {
  "text": "Millie 8:22am Also, the tightenings this morning came every ten minutes for about an hour, then stopped. Is that something to tell you about?",
  "top": 527,
  "bottom": 670
 },
 "replyField": {
  "top": 684,
  "bottom": 728
 },
 "firstLine": [
  "Messages",
  "",
  "Unanswered since Sat Dec 12, 8:22am."
 ],
 "viewportHeight": 740,
 "caught": []
}
```

### T5 Owed after Invoices line (dee 1280x800)

```json
{
 "presses": 1,
 "owedLabel": {
  "top": 422,
  "bottom": 446
 },
 "firstLines": [
  "Invoices",
  "Owed",
  "$750.00",
  "Due Dec 26",
  "Billed",
  "$1,500.00",
  "of the $1,500.00 fee",
  "Not billed yet"
 ]
}
```

### T5 Record payment first field (dee 1280x800)

```json
{
 "presses": 3,
 "focus": {
  "tag": "input",
  "type": "date",
  "name": "Date received",
  "value": "2026-12-12",
  "top": 245,
  "bottom": 292
 },
 "form": {
  "kind": "dialog(dialog)",
  "heading": "Record a payment of $750.00",
  "text": "Record a payment of $750.00 Date received Method Check Bank transfer Cash Other Note (optional) Continue Cancel",
  "labels": [
   "Date received",
   "Method",
   "Check",
   "Bank transfer",
   "Cash",
   "Other",
   "Note (optional)"
  ],
  "fields": [
   "input[date] \"Date received\"",
   "input[radio] \"Check\"",
   "input[radio] \"Bank transfer\"",
   "input[radio] \"Cash\"",
   "input[radio] \"Other\"",
   "textarea[textarea] \"Note (optional)\""
  ],
  "buttons": [
   {
    "name": "Continue",
    "tag": "button",
    "cls": "primary size-md svelte-x4wtex fills-narrow",
    "bg": "oklch(0.4 0.11 258)",
    "color": "oklch(0.985 0.005 255)",
    "type": "submit"
   },
   {
    "name": "Cancel",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 }
}
```

## 6. 9b: refused saves (400 with a field error, then 403), values the page accepts

The 400 body is `{code: "INVALID_ARGUMENT", message: "Check what you entered.", details: {<the form's first field>: "Enter a different <field> (the evidence script refuses this one)."}}`; the 403 is `{code: "FORBIDDEN", message: "You do not have permission to do this."}`. The values typed pass the page's own checks (`browserChecksBeforeSubmit` is what the browser still held invalid before the press; empty means none). Each `caught[]` entry shows what was posted and the exact answer.

- **Add a Visit**
  - 400: request reached the script true; focus div "There is a problem Enter a different scheduledAt (the evidence script refuses th"; typed kept true; summary "There is a problem" lines ["Enter a different scheduledAt (the evidence script refuses this one).","Enter a different scheduledAt (the evidence script refuses this one). -> #new-visit-scheduled-at"] focus inside true; fields carrying a message Scheduled date and time (optional)
  - 403: request reached the script true; focus p "You do not have permission to do this."; typed kept true; summary "" lines [] focus inside true; fields carrying a message none
- **a Visit's notes (Change)**
  - 400: request reached the script true; focus div "There is a problem Enter a different scheduledAt (the evidence script refuses th"; typed kept true; summary "There is a problem" lines ["Enter a different scheduledAt (the evidence script refuses this one).","Enter a different scheduledAt (the evidence script refuses this one). -> #change-visit-scheduled-at-53613710-c0bf-4d1e-9c4d-a07f4cfa5561"] focus inside true; fields carrying a message Scheduled date and time
  - 403: request reached the script true; focus p "You do not have permission to do this."; typed kept true; summary "" lines [] focus inside true; fields carrying a message none
- **the reply**
  - 400: request reached the script true; focus div "There is a problem Enter a different body (the evidence script refuses this one)"; typed kept true; summary "There is a problem" lines ["Enter a different body (the evidence script refuses this one).","Enter a different body (the evidence script refuses this one). -> #c11-body"] focus inside true; fields carrying a message c11-body
  - 403: request reached the script true; focus div "There is a problem You do not have permission to do this."; typed kept true; summary "There is a problem" lines ["You do not have permission to do this."] focus inside true; fields carrying a message none
- **a Care Plan answer (Add)**
  - 400: request reached the script true; focus div "There is a problem Enter a different answer (the evidence script refuses this on"; typed kept true; summary "There is a problem" lines ["Enter a different answer (the evidence script refuses this one).","Enter a different answer (the evidence script refuses this one). -> #c18-mood"] focus inside true; fields carrying a message Mood after the last birth
  - 403: request reached the script true; focus p "You do not have permission to do this."; typed kept true; summary "" lines [] focus inside true; fields carrying a message none
- **Record payment (Dee)**
  - 400: request reached the script true; focus div "There is a problem Enter a different note (the evidence script refuses this one)"; typed kept true; summary "There is a problem" lines ["Enter a different note (the evidence script refuses this one).","Enter a different note (the evidence script refuses this one). -> #record-payment-note"] focus inside true; fields carrying a message Note (optional)
  - 403: request reached the script true; focus p "You do not have permission to do this."; typed kept true; summary "" lines [] focus inside true; fields carrying a message none
- **the due date dialog**
  - 400: request reached the script true; focus div "There is a problem Enter a different dueDate (the evidence script refuses this o"; typed kept true; summary "There is a problem" lines ["Enter a different dueDate (the evidence script refuses this one).","Enter a different dueDate (the evidence script refuses this one). -> #due-date-month"] focus inside true; fields carrying a message Month
  - 403: request reached the script true; focus div "There is a problem You do not have permission to do this."; typed kept true; summary "There is a problem" lines ["You do not have permission to do this."] focus inside true; fields carrying a message none
- **the gap form (Record a time out of reach)**
  - 400: request reached the script true; focus div "There is a problem Enter a different reason (the evidence script refuses this on"; typed kept true; summary "There is a problem" lines ["Enter a different reason (the evidence script refuses this one).","Enter a different reason (the evidence script refuses this one). -> #coverage-gap-reason"] focus inside true; fields carrying a message Reason
  - 403: request reached the script true; focus div "There is a problem You do not have permission to do this."; typed kept true; summary "There is a problem" lines ["You do not have permission to do this."] focus inside true; fields carrying a message none
- **Offer this work (Tamsin)**
  - 400: request reached the script true; focus div "There is a problem Enter a different staffId (the evidence script refuses this o"; typed kept true; summary "There is a problem" lines ["Enter a different staffId (the evidence script refuses this one).","Enter a different staffId (the evidence script refuses this one). -> #offer-doula"] focus inside true; fields carrying a message none
  - 403: request reached the script true; focus p "You do not have permission to do this."; typed kept true; summary "" lines [] focus inside true; fields carrying a message none
- **Mark fee paid (Reese)**
  - 400: request reached the script true; focus div "There is a problem Enter a different note (the evidence script refuses this one)"; typed kept true; summary "There is a problem" lines ["Enter a different note (the evidence script refuses this one).","Enter a different note (the evidence script refuses this one). -> #record-payment-note"] focus inside true; fields carrying a message Note (optional)
  - 403: request reached the script true; focus p "You do not have permission to do this."; typed kept true; summary "" lines [] focus inside true; fields carrying a message none

### Add a Visit

```json
{
 "reader": "priya",
 "client": "Millie Boyd",
 "width": 1280,
 "marker": "EVIDENCE-AddaVisit",
 "filled": [
  "datetime-local=2027-01-15T10:00"
 ],
 "firstFieldKeyAnswered": "(the first key of the posted body)",
 "typedBeforeSubmit": [
  {
   "label": "Scheduled date and time (optional)",
   "value": "2027-01-15T10:00"
  }
 ],
 "browserChecksBeforeSubmit": [],
 "refused 400": {
  "pressed": "Save Visit",
  "buttons": [
   "Save Visit",
   "Cancel"
  ],
  "requestReachedTheScript": true,
  "focus": {
   "tag": "div",
   "name": "There is a problem Enter a different scheduledAt (the evidence script refuses th",
   "top": 524,
   "bottom": 674
  },
  "typedAfter": [
   {
    "label": "Scheduled date and time (optional)",
    "value": "2027-01-15T10:00"
   }
  ],
  "typedKept": true,
  "typedLost": [],
  "summary": {
   "role": "alert",
   "heading": "There is a problem",
   "lines": [
    "Enter a different scheduledAt (the evidence script refuses this one).",
    "Enter a different scheduledAt (the evidence script refuses this one). -> #new-visit-scheduled-at"
   ],
   "text": "There is a problem Enter a different scheduledAt (the evidence script refuses this one).",
   "hasFocus": true,
   "focusIsTheBox": true
  },
  "typedStillThere": [],
  "invalid": [
   {
    "field": "Scheduled date and time (optional)",
    "describedBy": [
     "Enter a different scheduledAt (the evidence script refuses this one)."
    ]
   }
  ],
  "alerts": [
   {
    "role": "alert",
    "cls": "svelte-uwqvc",
    "text": "There is a problem Enter a different scheduledAt (the evidence script refuses this one)."
   },
   {
    "role": "alert",
    "cls": "svelte-znpemx",
    "text": "Enter a different scheduledAt (the evidence script refuses this one)."
   }
  ],
  "dialogOpen": false
 },
 "refused 403": {
  "pressed": "Save Visit",
  "buttons": [
   "Save Visit",
   "Cancel"
  ],
  "requestReachedTheScript": true,
  "focus": {
   "tag": "p",
   "role": "alert",
   "name": "You do not have permission to do this.",
   "top": 166,
   "bottom": 227
  },
  "typedAfter": [
   {
    "label": "Scheduled date and time (optional)",
    "value": "2027-01-15T10:00"
   }
  ],
  "typedKept": true,
  "typedLost": [],
  "summary": {
   "role": "alert",
   "heading": "",
   "lines": [],
   "text": "You do not have permission to do this.",
   "hasFocus": true,
   "focusIsTheBox": true
  },
  "typedStillThere": [],
  "invalid": [],
  "alerts": [
   {
    "role": "alert",
    "cls": "error svelte-lpicop",
    "text": "You do not have permission to do this."
   }
  ],
  "dialogOpen": false
 },
 "caught": [
  {
   "method": "POST",
   "path": "/api/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/7992e3ae-46f2-427b-a0d5-47a57e7b13b9/visits",
   "body": "{\"scheduledAt\":\"2027-01-15T15:00:00.000Z\"}",
   "answered": "400 {\"code\":\"INVALID_ARGUMENT\",\"message\":\"Check what you entered.\",\"details\":{\"scheduledAt\":\"Enter a different scheduledAt (the evidence script refuses this one).\"}}"
  },
  {
   "method": "POST",
   "path": "/api/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/7992e3ae-46f2-427b-a0d5-47a57e7b13b9/visits",
   "body": "{\"scheduledAt\":\"2027-01-15T15:00:00.000Z\"}",
   "answered": "403 {\"code\":\"FORBIDDEN\",\"message\":\"You do not have permission to do this.\"}"
  }
 ]
}
```

### a Visit's notes (Change)

```json
{
 "reader": "priya",
 "client": "Millie Boyd",
 "width": 1280,
 "marker": "EVIDENCE-aVisitsnot",
 "filled": [
  "datetime-local=2027-01-15T10:00",
  "text=EVIDENCE-aVisitsnot"
 ],
 "firstFieldKeyAnswered": "(the first key of the posted body)",
 "typedBeforeSubmit": [
  {
   "label": "Scheduled date and time",
   "value": "2027-01-15T10:00"
  },
  {
   "label": "Notes",
   "value": "EVIDENCE-aVisitsnot"
  }
 ],
 "browserChecksBeforeSubmit": [],
 "refused 400": {
  "pressed": "Save changes",
  "buttons": [
   "Save changes",
   "Cancel"
  ],
  "requestReachedTheScript": true,
  "focus": {
   "tag": "div",
   "name": "There is a problem Enter a different scheduledAt (the evidence script refuses th",
   "top": 389,
   "bottom": 539
  },
  "typedAfter": [
   {
    "label": "Scheduled date and time",
    "value": "2027-01-15T10:00"
   },
   {
    "label": "Notes",
    "value": "EVIDENCE-aVisitsnot"
   }
  ],
  "typedKept": true,
  "typedLost": [],
  "summary": {
   "role": "alert",
   "heading": "There is a problem",
   "lines": [
    "Enter a different scheduledAt (the evidence script refuses this one).",
    "Enter a different scheduledAt (the evidence script refuses this one). -> #change-visit-scheduled-at-53613710-c0bf-4d1e-9c4d-a07f4cfa5561"
   ],
   "text": "There is a problem Enter a different scheduledAt (the evidence script refuses this one).",
   "hasFocus": true,
   "focusIsTheBox": true
  },
  "typedStillThere": [
   "Notes"
  ],
  "invalid": [
   {
    "field": "Scheduled date and time",
    "describedBy": [
     "Leave it empty if the Visit is not scheduled.",
     "Enter a different scheduledAt (the evidence script refuses this one)."
    ]
   }
  ],
  "alerts": [
   {
    "role": "alert",
    "cls": "svelte-uwqvc",
    "text": "There is a problem Enter a different scheduledAt (the evidence script refuses this one)."
   },
   {
    "role": "alert",
    "cls": "svelte-znpemx",
    "text": "Enter a different scheduledAt (the evidence script refuses this one)."
   }
  ],
  "dialogOpen": false
 },
 "refused 403": {
  "pressed": "Save changes",
  "buttons": [
   "Save changes",
   "Cancel"
  ],
  "requestReachedTheScript": true,
  "focus": {
   "tag": "p",
   "role": "alert",
   "name": "You do not have permission to do this.",
   "top": 166,
   "bottom": 227
  },
  "typedAfter": [
   {
    "label": "Scheduled date and time",
    "value": "2027-01-15T10:00"
   },
   {
    "label": "Notes",
    "value": "EVIDENCE-aVisitsnot"
   }
  ],
  "typedKept": true,
  "typedLost": [],
  "summary": {
   "role": "alert",
   "heading": "",
   "lines": [],
   "text": "You do not have permission to do this.",
   "hasFocus": true,
   "focusIsTheBox": true
  },
  "typedStillThere": [
   "Notes"
  ],
  "invalid": [],
  "alerts": [
   {
    "role": "alert",
    "cls": "error svelte-lpicop",
    "text": "You do not have permission to do this."
   }
  ],
  "dialogOpen": false
 },
 "caught": [
  {
   "method": "PATCH",
   "path": "/api/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/7992e3ae-46f2-427b-a0d5-47a57e7b13b9/visits/53613710-c0bf-4d1e-9c4d-a07f4cfa5561/schedule",
   "body": "{\"scheduledAt\":\"2027-01-15T15:00:00.000Z\"}",
   "answered": "400 {\"code\":\"INVALID_ARGUMENT\",\"message\":\"Check what you entered.\",\"details\":{\"scheduledAt\":\"Enter a different scheduledAt (the evidence script refuses this one).\"}}"
  },
  {
   "method": "PATCH",
   "path": "/api/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/7992e3ae-46f2-427b-a0d5-47a57e7b13b9/visits/53613710-c0bf-4d1e-9c4d-a07f4cfa5561/schedule",
   "body": "{\"scheduledAt\":\"2027-01-15T15:00:00.000Z\"}",
   "answered": "403 {\"code\":\"FORBIDDEN\",\"message\":\"You do not have permission to do this.\"}"
  }
 ]
}
```

### the reply

```json
{
 "reader": "priya",
 "client": "Millie Boyd",
 "width": 1280,
 "marker": "EVIDENCE-thereply",
 "filled": [
  "text=EVIDENCE-thereply"
 ],
 "firstFieldKeyAnswered": "(the first key of the posted body)",
 "typedBeforeSubmit": [
  {
   "label": "Message Millie",
   "value": "EVIDENCE-thereply"
  }
 ],
 "browserChecksBeforeSubmit": [],
 "refused 400": {
  "pressed": "Send",
  "buttons": [
   "Send"
  ],
  "requestReachedTheScript": true,
  "focus": {
   "tag": "div",
   "name": "There is a problem Enter a different body (the evidence script refuses this one)",
   "top": 536,
   "bottom": 686
  },
  "typedAfter": [
   {
    "label": "Message Millie",
    "value": "EVIDENCE-thereply"
   }
  ],
  "typedKept": true,
  "typedLost": [],
  "summary": {
   "role": "alert",
   "heading": "There is a problem",
   "lines": [
    "Enter a different body (the evidence script refuses this one).",
    "Enter a different body (the evidence script refuses this one). -> #c11-body"
   ],
   "text": "There is a problem Enter a different body (the evidence script refuses this one).",
   "hasFocus": true,
   "focusIsTheBox": true
  },
  "typedStillThere": [
   "c11-body"
  ],
  "invalid": [
   {
    "field": "c11-body",
    "describedBy": [
     "Enter a different body (the evidence script refuses this one)."
    ]
   }
  ],
  "alerts": [
   {
    "role": "alert",
    "cls": "svelte-uwqvc",
    "text": "There is a problem Enter a different body (the evidence script refuses this one)."
   }
  ],
  "dialogOpen": false
 },
 "refused 403": {
  "pressed": "Send",
  "buttons": [
   "Send"
  ],
  "requestReachedTheScript": true,
  "focus": {
   "tag": "div",
   "name": "There is a problem You do not have permission to do this.",
   "top": 590,
   "bottom": 724
  },
  "typedAfter": [
   {
    "label": "Message Millie",
    "value": "EVIDENCE-thereply"
   }
  ],
  "typedKept": true,
  "typedLost": [],
  "summary": {
   "role": "alert",
   "heading": "There is a problem",
   "lines": [
    "You do not have permission to do this."
   ],
   "text": "There is a problem You do not have permission to do this.",
   "hasFocus": true,
   "focusIsTheBox": true
  },
  "typedStillThere": [
   "c11-body"
  ],
  "invalid": [],
  "alerts": [
   {
    "role": "alert",
    "cls": "svelte-uwqvc",
    "text": "There is a problem You do not have permission to do this."
   }
  ],
  "dialogOpen": false
 },
 "caught": [
  {
   "method": "POST",
   "path": "/api/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/7992e3ae-46f2-427b-a0d5-47a57e7b13b9/messages",
   "body": "{\"body\":\"EVIDENCE-thereply\"}",
   "answered": "400 {\"code\":\"INVALID_ARGUMENT\",\"message\":\"Check what you entered.\",\"details\":{\"body\":\"Enter a different body (the evidence script refuses this one).\"}}"
  },
  {
   "method": "POST",
   "path": "/api/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/7992e3ae-46f2-427b-a0d5-47a57e7b13b9/messages",
   "body": "{\"body\":\"EVIDENCE-thereply\"}",
   "answered": "403 {\"code\":\"FORBIDDEN\",\"message\":\"You do not have permission to do this.\"}"
  }
 ]
}
```

### a Care Plan answer (Add)

```json
{
 "reader": "priya",
 "client": "Millie Boyd",
 "width": 1280,
 "marker": "EVIDENCE-aCarePlana",
 "filled": [
  "text=EVIDENCE-aCarePlana"
 ],
 "firstFieldKeyAnswered": "(the first key of the posted body)",
 "typedBeforeSubmit": [
  {
   "label": "Mood after the last birth",
   "value": "EVIDENCE-aCarePlana"
  }
 ],
 "browserChecksBeforeSubmit": [],
 "refused 400": {
  "pressed": "Save",
  "buttons": [
   "Save",
   "Cancel"
  ],
  "requestReachedTheScript": true,
  "focus": {
   "tag": "div",
   "name": "There is a problem Enter a different answer (the evidence script refuses this on",
   "top": 597,
   "bottom": 747
  },
  "typedAfter": [
   {
    "label": "Mood after the last birth",
    "value": "EVIDENCE-aCarePlana"
   }
  ],
  "typedKept": true,
  "typedLost": [],
  "summary": {
   "role": "alert",
   "heading": "There is a problem",
   "lines": [
    "Enter a different answer (the evidence script refuses this one).",
    "Enter a different answer (the evidence script refuses this one). -> #c18-mood"
   ],
   "text": "There is a problem Enter a different answer (the evidence script refuses this one).",
   "hasFocus": true,
   "focusIsTheBox": true
  },
  "typedStillThere": [
   "Mood after the last birth"
  ],
  "invalid": [
   {
    "field": "Mood after the last birth",
    "describedBy": [
     "Enter a different answer (the evidence script refuses this one)."
    ]
   }
  ],
  "alerts": [
   {
    "role": "alert",
    "cls": "svelte-uwqvc",
    "text": "There is a problem Enter a different answer (the evidence script refuses this one)."
   },
   {
    "role": "alert",
    "cls": "svelte-znpemx",
    "text": "Enter a different answer (the evidence script refuses this one)."
   }
  ],
  "dialogOpen": false
 },
 "refused 403": {
  "pressed": "Save",
  "buttons": [
   "Save",
   "Cancel"
  ],
  "requestReachedTheScript": true,
  "focus": {
   "tag": "p",
   "role": "alert",
   "name": "You do not have permission to do this.",
   "top": 493,
   "bottom": 553
  },
  "typedAfter": [
   {
    "label": "Mood after the last birth",
    "value": "EVIDENCE-aCarePlana"
   }
  ],
  "typedKept": true,
  "typedLost": [],
  "summary": {
   "role": "alert",
   "heading": "",
   "lines": [],
   "text": "You do not have permission to do this.",
   "hasFocus": true,
   "focusIsTheBox": true
  },
  "typedStillThere": [
   "Mood after the last birth"
  ],
  "invalid": [],
  "alerts": [
   {
    "role": "alert",
    "cls": "error svelte-lpicop",
    "text": "You do not have permission to do this."
   }
  ],
  "dialogOpen": false
 },
 "caught": [
  {
   "method": "PUT",
   "path": "/api/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/7992e3ae-46f2-427b-a0d5-47a57e7b13b9/plans/care_plan/answers/mood",
   "body": "{\"answer\":\"EVIDENCE-aCarePlana\"}",
   "answered": "400 {\"code\":\"INVALID_ARGUMENT\",\"message\":\"Check what you entered.\",\"details\":{\"answer\":\"Enter a different answer (the evidence script refuses this one).\"}}"
  },
  {
   "method": "PUT",
   "path": "/api/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/7992e3ae-46f2-427b-a0d5-47a57e7b13b9/plans/care_plan/answers/mood",
   "body": "{\"answer\":\"EVIDENCE-aCarePlana\"}",
   "answered": "403 {\"code\":\"FORBIDDEN\",\"message\":\"You do not have permission to do this.\"}"
  }
 ]
}
```

### Record payment (Dee)

```json
{
 "reader": "dee",
 "client": "Millie Boyd",
 "width": 1280,
 "marker": "EVIDENCE-Recordpaym",
 "filled": [
  "radio record-payment-method",
  "date=2026-12-09",
  "text=EVIDENCE-Recordpaym"
 ],
 "firstFieldKeyAnswered": "(the first key of the posted body)",
 "typedBeforeSubmit": [
  {
   "label": "Date received",
   "value": "2026-12-09"
  },
  {
   "label": "Note (optional)",
   "value": "EVIDENCE-Recordpaym"
  }
 ],
 "browserChecksBeforeSubmit": [],
 "refused 400": {
  "pressed": "Confirm and record",
  "buttons": [
   "Confirm and record",
   "Change",
   "Cancel"
  ],
  "requestReachedTheScript": true,
  "focus": {
   "tag": "div",
   "name": "There is a problem Enter a different note (the evidence script refuses this one)",
   "top": 126,
   "bottom": 267
  },
  "typedAfter": [
   {
    "label": "Date received",
    "value": "2026-12-09"
   },
   {
    "label": "Note (optional)",
    "value": "EVIDENCE-Recordpaym"
   }
  ],
  "typedKept": true,
  "typedLost": [],
  "summary": {
   "role": "alert",
   "heading": "There is a problem",
   "lines": [
    "Enter a different note (the evidence script refuses this one).",
    "Enter a different note (the evidence script refuses this one). -> #record-payment-note"
   ],
   "text": "There is a problem Enter a different note (the evidence script refuses this one).",
   "hasFocus": true,
   "focusIsTheBox": true
  },
  "typedStillThere": [
   "Note (optional)"
  ],
  "invalid": [
   {
    "field": "Note (optional)",
    "describedBy": [
     "Enter a different note (the evidence script refuses this one)."
    ]
   }
  ],
  "alerts": [
   {
    "role": "alert",
    "cls": "svelte-uwqvc",
    "text": "There is a problem Enter a different note (the evidence script refuses this one)."
   },
   {
    "role": "alert",
    "cls": "svelte-znpemx",
    "text": "Enter a different note (the evidence script refuses this one)."
   }
  ],
  "dialogOpen": true
 },
 "refused 403": {
  "pressed": "Confirm and record",
  "buttons": [
   "Confirm and record",
   "Change",
   "Cancel"
  ],
  "requestReachedTheScript": true,
  "focus": {
   "tag": "p",
   "role": "alert",
   "name": "You do not have permission to do this.",
   "top": 502,
   "bottom": 558
  },
  "typedAfter": [
   {
    "label": "Date received",
    "value": "2026-12-09"
   },
   {
    "label": "Note (optional)",
    "value": "EVIDENCE-Recordpaym"
   }
  ],
  "typedKept": true,
  "typedLost": [],
  "summary": {
   "role": "alert",
   "heading": "",
   "lines": [],
   "text": "You do not have permission to do this.",
   "hasFocus": true,
   "focusIsTheBox": true
  },
  "typedStillThere": [
   "Note (optional)"
  ],
  "invalid": [],
  "alerts": [
   {
    "role": "alert",
    "cls": "error svelte-lpicop",
    "text": "You do not have permission to do this."
   }
  ],
  "dialogOpen": true
 },
 "caught": [
  {
   "method": "POST",
   "path": "/api/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/invoices/938a2417-74e0-432c-9abe-2f26175c3e53/payments",
   "body": "{\"method\":\"check\",\"note\":\"EVIDENCE-Recordpaym\",\"paidOn\":\"2026-12-09\"}",
   "answered": "400 {\"code\":\"INVALID_ARGUMENT\",\"message\":\"Check what you entered.\",\"details\":{\"note\":\"Enter a different note (the evidence script refuses this one).\"}}"
  },
  {
   "method": "POST",
   "path": "/api/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/invoices/938a2417-74e0-432c-9abe-2f26175c3e53/payments",
   "body": "{\"method\":\"check\",\"note\":\"EVIDENCE-Recordpaym\",\"paidOn\":\"2026-12-09\"}",
   "answered": "403 {\"code\":\"FORBIDDEN\",\"message\":\"You do not have permission to do this.\"}"
  }
 ]
}
```

### the due date dialog

```json
{
 "reader": "renata",
 "client": "Millie Boyd",
 "width": 1280,
 "marker": "EVIDENCE-theduedate",
 "filled": [
  "text=1",
  "text=15",
  "text=2027"
 ],
 "firstFieldKeyAnswered": "(the first key of the posted body)",
 "typedBeforeSubmit": [
  {
   "label": "Month",
   "value": "1"
  },
  {
   "label": "Day",
   "value": "15"
  },
  {
   "label": "Year",
   "value": "2027"
  }
 ],
 "browserChecksBeforeSubmit": [],
 "refused 400": {
  "pressed": "Save the due date",
  "buttons": [
   "Save the due date",
   "Cancel"
  ],
  "requestReachedTheScript": true,
  "focus": {
   "tag": "div",
   "name": "There is a problem Enter a different dueDate (the evidence script refuses this o",
   "top": 200,
   "bottom": 352
  },
  "typedAfter": [
   {
    "label": "Month",
    "value": "1"
   },
   {
    "label": "Day",
    "value": "15"
   },
   {
    "label": "Year",
    "value": "2027"
   }
  ],
  "typedKept": true,
  "typedLost": [],
  "summary": {
   "role": "alert",
   "heading": "There is a problem",
   "lines": [
    "Enter a different dueDate (the evidence script refuses this one).",
    "Enter a different dueDate (the evidence script refuses this one). -> #due-date-month"
   ],
   "text": "There is a problem Enter a different dueDate (the evidence script refuses this one).",
   "hasFocus": true,
   "focusIsTheBox": true
  },
  "typedStillThere": [],
  "invalid": [
   {
    "field": "Month",
    "describedBy": [
     "For example, 4 23 2027 for April 23, 2027.",
     "Enter a different dueDate (the evidence script refuses this one)."
    ]
   }
  ],
  "alerts": [
   {
    "role": "alert",
    "cls": "svelte-uwqvc",
    "text": "There is a problem Enter a different dueDate (the evidence script refuses this one)."
   },
   {
    "role": "alert",
    "cls": "error svelte-15hcpyx",
    "text": "Enter a different dueDate (the evidence script refuses this one)."
   }
  ],
  "dialogOpen": true
 },
 "refused 403": {
  "pressed": "Save the due date",
  "buttons": [
   "Save the due date",
   "Cancel"
  ],
  "requestReachedTheScript": true,
  "focus": {
   "tag": "div",
   "name": "There is a problem You do not have permission to do this.",
   "top": 225,
   "bottom": 360
  },
  "typedAfter": [
   {
    "label": "Month",
    "value": "1"
   },
   {
    "label": "Day",
    "value": "15"
   },
   {
    "label": "Year",
    "value": "2027"
   }
  ],
  "typedKept": true,
  "typedLost": [],
  "summary": {
   "role": "alert",
   "heading": "There is a problem",
   "lines": [
    "You do not have permission to do this."
   ],
   "text": "There is a problem You do not have permission to do this.",
   "hasFocus": true,
   "focusIsTheBox": true
  },
  "typedStillThere": [],
  "invalid": [],
  "alerts": [
   {
    "role": "alert",
    "cls": "svelte-uwqvc",
    "text": "There is a problem You do not have permission to do this."
   }
  ],
  "dialogOpen": true
 },
 "caught": [
  {
   "method": "PUT",
   "path": "/api/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/7992e3ae-46f2-427b-a0d5-47a57e7b13b9/due-date",
   "body": "{\"dueDate\":\"2027-01-15\"}",
   "answered": "400 {\"code\":\"INVALID_ARGUMENT\",\"message\":\"Check what you entered.\",\"details\":{\"dueDate\":\"Enter a different dueDate (the evidence script refuses this one).\"}}"
  },
  {
   "method": "PUT",
   "path": "/api/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/7992e3ae-46f2-427b-a0d5-47a57e7b13b9/due-date",
   "body": "{\"dueDate\":\"2027-01-15\"}",
   "answered": "403 {\"code\":\"FORBIDDEN\",\"message\":\"You do not have permission to do this.\"}"
  }
 ]
}
```

### the gap form (Record a time out of reach)

```json
{
 "reader": "renata",
 "client": "Millie Boyd",
 "width": 1280,
 "marker": "EVIDENCE-thegapform",
 "filled": [
  "select=74e47d5a-d8f0-472c-a443-0a4ea04130c2",
  "select=9f524950-d2aa-4ee4-929f-0bdbdb4ffa91",
  "datetime-local=2027-01-15T10:00",
  "datetime-local=2027-01-16T10:00",
  "text=EVIDENCE-thegapform"
 ],
 "firstFieldKeyAnswered": "(the first key of the posted body)",
 "typedBeforeSubmit": [
  {
   "label": "Doula who cannot be reached",
   "value": "74e47d5a-d8f0-472c-a443-0a4ea04130c2"
  },
  {
   "label": "From",
   "value": "2027-01-15T10:00"
  },
  {
   "label": "Until",
   "value": "2027-01-16T10:00"
  },
  {
   "label": "Who is covering",
   "value": "9f524950-d2aa-4ee4-929f-0bdbdb4ffa91"
  },
  {
   "label": "Reason",
   "value": "EVIDENCE-thegapform"
  }
 ],
 "browserChecksBeforeSubmit": [],
 "refused 400": {
  "pressed": "Record this time",
  "buttons": [
   "Record this time",
   "Cancel"
  ],
  "requestReachedTheScript": true,
  "focus": {
   "tag": "div",
   "name": "There is a problem Enter a different reason (the evidence script refuses this on",
   "top": 325,
   "bottom": 475
  },
  "typedAfter": [
   {
    "label": "Doula who cannot be reached",
    "value": "74e47d5a-d8f0-472c-a443-0a4ea04130c2"
   },
   {
    "label": "From",
    "value": "2027-01-15T10:00"
   },
   {
    "label": "Until",
    "value": "2027-01-16T10:00"
   },
   {
    "label": "Who is covering",
    "value": "9f524950-d2aa-4ee4-929f-0bdbdb4ffa91"
   },
   {
    "label": "Reason",
    "value": "EVIDENCE-thegapform"
   }
  ],
  "typedKept": true,
  "typedLost": [],
  "summary": {
   "role": "alert",
   "heading": "There is a problem",
   "lines": [
    "Enter a different reason (the evidence script refuses this one).",
    "Enter a different reason (the evidence script refuses this one). -> #coverage-gap-reason"
   ],
   "text": "There is a problem Enter a different reason (the evidence script refuses this one).",
   "hasFocus": true,
   "focusIsTheBox": true
  },
  "typedStillThere": [
   "Reason"
  ],
  "invalid": [
   {
    "field": "Reason",
    "describedBy": [
     "Optional. Owners, Admins and the Doulas on this birth can read it; the Client never does.",
     "Enter a different reason (the evidence script refuses this one)."
    ]
   }
  ],
  "alerts": [
   {
    "role": "alert",
    "cls": "svelte-uwqvc",
    "text": "There is a problem Enter a different reason (the evidence script refuses this one)."
   },
   {
    "role": "alert",
    "cls": "svelte-znpemx",
    "text": "Enter a different reason (the evidence script refuses this one)."
   }
  ],
  "dialogOpen": false
 },
 "refused 403": {
  "pressed": "Record this time",
  "buttons": [
   "Record this time",
   "Cancel"
  ],
  "requestReachedTheScript": true,
  "focus": {
   "tag": "div",
   "name": "There is a problem You do not have permission to do this.",
   "top": 333,
   "bottom": 467
  },
  "typedAfter": [
   {
    "label": "Doula who cannot be reached",
    "value": "74e47d5a-d8f0-472c-a443-0a4ea04130c2"
   },
   {
    "label": "From",
    "value": "2027-01-15T10:00"
   },
   {
    "label": "Until",
    "value": "2027-01-16T10:00"
   },
   {
    "label": "Who is covering",
    "value": "9f524950-d2aa-4ee4-929f-0bdbdb4ffa91"
   },
   {
    "label": "Reason",
    "value": "EVIDENCE-thegapform"
   }
  ],
  "typedKept": true,
  "typedLost": [],
  "summary": {
   "role": "alert",
   "heading": "There is a problem",
   "lines": [
    "You do not have permission to do this."
   ],
   "text": "There is a problem You do not have permission to do this.",
   "hasFocus": true,
   "focusIsTheBox": true
  },
  "typedStillThere": [
   "Reason"
  ],
  "invalid": [],
  "alerts": [
   {
    "role": "alert",
    "cls": "svelte-uwqvc",
    "text": "There is a problem You do not have permission to do this."
   }
  ],
  "dialogOpen": false
 },
 "caught": [
  {
   "method": "POST",
   "path": "/api/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/7992e3ae-46f2-427b-a0d5-47a57e7b13b9/coverage-gaps",
   "body": "{\"staffId\":\"74e47d5a-d8f0-472c-a443-0a4ea04130c2\",\"startsAt\":\"2027-01-15T15:00:00.000Z\",\"endsAt\":\"2027-01-16T15:00:00.000Z\",\"reason\":\"EVIDENCE-thegapform\",\"coveringStaffId\":\"9f524950-d2aa-4ee4-929f-0bdbdb4ffa91\"}",
   "answered": "400 {\"code\":\"INVALID_ARGUMENT\",\"message\":\"Check what you entered.\",\"details\":{\"reason\":\"Enter a different reason (the evidence script refuses this one).\"}}"
  },
  {
   "method": "POST",
   "path": "/api/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/7992e3ae-46f2-427b-a0d5-47a57e7b13b9/coverage-gaps",
   "body": "{\"staffId\":\"74e47d5a-d8f0-472c-a443-0a4ea04130c2\",\"startsAt\":\"2027-01-15T15:00:00.000Z\",\"endsAt\":\"2027-01-16T15:00:00.000Z\",\"reason\":\"EVIDENCE-thegapform\",\"coveringStaffId\":\"9f524950-d2aa-4ee4-929f-0bdbdb4ffa91\"}",
   "answered": "403 {\"code\":\"FORBIDDEN\",\"message\":\"You do not have permission to do this.\"}"
  }
 ]
}
```

### Offer this work (Tamsin)

```json
{
 "reader": "renata",
 "client": "Tamsin Reyes",
 "width": 1280,
 "marker": "EVIDENCE-Offerthisw",
 "filled": [
  "radio offer-target",
  "select=1637a208-721e-4d56-bfbc-ddc7fce4ef83",
  "text=EVIDENCE-Offerthisw",
  "text=EVIDENCE-Offerthisw",
  "date=2027-01-17",
  "text=EVIDENCE-Offerthisw"
 ],
 "firstFieldKeyAnswered": "staffId",
 "typedBeforeSubmit": [
  {
   "label": "Doula",
   "value": "1637a208-721e-4d56-bfbc-ddc7fce4ef83"
  },
  {
   "label": "Client's first initial",
   "value": "E"
  },
  {
   "label": "General area",
   "value": "EVIDENCE-Offerthisw"
  },
  {
   "label": "Due date",
   "value": "2027-01-17"
  },
  {
   "label": "Terms",
   "value": "EVIDENCE-Offerthisw"
  }
 ],
 "browserChecksBeforeSubmit": [],
 "refused 400": {
  "pressed": "Send Offer",
  "buttons": [
   "Send Offer",
   "Cancel"
  ],
  "requestReachedTheScript": true,
  "focus": {
   "tag": "div",
   "name": "There is a problem Enter a different staffId (the evidence script refuses this o",
   "top": 108,
   "bottom": 259
  },
  "typedAfter": [
   {
    "label": "Doula",
    "value": "1637a208-721e-4d56-bfbc-ddc7fce4ef83"
   },
   {
    "label": "Client's first initial",
    "value": "E"
   },
   {
    "label": "General area",
    "value": "EVIDENCE-Offerthisw"
   },
   {
    "label": "Due date",
    "value": "2027-01-17"
   },
   {
    "label": "Terms",
    "value": "EVIDENCE-Offerthisw"
   }
  ],
  "typedKept": true,
  "typedLost": [],
  "summary": {
   "role": "alert",
   "heading": "There is a problem",
   "lines": [
    "Enter a different staffId (the evidence script refuses this one).",
    "Enter a different staffId (the evidence script refuses this one). -> #offer-doula"
   ],
   "text": "There is a problem Enter a different staffId (the evidence script refuses this one).",
   "hasFocus": true,
   "focusIsTheBox": true
  },
  "typedStillThere": [
   "General area",
   "Terms"
  ],
  "invalid": [],
  "alerts": [
   {
    "role": "alert",
    "cls": "svelte-uwqvc",
    "text": "There is a problem Enter a different staffId (the evidence script refuses this one)."
   },
   {
    "role": "alert",
    "cls": "svelte-znpemx",
    "text": "Enter a different staffId (the evidence script refuses this one)."
   }
  ],
  "dialogOpen": true
 },
 "refused 403": {
  "pressed": "Send Offer",
  "buttons": [
   "Send Offer",
   "Cancel"
  ],
  "requestReachedTheScript": true,
  "focus": {
   "tag": "p",
   "role": "alert",
   "name": "You do not have permission to do this.",
   "top": 581,
   "bottom": 641
  },
  "typedAfter": [
   {
    "label": "Doula",
    "value": "1637a208-721e-4d56-bfbc-ddc7fce4ef83"
   },
   {
    "label": "Client's first initial",
    "value": "E"
   },
   {
    "label": "General area",
    "value": "EVIDENCE-Offerthisw"
   },
   {
    "label": "Due date",
    "value": "2027-01-17"
   },
   {
    "label": "Terms",
    "value": "EVIDENCE-Offerthisw"
   }
  ],
  "typedKept": true,
  "typedLost": [],
  "summary": {
   "role": "alert",
   "heading": "",
   "lines": [],
   "text": "You do not have permission to do this.",
   "hasFocus": true,
   "focusIsTheBox": true
  },
  "typedStillThere": [
   "General area",
   "Terms"
  ],
  "invalid": [],
  "alerts": [
   {
    "role": "alert",
    "cls": "error svelte-lpicop",
    "text": "You do not have permission to do this."
   }
  ],
  "dialogOpen": true
 },
 "caught": [
  {
   "method": "POST",
   "path": "/api/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/d5fd090e-de47-4ac4-b8ad-e862550e7c75/offers",
   "body": "{\"clientFirstInitial\":\"E\",\"clientArea\":\"EVIDENCE-Offerthisw\",\"dueDate\":\"2027-01-17\",\"terms\":\"EVIDENCE-Offerthisw\",\"staffId\":\"1637a208-721e-4d56-bfbc-ddc7fce4ef83\"}",
   "answered": "400 {\"code\":\"INVALID_ARGUMENT\",\"message\":\"Check what you entered.\",\"details\":{\"staffId\":\"Enter a different staffId (the evidence script refuses this one).\"}}"
  },
  {
   "method": "POST",
   "path": "/api/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/d5fd090e-de47-4ac4-b8ad-e862550e7c75/offers",
   "body": "{\"clientFirstInitial\":\"E\",\"clientArea\":\"EVIDENCE-Offerthisw\",\"dueDate\":\"2027-01-17\",\"terms\":\"EVIDENCE-Offerthisw\",\"staffId\":\"1637a208-721e-4d56-bfbc-ddc7fce4ef83\"}",
   "answered": "403 {\"code\":\"FORBIDDEN\",\"message\":\"You do not have permission to do this.\"}"
  }
 ]
}
```

### Mark fee paid (Reese)

```json
{
 "reader": "renata",
 "client": "Reese Bishop",
 "width": 1280,
 "marker": "EVIDENCE-Markfeepai",
 "filled": [
  "radio record-payment-method",
  "date=2026-12-09",
  "text=EVIDENCE-Markfeepai"
 ],
 "firstFieldKeyAnswered": "(the first key of the posted body)",
 "typedBeforeSubmit": [
  {
   "label": "Date paid",
   "value": "2026-12-09"
  },
  {
   "label": "Note (optional)",
   "value": "EVIDENCE-Markfeepai"
  }
 ],
 "browserChecksBeforeSubmit": [],
 "refused 400": {
  "pressed": "Confirm and record",
  "buttons": [
   "Confirm and record",
   "Change",
   "Cancel"
  ],
  "requestReachedTheScript": true,
  "focus": {
   "tag": "div",
   "name": "There is a problem Enter a different note (the evidence script refuses this one)",
   "top": 110,
   "bottom": 261
  },
  "typedAfter": [
   {
    "label": "Date paid",
    "value": "2026-12-09"
   },
   {
    "label": "Note (optional)",
    "value": "EVIDENCE-Markfeepai"
   }
  ],
  "typedKept": true,
  "typedLost": [],
  "summary": {
   "role": "alert",
   "heading": "There is a problem",
   "lines": [
    "Enter a different note (the evidence script refuses this one).",
    "Enter a different note (the evidence script refuses this one). -> #record-payment-note"
   ],
   "text": "There is a problem Enter a different note (the evidence script refuses this one).",
   "hasFocus": true,
   "focusIsTheBox": true
  },
  "typedStillThere": [
   "Note (optional)"
  ],
  "invalid": [
   {
    "field": "Note (optional)",
    "describedBy": [
     "Enter a different note (the evidence script refuses this one)."
    ]
   }
  ],
  "alerts": [
   {
    "role": "alert",
    "cls": "svelte-uwqvc",
    "text": "There is a problem Enter a different note (the evidence script refuses this one)."
   },
   {
    "role": "alert",
    "cls": "svelte-znpemx",
    "text": "Enter a different note (the evidence script refuses this one)."
   }
  ],
  "dialogOpen": true
 },
 "refused 403": {
  "pressed": "Confirm and record",
  "buttons": [
   "Confirm and record",
   "Change",
   "Cancel"
  ],
  "requestReachedTheScript": true,
  "focus": {
   "tag": "p",
   "role": "alert",
   "name": "You do not have permission to do this.",
   "top": 504,
   "bottom": 565
  },
  "typedAfter": [
   {
    "label": "Date paid",
    "value": "2026-12-09"
   },
   {
    "label": "Note (optional)",
    "value": "EVIDENCE-Markfeepai"
   }
  ],
  "typedKept": true,
  "typedLost": [],
  "summary": {
   "role": "alert",
   "heading": "",
   "lines": [],
   "text": "You do not have permission to do this.",
   "hasFocus": true,
   "focusIsTheBox": true
  },
  "typedStillThere": [
   "Note (optional)"
  ],
  "invalid": [],
  "alerts": [
   {
    "role": "alert",
    "cls": "error svelte-lpicop",
    "text": "You do not have permission to do this."
   }
  ],
  "dialogOpen": true
 },
 "caught": [
  {
   "method": "POST",
   "path": "/api/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/06094134-a6c0-47b9-96fc-b92eb4edbbe0/doula-fees/bc6fc57d-489e-4a98-b837-7a45d4d4c0e9/payments",
   "body": "{\"method\":\"check\",\"note\":\"EVIDENCE-Markfeepai\",\"paidOn\":\"2026-12-09\"}",
   "answered": "400 {\"code\":\"INVALID_ARGUMENT\",\"message\":\"Check what you entered.\",\"details\":{\"note\":\"Enter a different note (the evidence script refuses this one).\"}}"
  },
  {
   "method": "POST",
   "path": "/api/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/06094134-a6c0-47b9-96fc-b92eb4edbbe0/doula-fees/bc6fc57d-489e-4a98-b837-7a45d4d4c0e9/payments",
   "body": "{\"method\":\"check\",\"note\":\"EVIDENCE-Markfeepai\",\"paidOn\":\"2026-12-09\"}",
   "answered": "403 {\"code\":\"FORBIDDEN\",\"message\":\"You do not have permission to do this.\"}"
  }
 ]
}
```

## 7. 9c: the real next page refused before the press (HTTP 500, and aborted)

The script arms a refusal on the next GET with a `cursor=` parameter before each press, holds it 700ms, then refuses it; it presses again until a next-page request is asked for. `nextPageGetSent: false` means no next-page request went out in six presses.

- **Show earlier Visits (Morgan Calloway) 500**: next-page GET sent true (presses [{"press":1,"rowsBefore":68,"rowsAfter":68,"nextPageGetSent":true}]); rows 68 -> 68; while held {"words":"Visits Coming up Add a Visit Last Visit: Fri Dec 11 Tue Dec 22, 1:00pm Postpartum, Bethany Kroll Write notes Reassign No notes yet. Tue Dec 29, 9:30am Postpartum, Bethany Kroll Write notes Reassign No notes yet. Thu Jan 7, 2027, 7:30am Postpartum, Bethany Kroll Write notes Reassign No notes yet. Not yet scheduled Postpartum, Bethany Kroll Write notes Reassign No notes yet. Earlier Fri Dec 11, 5:00","buttons":["Reassign","Write notes","Reassign","Show earlier Visits [busy]"]}; words added ["Something went wrong on our side.","Try again"]; alerts [{"text":"Something went wrong on our side.","role":"alert","top":708,"bottom":768}]; "Try again" buttons 1
- **Show earlier Visits (Morgan Calloway) aborted**: next-page GET sent true (presses [{"press":1,"rowsBefore":68,"rowsAfter":68,"nextPageGetSent":true}]); rows 68 -> 68; while held {"words":"Visits Coming up Add a Visit Last Visit: Fri Dec 11 Tue Dec 22, 1:00pm Postpartum, Bethany Kroll Write notes Reassign No notes yet. Tue Dec 29, 9:30am Postpartum, Bethany Kroll Write notes Reassign No notes yet. Thu Jan 7, 2027, 7:30am Postpartum, Bethany Kroll Write notes Reassign No notes yet. Not yet scheduled Postpartum, Bethany Kroll Write notes Reassign No notes yet. Earlier Fri Dec 11, 5:00","buttons":["Reassign","Write notes","Reassign","Show earlier Visits [busy]"]}; words added ["We could not reach the service. Check your connection and try again.","Try again"]; alerts [{"text":"We could not reach the service. Check your connection and try again.","role":"alert","top":708,"bottom":768}]; "Try again" buttons 1
- **Show earlier Messages (Camille) 500**: next-page GET sent true (presses [{"press":1,"rowsBefore":5,"rowsAfter":48,"nextPageGetSent":false},{"press":2,"rowsBefore":48,"rowsAfter":48,"nextPageGetSent":true}]); rows 48 -> 48; while held {"words":"Messages Unanswered since Sat Dec 12, 8:22am. Show earlier Messages Sat, Oct 17 Millie 8:15pm We signed the contract tonight. Priya Raman 8:40pm Thank you both, and welcome aboard. Your deposit invoice is in the portal whenever you are ready. Sun, Oct 18 Millie 12:30pm The deposit is paid. Priya Raman 1:10pm Received, thank you. Wed, Oct 21 Millie 7:50am Our hospital tour is next Tuesday. Is there","buttons":["Show earlier Messages [busy]","","Send"]}; words added ["Something went wrong on our side.","Sat, Oct 17","8:15pm","We signed the contract tonight.","Priya Raman","8:40pm"]; alerts [{"text":"Something went wrong on our side.","role":"alert","top":456,"bottom":517}]; "Try again" buttons 0
- **Show earlier Messages (Camille) aborted**: next-page GET sent true (presses [{"press":1,"rowsBefore":5,"rowsAfter":48,"nextPageGetSent":false},{"press":2,"rowsBefore":48,"rowsAfter":48,"nextPageGetSent":true}]); rows 48 -> 48; while held {"words":"Messages Unanswered since Sat Dec 12, 8:22am. Show earlier Messages Sat, Oct 17 Millie 8:15pm We signed the contract tonight. Priya Raman 8:40pm Thank you both, and welcome aboard. Your deposit invoice is in the portal whenever you are ready. Sun, Oct 18 Millie 12:30pm The deposit is paid. Priya Raman 1:10pm Received, thank you. Wed, Oct 21 Millie 7:50am Our hospital tour is next Tuesday. Is there","buttons":["Show earlier Messages [busy]","","Send"]}; words added ["We could not reach the service. Check your connection and try again.","Sat, Oct 17","8:15pm","We signed the contract tonight.","Priya Raman","8:40pm"]; alerts [{"text":"We could not reach the service. Check your connection and try again.","role":"alert","top":456,"bottom":517}]; "Try again" buttons 0
- **Activity's Load more (Camille) 500**: next-page GET sent true (presses [{"press":1,"rowsBefore":5,"rowsAfter":30,"nextPageGetSent":false},{"press":2,"rowsBefore":30,"rowsAfter":30,"nextPageGetSent":true}]); rows 30 -> 30; while held {"words":"Activity Show: All Care and Visits Contract and money Doulas and on call Today Time out of reach recorded Renata Alvarez 8:22am Doulas on call changed: Bethany Kroll, from Jan 1, 2027 Renata Alvarez 8:22am Doulas on call changed: Priya Raman, through Dec 31, 2026 Renata Alvarez 8:22am Visit notes updated Bethany Kroll 8:22am Visit added for Nov 21, 2026, 1:00pm Renata Alvarez 8:22am Doula added: B","buttons":["Load more [busy]"]}; words added ["Doula added: Bethany Kroll","Monday","Visit added for Dec 15, 2026, 11:00am","8:30am","Nov 28","8:30pm"]; alerts [{"text":"Something went wrong on our side.","role":"alert","top":708,"bottom":768}]; "Try again" buttons 1
- **Activity's Load more (Camille) aborted**: next-page GET sent true (presses [{"press":1,"rowsBefore":5,"rowsAfter":30,"nextPageGetSent":false},{"press":2,"rowsBefore":30,"rowsAfter":30,"nextPageGetSent":true}]); rows 30 -> 30; while held {"words":"Activity Show: All Care and Visits Contract and money Doulas and on call Today Time out of reach recorded Renata Alvarez 8:22am Doulas on call changed: Bethany Kroll, from Jan 1, 2027 Renata Alvarez 8:22am Doulas on call changed: Priya Raman, through Dec 31, 2026 Renata Alvarez 8:22am Visit notes updated Bethany Kroll 8:22am Visit added for Nov 21, 2026, 1:00pm Renata Alvarez 8:22am Doula added: B","buttons":["Load more [busy]"]}; words added ["Doula added: Bethany Kroll","Monday","Visit added for Dec 15, 2026, 11:00am","8:30am","Nov 28","8:30pm"]; alerts [{"text":"We could not reach the service. Check your connection and try again.","role":"alert","top":708,"bottom":768}]; "Try again" buttons 1

### Show earlier Visits (Morgan Calloway) 500

```json
{
 "reader": "renata",
 "width": 1280,
 "nextPageGetSent": true,
 "refusedRequest": [
  {
   "method": "GET",
   "path": "/api/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/1a51d932-0520-4329-bfbe-b2417ef4a7dd/visits?cursor=MjAyNi0xMS0xM1QxNzowMDowMC0wNTowMHw0Y2M5ZmE0OC03MTM4LTQ5MzktYmZkMS1hZmJmYzAxNzlhYWU%3D",
   "body": "13ms after the press",
   "answered": "500"
  }
 ],
 "unrefusedGetArmed": false,
 "cursorGetsPassedThroughBeforePress": 0,
 "pressesUntilTheNextPageWasAsked": [
  {
   "press": 1,
   "rowsBefore": 68,
   "rowsAfter": 68,
   "nextPageGetSent": true
  }
 ],
 "rowsBefore": 68,
 "rowsAtArrival": 68,
 "rowsAfter": 68,
 "rowsKept": true,
 "whileHeld": {
  "words": "Visits Coming up Add a Visit Last Visit: Fri Dec 11 Tue Dec 22, 1:00pm Postpartum, Bethany Kroll Write notes Reassign No notes yet. Tue Dec 29, 9:30am Postpartum, Bethany Kroll Write notes Reassign No notes yet. Thu Jan 7, 2027, 7:30am Postpartum, Bethany Kroll Write notes Reassign No notes yet. Not yet scheduled Postpartum, Bethany Kroll Write notes Reassign No notes yet. Earlier Fri Dec 11, 5:00",
  "buttons": [
   "Reassign",
   "Write notes",
   "Reassign",
   "Show earlier Visits [busy]"
  ]
 },
 "wordsAdded": [
  "Something went wrong on our side.",
  "Try again"
 ],
 "alertsInSection": [
  {
   "text": "Something went wrong on our side.",
   "role": "alert",
   "top": 708,
   "bottom": 768
  }
 ],
 "tryAgainButtons": 1,
 "buttonAfter": null,
 "sectionTextAfter": "any Kroll Write notes Reassign No notes yet. Mon Nov 16, 5:00pm Prenatal, Bethany Kroll Write notes Reassign No notes yet. Sun Nov 15, 5:00pm Prenatal, Bethany Kroll Write notes Reassign No notes yet. Sat Nov 14, 5:00pm Prenatal, Bethany Kroll Write notes Reassign No notes yet. Fri Nov 13, 5:00pm Prenatal, Bethany Kroll Write notes Reassign No notes yet. Something went wrong on our side. Try again"
}
```

### Show earlier Visits (Morgan Calloway) aborted

```json
{
 "reader": "renata",
 "width": 1280,
 "nextPageGetSent": true,
 "refusedRequest": [
  {
   "method": "GET",
   "path": "/api/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/1a51d932-0520-4329-bfbe-b2417ef4a7dd/visits?cursor=MjAyNi0xMS0xM1QxNzowMDowMC0wNTowMHw0Y2M5ZmE0OC03MTM4LTQ5MzktYmZkMS1hZmJmYzAxNzlhYWU%3D",
   "body": "16ms after the press",
   "answered": "abort"
  }
 ],
 "unrefusedGetArmed": false,
 "cursorGetsPassedThroughBeforePress": 0,
 "pressesUntilTheNextPageWasAsked": [
  {
   "press": 1,
   "rowsBefore": 68,
   "rowsAfter": 68,
   "nextPageGetSent": true
  }
 ],
 "rowsBefore": 68,
 "rowsAtArrival": 68,
 "rowsAfter": 68,
 "rowsKept": true,
 "whileHeld": {
  "words": "Visits Coming up Add a Visit Last Visit: Fri Dec 11 Tue Dec 22, 1:00pm Postpartum, Bethany Kroll Write notes Reassign No notes yet. Tue Dec 29, 9:30am Postpartum, Bethany Kroll Write notes Reassign No notes yet. Thu Jan 7, 2027, 7:30am Postpartum, Bethany Kroll Write notes Reassign No notes yet. Not yet scheduled Postpartum, Bethany Kroll Write notes Reassign No notes yet. Earlier Fri Dec 11, 5:00",
  "buttons": [
   "Reassign",
   "Write notes",
   "Reassign",
   "Show earlier Visits [busy]"
  ]
 },
 "wordsAdded": [
  "We could not reach the service. Check your connection and try again.",
  "Try again"
 ],
 "alertsInSection": [
  {
   "text": "We could not reach the service. Check your connection and try again.",
   "role": "alert",
   "top": 708,
   "bottom": 768
  }
 ],
 "tryAgainButtons": 1,
 "buttonAfter": null,
 "sectionTextAfter": "otes yet. Mon Nov 16, 5:00pm Prenatal, Bethany Kroll Write notes Reassign No notes yet. Sun Nov 15, 5:00pm Prenatal, Bethany Kroll Write notes Reassign No notes yet. Sat Nov 14, 5:00pm Prenatal, Bethany Kroll Write notes Reassign No notes yet. Fri Nov 13, 5:00pm Prenatal, Bethany Kroll Write notes Reassign No notes yet. We could not reach the service. Check your connection and try again. Try again"
}
```

### Show earlier Messages (Camille) 500

```json
{
 "reader": "renata",
 "width": 1280,
 "nextPageGetSent": true,
 "refusedRequest": [
  {
   "method": "GET",
   "path": "/api/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/7992e3ae-46f2-427b-a0d5-47a57e7b13b9/messages?cursor=MjAyNi0xMC0xN1QyMDoxNTowMC0wNDowMHwyMjc5NWI3ZC0xMmU3LTQ0ZTctYTY5NC1jZmFkMmUwNGNkMjU%3D",
   "body": "13ms after the press",
   "answered": "500"
  }
 ],
 "unrefusedGetArmed": false,
 "cursorGetsPassedThroughBeforePress": 0,
 "pressesUntilTheNextPageWasAsked": [
  {
   "press": 1,
   "rowsBefore": 5,
   "rowsAfter": 48,
   "nextPageGetSent": false
  },
  {
   "press": 2,
   "rowsBefore": 48,
   "rowsAfter": 48,
   "nextPageGetSent": true
  }
 ],
 "rowsBefore": 48,
 "rowsAtArrival": 5,
 "rowsAfter": 48,
 "rowsKept": true,
 "whileHeld": {
  "words": "Messages Unanswered since Sat Dec 12, 8:22am. Show earlier Messages Sat, Oct 17 Millie 8:15pm We signed the contract tonight. Priya Raman 8:40pm Thank you both, and welcome aboard. Your deposit invoice is in the portal whenever you are ready. Sun, Oct 18 Millie 12:30pm The deposit is paid. Priya Raman 1:10pm Received, thank you. Wed, Oct 21 Millie 7:50am Our hospital tour is next Tuesday. Is there",
  "buttons": [
   "Show earlier Messages [busy]",
   "",
   "Send"
  ]
 },
 "wordsAdded": [
  "Something went wrong on our side.",
  "Sat, Oct 17",
  "8:15pm",
  "We signed the contract tonight.",
  "Priya Raman",
  "8:40pm"
 ],
 "alertsInSection": [
  {
   "text": "Something went wrong on our side.",
   "role": "alert",
   "top": 456,
   "bottom": 517
  }
 ],
 "tryAgainButtons": 0,
 "buttonAfter": {
  "top": 537,
  "bottom": 581
 },
 "sectionTextAfter": ". I am Priya’s backup if she is with another family when you call, so you will hear a familiar voice either way. Sat, Dec 12 Millie 8:22am Thank you. Could we move Thursday’s visit to the afternoon? Millie 8:22am Also, the tightenings this morning came every ten minutes for about an hour, then stopped. Is that something to tell you about? Attach a file Send A JPG, PNG, GIF, WEBP or PDF, up to 10MB"
}
```

### Show earlier Messages (Camille) aborted

```json
{
 "reader": "renata",
 "width": 1280,
 "nextPageGetSent": true,
 "refusedRequest": [
  {
   "method": "GET",
   "path": "/api/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/7992e3ae-46f2-427b-a0d5-47a57e7b13b9/messages?cursor=MjAyNi0xMC0xN1QyMDoxNTowMC0wNDowMHwyMjc5NWI3ZC0xMmU3LTQ0ZTctYTY5NC1jZmFkMmUwNGNkMjU%3D",
   "body": "28ms after the press",
   "answered": "abort"
  }
 ],
 "unrefusedGetArmed": false,
 "cursorGetsPassedThroughBeforePress": 0,
 "pressesUntilTheNextPageWasAsked": [
  {
   "press": 1,
   "rowsBefore": 5,
   "rowsAfter": 48,
   "nextPageGetSent": false
  },
  {
   "press": 2,
   "rowsBefore": 48,
   "rowsAfter": 48,
   "nextPageGetSent": true
  }
 ],
 "rowsBefore": 48,
 "rowsAtArrival": 5,
 "rowsAfter": 48,
 "rowsKept": true,
 "whileHeld": {
  "words": "Messages Unanswered since Sat Dec 12, 8:22am. Show earlier Messages Sat, Oct 17 Millie 8:15pm We signed the contract tonight. Priya Raman 8:40pm Thank you both, and welcome aboard. Your deposit invoice is in the portal whenever you are ready. Sun, Oct 18 Millie 12:30pm The deposit is paid. Priya Raman 1:10pm Received, thank you. Wed, Oct 21 Millie 7:50am Our hospital tour is next Tuesday. Is there",
  "buttons": [
   "Show earlier Messages [busy]",
   "",
   "Send"
  ]
 },
 "wordsAdded": [
  "We could not reach the service. Check your connection and try again.",
  "Sat, Oct 17",
  "8:15pm",
  "We signed the contract tonight.",
  "Priya Raman",
  "8:40pm"
 ],
 "alertsInSection": [
  {
   "text": "We could not reach the service. Check your connection and try again.",
   "role": "alert",
   "top": 456,
   "bottom": 517
  }
 ],
 "tryAgainButtons": 0,
 "buttonAfter": {
  "top": 537,
  "bottom": 581
 },
 "sectionTextAfter": ". I am Priya’s backup if she is with another family when you call, so you will hear a familiar voice either way. Sat, Dec 12 Millie 8:22am Thank you. Could we move Thursday’s visit to the afternoon? Millie 8:22am Also, the tightenings this morning came every ten minutes for about an hour, then stopped. Is that something to tell you about? Attach a file Send A JPG, PNG, GIF, WEBP or PDF, up to 10MB"
}
```

### Activity's Load more (Camille) 500

```json
{
 "reader": "renata",
 "width": 1280,
 "nextPageGetSent": true,
 "refusedRequest": [
  {
   "method": "GET",
   "path": "/api/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/7992e3ae-46f2-427b-a0d5-47a57e7b13b9/activity?cursor=MjAyNi0xMC0wOFQxNTowMDozMC0wNDowMHxjMWYxNTZmZS02YzJjLTRiYjMtYmI2Yi1lZDU1YjZlNDE2NDM%3D",
   "body": "13ms after the press",
   "answered": "500"
  }
 ],
 "unrefusedGetArmed": false,
 "cursorGetsPassedThroughBeforePress": 0,
 "pressesUntilTheNextPageWasAsked": [
  {
   "press": 1,
   "rowsBefore": 5,
   "rowsAfter": 30,
   "nextPageGetSent": false
  },
  {
   "press": 2,
   "rowsBefore": 30,
   "rowsAfter": 30,
   "nextPageGetSent": true
  }
 ],
 "rowsBefore": 30,
 "rowsAtArrival": 5,
 "rowsAfter": 30,
 "rowsKept": true,
 "whileHeld": {
  "words": "Activity Show: All Care and Visits Contract and money Doulas and on call Today Time out of reach recorded Renata Alvarez 8:22am Doulas on call changed: Bethany Kroll, from Jan 1, 2027 Renata Alvarez 8:22am Doulas on call changed: Priya Raman, through Dec 31, 2026 Renata Alvarez 8:22am Visit notes updated Bethany Kroll 8:22am Visit added for Nov 21, 2026, 1:00pm Renata Alvarez 8:22am Doula added: B",
  "buttons": [
   "Load more [busy]"
  ]
 },
 "wordsAdded": [
  "Doula added: Bethany Kroll",
  "Monday",
  "Visit added for Dec 15, 2026, 11:00am",
  "8:30am",
  "Nov 28",
  "8:30pm"
 ],
 "alertsInSection": [
  {
   "text": "Something went wrong on our side.",
   "role": "alert",
   "top": 708,
   "bottom": 768
  }
 ],
 "tryAgainButtons": 1,
 "buttonAfter": null,
 "sectionTextAfter": "ed Priya Raman 2:00pm Visit added with no date yet Priya Raman 1:00pm Oct 18 Payment recorded Renata Alvarez 12:00pm Oct 17 Invoice created Renata Alvarez 8:05pm Contract signed Millie 7:48pm Oct 10 Login created Millie 8:35pm Contract sent Renata Alvarez 10:30am Oct 8 Contract changed Renata Alvarez 3:12pm Price set on the Contract Renata Alvarez 3:00pm Something went wrong on our side. Try again"
}
```

### Activity's Load more (Camille) aborted

```json
{
 "reader": "renata",
 "width": 1280,
 "nextPageGetSent": true,
 "refusedRequest": [
  {
   "method": "GET",
   "path": "/api/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/7992e3ae-46f2-427b-a0d5-47a57e7b13b9/activity?cursor=MjAyNi0xMC0wOFQxNTowMDozMC0wNDowMHxjMWYxNTZmZS02YzJjLTRiYjMtYmI2Yi1lZDU1YjZlNDE2NDM%3D",
   "body": "28ms after the press",
   "answered": "abort"
  }
 ],
 "unrefusedGetArmed": false,
 "cursorGetsPassedThroughBeforePress": 0,
 "pressesUntilTheNextPageWasAsked": [
  {
   "press": 1,
   "rowsBefore": 5,
   "rowsAfter": 30,
   "nextPageGetSent": false
  },
  {
   "press": 2,
   "rowsBefore": 30,
   "rowsAfter": 30,
   "nextPageGetSent": true
  }
 ],
 "rowsBefore": 30,
 "rowsAtArrival": 5,
 "rowsAfter": 30,
 "rowsKept": true,
 "whileHeld": {
  "words": "Activity Show: All Care and Visits Contract and money Doulas and on call Today Time out of reach recorded Renata Alvarez 8:22am Doulas on call changed: Bethany Kroll, from Jan 1, 2027 Renata Alvarez 8:22am Doulas on call changed: Priya Raman, through Dec 31, 2026 Renata Alvarez 8:22am Visit notes updated Bethany Kroll 8:22am Visit added for Nov 21, 2026, 1:00pm Renata Alvarez 8:22am Doula added: B",
  "buttons": [
   "Load more [busy]"
  ]
 },
 "wordsAdded": [
  "Doula added: Bethany Kroll",
  "Monday",
  "Visit added for Dec 15, 2026, 11:00am",
  "8:30am",
  "Nov 28",
  "8:30pm"
 ],
 "alertsInSection": [
  {
   "text": "We could not reach the service. Check your connection and try again.",
   "role": "alert",
   "top": 708,
   "bottom": 768
  }
 ],
 "tryAgainButtons": 1,
 "buttonAfter": null,
 "sectionTextAfter": "ith no date yet Priya Raman 1:00pm Oct 18 Payment recorded Renata Alvarez 12:00pm Oct 17 Invoice created Renata Alvarez 8:05pm Contract signed Millie 7:48pm Oct 10 Login created Millie 8:35pm Contract sent Renata Alvarez 10:30am Oct 8 Contract changed Renata Alvarez 3:12pm Price set on the Contract Renata Alvarez 3:00pm We could not reach the service. Check your connection and try again. Try again"
}
```

## 8. 3a Back from the Clients list (Apply pressed), On call and Contracts runs, 3c Birth Plan page, 3e aria-current

### Clients list: Boyd applied, then Millie Boyd, the Care card, 3 sections, 5 Backs (renata 1280)

```json
{
 "reader": "renata",
 "width": 1280,
 "k": 3,
 "backsPressed": 5,
 "urlAfterCheckbox": "http://localhost:5273/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/clients?owes=true",
 "addressFilter": {
  "control": "checkbox \"Who owe money\" (applies when changed)",
  "urlAfter": "http://localhost:5273/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/clients?owes=true"
 },
 "typed": {
  "field": "Boyd",
  "urlBeforeApply": "http://localhost:5273/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/clients?owes=true"
 },
 "afterApply": {
  "url": "http://localhost:5273/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/clients?owes=true",
  "appliedTags": [
   "Who owe money",
   "Name: Boyd"
  ],
  "rows": [
   "Find or add a Client",
   "Millie Boyd",
   "Millie Boyd"
  ]
 },
 "answeredByTheScript": [],
 "listWordsAfterApply": "Clients Find or add a Client Download CSV A spreadsheet of the 1 Client this list shows. Skip to results Choose which Clients to show Show only Who owe money Active, with no Contract Mine Name Doula Any Doula Joss Adeyemi Renata Alvarez Charlene Boateng Bethany Kroll Delia Marchetti Kimiko Nakashima Rowan Petrosyan Priya Raman Aditi Sundaram Marisol Terrazas Lena Vasquez Due Any time December 2026",
 "clientRecordUrl": "http://localhost:5273/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/clients/9bcbfb4b-263d-4f2a-b10c-ef5073b5115b",
 "careCardLink": {
  "name": "Birth",
  "href": "/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/7992e3ae-46f2-427b-a0d5-47a57e7b13b9"
 },
 "engagementRecordUrl": "http://localhost:5273/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/7992e3ae-46f2-427b-a0d5-47a57e7b13b9",
 "sectionsPicked": [
  "http://localhost:5273/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/7992e3ae-46f2-427b-a0d5-47a57e7b13b9#birth-plan",
  "http://localhost:5273/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/7992e3ae-46f2-427b-a0d5-47a57e7b13b9#visits",
  "http://localhost:5273/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/7992e3ae-46f2-427b-a0d5-47a57e7b13b9#messages"
 ],
 "afterEachBack": [
  {
   "press": 1,
   "url": "http://localhost:5273/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/7992e3ae-46f2-427b-a0d5-47a57e7b13b9#visits"
  },
  {
   "press": 2,
   "url": "http://localhost:5273/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/7992e3ae-46f2-427b-a0d5-47a57e7b13b9#birth-plan"
  },
  {
   "press": 3,
   "url": "http://localhost:5273/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/7992e3ae-46f2-427b-a0d5-47a57e7b13b9"
  },
  {
   "press": 4,
   "url": "http://localhost:5273/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/clients/9bcbfb4b-263d-4f2a-b10c-ef5073b5115b"
  },
  {
   "press": 5,
   "url": "http://localhost:5273/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/clients?owes=true"
  }
 ],
 "atTheEnd": {
  "url": "http://localhost:5273/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/clients?owes=true",
  "backOnTheList": true,
  "sameAddressAsAfterApply": true,
  "urlFilter": "?owes=true",
  "appliedTags": [
   "Who owe money",
   "Name: Boyd"
  ],
  "nameFieldValue": "Boyd",
  "focus": {
   "tag": "a",
   "name": "Millie Boyd",
   "top": 532,
   "bottom": 571
  },
  "rows": [
   "Find or add a Client",
   "Millie Boyd",
   "Millie Boyd"
  ]
 }
}
```

### On call (renata 1280)

```json
{
 "filter": "link \"Later\" /practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/on-call?from=2027-01-11&to=2027-02-09",
 "listUrl": "http://localhost:5273/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/on-call?from=2027-01-11&to=2027-02-09",
 "recordLink": "Morgan Grier",
 "recordUrl": "http://localhost:5273/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/2f607fc7-44c8-4ec6-a2e3-9e90a0770eab#on-call",
 "ariaCurrentOnRecord": [
  "On call=page",
  "On call=page",
  "On call=location",
  "All=true"
 ],
 "picked": [
  "http://localhost:5273/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/2f607fc7-44c8-4ec6-a2e3-9e90a0770eab#visits",
  "http://localhost:5273/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/2f607fc7-44c8-4ec6-a2e3-9e90a0770eab#contract",
  "http://localhost:5273/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/2f607fc7-44c8-4ec6-a2e3-9e90a0770eab#invoices"
 ],
 "afterEachBack": [
  "http://localhost:5273/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/2f607fc7-44c8-4ec6-a2e3-9e90a0770eab#contract",
  "http://localhost:5273/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/2f607fc7-44c8-4ec6-a2e3-9e90a0770eab#visits",
  "http://localhost:5273/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/2f607fc7-44c8-4ec6-a2e3-9e90a0770eab#on-call",
  "http://localhost:5273/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/on-call?from=2027-01-11&to=2027-02-09"
 ],
 "searchValueAtEnd": "no searchbox"
}
```

### Contracts (renata 1280)

```json
{
 "filter": "none",
 "listUrl": "http://localhost:5273/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/contracts",
 "recordLink": "Quinn Bishop",
 "recordUrl": "http://localhost:5273/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/397251b1-4988-4e97-8c9a-0db5d5a84dc1#void-request-dee99bbe-4fce-47dd-ad8e-816504e69aa5",
 "ariaCurrentOnRecord": [
  "Contracts=page",
  "Contracts=page",
  "Contract=location",
  "All=true"
 ],
 "picked": [
  "http://localhost:5273/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/397251b1-4988-4e97-8c9a-0db5d5a84dc1#contract",
  "http://localhost:5273/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/397251b1-4988-4e97-8c9a-0db5d5a84dc1#invoices",
  "http://localhost:5273/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/397251b1-4988-4e97-8c9a-0db5d5a84dc1#birth-plan"
 ],
 "afterEachBack": [
  "http://localhost:5273/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/397251b1-4988-4e97-8c9a-0db5d5a84dc1#invoices",
  "http://localhost:5273/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/397251b1-4988-4e97-8c9a-0db5d5a84dc1#contract",
  "http://localhost:5273/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/397251b1-4988-4e97-8c9a-0db5d5a84dc1#void-request-dee99bbe-4fce-47dd-ad8e-816504e69aa5",
  "http://localhost:5273/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/contracts"
 ],
 "searchValueAtEnd": ""
}
```

### 3c Birth Plan page (renata 1280)

```json
{
 "planUrl": "http://localhost:5273/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/7992e3ae-46f2-427b-a0d5-47a57e7b13b9/birth-plan",
 "links": [
  "Millie -> /practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/7992e3ae-46f2-427b-a0d5-47a57e7b13b9#birth-plan"
 ],
 "landed": {
  "pressed": "Millie",
  "url": "http://localhost:5273/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/7992e3ae-46f2-427b-a0d5-47a57e7b13b9#birth-plan",
  "openSection": "birth-plan"
 }
}
```

## 9. T6: Activity

### filter options and All (renata 1280, presses: line=1)

```json
{
 "options": [
  {
   "name": "All",
   "href": "/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/7992e3ae-46f2-427b-a0d5-47a57e7b13b9#activity",
   "current": "true"
  },
  {
   "name": "Care and Visits",
   "href": "/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/7992e3ae-46f2-427b-a0d5-47a57e7b13b9?activity=care#activity",
   "current": null
  },
  {
   "name": "Contract and money",
   "href": "/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/7992e3ae-46f2-427b-a0d5-47a57e7b13b9?activity=money#activity",
   "current": null
  },
  {
   "name": "Doulas and on call",
   "href": "/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/7992e3ae-46f2-427b-a0d5-47a57e7b13b9?activity=doulas#activity",
   "current": null
  }
 ],
 "first": [
  "Activity",
  "Show:",
  "All",
  "Care and Visits",
  "Contract and money",
  "Doulas and on call",
  "Today",
  "Time out of reach recorded",
  "Renata Alvarez",
  "8:22am",
  "Doulas on call changed: Bethany Kroll, from Jan 1, 2027",
  "Renata Alvarez",
  "8:22am",
  "Doulas on call changed: Priya Raman, through Dec 31, 2026",
  "Renata Alvarez",
  "8:22am",
  "Visit notes updated",
  "Bethany Kroll",
  "8:22am",
  "Visit added for Nov 21, 2026, 1:00pm",
  "Renata Alvarez",
  "8:22am",
  "Load more"
 ],
 "times": {
  "timeWithDatetime": 5,
  "timeWithout": 0,
  "samples": [
   "8:22am [2026-12-12T08:22:43.228689-05:00]",
   "8:22am [2026-12-12T08:22:43.215717-05:00]",
   "8:22am [2026-12-12T08:22:43.205656-05:00]",
   "8:22am [2026-12-12T08:22:43.193229-05:00]"
  ]
 }
}
```

### Contract and money (press 2)

```json
{
 "requests": [
  "/api/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/7992e3ae-46f2-427b-a0d5-47a57e7b13b9/activity?kind=money"
 ],
 "url": "http://localhost:5273/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/7992e3ae-46f2-427b-a0d5-47a57e7b13b9?activity=money#activity",
 "first": [
  "Activity",
  "Show:",
  "All",
  "Care and Visits",
  "Contract and money",
  "Doulas and on call",
  "Nov 21",
  "Invoice created",
  "Renata Alvarez",
  "10:30am",
  "Oct 18",
  "Payment recorded",
  "Renata Alvarez",
  "12:00pm",
  "Oct 17",
  "Invoice created",
  "Renata Alvarez",
  "8:05pm",
  "Contract signed",
  "Millie",
  "7:48pm",
  "Oct 10",
  "Contract sent",
  "Renata Alvarez",
  "10:30am",
  "Load more"
 ]
}
```

### Doulas and on call (press 2)

```json
{
 "requests": [
  "/api/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/7992e3ae-46f2-427b-a0d5-47a57e7b13b9/activity?kind=doulas"
 ],
 "url": "http://localhost:5273/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/7992e3ae-46f2-427b-a0d5-47a57e7b13b9?activity=doulas#activity",
 "first": [
  "Activity",
  "Show:",
  "All",
  "Care and Visits",
  "Contract and money",
  "Doulas and on call",
  "Today",
  "Time out of reach recorded",
  "Renata Alvarez",
  "8:22am",
  "Doulas on call changed: Bethany Kroll, from Jan 1, 2027",
  "Renata Alvarez",
  "8:22am",
  "Doulas on call changed: Priya Raman, through Dec 31, 2026",
  "Renata Alvarez",
  "8:22am",
  "Doula added: Bethany Kroll",
  "Renata Alvarez",
  "8:22am",
  "Oct 3",
  "Doula added: Priya Raman",
  "Priya Raman",
  "11:20am"
 ]
}
```

### hunts (first matching entry, presses from arrival)

```json
{
 "Contract and money /sent/i": {
  "presses": 2,
  "entry": [
   "Oct 10",
   "Contract sent",
   "Renata Alvarez",
   "10:30am"
  ]
 },
 "Doulas and on call /Bethany/i": {
  "presses": 2,
  "entry": [
   "8:22am",
   "Doulas on call changed: Bethany Kroll, from Jan 1, 2027",
   "Renata Alvarez",
   "8:22am"
  ]
 },
 "All /Contract sent/i": {
  "presses": 3,
  "entry": [
   "8:35pm",
   "Contract sent",
   "Renata Alvarez",
   "10:30am"
  ]
 },
 "note": {
  "label": "last filter state",
  "text": "Activity | Show: | All | Care and Visits | Contract and money | Doulas and on call | Today | Time out of reach recorded | Renata Alvarez | 8:22am | Doulas on call changed: Bethany Kroll, from Jan 1, 2027 | Renata Alvarez | 8:22am | Doulas on call changed: Priya Raman, through Dec 31, 2026 | Renata Alvarez | 8:22am | Visit notes updated | Bethany Kroll | 8:22am | Visit added for Nov 21, 2026, 1:00pm | Renata Alvarez | 8:22am | Doula added: Bethany Kroll | Renata Alvarez | 8:22am | Monday | Visit added for Dec 15, 2026, 11:00am | Renata Alvarez | 8:30am | Nov 28"
 }
}
```

## 10. 5b: the header strip acts drawn for Priya, and the BFF's answer to each act's own request (a dry probe that cannot save)

### acts drawn in the header for Priya on Millie Boyd (1280x800)

```json
[
 "0:Message the Client",
 "1:(585) 555-0142",
 "2:Mark care complete",
 "3:Change"
]
```

### act "Mark care complete"

```json
{
 "reader": "priya",
 "client": "Millie Boyd",
 "act": "Mark care complete",
 "opened": {
  "kind": "dialog(dialog)",
  "heading": "Mark care complete",
  "text": "Mark care complete Do this when your work with Millie Boyd is over, after the last postpartum Visit. Record what happened to the pregnancy first. If the Practice never learned, that is an answer too. Record what happened Cancel",
  "labels": [],
  "fields": [],
  "buttons": [
   {
    "name": "Record what happened",
    "tag": "a",
    "cls": "primary svelte-4c99mh",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.4 0.11 258)",
    "type": ""
   },
   {
    "name": "Cancel",
    "tag": "button",
    "cls": "secondary size-sm svelte-x4wtex",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "dialogButtons": [
  "Cancel"
 ],
 "pageSent": null,
 "bffAnswer": "the page sent nothing on submit (a browser-side check or a confirm stopped it); the grant is read from source"
}
```

### act "Change"

```json
{
 "reader": "priya",
 "client": "Millie Boyd",
 "act": "Change",
 "opened": {
  "kind": "dialog(dialog)",
  "heading": "Change the due date",
  "text": "Change the due date New due date For example, 4 23 2027 for April 23, 2027. Month Day Year Save the due date Cancel",
  "labels": [
   "New due date",
   "Month",
   "Day",
   "Year"
  ],
  "fields": [
   "input[text] \"Month\"",
   "input[text] \"Day\"",
   "input[text] \"Year\""
  ],
  "buttons": [
   {
    "name": "Save the due date",
    "tag": "button",
    "cls": "primary size-sm svelte-x4wtex",
    "bg": "oklch(0.4 0.11 258)",
    "color": "oklch(0.985 0.005 255)",
    "type": "submit"
   },
   {
    "name": "Cancel",
    "tag": "button",
    "cls": "secondary size-sm svelte-x4wtex",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "dialogButtons": [
  "Save the due date",
  "Cancel"
 ],
 "pageSent": {
  "method": "PUT",
  "path": "/api/practices/{practice}/engagements/7992e3ae-46f2-427b-a0d5-47a57e7b13b9/due-date",
  "body": "{\"dueDate\":\"2027-01-15\"}"
 },
 "dryProbeBody": "{\"dueDate\":\"x-not-a-valid-value\"}",
 "asPriya": {
  "status": 400,
  "body": "{\"code\":\"INVALID_ARGUMENT\",\"message\":\"The due date must be a calendar day, YYYY-MM-DD\",\"details\":{\"dueDate\":\"Enter the due date as a real date, like 2027-04-23\"}}\n"
 },
 "asRenataControl": {
  "status": 400,
  "body": "{\"code\":\"INVALID_ARGUMENT\",\"message\":\"The due date must be a calendar day, YYYY-MM-DD\",\"details\":{\"dueDate\":\"Enter the due date as a real date, like 2027-04-23\"}}\n"
 },
 "reading": "Priya and Renata get the same 400: the BFF read the body before the role, or both are granted; the grant is read from source"
}
```

## 11. Offline writes (ADR-0059): Priya, no signal, a Visit note and a Message

### a Visit note written with no signal (priya 375x740)

```json
{
 "noteTyped": "EVIDENCE offline Visit note",
 "pressed": "Save changes",
 "buttons": [
  "Save changes",
  "Cancel"
 ],
 "focus": {
  "tag": "div",
  "name": "There is a problem We could not reach the service. Check your connection and try",
  "top": 427,
  "bottom": 590
 },
 "summary": {
  "role": "alert",
  "heading": "There is a problem",
  "lines": [
   "We could not reach the service. Check your connection and try again.",
   "We could not reach the service. Check your connection and try again. -> #change-visit-scheduled-at-d3e6e5fe-32f6-4664-bdb2-f23b820ca358"
  ],
  "text": "There is a problem We could not reach the service. Check your connection and try again.",
  "hasFocus": true,
  "focusIsTheBox": true
 },
 "noteStillInField": "EVIDENCE offline Visit note",
 "wordsAfter": "Visits Coming up Add a Visit Last Visit: Sat Nov 28 Tue Dec 15, 11:00am Prenatal, Priya Raman Change the Visit There is a problem We could not reach the service. Check your connection and try again. Scheduled date and time Leave it empty if the Visit is not scheduled. We could not reach the service. Check your connection and try again. Notes Save changes Cancel Not yet scheduled Prenatal, Priya Raman Write notes No notes yet. Earlier Sat Nov 28, 3:00pm Prenatal, Priya Raman Change Third prenatal visit. Walked the way to the hospital entrance and went back over the Birth Plan, line by line. Her sister Dana joined for the last half hour and asked how she can help in the first week at home. We ",
 "wordsBefore": "Visits Coming up Add a Visit Last Visit: Sat Nov 28 Tue Dec 15, 11:00am Prenatal, Priya Raman Change the Visit Scheduled date and time Leave it empty if the Visit is not scheduled. Notes Save changes Cancel Not yet scheduled Prenatal, Priya Raman Write notes No notes yet. Earlier Sat Nov 28, 3:00pm Prenatal, Priya Raman Change Third prenatal visit. Walked the way to the hospital entrance and went back over the Birth Plan, line by line. Her sister Dana joined for the last half hour and asked how she can help in the first week at home. We agreed Dana will do the meals and the laundry, and Marcus",
 "requestsAttempted": [
  {
   "method": "PATCH",
   "path": "/api/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/7992e3ae-46f2-427b-a0d5-47a57e7b13b9/visits/d3e6e5fe-32f6-4664-bdb2-f23b820ca358/notes",
   "body": "{\"notes\":\"EVIDENCE offline Visit note\"}",
   "answered": "offline (connection aborted)"
  }
 ],
 "storedOnTheDevice": {
  "indexedDb": {},
  "localStorageKeys": [],
  "sessionStorageKeys": [],
  "cacheNames": [],
  "serviceWorkerRegistrations": 0,
  "onLine": false
 }
}
```

### a Message written with no signal (priya 375x740)

```json
{
 "pressed": "Send",
 "focus": {
  "tag": "textarea",
  "name": "Message Millie",
  "value": "EVIDENCE offline Message",
  "top": 660,
  "bottom": 728
 },
 "summary": {
  "role": "alert",
  "heading": "",
  "lines": [],
  "text": "We could not reach the service. Check your connection and try again.",
  "hasFocus": false,
  "focusIsTheBox": false
 },
 "replyStillInField": "EVIDENCE offline Message",
 "wordsBefore": "Messages Unanswered since Sat Dec 12, 8:22am. Show earlier Messages Wed, Dec 9 Renata Alvarez 9:22am Renata here. I am Priya’s backup if she is with another family when you call, so you will hear a familiar voice either way. Sat, Dec 12 Millie 8:22am Thank you. Could we move Thursday’s visit to the afternoon? Millie 8:22am Also, the tightenings this morning came every ten minutes for about an hour, then stopped. Is that something to tell you about? Attach a file Send A JPG, PNG, GIF, WEBP or PDF, up to 10MB",
 "wordsAfter": "Messages Unanswered since Sat Dec 12, 8:22am. Show earlier Messages Wed, Dec 9 Renata Alvarez 9:22am Renata here. I am Priya’s backup if she is with another family when you call, so you will hear a familiar voice either way. Sat, Dec 12 Millie 8:22am Thank you. Could we move Thursday’s visit to the afternoon? Millie 8:22am Also, the tightenings this morning came every ten minutes for about an hour, then stopped. Is that something to tell you about? We could not reach the service. Check your connection and try again. Attach a file Send A JPG, PNG, GIF, WEBP or PDF, up to 10MB",
 "requestsAttempted": [
  {
   "method": "POST",
   "path": "/api/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/7992e3ae-46f2-427b-a0d5-47a57e7b13b9/messages",
   "body": "{\"body\":\"EVIDENCE offline Message\"}",
   "answered": "offline (connection aborted)"
  }
 ],
 "storedOnTheDevice": {
  "indexedDb": {},
  "localStorageKeys": [],
  "sessionStorageKeys": [
   "sveltekit:history-info",
   "sveltekit:snapshot",
   "sveltekit:navigation-snapshot"
  ],
  "cacheNames": [],
  "serviceWorkerRegistrations": 0,
  "onLine": false
 },
 "storesBeforeAnyWrite": {
  "indexedDb": {},
  "localStorageKeys": [],
  "sessionStorageKeys": [],
  "cacheNames": [],
  "serviceWorkerRegistrations": 0,
  "onLine": true
 }
}
```

## 12. T7, Lena's acts on Morgan Grier: what is drawn, and the BFF's answer to each act (a probe that passes the gate and fails validation, or is refused; nothing is written)

Pass: every act drawn answers 400 (or 409, for a repeated start) and every act not drawn answers 403 or 404.

| Act | Drawn | Probe | Body | Status | Message | Details | Pass |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Change or write notes on Marisol's Visit: the date | yes | PATCH /api/practices/{practice}/engagements/{engagement}/visits/a25dcd97-6ab5-481a-84e7-42174ff78890/schedule | `{"scheduledAt":"not-a-date"}` | 400 | scheduledAt must be an RFC3339 timestamp | `{}` | true |
| Change or write notes on Marisol's Visit: the notes | yes | PATCH /api/practices/{practice}/engagements/{engagement}/visits/a25dcd97-6ab5-481a-84e7-42174ff78890/notes | `{"notes":5}` | 400 | invalid request body | `{}` | true |
| Add a Visit | yes | POST /api/practices/{practice}/engagements/{engagement}/visits | `{"scheduledAt":"not-a-date"}` | 400 | scheduledAt must be an RFC3339 timestamp | `{}` | true |
| Record a time out of reach (for herself) | yes | POST /api/practices/{practice}/engagements/{engagement}/coverage-gaps | `{"staffId":"9bfb0860-8a05-4335-aacd-c2376d7e69f2","startsAt":"2030-01-02T10:00:00Z","endsAt":"2030-01-02T09:00:00Z"}` | 400 | This time out of reach could not be saved. | `{"endsAt":"The Until time must be after the From time"}` | true |
| Add Morgan's details | yes | PUT /api/practices/{practice}/clients/fa624a49-6085-4aaa-bd27-f6a2825713ea | `{"givenName":""}` | 400 | givenName is required | `{"givenName":"Enter the Client's first name"}` | true |
| Message the Client | yes | POST /api/practices/{practice}/engagements/{engagement}/messages | `{"body":""}` | 400 | Enter a message or select a file | `{"body":"Enter a message or select a file"}` | true |
| Ask an Owner or Admin to void this Contract | yes | POST /api/practices/{practice}/engagements/{engagement}/contract/void-request | `{"reason":"xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"}` | 400 | Use 120 characters or fewer for the reason | `{"reason":"Use 120 characters or fewer for the reason"}` | true |
| Record a time out of reach for Marisol | no | POST /api/practices/{practice}/engagements/{engagement}/coverage-gaps | `{"staffId":"45b00f9b-8dfa-4e35-a4b9-2db0fbc6d1bd","startsAt":"2030-01-02T10:00:00Z","endsAt":"2030-01-02T09:00:00Z"}` | 403 | You can record a time out of reach only for yourself. An Owner or Admin can record one for a colleague. | `{}` | true |
| Change or Clear Marisol's time out of reach | no | PUT /api/practices/{practice}/engagements/{engagement}/coverage-gaps/059437e9-8330-40cb-9ca1-21ca48f51aee | `{"staffId":"45b00f9b-8dfa-4e35-a4b9-2db0fbc6d1bd","startsAt":"2030-01-02T10:00:00Z","endsAt":"2030-01-02T09:00:00Z"}` | 403 | You can record a time out of reach only for yourself. An Owner or Admin can record one for a colleague. | `{}` | true |
| Change days | no | PUT /api/practices/{practice}/engagements/{engagement}/attachments/9bfb0860-8a05-4335-aacd-c2376d7e69f2/on-call | `{"from":"not-a-date"}` | 403 | You need to be an owner or admin of this Practice to do that. | `{}` | true |
| Reassign a Visit to Marisol | no | PATCH /api/practices/{practice}/engagements/{engagement}/visits/a25dcd97-6ab5-481a-84e7-42174ff78890 | `{"staffId":"45b00f9b-8dfa-4e35-a4b9-2db0fbc6d1bd"}` | 403 | only an Owner or an Admin can assign a Visit to another Staff member | `{}` | true |
| Void this Contract | no | POST /api/practices/{practice}/engagements/{engagement}/contract/void | `{}` | 403 | You need to be an owner or admin of this Practice to do that. | `{}` | true |
| Change the care phase | no | PATCH /api/practices/{practice}/engagements/{engagement}/status | `{"status":"not-a-status"}` | 403 | a contractor Doula cannot change the status of this work | `{}` | true |

### every Button and link drawn on Morgan Grier for Lena (375x740)

```json
[
 "header: Message the Client",
 "on-call: Record a time out of reach",
 "visits: Add a Visit",
 "visits: Last Visit: Wed Dec 9",
 "visits: Write notes on the Visit on Wed Dec 16, 7:30am",
 "visits: Write notes on the Visit on Sat Dec 19, 10:00am",
 "visits: Write notes on the Visit on Sun Dec 27, 1:30pm",
 "visits: Write notes on the Visit not yet scheduled",
 "visits: Write notes on the Visit on Wed Dec 9, 9:30am",
 "contract: Read the Client’s Contract text",
 "contract: Ask an Owner or Admin to void this Contract",
 "birth-plan: Start the Birth Plan",
 "messages: Send",
 "care-plan: Start the Care Plan",
 "activity: All",
 "activity: Care and Visits",
 "activity: Contract and money",
 "activity: Doulas and on call",
 "activity: Load more",
 "details: morgan.grier@sim.doula.cloud",
 "details: View Client",
 "details: Add Morgan's details"
]
```

### Change or write notes on Marisol's Visit: the date

```json
{
 "act": "Change or write notes on Marisol's Visit: the date",
 "isDrawn": true,
 "probe": "PATCH /api/practices/{practice}/engagements/{engagement}/visits/a25dcd97-6ab5-481a-84e7-42174ff78890/schedule",
 "body": "{\"scheduledAt\":\"not-a-date\"}",
 "status": 400,
 "message": "scheduledAt must be an RFC3339 timestamp",
 "details": "{}",
 "expected": "granted: 400 (or 409), and drawn",
 "isPass": true
}
```

### Change or write notes on Marisol's Visit: the notes

```json
{
 "act": "Change or write notes on Marisol's Visit: the notes",
 "isDrawn": true,
 "probe": "PATCH /api/practices/{practice}/engagements/{engagement}/visits/a25dcd97-6ab5-481a-84e7-42174ff78890/notes",
 "body": "{\"notes\":5}",
 "status": 400,
 "message": "invalid request body",
 "details": "{}",
 "expected": "granted: 400 (or 409), and drawn",
 "isPass": true
}
```

### Add a Visit

```json
{
 "act": "Add a Visit",
 "isDrawn": true,
 "probe": "POST /api/practices/{practice}/engagements/{engagement}/visits",
 "body": "{\"scheduledAt\":\"not-a-date\"}",
 "status": 400,
 "message": "scheduledAt must be an RFC3339 timestamp",
 "details": "{}",
 "expected": "granted: 400 (or 409), and drawn",
 "isPass": true
}
```

### Record a time out of reach (for herself)

```json
{
 "act": "Record a time out of reach (for herself)",
 "isDrawn": true,
 "probe": "POST /api/practices/{practice}/engagements/{engagement}/coverage-gaps",
 "body": "{\"staffId\":\"9bfb0860-8a05-4335-aacd-c2376d7e69f2\",\"startsAt\":\"2030-01-02T10:00:00Z\",\"endsAt\":\"2030-01-02T09:00:00Z\"}",
 "status": 400,
 "message": "This time out of reach could not be saved.",
 "details": "{\"endsAt\":\"The Until time must be after the From time\"}",
 "expected": "granted: 400 (or 409), and drawn",
 "isPass": true
}
```

### Add Morgan's details

```json
{
 "act": "Add Morgan's details",
 "isDrawn": true,
 "probe": "PUT /api/practices/{practice}/clients/fa624a49-6085-4aaa-bd27-f6a2825713ea",
 "body": "{\"givenName\":\"\"}",
 "status": 400,
 "message": "givenName is required",
 "details": "{\"givenName\":\"Enter the Client's first name\"}",
 "expected": "granted: 400 (or 409), and drawn",
 "isPass": true
}
```

### Message the Client

```json
{
 "act": "Message the Client",
 "isDrawn": true,
 "probe": "POST /api/practices/{practice}/engagements/{engagement}/messages",
 "body": "{\"body\":\"\"}",
 "status": 400,
 "message": "Enter a message or select a file",
 "details": "{\"body\":\"Enter a message or select a file\"}",
 "expected": "granted: 400 (or 409), and drawn",
 "isPass": true
}
```

### Ask an Owner or Admin to void this Contract

```json
{
 "act": "Ask an Owner or Admin to void this Contract",
 "isDrawn": true,
 "probe": "POST /api/practices/{practice}/engagements/{engagement}/contract/void-request",
 "body": "{\"reason\":\"xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx\"}",
 "status": 400,
 "message": "Use 120 characters or fewer for the reason",
 "details": "{\"reason\":\"Use 120 characters or fewer for the reason\"}",
 "expected": "granted: 400 (or 409), and drawn",
 "isPass": true
}
```

### Record a time out of reach for Marisol

```json
{
 "act": "Record a time out of reach for Marisol",
 "isDrawn": false,
 "probe": "POST /api/practices/{practice}/engagements/{engagement}/coverage-gaps",
 "body": "{\"staffId\":\"45b00f9b-8dfa-4e35-a4b9-2db0fbc6d1bd\",\"startsAt\":\"2030-01-02T10:00:00Z\",\"endsAt\":\"2030-01-02T09:00:00Z\"}",
 "status": 403,
 "message": "You can record a time out of reach only for yourself. An Owner or Admin can record one for a colleague.",
 "details": "{}",
 "expected": "refused: 403 or 404, and not drawn",
 "isPass": true
}
```

### Change or Clear Marisol's time out of reach

```json
{
 "act": "Change or Clear Marisol's time out of reach",
 "isDrawn": false,
 "probe": "PUT /api/practices/{practice}/engagements/{engagement}/coverage-gaps/059437e9-8330-40cb-9ca1-21ca48f51aee",
 "body": "{\"staffId\":\"45b00f9b-8dfa-4e35-a4b9-2db0fbc6d1bd\",\"startsAt\":\"2030-01-02T10:00:00Z\",\"endsAt\":\"2030-01-02T09:00:00Z\"}",
 "status": 403,
 "message": "You can record a time out of reach only for yourself. An Owner or Admin can record one for a colleague.",
 "details": "{}",
 "expected": "refused: 403 or 404, and not drawn",
 "isPass": true
}
```

### Change days

```json
{
 "act": "Change days",
 "isDrawn": false,
 "probe": "PUT /api/practices/{practice}/engagements/{engagement}/attachments/9bfb0860-8a05-4335-aacd-c2376d7e69f2/on-call",
 "body": "{\"from\":\"not-a-date\"}",
 "status": 403,
 "message": "You need to be an owner or admin of this Practice to do that.",
 "details": "{}",
 "expected": "refused: 403 or 404, and not drawn",
 "isPass": true
}
```

### Reassign a Visit to Marisol

```json
{
 "act": "Reassign a Visit to Marisol",
 "isDrawn": false,
 "probe": "PATCH /api/practices/{practice}/engagements/{engagement}/visits/a25dcd97-6ab5-481a-84e7-42174ff78890",
 "body": "{\"staffId\":\"45b00f9b-8dfa-4e35-a4b9-2db0fbc6d1bd\"}",
 "status": 403,
 "message": "only an Owner or an Admin can assign a Visit to another Staff member",
 "details": "{}",
 "expected": "refused: 403 or 404, and not drawn",
 "isPass": true
}
```

### Void this Contract

```json
{
 "act": "Void this Contract",
 "isDrawn": false,
 "probe": "POST /api/practices/{practice}/engagements/{engagement}/contract/void",
 "body": "{}",
 "status": 403,
 "message": "You need to be an owner or admin of this Practice to do that.",
 "details": "{}",
 "expected": "refused: 403 or 404, and not drawn",
 "isPass": true
}
```

### Change the care phase

```json
{
 "act": "Change the care phase",
 "isDrawn": false,
 "probe": "PATCH /api/practices/{practice}/engagements/{engagement}/status",
 "body": "{\"status\":\"not-a-status\"}",
 "status": 403,
 "message": "a contractor Doula cannot change the status of this work",
 "details": "{}",
 "expected": "refused: 403 or 404, and not drawn",
 "isPass": true
}
```

## 13. 4g / T9: Tab through the thread to Send and back with the reply row docked

### Tab to Send and back, reply row docked (renata 375x740, Millie Boyd)

```json
{
 "stops": 8,
 "hiddenUnderTheRow": [],
 "isPass": true,
 "steps": [
  {
   "name": "Show earlier Messages",
   "tag": "button",
   "top": 165,
   "bottom": 209,
   "rowTop": 671,
   "isInRow": false,
   "isInThread": true
  },
  {
   "name": "",
   "tag": "input",
   "top": 683,
   "bottom": 684,
   "rowTop": 671,
   "isInRow": true,
   "isInThread": true
  },
  {
   "name": "Message Millie",
   "tag": "textarea",
   "top": 684,
   "bottom": 728,
   "rowTop": 671,
   "isInRow": true,
   "isInThread": true
  },
  {
   "name": "Send",
   "tag": "button",
   "top": 684,
   "bottom": 728,
   "rowTop": 671,
   "isInRow": true,
   "isInThread": true
  },
  {
   "name": "Message Millie",
   "tag": "textarea",
   "top": 684,
   "bottom": 728,
   "rowTop": 671,
   "isInRow": true,
   "isInThread": true
  },
  {
   "name": "",
   "tag": "input",
   "top": 683,
   "bottom": 684,
   "rowTop": 671,
   "isInRow": true,
   "isInThread": true
  },
  {
   "name": "Show earlier Messages",
   "tag": "button",
   "top": 165,
   "bottom": 209,
   "rowTop": 671,
   "isInRow": false,
   "isInThread": true
  },
  {
   "name": "Millie Boyd",
   "tag": "a",
   "top": 16,
   "bottom": 60,
   "rowTop": 671,
   "isInRow": false,
   "isInThread": false
  }
 ]
}
```

### Tab to Send and back, reply row docked (renata 1280x800, Millie Boyd)

```json
{
 "stops": 8,
 "hiddenUnderTheRow": [],
 "isPass": true,
 "steps": [
  {
   "name": "Show earlier Messages",
   "tag": "button",
   "top": 456,
   "bottom": 500,
   "rowTop": 718,
   "isInRow": false,
   "isInThread": true
  },
  {
   "name": "",
   "tag": "input",
   "top": 740,
   "bottom": 741,
   "rowTop": 718,
   "isInRow": true,
   "isInThread": true
  },
  {
   "name": "Message Millie",
   "tag": "textarea",
   "top": 735,
   "bottom": 785,
   "rowTop": 718,
   "isInRow": true,
   "isInThread": true
  },
  {
   "name": "Send",
   "tag": "button",
   "top": 735,
   "bottom": 785,
   "rowTop": 718,
   "isInRow": true,
   "isInThread": true
  },
  {
   "name": "Message Millie",
   "tag": "textarea",
   "top": 735,
   "bottom": 785,
   "rowTop": 718,
   "isInRow": true,
   "isInThread": true
  },
  {
   "name": "",
   "tag": "input",
   "top": 740,
   "bottom": 741,
   "rowTop": 718,
   "isInRow": true,
   "isInThread": true
  },
  {
   "name": "Show earlier Messages",
   "tag": "button",
   "top": 456,
   "bottom": 500,
   "rowTop": 718,
   "isInRow": false,
   "isInThread": true
  },
  {
   "name": "Details",
   "tag": "a",
   "top": 751,
   "bottom": 791,
   "rowTop": 718,
   "isInRow": false,
   "isInThread": false
  }
 ]
}
```

## Not gathered

- (nothing failed in the script)
