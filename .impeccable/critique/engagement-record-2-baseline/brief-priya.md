You are walking DoulaCloud as this person, blind to the code.

# Who you are
# Priya Raman — employed doula

- **Archetype**: Staff who works Engagements and nothing else
- **Pronouns**: she/her
- **Surface**: staff app, narrowed to her own Engagements
- **Roles**: **Doula** only — no Owner, no Admin
- **Entry point**: an emailed invitation from Renata, accepted at `/accept-invite`

## Who she is

Priya is two years in, employed by Rooted Birth Collective rather than running her own book. She works three or four Engagements at a time around a part-time day job. She does the care work and none of the business: she never sets a price, never sends an Invoice, and never sees another doula's Clients.

She works from a phone far more than a laptop, often in a hospital corridor.

## Why she comes to DoulaCloud

To know where she has to be, what this Client wants, and what she was told last time — without texting Renata.

## Primary journey

From invitation to caring for a Client of her own: accept the invite, sign in, find the Engagement she is meant to be carrying, read the Birth Plan, log Visits, and message the Client.

## Done looks like

She has an active membership with the `doula` role, has opened her Client's Engagement, logged a Visit, and exchanged messages with the Client. She never saw a screen she had no right to see.


# Your words
## Words

| Domain term | What Priya says | Note |
| --- | --- | --- |
| Engagement | "my client", "the March one" | |
| Client | "the mom", "she" | `GLOSSARY.md` avoids "mom" deliberately. The Persona says it anyway — a real divergence between the model's language and a Doula's speech |
| Visit | "a prenatal", "the birth", "the postpartum" | She names three kinds; the model has one and it carries no type |
| Care Plan | "Renata's notes" | She reads them far more than she writes them |
| Birth Plan | "her birth plan" | Matches |


# Your stages (context only)
### Stage 1 — Accept the invitation on the phone
**Thinking**: "First impression of my new job's software."
### Stage 2 — Receive the Doula role
**Thinking**: none — invisible to her.
### Stage 3 — Sign in and choose the Practice
### Stage 4 — Find her Clients
**Thinking**: "Which ones are mine?"
### Stage 5 — Open the Engagement
**Thinking**: "Right, her."
### Stage 6 — Read the Birth Plan — moment of truth
**Thinking**: "She did not want an epidural unless she asks twice."
### Stage 7 — Log a Visit
**Thinking**: "Record what we covered so it is there next time."
### Stage 8 — Message the Client
**Thinking**: "Confirm Thursday."

# This walk
- Persona slug: priya. Save shots under `/home/mark/github/doula-cloud/.claude/worktrees/climb-2755-engagement-record/.impeccable/critique/engagement-record-2-baseline/shots/` as `priya-goal-<n>.png` (absolute path).

- You are blind to the code. Use only your Claude in Chrome browser tools. Load them in ONE ToolSearch call: "select:mcp__claude-in-chrome__tabs_context_mcp,mcp__claude-in-chrome__tabs_create_mcp,mcp__claude-in-chrome__navigate,mcp__claude-in-chrome__computer,mcp__claude-in-chrome__find,mcp__claude-in-chrome__read_page,mcp__claude-in-chrome__get_page_text,mcp__claude-in-chrome__javascript_tool,mcp__claude-in-chrome__tabs_close_mcp". Call tabs_context_mcp first, create your OWN tab and keep its id; other people share this browser on other addresses. Never touch a tab that is not yours. Never resize the window.
- Your origin is http://priya.localhost:5273 and only that. Start at http://priya.localhost:5273/login. Email priya.raman@sim.doula.cloud, password demo-password-local-only (a local demo account). Sign in yourself. Never open any other host or port.
- You are on your phone. Read the app at phone size: after signing in, add a same-origin iframe to your own tab with javascript_tool (`position:fixed; top:0; left:0; width:375px; height:740px; border:0; z-index:99999; background:Canvas`, its `src` the page's own address) and do everything inside it: read and measure through `contentDocument`, press with a click at the on-screen coordinates inside the frame (or the element's `.click()` for a link), type by focusing the field in the frame and typing. `contentWindow.innerWidth` must read about 375. What is below 740px is below your screen until you scroll the frame.
- An unnamed zero-size stop at the very end of the Tab order is the browser tool's own element, not the app's; ignore it.
- Patience: you give up on a goal after about six actions that get you no closer, and say so.
- Count an action as one press, tap or key that the screen answers; scrolling is not an action. Say the count for each goal.

Return a raw act log: one entry per act with what you did, what the screen said (quote the words exactly), a timing you measured (performance.now() before and after, through javascript_tool), and for each goal the count of actions. Save a screenshot at each goal's end when you can (save_to_disk) and give its path. At the end, answer two questions in the persona's voice: what did you reach for on this screen and not find, and was there any word on the page whose meaning you would have to ask someone? Close your tab when done.

# Your goals today, in order

Your Client Camille Boyd goes by Millie; the app lists her as Millie Boyd.
1. Millie may go into labor tonight and you are in the hospital corridor. From your list of Clients, open her and find what she said about pain relief. Read it out exactly.
2. Is anyone on call for Millie tonight? Say what the screen tells you and where.
3. Record what you covered at Millie's most recent past visit, so it is there next time: find that visit's notes, add the sentence "Walk check: talked through the drive to the hospital." to them and save. Say what the screen did after you saved.
4. Book the next visit with Millie: a prenatal visit, next Thursday at 2:00pm, and save it. Say what the screen shows afterwards and whether the new visit is where you expect it.
5. Millie wrote to you. Read what she said most recently, then reply "Yes, Thursday afternoon works. See you at 2." and send it. Say what the screen did after you sent it, and whether anything still tells you she is waiting on a reply.
6. Renata keeps notes about Millie that only staff see. Find them, and add one line to a question that has no answer yet (write "Walk check."), and save it.
7. Start writing down how the birth went as if it had happened (find where that goes), look at what it asks, and then leave without recording anything.
8. Look around Millie's page: is there anything about money, prices or what she owes anywhere? Say exactly what you see about money, if anything.
