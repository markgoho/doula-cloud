<!--
The on-call job page (#3089, ADR-0069). Copy word for word from
docs/copy/doula-on-call-schedule.md, which carries each fact and where it
was read on trunk.

The waitlist card is the home page's own, unchanged: DoulaCloud opens in
January 2027, so the page asks for nothing else.
-->
<script lang="ts">
	import PageSection from '#lib/components/PageSection.svelte';
	import SearchPageFrame from '#lib/components/SearchPageFrame.svelte';
	import WaitlistCard from '#lib/components/WaitlistCard.svelte';
	import { WAITLIST_FORM_ACTION } from '#lib/waitlist.js';
	import page from './search.js';
</script>

<SearchPageFrame {page}>
	<p>
		If you run a team of doulas, each birth needs someone on call, and someone to back that doula up.
		DoulaCloud keeps that list and shows you the days nobody is on call.
	</p>
	<p>
		DoulaCloud opens in January 2027, so you can't use it yet. The last section is how to hear when it
		does.
	</p>

	<PageSection heading="Who is on call">
		<p>
			One screen, called Who is on call, lists the births in your practice. Each birth says Covered or
			Needs cover.
		</p>
		<p>
			Under a birth that needs cover, it lists the days nobody is on call, by date. A birth with no
			doula on it yet is listed too.
		</p>
		<p>
			You can look at tonight, this week, the next 7 days, the next 30 days, or days you choose. You
			can narrow the list to births that need cover, or to one doula.
		</p>
	</PageSection>

	<PageSection heading="Set a primary and a backup">
		<p>
			On a birth, an owner or an admin sets the days each doula is on call. A doula with no days set is
			on call for the whole on-call window, which is the stretch of days when a doula can be reached
			for that birth.
		</p>
		<p>
			To make one doula the primary and another the backup, set the primary's days to end on a day and
			the backup's to start on the next one. If the two don't meet, the days between them show as
			nobody on call.
		</p>
		<p>
			Your practice sets when the window starts, either at a week of pregnancy or on the day a doula
			takes the birth. It ends on the day the pregnancy ended, or on the due date plus the days you
			allow.
		</p>
	</PageSection>

	<PageSection heading="When a doula can't be reached">
		<p>
			Say a doula on a birth will be at a wedding four hours away on Saturday night. Record those
			hours as a coverage gap, which is a stretch of hours inside the window when one doula can't be
			reached.
		</p>
		<p>
			You can name a covering doula, who has to be on that birth already, or leave it open. A gap with
			nobody covering is listed on the roster as "nobody covering", and your practice's owners and
			admins get a notification.
		</p>
		<p>
			An owner or an admin records a gap for any doula on the birth. If you're a doula, you record one
			for yourself.
		</p>
	</PageSection>

	<PageSection heading="What it doesn't do">
		<p>
			DoulaCloud doesn't find a backup. It doesn't send one to a birth, and it doesn't tell a backup
			that the primary can't be reached. It shows you a day with nobody on call when you open the
			roster, and you ask someone yourself.
		</p>
		<p>It covers births only. Postpartum care has no on-call days.</p>
	</PageSection>

	<PageSection heading="Hear when DoulaCloud opens">
		<p>DoulaCloud opens in January 2027. Put your name down and I'll write to you when it does.</p>
		<WaitlistCard action={WAITLIST_FORM_ACTION} />
	</PageSection>
</SearchPageFrame>
