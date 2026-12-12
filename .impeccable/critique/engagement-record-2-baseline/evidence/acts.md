# Acts evidence, Engagement record, second climb baseline

HEAD `364f012b1bf0934efa891312241b0020e5ece4c2`. Script: `app/scripts/climb-evidence/acts.ts` (untracked), run against http://localhost:5273. Every non-GET to /api/ was fulfilled by the script (default 403 `{code: FORBIDDEN}`); nothing reached the BFF. Raw readings: `acts.json` beside this file. Shots: `shots/`.

Conventions: "presses" counts from arriving on the record; picking a line is 1 even when that line was already open. Focus is `document.activeElement` (tag and computed name). "pageUnchangedAfterCancel" compares `main`'s innerText before opening and after Cancel. Role and width are on every reading.

## 1. 3b: every form, open / Cancel / Escape

### due date Change

```json
{
 "client": "Millie Boyd",
 "pane": "header",
 "reader": "renata",
 "width": 1280,
 "opener": "Change",
 "openerTag": "button",
 "presses": 1,
 "focusAfterOpen": {
  "tag": "input",
  "type": "text",
  "name": "Month",
  "value": "01",
  "top": 415,
  "bottom": 466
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
  "name": "Change",
  "value": "",
  "top": 261,
  "bottom": 305
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "input",
   "type": "text",
   "name": "Month",
   "value": "01",
   "top": 415,
   "bottom": 466
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Change",
   "value": "",
   "top": 261,
   "bottom": 305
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
  "tag": "a",
  "name": "Record what happened",
  "top": 461,
  "bottom": 505
 },
 "form": {
  "kind": "dialog(dialog)",
  "heading": "Mark care complete",
  "text": "Mark care complete Record what happened to the pregnancy first. If the Practice never learned, that is an answer too. Record what happened Cancel",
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
  "top": 261,
  "bottom": 305
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "a",
   "name": "Record what happened",
   "top": 461,
   "bottom": 505
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Mark care complete",
   "value": "",
   "top": 261,
   "bottom": 305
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
 "opener": "Change",
 "openerTag": "button",
 "presses": 1,
 "focusAfterOpen": {
  "tag": "button",
  "type": "button",
  "name": "Take off",
  "value": "",
  "top": 247,
  "bottom": 291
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
  "name": "Change",
  "value": "",
  "top": 314,
  "bottom": 358
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "button",
   "type": "button",
   "name": "Take off",
   "value": "",
   "top": 247,
   "bottom": 291
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Change",
   "value": "",
   "top": 314,
   "bottom": 358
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
  "top": 188,
  "bottom": 220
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
    "cls": "destructive size-sm svelte-x4wtex",
    "bg": "oklch(0.506 0.193 28)",
    "color": "oklch(0.985 0.005 255)",
    "type": "button"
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
  "name": "Change",
  "value": "",
  "top": 314,
  "bottom": 358
 },
 "pageUnchangedAfterCancel": false,
 "dialogOpenAfterCancel": false,
 "escape": "opener not visible after Cancel; Escape not tried",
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
  "tag": "select",
  "name": "Who is the Doula?",
  "value": "",
  "top": 401,
  "bottom": 452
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
  "top": 290,
  "bottom": 334
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "select",
   "name": "Who is the Doula?",
   "value": "",
   "top": 401,
   "bottom": 452
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Put a Doula on",
   "value": "",
   "top": 290,
   "bottom": 334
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
  "tag": "button",
  "type": "button",
  "name": "Take off",
  "value": "",
  "top": 247,
  "bottom": 291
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
  "top": 632,
  "bottom": 682
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "button",
   "type": "button",
   "name": "Take off",
   "value": "",
   "top": 247,
   "bottom": 291
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Put another Doula on this birth",
   "value": "",
   "top": 632,
   "bottom": 682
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
  "tag": "body",
  "name": ""
 },
 "form": {
  "kind": "none"
 },
 "sentOnOpen": [],
 "hasCancel": true,
 "focusAfterCancel": {
  "tag": "button",
  "type": "button",
  "name": "Record a time out of reach",
  "value": "",
  "top": 135,
  "bottom": 185
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "body",
   "name": ""
  },
  "focusAfterEscape": {
   "tag": "body",
   "name": ""
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": false,
  "pageUnchanged": false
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
 "opener": "Change",
 "openerTag": "button",
 "presses": 2,
 "focusAfterOpen": {
  "tag": "button",
  "type": "button",
  "name": "Change",
  "value": "",
  "top": 631,
  "bottom": 675
 },
 "form": {
  "kind": "section",
  "heading": "On call",
  "text": "On call Nobody on call tonight: Priya Raman cannot be reached until Sat Dec 12, 10:00am. Bethany Kroll On call for no other birth tonight Bethany covers tonight Put another Doula on this birth Record a time out of reach Doulas on this birth Priya Raman On call Fri Dec 11 to Thu Dec 31 Change days on-call days for Priya Raman Bethany Kroll On call Fri Jan 1, 2027 to Fri Jan 15, 2027 Change days on-call days for Bethany Kroll On call from 37 weeks. When a Doula cannot be reached Priya Raman Sat Dec 12, 12:50am to 10:00am Nobody covering At a wedding four hours away Change Clear the gap for Priya Raman Doula who cannot be reached Choose a Doula Priya Raman Bethany Kroll From Until Who is covering Leave this unanswered where nobody is covering yet. Every Owner and Admin is told, to arrange cover. Only a Doula on this birth can cover. Nobody yet Bethany Kroll Reason Optional. Owners, Admins a",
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
    "name": "Bethany covers tonight",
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
    "name": "Change days",
    "tag": "button",
    "cls": "secondary size-sm svelte-x4wtex",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Change days",
    "tag": "button",
    "cls": "secondary size-sm svelte-x4wtex",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Change",
    "tag": "button",
    "cls": "secondary size-sm svelte-x4wtex",
    "bg": "oklch(0.905 0.012 258)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Clear",
    "tag": "button",
    "cls": "secondary size-sm svelte-x4wtex",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Save the gap",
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
  "name": "Change",
  "value": "",
  "top": 631,
  "bottom": 675
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "button",
   "type": "button",
   "name": "Change",
   "value": "",
   "top": 631,
   "bottom": 675
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Change",
   "value": "",
   "top": 631,
   "bottom": 675
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": true,
  "pageUnchanged": false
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
 "opener": "Change days",
 "openerTag": "button",
 "presses": 2,
 "focusAfterOpen": {
  "tag": "button",
  "type": "button",
  "name": "Change days",
  "value": "",
  "top": 378,
  "bottom": 422
 },
 "form": {
  "kind": "section",
  "heading": "On call",
  "text": "On call Nobody on call tonight: Priya Raman cannot be reached until Sat Dec 12, 10:00am. Bethany Kroll On call for no other birth tonight Bethany covers tonight Put another Doula on this birth Record a time out of reach Doulas on this birth Priya Raman On call Fri Dec 11 to Thu Dec 31 Change days on-call days for Priya Raman First day on call Leave it empty to start when the window does. Last day on call Leave it empty to end when the window does. Save on-call days Bethany Kroll On call Fri Jan 1, 2027 to Fri Jan 15, 2027 Change days on-call days for Bethany Kroll On call from 37 weeks. When a Doula cannot be reached Priya Raman Sat Dec 12, 12:50am to 10:00am Nobody covering At a wedding four hours away Change Clear the gap for Priya Raman",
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
    "name": "Bethany covers tonight",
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
    "name": "Change days",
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
    "name": "Change days",
    "tag": "button",
    "cls": "secondary size-sm svelte-x4wtex",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Change",
    "tag": "button",
    "cls": "secondary size-sm svelte-x4wtex",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Clear",
    "tag": "button",
    "cls": "secondary size-sm svelte-x4wtex",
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
   "tag": "button",
   "type": "button",
   "name": "Change days",
   "value": "",
   "top": 378,
   "bottom": 422
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Change days",
   "value": "",
   "top": 378,
   "bottom": 422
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
 "opener": "Clear",
 "openerTag": "button",
 "presses": 2,
 "focusAfterOpen": {
  "tag": "button",
  "type": "button",
  "name": "Clear",
  "value": "",
  "top": 712,
  "bottom": 756
 },
 "form": {
  "kind": "section",
  "heading": "On call",
  "text": "On call Nobody on call tonight: Priya Raman cannot be reached until Sat Dec 12, 10:00am. Bethany Kroll On call for no other birth tonight Bethany covers tonight Put another Doula on this birth Record a time out of reach Doulas on this birth Priya Raman On call Fri Dec 11 to Thu Dec 31 Change days on-call days for Priya Raman Bethany Kroll On call Fri Jan 1, 2027 to Fri Jan 15, 2027 Change days on-call days for Bethany Kroll On call from 37 weeks. When a Doula cannot be reached You do not have permission to do this. Priya Raman Sat Dec 12, 12:50am to 10:00am Nobody covering At a wedding four hours away Change Clear the gap for Priya Raman",
  "labels": [],
  "fields": [],
  "buttons": [
   {
    "name": "Bethany covers tonight",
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
    "name": "Change days",
    "tag": "button",
    "cls": "secondary size-sm svelte-x4wtex",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Change days",
    "tag": "button",
    "cls": "secondary size-sm svelte-x4wtex",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Change",
    "tag": "button",
    "cls": "secondary size-sm svelte-x4wtex",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Clear",
    "tag": "button",
    "cls": "secondary size-sm svelte-x4wtex",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "sentOnOpen": [
  {
   "method": "DELETE",
   "path": "/api/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/engagements/3a323854-c9c9-4607-9438-e2f5752b3880/coverage-gaps/e7848866-1411-4020-ae14-f11d7519d2b4",
   "body": "",
   "answered": "403 {\"code\":\"FORBIDDEN\",\"message\":\"You do not have permission to do this.\"}"
  }
 ],
 "hasCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "button",
   "type": "button",
   "name": "Clear",
   "value": "",
   "top": 712,
   "bottom": 756
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Clear",
   "value": "",
   "top": 712,
   "bottom": 756
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": false,
  "pageUnchanged": false
 },
 "sentInAll": [
  {
   "method": "DELETE",
   "path": "/api/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/engagements/3a323854-c9c9-4607-9438-e2f5752b3880/coverage-gaps/e7848866-1411-4020-ae14-f11d7519d2b4",
   "body": "",
   "answered": "403 {\"code\":\"FORBIDDEN\",\"message\":\"You do not have permission to do this.\"}"
  },
  {
   "method": "DELETE",
   "path": "/api/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/engagements/3a323854-c9c9-4607-9438-e2f5752b3880/coverage-gaps/e7848866-1411-4020-ae14-f11d7519d2b4",
   "body": "",
   "answered": "403 {\"code\":\"FORBIDDEN\",\"message\":\"You do not have permission to do this.\"}"
  }
 ]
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
  "top": 452,
  "bottom": 492
 },
 "form": {
  "kind": "form",
  "heading": "What happened to the pregnancy?",
  "text": "What happened to the pregnancy? The baby was born alive Still the answer if the baby died later. A neonatal death is a separate, later event. The pregnancy ended without a living baby Care after a loss carries on here, as the same work. The Practice never learned what happened For a Client who left before the end. No date is recorded with this answer. When did the pregnancy end? The day the pregnancy ended, which is often not the day you are recording it. For example, 11 3 2026 for November 3, 2026. Month Day Year Save the correction Cancel",
  "labels": [
   "What happened to the pregnancy?",
   "The baby was born alive",
   "The pregnancy ended without a living baby",
   "The Practice never learned what happened",
   "When did the pregnancy end?",
   "Month",
   "Day",
   "Year"
  ],
  "fields": [
   "input[radio] \"The baby was born alive\"",
   "input[radio] \"The pregnancy ended without a living baby\"",
   "input[radio] \"The Practice never learned what happened\"",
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
  "top": 520,
  "bottom": 564
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "input",
   "type": "radio",
   "name": "The baby was born alive",
   "value": "live_birth",
   "top": 328,
   "bottom": 368
  },
  "focusAfterEscape": {
   "tag": "input",
   "type": "radio",
   "name": "The baby was born alive",
   "value": "live_birth",
   "top": 328,
   "bottom": 368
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
  "top": 442,
  "bottom": 492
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
  "top": 684,
  "bottom": 715
 },
 "form": {
  "kind": "section",
  "heading": "Contract",
  "text": "Contract Fee $1,500.00 Draft , done Sent , done Oct 10 by Renata Alvarez Signed , done Oct 17 by Camille Boyd Download signed Contract (PDF) Read the Contract text Void this Contract? Voiding ends this Contract for good. Nothing more can be invoiced under it, and an Invoice already raised stays as it is, owed until it is paid or written off. A new Contract starts again from a Draft. Void this Contract Cancel",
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
  "top": 684,
  "bottom": 728
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "h3",
   "name": "Void this Contract?",
   "top": 684,
   "bottom": 715
  },
  "focusAfterEscape": {
   "tag": "h3",
   "name": "Void this Contract?",
   "top": 684,
   "bottom": 715
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": false,
  "pageUnchanged": false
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
  "top": 691,
  "bottom": 802
 },
 "form": {
  "kind": "section",
  "heading": "Priya Raman asked to void this Contract",
  "text": "Priya Raman asked to void this Contract Dec 11 Imani moved in with her mother in Ohio after the baby came, so I will not be seeing her. Voiding ends this Contract for good. Nothing more can be invoiced under it, and an Invoice already raised stays as it is, owed until it is paid or written off. A new Contract starts again from a Draft. Reason for declining You can enter up to 120 characters You have 120 characters remaining Decline Cancel",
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
  "top": 297,
  "bottom": 348
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "textarea",
   "name": "Reason for declining",
   "value": "",
   "top": 330,
   "bottom": 441
  },
  "focusAfterEscape": {
   "tag": "textarea",
   "name": "Reason for declining",
   "value": "",
   "top": 330,
   "bottom": 441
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
  "tag": "button",
  "type": "button",
  "name": "Void this Contract",
  "value": "",
  "top": 658,
  "bottom": 709
 },
 "form": {
  "kind": "section",
  "heading": "Priya Raman asked to void this Contract",
  "text": "Priya Raman asked to void this Contract Dec 11 Imani moved in with her mother in Ohio after the baby came, so I will not be seeing her. Voiding ends this Contract for good. Nothing more can be invoiced under it, and an Invoice already raised stays as it is, owed until it is paid or written off. A new Contract starts again from a Draft. Void this Contract Decline You do not have permission to do this.",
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
    "name": "Decline",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "sentOnOpen": [
  {
   "method": "POST",
   "path": "/api/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/engagements/4925d870-bcba-49a3-8961-67d2746a3aff/contract/void",
   "body": "",
   "answered": "403 {\"code\":\"FORBIDDEN\",\"message\":\"You do not have permission to do this.\"}"
  }
 ],
 "hasCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "button",
   "type": "button",
   "name": "Void this Contract",
   "value": "",
   "top": 658,
   "bottom": 709
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Void this Contract",
   "value": "",
   "top": 658,
   "bottom": 709
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": false,
  "pageUnchanged": false
 },
 "sentInAll": [
  {
   "method": "POST",
   "path": "/api/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/engagements/4925d870-bcba-49a3-8961-67d2746a3aff/contract/void",
   "body": "",
   "answered": "403 {\"code\":\"FORBIDDEN\",\"message\":\"You do not have permission to do this.\"}"
  },
  {
   "method": "POST",
   "path": "/api/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/engagements/4925d870-bcba-49a3-8961-67d2746a3aff/contract/void",
   "body": "",
   "answered": "403 {\"code\":\"FORBIDDEN\",\"message\":\"You do not have permission to do this.\"}"
  }
 ]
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
  "top": 483,
  "bottom": 514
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
  "top": 419,
  "bottom": 469
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "h4",
   "name": "Add a Visit",
   "top": 483,
   "bottom": 514
  },
  "focusAfterEscape": {
   "tag": "h4",
   "name": "Add a Visit",
   "top": 483,
   "bottom": 514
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
 "opener": "Change",
 "openerTag": "button",
 "presses": 2,
 "focusAfterOpen": {
  "tag": "textarea",
  "name": "Notes",
  "value": "Third prenatal visit. Walked the way to the hospital entrance and went back over",
  "top": 475,
  "bottom": 636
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
  "name": "Change",
  "value": "",
  "top": 378,
  "bottom": 422
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "textarea",
   "name": "Notes",
   "value": "Third prenatal visit. Walked the way to the hospital entrance and went back over",
   "top": 475,
   "bottom": 636
  },
  "focusAfterEscape": {
   "tag": "textarea",
   "name": "Notes",
   "value": "Third prenatal visit. Walked the way to the hospital entrance and went back over",
   "top": 475,
   "bottom": 636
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
 "opener": "Write notes",
 "openerTag": "button",
 "presses": 2,
 "focusAfterOpen": {
  "tag": "h4",
  "name": "Change the Visit",
  "top": 382,
  "bottom": 413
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
  "name": "Write notes",
  "value": "",
  "top": 405,
  "bottom": 449
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "h4",
   "name": "Change the Visit",
   "top": 382,
   "bottom": 413
  },
  "focusAfterEscape": {
   "tag": "h4",
   "name": "Change the Visit",
   "top": 382,
   "bottom": 413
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
 "opener": "Reassign",
 "openerTag": "button",
 "presses": 2,
 "focusAfterOpen": {
  "tag": "h4",
  "name": "Reassign the Visit",
  "top": 524,
  "bottom": 555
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
  "name": "Reassign",
  "value": "",
  "top": 547,
  "bottom": 591
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "h4",
   "name": "Reassign the Visit",
   "top": 524,
   "bottom": 555
  },
  "focusAfterEscape": {
   "tag": "h4",
   "name": "Reassign the Visit",
   "top": 524,
   "bottom": 555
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
  "top": 649,
  "bottom": 760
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
  "top": 577,
  "bottom": 621
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "textarea",
   "name": "Earlier births and how they went",
   "value": "One, three years ago at the same hospital. Induced at 41 weeks, 26 hours, epidur",
   "top": 630,
   "bottom": 741
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Change: Earlier births and how they went",
   "value": "",
   "top": 577,
   "bottom": 621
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
 "opener": "Add",
 "openerTag": "button",
 "presses": 2,
 "focusAfterOpen": {
  "tag": "textarea",
  "name": "Mood after the last birth",
  "value": "",
  "top": 623,
  "bottom": 734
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
  "name": "Add",
  "value": "",
  "top": 570,
  "bottom": 614
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "textarea",
   "name": "Mood after the last birth",
   "value": "",
   "top": 623,
   "bottom": 734
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Add",
   "value": "",
   "top": 570,
   "bottom": 614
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
  "bottom": 759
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
  "tag": "h3",
  "name": "Record a payment of $750.00",
  "top": 192,
  "bottom": 222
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
   "tag": "h3",
   "name": "Record a payment of $750.00",
   "top": 192,
   "bottom": 222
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
  "tag": "h3",
  "name": "Record a payment of $950.00",
  "top": 192,
  "bottom": 222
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
  "top": 713,
  "bottom": 752
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "h3",
   "name": "Record a payment of $950.00",
   "top": 192,
   "bottom": 222
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Record payment",
   "value": "",
   "top": 713,
   "bottom": 752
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
  "top": 271,
  "bottom": 320
 },
 "form": {
  "kind": "dialog(dialog)",
  "heading": "Refund a payment of $750.00",
  "text": "Refund a payment of $750.00 Amount to refund (USD) Up to $750.00 is left to refund on this payment. $ How was the money refunded? Check Bank transfer Cash Other Note (optional) Continue Cancel",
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
  "top": 694,
  "bottom": 733
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "input",
   "type": "number",
   "name": "Amount to refund (USD)",
   "value": "",
   "top": 271,
   "bottom": 320
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Refund payment",
   "value": "",
   "top": 694,
   "bottom": 733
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
  "top": 339,
  "bottom": 450
 },
 "form": {
  "kind": "dialog(dialog)",
  "heading": "Reverse a payment of $750.00",
  "text": "Reverse a payment of $750.00 Reason Continue Cancel",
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
  "top": 694,
  "bottom": 733
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "textarea",
   "name": "Reason",
   "value": "",
   "top": 339,
   "bottom": 450
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Reverse payment",
   "value": "",
   "top": 694,
   "bottom": 733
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
  "tag": "button",
  "type": "button",
  "name": "Void",
  "value": "",
  "top": 713,
  "bottom": 752
 },
 "form": {
  "kind": "section",
  "heading": "Invoices",
  "text": "Invoices Owed $950.00 $950.00 overdue since Nov 30 Billed $950.00 of the $950.00 fee Not billed yet $0.00 Invoice Due Amount Status Paid Method Details INV-0003 Nov 30 $950.00 Overdue Invoice INV-0003, $950.00 Details Sent Oct 31 Record payment Void Write off You do not have permission to do this.",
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
    "name": "Void",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "oklch(0.905 0.012 258)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Write off",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "sentOnOpen": [
  {
   "method": "POST",
   "path": "/api/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/invoices/2a005034-da0d-4ba3-b341-a4f4e3a6f6ca/void",
   "body": "{}",
   "answered": "403 {\"code\":\"FORBIDDEN\",\"message\":\"You do not have permission to do this.\"}"
  }
 ],
 "hasCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "button",
   "type": "button",
   "name": "Void",
   "value": "",
   "top": 713,
   "bottom": 752
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Void",
   "value": "",
   "top": 713,
   "bottom": 752
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": false,
  "pageUnchanged": false
 },
 "sentInAll": [
  {
   "method": "POST",
   "path": "/api/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/invoices/2a005034-da0d-4ba3-b341-a4f4e3a6f6ca/void",
   "body": "{}",
   "answered": "403 {\"code\":\"FORBIDDEN\",\"message\":\"You do not have permission to do this.\"}"
  },
  {
   "method": "POST",
   "path": "/api/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/invoices/2a005034-da0d-4ba3-b341-a4f4e3a6f6ca/void",
   "body": "{}",
   "answered": "403 {\"code\":\"FORBIDDEN\",\"message\":\"You do not have permission to do this.\"}"
  }
 ]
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
  "tag": "button",
  "type": "button",
  "name": "Write off",
  "value": "",
  "top": 713,
  "bottom": 752
 },
 "form": {
  "kind": "section",
  "heading": "Invoices",
  "text": "Invoices Owed $950.00 $950.00 overdue since Nov 30 Billed $950.00 of the $950.00 fee Not billed yet $0.00 Invoice Due Amount Status Paid Method Details INV-0003 Nov 30 $950.00 Overdue Invoice INV-0003, $950.00 Details Sent Oct 31 Record payment Void Write off You do not have permission to do this.",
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
    "name": "Void",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Write off",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "oklch(0.905 0.012 258)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "sentOnOpen": [
  {
   "method": "POST",
   "path": "/api/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/invoices/2a005034-da0d-4ba3-b341-a4f4e3a6f6ca/write-off",
   "body": "{}",
   "answered": "403 {\"code\":\"FORBIDDEN\",\"message\":\"You do not have permission to do this.\"}"
  }
 ],
 "hasCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "button",
   "type": "button",
   "name": "Write off",
   "value": "",
   "top": 713,
   "bottom": 752
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Write off",
   "value": "",
   "top": 713,
   "bottom": 752
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": false,
  "pageUnchanged": false
 },
 "sentInAll": [
  {
   "method": "POST",
   "path": "/api/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/invoices/2a005034-da0d-4ba3-b341-a4f4e3a6f6ca/write-off",
   "body": "{}",
   "answered": "403 {\"code\":\"FORBIDDEN\",\"message\":\"You do not have permission to do this.\"}"
  },
  {
   "method": "POST",
   "path": "/api/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/invoices/2a005034-da0d-4ba3-b341-a4f4e3a6f6ca/write-off",
   "body": "{}",
   "answered": "403 {\"code\":\"FORBIDDEN\",\"message\":\"You do not have permission to do this.\"}"
  }
 ]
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
  "tag": "button",
  "type": "button",
  "name": "Void",
  "value": "",
  "top": 761,
  "bottom": 800
 },
 "form": {
  "kind": "section",
  "heading": "Invoices",
  "text": "Invoices Owed $750.00 Due Dec 26 Billed $1,500.00 of the $1,500.00 fee Not billed yet $0.00 Invoice Due Amount Status Paid Method Details INV-0036 Dec 26 $750.00 Owed Invoice INV-0036, $750.00 Details Sent Nov 21 Record payment Void Write off INV-0001 Oct 31 $750.00 Paid Oct 18 Bank transfer Invoice INV-0001, $750.00 Details You do not have permission to do this.",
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
    "name": "Void",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "oklch(0.905 0.012 258)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Write off",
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
 "sentOnOpen": [
  {
   "method": "POST",
   "path": "/api/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/invoices/d0288300-435f-4bf4-94f3-9caf85733d20/void",
   "body": "{}",
   "answered": "403 {\"code\":\"FORBIDDEN\",\"message\":\"You do not have permission to do this.\"}"
  }
 ],
 "hasCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "button",
   "type": "button",
   "name": "Void",
   "value": "",
   "top": 761,
   "bottom": 800
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Void",
   "value": "",
   "top": 761,
   "bottom": 800
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": false,
  "pageUnchanged": false
 },
 "sentInAll": [
  {
   "method": "POST",
   "path": "/api/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/invoices/d0288300-435f-4bf4-94f3-9caf85733d20/void",
   "body": "{}",
   "answered": "403 {\"code\":\"FORBIDDEN\",\"message\":\"You do not have permission to do this.\"}"
  },
  {
   "method": "POST",
   "path": "/api/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/invoices/d0288300-435f-4bf4-94f3-9caf85733d20/void",
   "body": "{}",
   "answered": "403 {\"code\":\"FORBIDDEN\",\"message\":\"You do not have permission to do this.\"}"
  }
 ]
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
  "tag": "button",
  "type": "button",
  "name": "Write off",
  "value": "",
  "top": 761,
  "bottom": 800
 },
 "form": {
  "kind": "section",
  "heading": "Invoices",
  "text": "Invoices Owed $750.00 Due Dec 26 Billed $1,500.00 of the $1,500.00 fee Not billed yet $0.00 Invoice Due Amount Status Paid Method Details INV-0036 Dec 26 $750.00 Owed Invoice INV-0036, $750.00 Details Sent Nov 21 Record payment Void Write off INV-0001 Oct 31 $750.00 Paid Oct 18 Bank transfer Invoice INV-0001, $750.00 Details You do not have permission to do this.",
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
    "name": "Void",
    "tag": "button",
    "cls": "secondary size-md svelte-x4wtex fills-narrow",
    "bg": "rgba(0, 0, 0, 0)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   },
   {
    "name": "Write off",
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
 "sentOnOpen": [
  {
   "method": "POST",
   "path": "/api/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/invoices/d0288300-435f-4bf4-94f3-9caf85733d20/write-off",
   "body": "{}",
   "answered": "403 {\"code\":\"FORBIDDEN\",\"message\":\"You do not have permission to do this.\"}"
  }
 ],
 "hasCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "button",
   "type": "button",
   "name": "Write off",
   "value": "",
   "top": 761,
   "bottom": 800
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Write off",
   "value": "",
   "top": 761,
   "bottom": 800
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": false,
  "pageUnchanged": false
 },
 "sentInAll": [
  {
   "method": "POST",
   "path": "/api/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/invoices/d0288300-435f-4bf4-94f3-9caf85733d20/write-off",
   "body": "{}",
   "answered": "403 {\"code\":\"FORBIDDEN\",\"message\":\"You do not have permission to do this.\"}"
  },
  {
   "method": "POST",
   "path": "/api/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/invoices/d0288300-435f-4bf4-94f3-9caf85733d20/write-off",
   "body": "{}",
   "answered": "403 {\"code\":\"FORBIDDEN\",\"message\":\"You do not have permission to do this.\"}"
  }
 ]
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
  "tag": "h3",
  "name": "Offer this work",
  "top": 68,
  "bottom": 99
 },
 "form": {
  "kind": "dialog(dialog)",
  "heading": "Offer this work",
  "text": "Offer this work Offer this work to Someone already at this Practice Someone new, by email Client's first initial General area Due date Terms Send Offer Cancel",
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
  "top": 428,
  "bottom": 478
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "h3",
   "name": "Offer this work",
   "top": 68,
   "bottom": 99
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Offer this work",
   "value": "",
   "top": 428,
   "bottom": 478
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
  "tag": "button",
  "type": "button",
  "name": "Withdraw",
  "value": "",
  "top": 717,
  "bottom": 761
 },
 "form": {
  "kind": "section",
  "heading": "Offers",
  "text": "Offers 1 Offer open, sent Dec 12. Offer this work Awaiting a decision until Dec 19 Yolanda Prieto $450.00 offered Dec 12 Terms Withdraw Yolanda Prieto Withdrawn Dec 12 Lena Vasquez $450.00 offered Dec 12 Terms Declined Dec 12 Yolanda Prieto $450.00 offered Dec 12 Terms Declined Dec 12 Fern Okada $450.00 offered Dec 12 Terms Expired Nov 19 Fern Okada $450.00 offered Nov 12 Terms Expired Nov 19 Trish Halvorsen $450.00 offered Nov 12 Terms You do not have permission to do this.",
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
    "name": "Withdraw",
    "tag": "button",
    "cls": "secondary size-sm svelte-x4wtex",
    "bg": "oklch(0.905 0.012 258)",
    "color": "oklch(0.23 0.025 260)",
    "type": "button"
   }
  ]
 },
 "sentOnOpen": [
  {
   "method": "POST",
   "path": "/api/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/offers/5c29c768-037d-4475-b622-fd678c9e792b/withdraw",
   "body": "",
   "answered": "403 {\"code\":\"FORBIDDEN\",\"message\":\"You do not have permission to do this.\"}"
  }
 ],
 "hasCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "button",
   "type": "button",
   "name": "Withdraw",
   "value": "",
   "top": 717,
   "bottom": 761
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Withdraw",
   "value": "",
   "top": 717,
   "bottom": 761
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": false,
  "pageUnchanged": false
 },
 "sentInAll": [
  {
   "method": "POST",
   "path": "/api/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/offers/5c29c768-037d-4475-b622-fd678c9e792b/withdraw",
   "body": "",
   "answered": "403 {\"code\":\"FORBIDDEN\",\"message\":\"You do not have permission to do this.\"}"
  },
  {
   "method": "POST",
   "path": "/api/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/offers/5c29c768-037d-4475-b622-fd678c9e792b/withdraw",
   "body": "",
   "answered": "403 {\"code\":\"FORBIDDEN\",\"message\":\"You do not have permission to do this.\"}"
  }
 ]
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
  "tag": "h3",
  "name": "Record paying Lena Vasquez $450.00",
  "top": 187,
  "bottom": 218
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
  "name": "Mark fee paid to Lena Vasquez",
  "value": "",
  "top": 676,
  "bottom": 720
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "h3",
   "name": "Record paying Lena Vasquez $450.00",
   "top": 187,
   "bottom": 218
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Mark fee paid to Lena Vasquez",
   "value": "",
   "top": 676,
   "bottom": 720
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
  "top": 339,
  "bottom": 450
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
  "top": 756,
  "bottom": 800
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "textarea",
   "name": "Reason",
   "value": "",
   "top": 339,
   "bottom": 450
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Remove payment to Lena Vasquez",
   "value": "",
   "top": 756,
   "bottom": 800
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
  "top": 472,
  "bottom": 512
 },
 "form": {
  "kind": "form",
  "heading": "What happened to the pregnancy?",
  "text": "What happened to the pregnancy? The baby was born alive Still the answer if the baby died later. A neonatal death is a separate, later event. The pregnancy ended without a living baby Care after a loss carries on here, as the same work. The Practice never learned what happened For a Client who left before the end. No date is recorded with this answer. When did the pregnancy end? The day the pregnancy ended, which is often not the day you are recording it. For example, 11 3 2026 for November 3, 2026. Month Day Year Record this outcome",
  "labels": [
   "What happened to the pregnancy?",
   "The baby was born alive",
   "The pregnancy ended without a living baby",
   "The Practice never learned what happened",
   "When did the pregnancy end?",
   "Month",
   "Day",
   "Year"
  ],
  "fields": [
   "input[radio] \"The baby was born alive\"",
   "input[radio] \"The pregnancy ended without a living baby\"",
   "input[radio] \"The Practice never learned what happened\"",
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
   "top": 472,
   "bottom": 512
  },
  "focusAfterEscape": {
   "tag": "input",
   "type": "radio",
   "name": "The baby was born alive",
   "value": "live_birth",
   "top": 472,
   "bottom": 512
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
  "top": 522,
  "bottom": 566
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
   "top": 522,
   "bottom": 566
  },
  "focusAfterEscape": {
   "tag": "a",
   "name": "camille.boyd@sim.doula.cloud",
   "top": 522,
   "bottom": 566
  },
  "dialogOpenAfterEscape": false,
  "formStillThere": false,
  "pageUnchanged": true
 },
 "sentInAll": []
}
```


### At 375x740 as Priya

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
 "opener": "Change",
 "openerTag": "button",
 "presses": 2,
 "focusAfterOpen": {
  "tag": "textarea",
  "name": "Notes",
  "value": "Third prenatal visit. Walked the way to the hospital entrance and went back over",
  "top": 351,
  "bottom": 618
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
  "name": "Change",
  "value": "",
  "top": 348,
  "bottom": 392
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "textarea",
   "name": "Notes",
   "value": "Third prenatal visit. Walked the way to the hospital entrance and went back over",
   "top": 351,
   "bottom": 618
  },
  "focusAfterEscape": {
   "tag": "textarea",
   "name": "Notes",
   "value": "Third prenatal visit. Walked the way to the hospital entrance and went back over",
   "top": 351,
   "bottom": 618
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
 "opener": "Write notes",
 "openerTag": "button",
 "presses": 2,
 "focusAfterOpen": {
  "tag": "h4",
  "name": "Change the Visit",
  "top": 323,
  "bottom": 351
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
  "name": "Write notes",
  "value": "",
  "top": 344,
  "bottom": 388
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "h4",
   "name": "Change the Visit",
   "top": 323,
   "bottom": 351
  },
  "focusAfterEscape": {
   "tag": "h4",
   "name": "Change the Visit",
   "top": 323,
   "bottom": 351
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
  "top": 321,
  "bottom": 489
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
  "top": 276,
  "bottom": 320
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "textarea",
   "name": "Earlier births and how they went",
   "value": "One, three years ago at the same hospital. Induced at 41 weeks, 26 hours, epidur",
   "top": 321,
   "bottom": 489
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Change: Earlier births and how they went",
   "value": "",
   "top": 276,
   "bottom": 320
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
 "opener": "Add",
 "openerTag": "button",
 "presses": 2,
 "focusAfterOpen": {
  "tag": "textarea",
  "name": "Mood after the last birth",
  "value": "",
  "top": 583,
  "bottom": 682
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
  "name": "Add",
  "value": "",
  "top": 538,
  "bottom": 582
 },
 "pageUnchangedAfterCancel": true,
 "dialogOpenAfterCancel": false,
 "escape": {
  "focusBeforeEscape": {
   "tag": "textarea",
   "name": "Mood after the last birth",
   "value": "",
   "top": 583,
   "bottom": 682
  },
  "focusAfterEscape": {
   "tag": "button",
   "type": "button",
   "name": "Add",
   "value": "",
   "top": 538,
   "bottom": 582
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


## 2. 5a: acts that are not undone, what appears before anything is sent

- Mark care complete (renata, 1280): opener "Mark care complete"; presses 1; focus after open a "Record what happened"; kind dialog(dialog); requests sent on the press: none
- Take off (inside the Doulas dialog) (renata, 1280): opener "Take off"; presses 2; focus after open h3 "Take Priya Raman off this work?"; kind dialog(dialog); requests sent on the press: none
- Void this Contract (Camille) (renata, 1280): opener "Void this Contract"; presses 2; focus after open h3 "Void this Contract?"; kind section; requests sent on the press: none
- Void this Contract (Imani, open request) (renata, 1280): opener "Void this Contract"; presses 2; focus after open button "Void this Contract"; kind section; requests sent on the press: POST /api/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/engagements/4925d870-bcba-49a3-8961-67d2746a3aff/contract/void
- Offer Withdraw (Tamsin) (renata, 1280): opener "Withdraw"; presses 2; focus after open button "Withdraw"; kind section; requests sent on the press: POST /api/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/offers/5c29c768-037d-4475-b622-fd678c9e792b/withdraw
- Remove payment (Morgan Grier) (renata, 1280): opener "Remove payment to Lena Vasquez"; presses 2; focus after open textarea "Reason"; kind dialog(dialog); requests sent on the press: none
- gap Clear (renata, 1280): opener "Clear"; presses 2; focus after open button "Clear"; kind section; requests sent on the press: DELETE /api/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/engagements/3a323854-c9c9-4607-9438-e2f5752b3880/coverage-gaps/e7848866-1411-4020-ae14-f11d7519d2b4
- Invoice Void (Imani, Dee) (dee, 1280): opener "Void"; presses 2; focus after open button "Void"; kind section; requests sent on the press: POST /api/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/invoices/2a005034-da0d-4ba3-b341-a4f4e3a6f6ca/void
- Invoice Write off (Imani, Dee) (dee, 1280): opener "Write off"; presses 2; focus after open button "Write off"; kind section; requests sent on the press: POST /api/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/invoices/2a005034-da0d-4ba3-b341-a4f4e3a6f6ca/write-off
- Invoice Void (Camille INV-0036, Dee) (dee, 1280): opener "Void"; presses 3; focus after open button "Void"; kind section; requests sent on the press: POST /api/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/invoices/d0288300-435f-4bf4-94f3-9caf85733d20/void
- Invoice Write off (Camille INV-0036, Dee) (dee, 1280): opener "Write off"; presses 3; focus after open button "Write off"; kind section; requests sent on the press: POST /api/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/invoices/d0288300-435f-4bf4-94f3-9caf85733d20/write-off

Full dialog text, buttons and their computed backgrounds are in section 1 under the same keys (`form.text`, `form.buttons[].bg`).

## 3. 8f: Contract pane, Void this Contract

### Millie Boyd contract pane controls in DOM order (renata 1280)

```json
[
 {
  "name": "Download signed Contract (PDF)",
  "tag": "button",
  "bg": "rgba(0, 0, 0, 0)",
  "color": "oklch(0.23 0.025 260)",
  "top": 771,
  "left": 281
 },
 {
  "name": "Read the Contract text",
  "tag": "button",
  "bg": "rgba(0, 0, 0, 0)",
  "color": "oklch(0.23 0.025 260)",
  "top": 771,
  "left": 636
 },
 {
  "name": "Void this Contract",
  "tag": "button",
  "bg": "rgba(0, 0, 0, 0)",
  "color": "oklch(0.4 0.11 258)",
  "top": 862,
  "left": 281
 }
]
```

### Millie Boyd contract pane text

```json
"Contract Fee $1,500.00 Draft , done Sent , done Oct 10 by Renata Alvarez Signed , done Oct 17 by Camille Boyd Download signed Contract (PDF) Read the Contract text Void this Contract"
```

### Imani Brooks contract pane controls in DOM order (renata 1280)

```json
[
 {
  "name": "Void this Contract",
  "tag": "button",
  "bg": "oklch(0.506 0.193 28)",
  "color": "oklch(0.985 0.005 255)",
  "top": 658,
  "left": 281
 },
 {
  "name": "Decline",
  "tag": "button",
  "bg": "rgba(0, 0, 0, 0)",
  "color": "oklch(0.23 0.025 260)",
  "top": 658,
  "left": 495
 },
 {
  "name": "Download signed Contract (PDF)",
  "tag": "button",
  "bg": "rgba(0, 0, 0, 0)",
  "color": "oklch(0.23 0.025 260)",
  "top": 1069,
  "left": 281
 },
 {
  "name": "Read the Contract text",
  "tag": "button",
  "bg": "rgba(0, 0, 0, 0)",
  "color": "oklch(0.23 0.025 260)",
  "top": 1069,
  "left": 636
 }
]
```

### Imani Brooks contract pane text

```json
"Contract Priya Raman asked to void this Contract Dec 11 Imani moved in with her mother in Ohio after the baby came, so I will not be seeing her. Voiding ends this Contract for good. Nothing more can be invoiced under it, and an Invoice already raised stays as it is, owed until it is paid or written off. A new Contract starts again from a Draft. Void this Contract Decline Fee $950.00 Draft , done Sent , done Aug 30 by Renata Alvarez Signed , done Aug 31 by Imani Brooks Download signed Contract (PDF) Read the Contract text"
```


Camille's "Void this Contract" disclosure: see section 1, "Void this Contract (Camille)". Imani's: "Void this Contract (Imani, open request)".

## 4. 7f: presses to the focused first field (1280x800)

- Record a time out of reach (renata, 1280): opener "Record a time out of reach"; presses 2; focus after open body ""; kind none; requests sent on the press: none
- Birth outcome first answer (Priya, 7f) (priya, 1280): opener ""; presses 2; focus after open input "The baby was born alive"; kind form; requests sent on the press: none
- Change the Draft Contract (Odalys) (renata, 1280): opener "Change the Draft Contract"; presses 2; focus after open h3 "Change the Draft Contract"; kind form; requests sent on the press: none
- Care Plan Add (priya, 1280): opener "Add"; presses 2; focus after open textarea "Mood after the last birth"; kind form; requests sent on the press: none
- Offer this work (Tamsin) (renata, 1280): opener "Offer this work"; presses 2; focus after open h3 "Offer this work"; kind dialog(dialog); requests sent on the press: none
- Mark fee paid (Reese) (renata, 1280): opener "Mark fee paid to Lena Vasquez"; presses 2; focus after open h3 "Record paying Lena Vasquez $450.00"; kind dialog(dialog); requests sent on the press: none
- Details email link (7f) (renata, 1280): opener "camille.boyd@sim.doula.cloud"; presses 2; focus after open a "camille.boyd@sim.doula.cloud"; kind section; requests sent on the press: none

## 5. T3 / T4 / T5 reach (no save)

### T3 after Visits line (priya 375x740)

```json
{
 "presses": 1,
 "scrollY": 463,
 "earlierHeading": {
  "top": 657,
  "bottom": 685
 },
 "mostRecentPastEntry": {
  "top": 701,
  "bottom": 1051
 },
 "mostRecentPastEntryText": "Sat Nov 28, 3:00pm Prenatal, Priya Raman Priya Raman, Sat Nov 28, 3:00pm Third prenatal visit. Walked the way to the hospital entrance and went back over the Birth Plan, line by line. Her sister Dana joined for the last half hour and asked how she can help in the first week at home. We agreed Dana w",
 "itsChange": {
  "top": 991,
  "bottom": 1035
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
  "top": 351,
  "bottom": 618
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
 "url": "http://localhost:5273/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/engagements/3a323854-c9c9-4607-9438-e2f5752b3880#messages",
 "focus": {
  "tag": "textarea",
  "name": "Message Millie",
  "value": "",
  "top": 684,
  "bottom": 728
 },
 "newestMessage": {
  "text": "Millie 12:50am Also, the tightenings this morning came every ten minutes for about an hour, then stopped. Is that something to tell you about?",
  "top": 584,
  "bottom": 727
 },
 "replyField": {
  "top": 684,
  "bottom": 728
 },
 "firstLine": [
  "Messages",
  "",
  "Unanswered since Sat Dec 12, 12:50am."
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
  "top": 467,
  "bottom": 492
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
  "tag": "h3",
  "name": "Record a payment of $750.00",
  "top": 192,
  "bottom": 222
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


## 6. 9b: refused saves (400 with a field error, then 403)

The 400 body is `{code: "INVALID_ARGUMENT", message: "Check what you entered.", details: {<key>: "Enter a shorter <key> (refused by the evidence script)."}}`, key = the posted JSON key holding the typed marker, else its first string key; the 403 is `{code: "FORBIDDEN", message: "You do not have permission to do this."}`. Each `caught[]` entry shows what was posted and the exact answer. Where a browser-side check stopped the submit, `caught` has no entry for that press.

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
 "refused 400": {
  "pressed": "Save Visit",
  "buttons": [
   "Save Visit",
   "Cancel"
  ],
  "focus": {
   "tag": "button",
   "type": "submit",
   "name": "Save Visit",
   "value": "",
   "top": 734,
   "bottom": 785
  },
  "typedStillThere": [],
  "invalid": [],
  "alerts": [
   {
    "role": "alert",
    "cls": "error svelte-lpicop",
    "text": "Check what you entered."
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
  "focus": {
   "tag": "button",
   "type": "submit",
   "name": "Save Visit",
   "value": "",
   "top": 734,
   "bottom": 785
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
   "path": "/api/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/engagements/3a323854-c9c9-4607-9438-e2f5752b3880/visits",
   "body": "{\"scheduledAt\":\"2027-01-15T15:00:00.000Z\"}",
   "answered": "400 {\"code\":\"INVALID_ARGUMENT\",\"message\":\"Check what you entered.\",\"details\":{\"scheduledAt\":\"Enter a shorter scheduledAt (refused by the evidence script).\"}}"
  },
  {
   "method": "POST",
   "path": "/api/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/engagements/3a323854-c9c9-4607-9438-e2f5752b3880/visits",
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
 "refused 400": {
  "pressed": "Save changes",
  "buttons": [
   "Save changes",
   "Cancel"
  ],
  "focus": {
   "tag": "button",
   "type": "submit",
   "name": "Save changes",
   "value": "",
   "top": 697,
   "bottom": 747
  },
  "typedStillThere": [
   "Notes"
  ],
  "invalid": [],
  "alerts": [
   {
    "role": "alert",
    "cls": "error svelte-lpicop",
    "text": "Check what you entered."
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
  "focus": {
   "tag": "button",
   "type": "submit",
   "name": "Save changes",
   "value": "",
   "top": 697,
   "bottom": 747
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
   "path": "/api/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/engagements/3a323854-c9c9-4607-9438-e2f5752b3880/visits/bba03d33-9e87-4681-99f6-f2d85b214367/schedule",
   "body": "{\"scheduledAt\":\"2027-01-15T15:00:00.000Z\"}",
   "answered": "400 {\"code\":\"INVALID_ARGUMENT\",\"message\":\"Check what you entered.\",\"details\":{\"scheduledAt\":\"Enter a shorter scheduledAt (refused by the evidence script).\"}}"
  },
  {
   "method": "PATCH",
   "path": "/api/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/engagements/3a323854-c9c9-4607-9438-e2f5752b3880/visits/bba03d33-9e87-4681-99f6-f2d85b214367/schedule",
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
 "refused 400": {
  "pressed": "Send",
  "buttons": [
   "Send"
  ],
  "focus": {
   "tag": "div",
   "name": "There is a problem Enter a shorter body (refused by the evidence script).",
   "top": 536,
   "bottom": 686
  },
  "typedStillThere": [
   "c11-body"
  ],
  "invalid": [
   {
    "field": "c11-body",
    "describedBy": [
     "Enter a shorter body (refused by the evidence script)."
    ]
   }
  ],
  "alerts": [
   {
    "role": "alert",
    "cls": "svelte-uwqvc",
    "text": "There is a problem Enter a shorter body (refused by the evidence script)."
   }
  ],
  "dialogOpen": false
 },
 "refused 403": {
  "pressed": "Send",
  "buttons": [
   "Send"
  ],
  "focus": {
   "tag": "div",
   "name": "There is a problem You do not have permission to do this.",
   "top": 590,
   "bottom": 724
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
   "path": "/api/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/engagements/3a323854-c9c9-4607-9438-e2f5752b3880/messages",
   "body": "{\"body\":\"EVIDENCE-thereply\"}",
   "answered": "400 {\"code\":\"INVALID_ARGUMENT\",\"message\":\"Check what you entered.\",\"details\":{\"body\":\"Enter a shorter body (refused by the evidence script).\"}}"
  },
  {
   "method": "POST",
   "path": "/api/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/engagements/3a323854-c9c9-4607-9438-e2f5752b3880/messages",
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
 "refused 400": {
  "pressed": "Save",
  "buttons": [
   "Save",
   "Cancel"
  ],
  "focus": {
   "tag": "button",
   "type": "submit",
   "name": "Save",
   "value": "",
   "top": 825,
   "bottom": 869
  },
  "typedStillThere": [
   "Mood after the last birth"
  ],
  "invalid": [],
  "alerts": [
   {
    "role": "alert",
    "cls": "error svelte-lpicop",
    "text": "Check what you entered."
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
  "focus": {
   "tag": "button",
   "type": "submit",
   "name": "Save",
   "value": "",
   "top": 550,
   "bottom": 594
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
   "path": "/api/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/engagements/3a323854-c9c9-4607-9438-e2f5752b3880/plans/care_plan/answers/mood",
   "body": "{\"answer\":\"EVIDENCE-aCarePlana\"}",
   "answered": "400 {\"code\":\"INVALID_ARGUMENT\",\"message\":\"Check what you entered.\",\"details\":{\"answer\":\"Enter a shorter answer (refused by the evidence script).\"}}"
  },
  {
   "method": "PUT",
   "path": "/api/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/engagements/3a323854-c9c9-4607-9438-e2f5752b3880/plans/care_plan/answers/mood",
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
  "date=2027-01-15",
  "text=EVIDENCE-Recordpaym"
 ],
 "refused 400": {
  "pressed": "Continue",
  "buttons": [
   "Continue",
   "Cancel"
  ],
  "focus": {
   "tag": "div",
   "name": "There is a problem The date cannot be in the future",
   "top": 133,
   "bottom": 279
  },
  "typedStillThere": [
   "Note (optional)"
  ],
  "invalid": [
   {
    "field": "Date received",
    "describedBy": [
     "The date cannot be in the future"
    ]
   }
  ],
  "alerts": [
   {
    "role": "alert",
    "cls": "svelte-uwqvc",
    "text": "There is a problem The date cannot be in the future"
   },
   {
    "role": "alert",
    "cls": "svelte-znpemx",
    "text": "The date cannot be in the future"
   }
  ],
  "dialogOpen": true
 },
 "refused 403": {
  "pressed": "Continue",
  "buttons": [
   "Continue",
   "Cancel"
  ],
  "focus": {
   "tag": "div",
   "name": "There is a problem The date cannot be in the future",
   "top": 133,
   "bottom": 279
  },
  "typedStillThere": [
   "Note (optional)"
  ],
  "invalid": [
   {
    "field": "Date received",
    "describedBy": [
     "The date cannot be in the future"
    ]
   }
  ],
  "alerts": [
   {
    "role": "alert",
    "cls": "svelte-uwqvc",
    "text": "There is a problem The date cannot be in the future"
   },
   {
    "role": "alert",
    "cls": "svelte-znpemx",
    "text": "The date cannot be in the future"
   }
  ],
  "dialogOpen": true
 },
 "caught": []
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
  "text=2027-01-15",
  "text=2027-01-16",
  "text=2027-01-17"
 ],
 "refused 400": {
  "pressed": "Save the due date",
  "buttons": [
   "Save the due date",
   "Cancel"
  ],
  "focus": {
   "tag": "div",
   "name": "There is a problem Month must be between 1 and 12",
   "top": 216,
   "bottom": 368
  },
  "typedStillThere": [],
  "invalid": [
   {
    "field": "Month",
    "describedBy": [
     "For example, 4 23 2027 for April 23, 2027.",
     "Month must be between 1 and 12"
    ]
   }
  ],
  "alerts": [
   {
    "role": "alert",
    "cls": "svelte-uwqvc",
    "text": "There is a problem Month must be between 1 and 12"
   },
   {
    "role": "alert",
    "cls": "error svelte-15hcpyx",
    "text": "Month must be between 1 and 12"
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
  "focus": {
   "tag": "div",
   "name": "There is a problem Month must be between 1 and 12",
   "top": 216,
   "bottom": 368
  },
  "typedStillThere": [],
  "invalid": [
   {
    "field": "Month",
    "describedBy": [
     "For example, 4 23 2027 for April 23, 2027.",
     "Month must be between 1 and 12"
    ]
   }
  ],
  "alerts": [
   {
    "role": "alert",
    "cls": "svelte-uwqvc",
    "text": "There is a problem Month must be between 1 and 12"
   },
   {
    "role": "alert",
    "cls": "error svelte-15hcpyx",
    "text": "Month must be between 1 and 12"
   }
  ],
  "dialogOpen": true
 },
 "caught": []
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
  "datetime-local=2027-01-15T10:00",
  "datetime-local=2027-01-16T10:00",
  "text=EVIDENCE-thegapform"
 ],
 "refused 400": {
  "pressed": "Record the gap",
  "buttons": [
   "Record the gap",
   "Cancel"
  ],
  "focus": {
   "tag": "div",
   "name": "There is a problem Select the Doula who cannot be reached",
   "top": 325,
   "bottom": 475
  },
  "typedStillThere": [
   "Reason"
  ],
  "invalid": [],
  "alerts": [
   {
    "role": "alert",
    "cls": "svelte-uwqvc",
    "text": "There is a problem Select the Doula who cannot be reached"
   },
   {
    "role": "alert",
    "cls": "svelte-znpemx",
    "text": "Select the Doula who cannot be reached"
   }
  ],
  "dialogOpen": false
 },
 "refused 403": {
  "pressed": "Record the gap",
  "buttons": [
   "Record the gap",
   "Cancel"
  ],
  "focus": {
   "tag": "div",
   "name": "There is a problem Select the Doula who cannot be reached",
   "top": 325,
   "bottom": 475
  },
  "typedStillThere": [
   "Reason"
  ],
  "invalid": [],
  "alerts": [
   {
    "role": "alert",
    "cls": "svelte-uwqvc",
    "text": "There is a problem Select the Doula who cannot be reached"
   },
   {
    "role": "alert",
    "cls": "svelte-znpemx",
    "text": "Select the Doula who cannot be reached"
   }
  ],
  "dialogOpen": false
 },
 "caught": []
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
  "select=5932a782-9d51-4ce6-9d79-f8bc5bba083d",
  "text=EVIDENCE-Offerthisw",
  "text=EVIDENCE-Offerthisw",
  "date=2027-01-17",
  "text=EVIDENCE-Offerthisw"
 ],
 "refused 400": {
  "pressed": "Send Offer",
  "buttons": [
   "Send Offer",
   "Cancel"
  ],
  "focus": {
   "tag": "div",
   "name": "There is a problem Check what you entered.",
   "top": 62,
   "bottom": 196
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
    "text": "There is a problem Check what you entered."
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
  "focus": {
   "tag": "div",
   "name": "There is a problem You do not have permission to do this.",
   "top": 108,
   "bottom": 242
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
    "text": "There is a problem You do not have permission to do this."
   }
  ],
  "dialogOpen": true
 },
 "caught": [
  {
   "method": "POST",
   "path": "/api/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/engagements/e0278784-0b8d-434c-b80e-308ace869936/offers",
   "body": "{\"clientFirstInitial\":\"E\",\"clientArea\":\"EVIDENCE-Offerthisw\",\"dueDate\":\"2027-01-17\",\"terms\":\"EVIDENCE-Offerthisw\",\"staffId\":\"5932a782-9d51-4ce6-9d79-f8bc5bba083d\"}",
   "answered": "400 {\"code\":\"INVALID_ARGUMENT\",\"message\":\"Check what you entered.\",\"details\":{\"clientArea\":\"Enter a shorter clientArea (refused by the evidence script).\"}}"
  },
  {
   "method": "POST",
   "path": "/api/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/engagements/e0278784-0b8d-434c-b80e-308ace869936/offers",
   "body": "{\"clientFirstInitial\":\"E\",\"clientArea\":\"EVIDENCE-Offerthisw\",\"dueDate\":\"2027-01-17\",\"terms\":\"EVIDENCE-Offerthisw\",\"staffId\":\"5932a782-9d51-4ce6-9d79-f8bc5bba083d\"}",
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
  "date=2027-01-15",
  "text=EVIDENCE-Markfeepai"
 ],
 "refused 400": {
  "pressed": "Continue",
  "buttons": [
   "Continue",
   "Cancel"
  ],
  "focus": {
   "tag": "div",
   "name": "There is a problem The date cannot be in the future",
   "top": 126,
   "bottom": 277
  },
  "typedStillThere": [
   "Note (optional)"
  ],
  "invalid": [
   {
    "field": "Date paid",
    "describedBy": [
     "The date cannot be in the future"
    ]
   }
  ],
  "alerts": [
   {
    "role": "alert",
    "cls": "svelte-uwqvc",
    "text": "There is a problem The date cannot be in the future"
   },
   {
    "role": "alert",
    "cls": "svelte-znpemx",
    "text": "The date cannot be in the future"
   }
  ],
  "dialogOpen": true
 },
 "refused 403": {
  "pressed": "Continue",
  "buttons": [
   "Continue",
   "Cancel"
  ],
  "focus": {
   "tag": "div",
   "name": "There is a problem The date cannot be in the future",
   "top": 126,
   "bottom": 277
  },
  "typedStillThere": [
   "Note (optional)"
  ],
  "invalid": [
   {
    "field": "Date paid",
    "describedBy": [
     "The date cannot be in the future"
    ]
   }
  ],
  "alerts": [
   {
    "role": "alert",
    "cls": "svelte-uwqvc",
    "text": "There is a problem The date cannot be in the future"
   },
   {
    "role": "alert",
    "cls": "svelte-znpemx",
    "text": "The date cannot be in the future"
   }
  ],
  "dialogOpen": true
 },
 "caught": []
}
```


## 7. 9c: earlier rows refused (HTTP 500, and aborted)

The script armed a one-shot refusal on the next GET to /api/practices/... after pressing; `unrefusedGetArmed: true` means no GET went out on the press (the rows came from data already held).

### Show earlier Visits (Morgan Calloway) 500

```json
{
 "reader": "renata",
 "width": 1280,
 "rowsBefore": 60,
 "rowsAfter": 60,
 "wordsAdded": [
  "Something went wrong on our side.",
  "Try again"
 ],
 "alertsInSection": [
  {
   "text": "Something went wrong on our side.",
   "role": "alert",
   "top": 708,
   "bottom": 769
  }
 ],
 "buttonAfter": null,
 "refusedRequest": [
  {
   "method": "GET",
   "path": "/api/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/engagements/8a987116-ef17-4b3f-b75c-599a44d5e02d/visits?cursor=MjAyNi0xMi0xMlQwMDo1MTowMy42NjQyMTQtMDU6MDB8MmUwNDhhMjctZDgwYi00YzRkLWE5NDItYTJiY2Y0NTY5ODA2",
   "body": "",
   "answered": "500"
  }
 ],
 "unrefusedGetArmed": false
}
```

### Show earlier Visits (Morgan Calloway) aborted

```json
{
 "reader": "renata",
 "width": 1280,
 "rowsBefore": 60,
 "rowsAfter": 60,
 "wordsAdded": [
  "We could not reach the service. Check your connection and try again.",
  "Try again"
 ],
 "alertsInSection": [
  {
   "text": "We could not reach the service. Check your connection and try again.",
   "role": "alert",
   "top": 708,
   "bottom": 769
  }
 ],
 "buttonAfter": null,
 "refusedRequest": [
  {
   "method": "GET",
   "path": "/api/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/engagements/8a987116-ef17-4b3f-b75c-599a44d5e02d/visits?cursor=MjAyNi0xMi0xMlQwMDo1MTowMy42NjQyMTQtMDU6MDB8MmUwNDhhMjctZDgwYi00YzRkLWE5NDItYTJiY2Y0NTY5ODA2",
   "body": "",
   "answered": "abort"
  }
 ],
 "unrefusedGetArmed": false
}
```

### Show earlier Messages (Camille) 500

```json
{
 "reader": "renata",
 "width": 1280,
 "rowsBefore": 5,
 "rowsAfter": 18,
 "wordsAdded": [
  "Sat, Nov 21",
  "Priya Raman",
  "10:12am",
  "Hi Camille, I am on call for you from 37 weeks, three weeks from now. Text or message me here any time.",
  "Sun, Nov 22",
  "7:48pm"
 ],
 "alertsInSection": [],
 "buttonAfter": null,
 "refusedRequest": [],
 "unrefusedGetArmed": true
}
```

### Show earlier Messages (Camille) aborted

```json
{
 "reader": "renata",
 "width": 1280,
 "rowsBefore": 5,
 "rowsAfter": 18,
 "wordsAdded": [
  "Sat, Nov 21",
  "Priya Raman",
  "10:12am",
  "Hi Camille, I am on call for you from 37 weeks, three weeks from now. Text or message me here any time.",
  "Sun, Nov 22",
  "7:48pm"
 ],
 "alertsInSection": [],
 "buttonAfter": null,
 "refusedRequest": [],
 "unrefusedGetArmed": true
}
```

### Activity's Load more (Camille) 500

```json
{
 "reader": "renata",
 "width": 1280,
 "rowsBefore": 5,
 "rowsAfter": 30,
 "wordsAdded": [
  "Put on this work as the Doula: Bethany Kroll",
  "Monday",
  "Visit added for Dec 15, 2026, 11:00am",
  "8:30am",
  "Nov 28",
  "8:30pm"
 ],
 "alertsInSection": [],
 "buttonAfter": {
  "top": 2665,
  "bottom": 2716
 },
 "refusedRequest": [],
 "unrefusedGetArmed": true
}
```

### Activity's Load more (Camille) aborted

```json
{
 "reader": "renata",
 "width": 1280,
 "rowsBefore": 5,
 "rowsAfter": 30,
 "wordsAdded": [
  "Put on this work as the Doula: Bethany Kroll",
  "Monday",
  "Visit added for Dec 15, 2026, 11:00am",
  "8:30am",
  "Nov 28",
  "8:30pm"
 ],
 "alertsInSection": [],
 "buttonAfter": {
  "top": 2665,
  "bottom": 2716
 },
 "refusedRequest": [],
 "unrefusedGetArmed": true
}
```


## 8. 3a Back, 3c Birth Plan page, 3e aria-current

### Clients list (renata 1280)

```json
{
 "filter": "searchbox \"Boyd\"",
 "listUrl": "http://localhost:5273/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/clients",
 "recordLink": "Millie Boyd",
 "recordUrl": "http://localhost:5273/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/clients/bffc9455-49a6-4990-94cd-775305202205",
 "ariaCurrentOnRecord": [
  "Clients=page",
  "Clients=page",
  "Care=location"
 ],
 "picked": [
  "http://localhost:5273/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/clients/bffc9455-49a6-4990-94cd-775305202205#details",
  "http://localhost:5273/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/clients/bffc9455-49a6-4990-94cd-775305202205#practice-questions",
  "http://localhost:5273/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/clients/bffc9455-49a6-4990-94cd-775305202205#notes"
 ],
 "afterEachBack": [
  "http://localhost:5273/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/clients/bffc9455-49a6-4990-94cd-775305202205#practice-questions",
  "http://localhost:5273/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/clients/bffc9455-49a6-4990-94cd-775305202205#details",
  "http://localhost:5273/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/clients/bffc9455-49a6-4990-94cd-775305202205",
  "http://localhost:5273/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/clients"
 ],
 "searchValueAtEnd": ""
}
```

### On call (renata 1280)

```json
{
 "filter": "link \"Later\" /practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/on-call?from=2027-01-11&to=2027-02-09",
 "listUrl": "http://localhost:5273/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/on-call?from=2027-01-11&to=2027-02-09",
 "recordLink": "Morgan Grier",
 "recordUrl": "http://localhost:5273/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/engagements/bbb52905-5d99-48e8-954f-fc7d98e9d964#on-call",
 "ariaCurrentOnRecord": [
  "On call=page",
  "On call=page",
  "On call=location",
  "All=page"
 ],
 "picked": [
  "http://localhost:5273/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/engagements/bbb52905-5d99-48e8-954f-fc7d98e9d964#visits",
  "http://localhost:5273/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/engagements/bbb52905-5d99-48e8-954f-fc7d98e9d964#contract",
  "http://localhost:5273/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/engagements/bbb52905-5d99-48e8-954f-fc7d98e9d964#invoices"
 ],
 "afterEachBack": [
  "http://localhost:5273/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/engagements/bbb52905-5d99-48e8-954f-fc7d98e9d964#contract",
  "http://localhost:5273/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/engagements/bbb52905-5d99-48e8-954f-fc7d98e9d964#visits",
  "http://localhost:5273/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/engagements/bbb52905-5d99-48e8-954f-fc7d98e9d964#on-call",
  "http://localhost:5273/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/on-call?from=2027-01-11&to=2027-02-09"
 ],
 "searchValueAtEnd": "no searchbox"
}
```

### Contracts (renata 1280)

```json
{
 "filter": "none",
 "listUrl": "http://localhost:5273/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/contracts",
 "recordLink": "Quinn Bishop",
 "recordUrl": "http://localhost:5273/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/engagements/150671c2-9bac-466d-b70e-fa64453fe58b#void-request-e0c26502-6ee4-4dab-a275-e87271a357f8",
 "ariaCurrentOnRecord": [
  "Contracts=page",
  "Contracts=page",
  "Contract=location",
  "All=page"
 ],
 "picked": [
  "http://localhost:5273/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/engagements/150671c2-9bac-466d-b70e-fa64453fe58b#contract",
  "http://localhost:5273/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/engagements/150671c2-9bac-466d-b70e-fa64453fe58b#invoices",
  "http://localhost:5273/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/engagements/150671c2-9bac-466d-b70e-fa64453fe58b#birth-plan"
 ],
 "afterEachBack": [
  "http://localhost:5273/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/engagements/150671c2-9bac-466d-b70e-fa64453fe58b#invoices",
  "http://localhost:5273/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/engagements/150671c2-9bac-466d-b70e-fa64453fe58b#contract",
  "http://localhost:5273/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/engagements/150671c2-9bac-466d-b70e-fa64453fe58b#void-request-e0c26502-6ee4-4dab-a275-e87271a357f8",
  "http://localhost:5273/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/contracts"
 ],
 "searchValueAtEnd": ""
}
```

### 3c Birth Plan page (renata 1280)

```json
{
 "planUrl": "http://localhost:5273/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/engagements/3a323854-c9c9-4607-9438-e2f5752b3880/birth-plan",
 "links": [
  "Millie -> /practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/engagements/3a323854-c9c9-4607-9438-e2f5752b3880#birth-plan"
 ],
 "landed": {
  "pressed": "Millie",
  "url": "http://localhost:5273/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/engagements/3a323854-c9c9-4607-9438-e2f5752b3880#birth-plan",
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
   "href": "/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/engagements/3a323854-c9c9-4607-9438-e2f5752b3880#activity",
   "current": "page"
  },
  {
   "name": "Care and Visits",
   "href": "/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/engagements/3a323854-c9c9-4607-9438-e2f5752b3880?activity=care#activity",
   "current": null
  },
  {
   "name": "Contract and money",
   "href": "/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/engagements/3a323854-c9c9-4607-9438-e2f5752b3880?activity=money#activity",
   "current": null
  },
  {
   "name": "Doulas and on call",
   "href": "/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/engagements/3a323854-c9c9-4607-9438-e2f5752b3880?activity=doulas#activity",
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
  "Gap in on-call cover added",
  "Renata Alvarez",
  "12:50am",
  "Doulas on call changed: Bethany Kroll, from Jan 1, 2027",
  "Renata Alvarez",
  "12:50am",
  "Doulas on call changed: Priya Raman, through Dec 31, 2026",
  "Renata Alvarez",
  "12:50am",
  "Visit notes updated",
  "Bethany Kroll",
  "12:50am",
  "Visit added for Nov 21, 2026, 1:00pm",
  "Renata Alvarez",
  "12:50am",
  "Load more"
 ],
 "times": {
  "timeWithDatetime": 5,
  "timeWithout": 0,
  "samples": [
   "12:50am [2026-12-12T00:50:57.623937-05:00]",
   "12:50am [2026-12-12T00:50:57.610384-05:00]",
   "12:50am [2026-12-12T00:50:57.598403-05:00]",
   "12:50am [2026-12-12T00:50:57.582073-05:00]"
  ]
 }
}
```

### Contract and money (press 2)

```json
{
 "requests": [
  "/api/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/engagements/3a323854-c9c9-4607-9438-e2f5752b3880/activity?kind=money"
 ],
 "url": "http://localhost:5273/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/engagements/3a323854-c9c9-4607-9438-e2f5752b3880?activity=money#activity",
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
  "/api/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/engagements/3a323854-c9c9-4607-9438-e2f5752b3880/activity?kind=doulas"
 ],
 "url": "http://localhost:5273/practices/c12654c2-8558-45f6-a3ad-e86fb5495e75/engagements/3a323854-c9c9-4607-9438-e2f5752b3880?activity=doulas#activity",
 "first": [
  "Activity",
  "Show:",
  "All",
  "Care and Visits",
  "Contract and money",
  "Doulas and on call",
  "Today",
  "Gap in on-call cover added",
  "Renata Alvarez",
  "12:50am",
  "Doulas on call changed: Bethany Kroll, from Jan 1, 2027",
  "Renata Alvarez",
  "12:50am",
  "Doulas on call changed: Priya Raman, through Dec 31, 2026",
  "Renata Alvarez",
  "12:50am",
  "Put on this work as the Doula: Bethany Kroll",
  "Renata Alvarez",
  "12:50am",
  "Oct 3",
  "Put on this work as the Doula: Priya Raman",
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
   "12:50am",
   "Doulas on call changed: Bethany Kroll, from Jan 1, 2027",
   "Renata Alvarez",
   "12:50am"
  ]
 },
 "Doulas and on call /Put on this work.*Bethany/i": {
  "presses": 2,
  "entry": [
   "12:50am",
   "Put on this work as the Doula: Bethany Kroll",
   "Renata Alvarez",
   "12:50am"
  ]
 },
 "Doulas and on call /gap/i": {
  "presses": 2,
  "entry": [
   "Today",
   "Gap in on-call cover added",
   "Renata Alvarez",
   "12:50am"
  ]
 },
 "All /gap/i": {
  "presses": 2,
  "entry": [
   "Today",
   "Gap in on-call cover added",
   "Renata Alvarez",
   "12:50am"
  ]
 },
 "All /Put on this work.*Bethany/i": {
  "presses": 3,
  "entry": [
   "12:50am",
   "Put on this work as the Doula: Bethany Kroll",
   "Renata Alvarez",
   "12:50am"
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
  "text": "Activity | Show: | All | Care and Visits | Contract and money | Doulas and on call | Today | Gap in on-call cover added | Renata Alvarez | 12:50am | Doulas on call changed: Bethany Kroll, from Jan 1, 2027 | Renata Alvarez | 12:50am | Doulas on call changed: Priya Raman, through Dec 31, 2026 | Renata Alvarez | 12:50am | Visit notes updated | Bethany Kroll | 12:50am | Visit added for Nov 21, 2026, 1:00pm | Renata Alvarez | 12:50am | Put on this work as the Doula: Bethany Kroll | Renata Alvarez | 12:50am | Monday | Visit added for Dec 15, 2026, 11:00am | Renata Alvarez | 8:30am | Nov 28"
 }
}
```


## 10. 8d: Care Plan, adding an answer (Priya)

- Care Plan Add (priya, 1280): opener "Add"; presses 2; focus after open textarea "Mood after the last birth"; kind form; requests sent on the press: none
- Care Plan pencil (priya, 1280): opener "Change: Earlier births and how they went"; presses 2; focus after open textarea "Earlier births and how they went"; kind form; requests sent on the press: none
- Care Plan Add @375 (priya, 375): opener "Add"; presses 2; focus after open textarea "Mood after the last birth"; kind form; requests sent on the press: none
- Care Plan pencil @375 (priya, 375): opener "Change: Earlier births and how they went"; presses 2; focus after open textarea "Earlier births and how they went"; kind form; requests sent on the press: none

## Not gathered

- 9b server refusal on Record payment, the due date dialog, the gap form and Mark fee paid: the script filled a future date (2027-01-15), wrong due-date parts, or no Doula, so the browser-side check stopped each submit and no request went out (caught = 0). The readings recorded are the browser-side error states, not the BFF refusal.
- 3b "Request void": neither of Lena's 2 Engagements showed it on its Contract pane.
- 3b "Create Invoice" and the billing question's Change: no visible button by those names on Camille's or Imani's Invoices pane as Dee (both fees fully billed).
- 9c "Show earlier Messages" and Activity "Load more": the press sent no GET (rows came from data already held), so neither 500 nor abort could be applied to them.
- 3a Clients list: the Clients list's "Millie Boyd" link opens the Client record (/clients/<id>), not the Engagement record; its Back walk is recorded as measured.
- 3b Request void: none of Lena's 2 Engagements showed "Request void" on its Contract pane
