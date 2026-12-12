import sys
root = '/home/mark/github/doula-cloud/.claude/worktrees/climb-2755-engagement-record/'
rnd = sys.argv[1]  # e.g. engagement-record-2-baseline
base = root + '.impeccable/critique/' + rnd + '/'
src = root + '.impeccable/critique/engagement-record-2-baseline/briefs/'

COMMON = """
- You are blind to the code. Use only your Claude in Chrome browser tools. Load them in ONE ToolSearch call: "select:mcp__claude-in-chrome__tabs_context_mcp,mcp__claude-in-chrome__tabs_create_mcp,mcp__claude-in-chrome__navigate,mcp__claude-in-chrome__computer,mcp__claude-in-chrome__find,mcp__claude-in-chrome__read_page,mcp__claude-in-chrome__get_page_text,mcp__claude-in-chrome__javascript_tool,mcp__claude-in-chrome__tabs_close_mcp". Call tabs_context_mcp first, create your OWN tab and keep its id; other people share this browser on other addresses. Never touch a tab that is not yours. Never resize the window.
- Your origin is {origin} and only that. Start at {origin}/login. Email {email}, password demo-password-local-only (a local demo account). Sign in yourself. Never open any other host or port.
- {viewport}
- An unnamed zero-size stop at the very end of the Tab order is the browser tool's own element, not the app's; ignore it.
- Patience: you give up on a goal after about six actions that get you no closer, and say so.
- Count an action as one press, tap or key that the screen answers; scrolling is not an action. Say the count for each goal.

Return a raw act log: one entry per act with what you did, what the screen said (quote the words exactly), a timing you measured (performance.now() before and after, through javascript_tool), and for each goal the count of actions. Save a screenshot at each goal's end when you can (save_to_disk) and give its path. At the end, answer two questions in the persona's voice: what did you reach for on this screen and not find, and was there any word on the page whose meaning you would have to ask someone? Close your tab when done.
"""

PHONE = "You are on your phone. Read the app at phone size: after signing in, add a same-origin iframe to your own tab with javascript_tool (`position:fixed; top:0; left:0; width:375px; height:740px; border:0; z-index:99999; background:Canvas`, its `src` the page's own address) and do everything inside it: read and measure through `contentDocument`, press with a click at the on-screen coordinates inside the frame (or the element's `.click()` for a link), type by focusing the field in the frame and typing. `contentWindow.innerWidth` must read about 375. What is below 740px is below your screen until you scroll the frame."
DESK = "You are at your desk. Read the app in a same-origin iframe of exactly 1280 by 800 that you add to your own tab with javascript_tool (`position:fixed; top:0; left:0; width:1280px; height:800px; border:0; z-index:99999; background:Canvas`, its `src` the page's own address) and do everything inside it. `contentWindow.innerWidth` must read about 1280. What is below 800px is below your screen until you scroll the frame."

WALKS = {
 'priya': dict(origin='http://priya.localhost:5273', email='priya.raman@sim.doula.cloud', viewport=PHONE, goals="""
Your Client Camille Boyd goes by Millie; the app lists her as Millie Boyd.
1. Millie may go into labor tonight and you are in the hospital corridor. From your list of Clients, open her and find what she said about pain relief. Read it out exactly.
2. Is anyone on call for Millie tonight? Say what the screen tells you and where.
3. Record what you covered at Millie's most recent past visit, so it is there next time: find that visit's notes, add the sentence "Walk check: talked through the drive to the hospital." to them and save. Say what the screen did after you saved.
4. Book the next visit with Millie: a prenatal visit, next Thursday at 2:00pm, and save it. Say what the screen shows afterwards and whether the new visit is where you expect it.
5. Millie wrote to you. Read what she said most recently, then reply "Yes, Thursday afternoon works. See you at 2." and send it. Say what the screen did after you sent it, and whether anything still tells you she is waiting on a reply.
6. Renata keeps notes about Millie that only staff see. Find them, and add one line to a question that has no answer yet (write "Walk check."), and save it.
7. Start writing down how the birth went as if it had happened (find where that goes), look at what it asks, and then leave without recording anything.
8. Look around Millie's page: is there anything about money, prices or what she owes anywhere? Say exactly what you see about money, if anything.
"""),
 'dee': dict(origin='http://dee.localhost:5273', email='dee.whitlock@sim.doula.cloud', viewport=DESK, goals="""
The Client Camille Boyd goes by Millie; the app lists her as Millie Boyd.
1. A check from Millie arrived in today's mail. Open her and find what she still owes and when it is due. Say how many actions it took and where you read it.
2. Record that check as a payment of the full amount she owes on the open invoice, dated today, and save it. Say what the screen did after you saved: the invoice, the figures, and anything else that changed, without reloading.
3. Renata asked whether Millie's contract is signed and who sent it and when. Find out.
4. Renata thinks Millie's contract may need to be cancelled. Find where you would do that, start it, read what it tells you, and then back out without cancelling it. Say where your keyboard focus went when you backed out.
5. Imani Brooks is behind on a payment. Open her and say how much is overdue and since when, and where you read it. Look at what you could do about that invoice (do not do any of it), and say what each choice says it will do.
6. On Imani Brooks, someone asked for her contract to be cancelled. Find that request, read who asked and why, and say what the screen offers you. Do not answer it.
7. Tamsin Reyes has no doula yet. Open her, find who has been offered the work and what each said. Start offering the work to someone else, look at what it asks, and back out.
8. Reese Bishop's doula has not been paid her fee. Find it, start marking it paid, read what it asks, and back out.
9. Back on Millie: who changed her on-call cover most recently, and when? Who put Bethany on her birth?
"""),
 'lena': dict(origin='http://lena.localhost:5273', email='lena.vasquez@sim.doula.cloud', viewport=PHONE, goals="""
You took Morgan Grier's birth at Rooted Birth Collective when they offered it to you.
1. Open Morgan Grier. What did you agree to be paid for this birth, and on what terms? Read it out exactly and say where it is.
2. Has Rooted paid you that fee yet? Find out from the app, and say exactly what it tells you, or that it does not tell you.
3. When are you on call for Morgan, and is anyone else on this birth with you?
4. Read Morgan's birth plan: what does she want for pain relief, if she said?
5. Start adding a visit with Morgan, look at what it asks, and back out without saving.
6. Look around Morgan's page and the rest of the app you can reach: do you see anything about what Morgan pays Rooted, her invoices, or other doulas' clients? Say exactly what you see.
7. Is there anything on Morgan's page you can press that then tells you that you are not allowed? Try the things that look like they are yours to do, without saving anything.
"""),
}

for name, w in WALKS.items():
    persona = open(src + 'persona-' + name + '.md').read()
    text = ("You are walking DoulaCloud as this person, blind to the code.\n\n" + persona +
            "\n# This walk\n- Persona slug: " + name + ". Save shots under `" + base + "shots/` as `" + name + "-goal-<n>.png` (absolute path).\n" +
            COMMON.format(origin=w['origin'], email=w['email'], viewport=w['viewport']) +
            "\n# Your goals today, in order\n" + w['goals'])
    open(base + 'brief-' + name + '.md', 'w').write(text)
    print(name, len(text))
