<!--
PROTOTYPE (#4304), throwaway, never merges: three versions of a Help page, on
one route, each for On call (everyone has it) and Staff (some readers do not).

  A  One page, with a part for each reader at the end.
  B  One page, with each difference said where it happens.
  C  A page for each kind of reader.

No JavaScript anywhere: the site ships none, so the switcher is radio buttons
and :has().
-->
<script lang="ts">
	import Shot from './Shot.svelte';
</script>

<svelte:head>
	<title>Help prototype | DoulaCloud</title>
	<meta name="robots" content="noindex" />
</svelte:head>


{#snippet screenOwner()}
	<Shot isWhole name="screen-owner" alt="The On call screen. Tonight is at the top, with one card for each birth. Under it is a row for each birth, with bars that show who is on call on which days." />
{/snippet}
{#snippet tonightOwner()}
	<Shot name="tonight-owner" alt="Tonight. Millie Boyd: nobody on call, with a button, Add a Doula. Casey Estrada: on call, Rowan Petrosyan. Lucille Hartwell: on call, Joss Adeyemi." />
{/snippet}
{#snippet weeksOwner()}
	<Shot name="weeks-owner" alt="March 2 to 30 for two births. Millie Boyd, due March 22: nobody on call to March 3, then Priya Raman, then Bethany Kroll. Casey Estrada, due March 3: Rowan Petrosyan to March 10, then nobody on call March 11 to 17." />
{/snippet}
{#snippet away()}
	<Shot name="away" alt="The first step of adding time away: When can you not be reached? It asks for From, Until, and a reason, which is optional." />
{/snippet}
{#snippet rule()}
	<Shot name="rule" alt="The on-call rule. On call starts at week 37 of pregnancy, and lasts 14 days after the due date. On call changes over at 8:00 AM." />
{/snippet}
{#snippet staffList()}
	<Shot name="staff-list" alt="The Staff list, with a button, Invite a Staff member, a box to find a person by name, and each person's name and roles." />
{/snippet}
{#snippet staffSteps()}
	<ol class="prose-list">
		<li>Press <strong>Invite a Staff member</strong>.</li>
		<li>Enter an email address.</li>
		<li>Choose what the person does: Owner, Admin, Doula, or more than one.</li>
		<li>Choose Employee or Contractor, then send it.</li>
	</ol>
{/snippet}

<div class="prototype">
	<div class="frame">

	<!-- ───────────── A: one page, your part at the end ───────────── -->
	<main class="v-a p-call">
		<h1>On call</h1>
		<p class="lead">See who is on call for each birth, tonight and in the weeks ahead. Nights with nobody on call stand out.</p>
		<div class="who">
			<p><strong>Who has it:</strong> everyone at your Practice, once you have a Client.</p>
			<p>The pictures show what an Owner or an Admin sees. Your screen has less on it if you’re:</p>
			<ul>
				<li><a href="#a-employee">a Doula who is an employee</a></li>
				<li><a href="#a-contractor">a Doula who is a contractor</a></li>
				<li><a href="#a-solo">the only Doula</a></li>
			</ul>
		</div>
		{@render screenOwner()}
		<section><h2>Tonight</h2>
			<p>Each card is a birth, and the Doula to call if labor starts tonight.</p>
			{@render tonightOwner()}
			<p>An orange card means nobody is on call. Press <strong>Add a Doula</strong> to pick someone.</p>
		</section>
		<section><h2>The weeks ahead</h2>
			<p>Each row is a birth. The bars show who is on call and until when. The pin is the due date.</p>
			{@render weeksOwner()}
			<p>A dashed box is a gap. Press it to add a Doula. Press the pencil on a bar to change its days.</p>
			<p>To see a row for each Doula instead, press <strong>Doulas</strong>.</p>
		</section>
		<section><h2>Add time away</h2>
			<p>Press <strong>Add time away</strong> when a Doula can’t be reached. Say when, then choose who covers.</p>
			{@render away()}
		</section>
		<section><h2>Change when on call starts</h2>
			<p>Press <strong>On-call rule</strong>. One rule covers every birth at your Practice.</p>
			{@render rule()}
		</section>
		<section class="readers"><h2>What’s different for you</h2>
			<section id="a-employee"><h3>You’re a Doula who is an employee</h3>
				<p>You see every birth, the same as an Owner. You can’t add a Doula to a gap, change someone’s days, or change the rule. Ask an Owner or an Admin.</p>
				<Shot name="tonight-employee" alt="Tonight, as an employed Doula sees it. Millie Boyd: nobody on call, with no button beside it." />
			</section>
			<section id="a-contractor"><h3>You’re a Doula who is a contractor</h3>
				<p>You see only the births you’re on.</p>
				<Shot name="weeks-contractor" alt="One birth, Morgan Grier, due March 20. Marisol Terrazas and Lena Vasquez share the days." />
			</section>
			<section id="a-solo"><h3>You’re the only Doula</h3>
				<p>Every birth is yours, so the bars show dates and no names. A dashed box is time you’re away. Press it to find a backup.</p>
				<Shot name="weeks-solo" alt="Two births. Philomena Okafor-Reyes, due March 6: on call to March 10, away March 11 to 13, then on call again." />
			</section>
		</section>
	</main>

	<main class="v-a p-staff">
		<h1>Staff</h1>
		<p class="lead">See who works at your Practice, and invite someone new.</p>
		<div class="who">
			<p><strong>Who has it:</strong> Owners and Admins.</p>
			<p><strong>Not in your menu?</strong> Your role at this Practice is Doula. Ask an Owner or an Admin if you need something changed.</p>
		</div>
		<section><h2>Everyone at your Practice</h2>
			<p>Each person’s role is under the name. Press a name to see more or change it.</p>
			{@render staffList()}
		</section>
		<section><h2>Invite someone</h2>{@render staffSteps()}</section>
		<section class="readers"><h2>What’s different for you</h2>
			<section><h3>You’re an Admin</h3><p>You can’t change an Owner, or make someone an Owner. Only an Owner can.</p></section>
			<section><h3>You work alone</h3><p>The list is you. It’s here for the day you bring someone in.</p></section>
		</section>
	</main>

	<!-- ───────────── B: each difference where it happens ───────────── -->
	<main class="v-b p-call wide">
		<h1>On call</h1>
		<p class="lead">See who is on call for each birth, tonight and in the weeks ahead. Nights with nobody on call stand out.</p>
		<div class="map">
			{@render screenOwner()}
			<a class="pin" style="--x:18.9%;--y:15.7%" href="#b-1" aria-label="1, Tonight">1</a>
			<a class="pin" style="--x:18.9%;--y:75.5%" href="#b-2" aria-label="2, The weeks ahead">2</a>
			<a class="pin" style="--x:45.3%;--y:4.4%" href="#b-3" aria-label="3, Add time away">3</a>
			<a class="pin" style="--x:58.4%;--y:4.4%" href="#b-4" aria-label="4, On-call rule">4</a>
		</div>
		<div class="rows">
			<section id="b-1"><div class="words"><h2><span class="n">1</span> Tonight</h2>
				<p>Each card is a birth, and the Doula to call if labor starts tonight.</p>
				<p>An orange card means nobody is on call. Press <strong>Add a Doula</strong> to pick someone.</p>
				<aside><p><strong>No Add a Doula button?</strong> Only an Owner or an Admin can fill a gap. Ask one of them.</p></aside></div>
				{@render tonightOwner()}
			</section>
			<section id="b-2"><div class="words"><h2><span class="n">2</span> The weeks ahead</h2>
				<p>Each row is a birth. The bars show who is on call and until when. The pin is the due date.</p>
				<p>A dashed box is a gap. Press it to add a Doula. Press the pencil on a bar to change its days.</p>
				<aside>
					<p><strong>Only a few births?</strong> If you’re a contractor, you see only the births you’re on.</p>
					<p><strong>No names on the bars?</strong> You’re the only Doula, so every bar is you. A dashed box is time you’re away. Press it to find a backup.</p>
				</aside></div>
				{@render weeksOwner()}
			</section>
			<section id="b-3"><div class="words"><h2><span class="n">3</span> Add time away</h2>
				<p>Press <strong>Add time away</strong> when you can’t be reached. Say when, then choose who covers.</p>
				<aside><p><strong>Asked which Doula?</strong> An Owner or an Admin can add time away for anyone.</p></aside></div>
				{@render away()}
			</section>
			<section id="b-4"><div class="words"><h2><span class="n">4</span> On-call rule</h2>
				<p>Choose when on call starts and how long it lasts. One rule covers every birth at your Practice.</p>
				<aside><p><strong>No On-call rule button?</strong> Only an Owner or an Admin can change it.</p></aside></div>
				{@render rule()}
			</section>
		</div>
		<aside class="missing"><p><strong>Is On call missing from your menu?</strong> It shows up once your Practice has its first Client.</p></aside>
	</main>

	<main class="v-b p-staff wide">
		<h1>Staff</h1>
		<p class="lead">See who works at your Practice, and invite someone new.</p>
		<aside class="missing"><p><strong>Is Staff missing from your menu?</strong> Only an Owner or an Admin has it. Ask one of them if you need something changed.</p></aside>
		<div class="rows">
			<section><div class="words"><h2>Everyone at your Practice</h2>
				<p>Each person’s role is under the name. Press a name to see more or change it.</p>
				<aside>
					<p><strong>Can’t change someone?</strong> Only an Owner can change an Owner.</p>
					<p><strong>Only you on the list?</strong> You work alone. It’s here for the day you bring someone in.</p>
				</aside></div>
				{@render staffList()}
			</section>
			<section><div class="words"><h2>Invite someone</h2>{@render staffSteps()}
				<aside><p><strong>No Owner to choose?</strong> Only an Owner can make someone an Owner.</p></aside></div>
			</section>
		</div>
	</main>

	<!-- ───────────── C: a page for each kind of reader ───────────── -->
	{#snippet chooser()}
		<fieldset class="chooser">
			<legend>Which one are you?</legend>
			<label for="r-owner">Owner or Admin</label>
			<label for="r-employee">Doula, employee</label>
			<label for="r-contractor">Doula, contractor</label>
			<label for="r-solo">I work alone</label>
		</fieldset>
	{/snippet}
	<main class="v-c p-call">
		<h1>On call</h1>
		{@render chooser()}
		<div class="r r-owner">
			<p class="lead">You see who is on call for every birth, tonight and in the weeks ahead. You can fill any gap.</p>
			{@render screenOwner()}
			<section><h2>Tonight</h2><p>Each card is a birth, and the Doula to call if labor starts tonight.</p>{@render tonightOwner()}
				<p>An orange card means nobody is on call. Press <strong>Add a Doula</strong> to pick someone.</p></section>
			<section><h2>The weeks ahead</h2><p>Each row is a birth. The bars show who is on call and until when. The pin is the due date.</p>{@render weeksOwner()}
				<p>A dashed box is a gap. Press it to add a Doula. Press the pencil on a bar to change its days.</p></section>
			<section><h2>Add time away</h2><p>Press <strong>Add time away</strong> when a Doula can’t be reached. Choose the Doula, say when, then choose who covers.</p></section>
			<section><h2>Change when on call starts</h2><p>Press <strong>On-call rule</strong>. One rule covers every birth at your Practice.</p>{@render rule()}</section>
		</div>
		<div class="r r-employee">
			<p class="lead">You see who is on call for every birth, tonight and in the weeks ahead.</p>
			<Shot isWhole name="screen-employee" alt="The On call screen as an employed Doula sees it, with every birth and no buttons to change who is on call." />
			<section><h2>Tonight</h2><p>Each card is a birth, and the Doula to call if labor starts tonight. An orange card means nobody is on call. Tell an Owner or an Admin.</p>
				<Shot name="tonight-employee" alt="Tonight. Millie Boyd: nobody on call. Casey Estrada: on call, Rowan Petrosyan." /></section>
			<section><h2>The weeks ahead</h2><p>Each row is a birth. The bars show who is on call and until when. To see only yours, press <strong>Any Doula</strong> and choose <strong>You</strong>.</p>
				<Shot name="weeks-employee" alt="Two births, Millie Boyd and Casey Estrada, with the days each Doula is on call." /></section>
			<section><h2>Add time away</h2><p>Press <strong>Add time away</strong> when you can’t be reached. Say when, then choose who covers.</p>{@render away()}</section>
		</div>
		<div class="r r-contractor">
			<p class="lead">You see the births you’re on, and who is on call for each one.</p>
			<Shot isWhole name="screen-contractor" alt="The On call screen as a contractor sees it, with one birth." />
			<section><h2>Tonight</h2><p>Each card is one of your births, and the Doula to call if labor starts tonight.</p>
				<Shot name="tonight-contractor" alt="Tonight. Morgan Grier: on call, Marisol Terrazas." /></section>
			<section><h2>The weeks ahead</h2><p>When you share a birth, the bars show whose days are whose.</p>
				<Shot name="weeks-contractor" alt="One birth, Morgan Grier, due March 20. Marisol Terrazas and Lena Vasquez share the days." /></section>
			<section><h2>Add time away</h2><p>Press <strong>Add time away</strong> when you can’t be reached. Say when, then choose who covers.</p>{@render away()}</section>
		</div>
		<div class="r r-solo">
			<p class="lead">You see the births you’re on call for tonight, and your days in the weeks ahead.</p>
			<Shot isWhole name="screen-solo" alt="The On call screen for a Doula who works alone." />
			<section><h2>Tonight</h2><p>Each card is a birth you’re on call for.</p>
				<Shot name="tonight-solo" alt="Tonight. Three births: Marguerite Ashworth, Philomena Okafor-Reyes and Tallulah Brightwater." /></section>
			<section><h2>The weeks ahead</h2><p>Each row is a birth, and each bar is your days on call. A dashed box is time you’re away. Press it to find a backup.</p>
				<Shot name="weeks-solo" alt="Philomena Okafor-Reyes, due March 6: on call to March 10, away March 11 to 13, then on call again." /></section>
			<section><h2>Add time away</h2><p>Press <strong>Add time away</strong> when you can’t be reached, and say when.</p>{@render away()}</section>
			<section><h2>Change when on call starts</h2><p>Press <strong>On-call rule</strong>. One rule covers every birth.</p>{@render rule()}</section>
		</div>
	</main>
	<main class="v-c p-staff">
		<h1>Staff</h1>
		{@render chooser()}
		<div class="r r-owner">
			<p class="lead">See who works at your Practice, and invite someone new.</p>
			<section><h2>Everyone at your Practice</h2><p>Each person’s role is under the name. Press a name to see more or change it. Only an Owner can change an Owner.</p>{@render staffList()}</section>
			<section><h2>Invite someone</h2>{@render staffSteps()}</section>
		</div>
		<div class="r r-employee r-contractor">
			<p class="lead">Staff isn’t in your menu. Only an Owner or an Admin has it.</p>
			<p>Ask one of them if you need something changed.</p>
		</div>
		<div class="r r-solo">
			<p class="lead">The list is you. It’s here for the day you bring someone in.</p>
			<Shot name="staff-solo" alt="The Staff list with one person, Maya Okonkwo: Owner, Admin and Doula." />
			<section><h2>Invite someone</h2>{@render staffSteps()}</section>
		</div>
	</main>
	</div>

	<!-- the readers' radios, which version C's four choices press -->
	<div class="hidden-radios">
		<input type="radio" name="r" id="r-owner" checked /><input type="radio" name="r" id="r-employee" /><input type="radio" name="r" id="r-contractor" /><input type="radio" name="r" id="r-solo" />
	</div>
	<form class="bar" aria-label="Prototype">
		<span class="set"><label><input type="radio" name="v" id="v-a" checked /><span><b>A</b><i> Your part at the end</i></span></label><label><input type="radio" name="v" id="v-b" /><span><b>B</b><i> Said where it differs</i></span></label><label><input type="radio" name="v" id="v-c" /><span><b>C</b><i> A page for each reader</i></span></label></span>
		<span class="set"><label><input type="radio" name="p" id="p-call" checked /><span>On call</span></label><label><input type="radio" name="p" id="p-staff" /><span>Staff</span></label></span>
		<label class="phone"><input type="checkbox" id="narrow" /><span>Phone width</span></label>
	</form>
</div>

<style>
	.prototype { padding-block-end: 9rem; }
	main { display: none; }
	.prototype:has(#v-a:checked):has(#p-call:checked) main.v-a.p-call,
	.prototype:has(#v-a:checked):has(#p-staff:checked) main.v-a.p-staff,
	.prototype:has(#v-b:checked):has(#p-call:checked) main.v-b.p-call,
	.prototype:has(#v-b:checked):has(#p-staff:checked) main.v-b.p-staff,
	.prototype:has(#v-c:checked):has(#p-call:checked) main.v-c.p-call,
	.prototype:has(#v-c:checked):has(#p-staff:checked) main.v-c.p-staff { display: flex; }
	.r { display: none; }
	.prototype:has(#r-owner:checked) .r-owner,
	.prototype:has(#r-employee:checked) .r-employee,
	.prototype:has(#r-contractor:checked) .r-contractor,
	.prototype:has(#r-solo:checked) .r-solo { display: flex; }

	.frame { container-type: inline-size; margin-inline: auto; }
	.prototype:has(#narrow:checked) .frame { max-inline-size: 320px; outline: 1px dashed var(--color-outline); }

	main, .r { flex-direction: column; gap: var(--space-8); }
	main {
		--col: 44rem;
		padding-block: var(--space-10) var(--space-12);
		padding-inline: max(var(--space-4), (100% - var(--col)) / 2);
	}
	main.wide { --col: 68rem; }
	main section { display: flex; flex-direction: column; gap: var(--space-4); scroll-margin-block-start: var(--space-6); }
	h1 { font-size: clamp(2.2rem, 1.7rem + 2.2cqi, 3.5rem); font-weight: var(--text-display-weight); line-height: 1.1; letter-spacing: -0.035em; }
	h2 { font-size: var(--text-heading-size); font-weight: var(--text-heading-weight); line-height: var(--text-heading-leading); }
	h3 { font-size: var(--text-subheading-size); font-weight: var(--text-subheading-weight); line-height: var(--text-subheading-leading); }
	p, ol, ul { max-inline-size: var(--measure); }
	main a { color: var(--color-primary); }
	.lead { font-size: var(--text-subheading-size); line-height: 1.5; }
	ol li + li { margin-block-start: var(--space-2); }

	.who, aside { display: flex; flex-direction: column; gap: var(--space-3); padding: var(--space-4) var(--space-5); border-radius: var(--radius-card); background: var(--color-surface-bright); }
	.who ul { padding-inline-start: 1.25rem; }
	.who li { padding-block: var(--space-1); }
	aside { background: var(--color-primary-container); }
	.readers { padding-block-start: var(--space-8); border-block-start: 1px solid var(--color-outline-variant); }
	.readers > section { padding: var(--space-5); border-radius: var(--radius-card); background: var(--color-surface-bright); }
	.readers > section:target { outline: 3px solid var(--color-primary); }

	.map { position: relative; }
	.pin, .n { display: inline-grid; place-items: center; inline-size: 1.9rem; block-size: 1.9rem; border-radius: 50%; background: var(--color-on-surface); color: var(--color-surface); font-size: 1rem; font-weight: 700; line-height: 1; text-decoration: none; }
	main a.pin { position: absolute; inset-inline-start: var(--x); inset-block-start: var(--y); translate: -50% -50%; color: var(--color-surface); box-shadow: 0 0 0 2px var(--color-surface); }
	@container (inline-size < 40rem) { main a.pin { inline-size: 1.4rem; block-size: 1.4rem; font-size: 0.8rem; } }
	.n { vertical-align: 0.1em; margin-inline-end: var(--space-1); }
	.rows { display: flex; flex-direction: column; gap: var(--space-12); }
	.rows > section { flex-flow: row wrap; gap: var(--space-5) var(--space-10); align-items: flex-start; }
	.rows > section > :global(*) { flex: 1 1 min(100%, 24rem); }
	.words { display: flex; flex-direction: column; gap: var(--space-4); }

	.chooser { border: 0; padding: 0; margin: 0; display: flex; flex-wrap: wrap; gap: var(--space-2); }
	.chooser legend { padding: 0; margin-block-end: var(--space-3); font-weight: 600; }
	.chooser label { padding: var(--space-3) var(--space-4); border-radius: 999px; background: var(--color-surface-bright); color: var(--color-primary); font-weight: 600; cursor: pointer; }
	.prototype:has(#r-owner:checked) [for='r-owner'], .prototype:has(#r-employee:checked) [for='r-employee'],
	.prototype:has(#r-contractor:checked) [for='r-contractor'], .prototype:has(#r-solo:checked) [for='r-solo'] { background: var(--color-primary); color: var(--color-on-primary); }

	.hidden-radios { position: fixed; inset-block-end: 0; inset-inline-start: 0; opacity: 0; pointer-events: none; }
	.bar { position: fixed; z-index: 9; inset-block-end: 0.75rem; inset-inline: 0; margin-inline: auto; inline-size: fit-content; max-inline-size: calc(100% - 1rem); display: flex; flex-wrap: wrap; justify-content: center; gap: 0.35rem 1rem; padding: 0.5rem 0.75rem; border-radius: 1rem; background: #111; color: #fff; font-size: 0.9rem; box-shadow: 0 4px 20px rgb(0 0 0 / 0.4); }
	.set { display: inline-flex; gap: 0.25rem; }
	.bar label { position: relative; cursor: pointer; }
	.bar input { position: absolute; opacity: 0; }
	.bar label > span { display: block; padding: 0.4rem 0.7rem; border-radius: 0.6rem; }
	.bar i { font-style: normal; }
	.bar input:checked + span { background: #fff; color: #111; }
	.bar input:focus-visible + span { outline: 2px solid #f9c; }
	@media (width < 44rem) { .bar i { display: none; } .bar { font-size: 0.8rem; } }
</style>
