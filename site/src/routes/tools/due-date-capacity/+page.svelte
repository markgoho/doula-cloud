<!--
/tools/due-date-capacity (#3092, ADR-0069): which months are full, from a
doula's due dates and the births she takes a month. Copy, and the source of
each fact: docs/copy/due-date-capacity.md.

The worked example is plain HTML and reads with the script off. The planner
under it is added by script and reads the same capacity.ts.
-->
<script lang="ts">
	import Notice from '$ui/atoms/Notice.svelte';
	import PageSection from '#lib/components/PageSection.svelte';
	import SearchPageFrame from '#lib/components/SearchPageFrame.svelte';
	import WaitlistCard from '#lib/components/WaitlistCard.svelte';
	import { PRODUCT_NAME } from '#lib/product.js';
	import { WAITLIST_FORM_ACTION } from '#lib/waitlist.js';
	import {
		DEFAULT_WINDOW,
		EXAMPLE_BIRTHS_PER_MONTH,
		exampleDueDates,
		formatDate,
		formatDayOfMonth,
		planMonths,
		windowFor
	} from './capacity.js';
	import MonthTable from './MonthTable.svelte';
	import Planner from './Planner.svelte';
	import page from './search.js';

	const example = exampleDueDates();
	const exampleMonths = planMonths(example, DEFAULT_WINDOW, EXAMPLE_BIRTHS_PER_MONTH);
</script>

<SearchPageFrame {page}>
	<p>
		Put in your clients' due dates and how many births you take a month. You'll see which months could be
		full. The planner can't say when any one baby will come.
	</p>

	<Notice variant="info" message="Nothing you type in the planner leaves your browser." />

	<PageSection heading="An example">
		<p>
			Say you take {EXAMPLE_BIRTHS_PER_MONTH} births a month and have four clients due in the spring of 2027.
			Each client could give birth from {DEFAULT_WINDOW.weeksBefore} weeks before the due date up to
			{DEFAULT_WINDOW.weeksAfter} weeks after it. I call that the window.
		</p>
		<ul class="prose-list">
			{#each example as due (formatDate(due))}
				{@const window = windowFor(due, DEFAULT_WINDOW)}
				<li>
					Due {formatDate(due)}, window {formatDayOfMonth(window.start)} to {formatDayOfMonth(window.end)}
				</li>
			{/each}
		</ul>
		<MonthTable months={exampleMonths} birthsPerMonth={EXAMPLE_BIRTHS_PER_MONTH} caption="Clients who could give birth each month" />
		<p>
			March and April are full, because {EXAMPLE_BIRTHS_PER_MONTH} windows touch each of them. Another client
			whose window touches either month would put you over.
		</p>
	</PageSection>

	<PageSection heading="Try your own due dates">
		<Planner />
	</PageSection>

	<PageSection heading="How the months are counted">
		<p>
			A client counts in every month the window touches. If a window runs from February 11 to March 17,
			that client counts in February and in March. So each number is how many clients could give birth in
			that month, not how many will.
		</p>
		<p>
			A month is Full when its number matches the births you take, and Over when the number is higher.
		</p>
	</PageSection>

	<PageSection heading="Where the window comes from">
		<p>
			I start with 3 weeks before the due date and end 2 weeks after it, the day before the 2 weeks are up.
			That is 37 weeks 0 days through 41 weeks 6 days of pregnancy. Until 2013 the American College of
			Obstetricians and Gynecologists and the Society for Maternal-Fetal Medicine called that whole stretch
			term. Now they split it into early, full and late term.
		</p>
		<p>You can change the weeks to match how you work.</p>
	</PageSection>

	<PageSection heading="Babies come outside the window">
		<p>
			About 1 in 10 births in the United States in 2023 came before 37 weeks, so some babies will arrive
			before any window starts.
		</p>
	</PageSection>

	<PageSection heading="See which days nobody is on call">
		<p>
			A full month is easier with a backup. In {PRODUCT_NAME}, each birth shows who's on call and which days nobody is, so you know where you need one.
			<a href="/doula-on-call-schedule">On call and backups</a>
		</p>
		<p>
			I'm Mark, and I'm building {PRODUCT_NAME}. It's software for running a doula practice, and it opens in
			January 2027. Put your name down and I'll write to you when it opens.
		</p>
	</PageSection>

	<WaitlistCard action={WAITLIST_FORM_ACTION} />
</SearchPageFrame>
