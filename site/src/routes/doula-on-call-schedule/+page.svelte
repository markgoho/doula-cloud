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
		Each birth needs someone on call and someone to back that doula up. In DoulaCloud you set who is
		on call and who is the backup for each birth. Any day nobody is on call shows up on one screen.
	</p>
	<p>DoulaCloud opens in January 2027, so you can't try this yet.</p>

	<PageSection heading="Seeing who is on call">
		<p>
			The On call screen shows each birth in your practice across the days, and who's on call. A
			birth with no doula on it yet shows there too, with nobody on call.
		</p>
		<p>
			On days nobody is on call, an owner or an admin can press Add a Doula.
			In a solo practice, days you're away say Find a backup.
		</p>
		<p>
			Look at tonight, the next 7 days, or days you pick, and filter to births that need cover or to
			one doula.
		</p>
	</PageSection>

	<PageSection heading="Setting a primary and a backup">
		<p>
			On a birth, an owner or an admin sets which days each doula is on call. A doula with no days set
			is on call for the whole on-call window, meaning the days a doula can be reached for that birth.
		</p>
		<p>
			For a primary and a backup, end the primary's days on one day and start the backup's on the next.
			If the two don't meet, the days in between show as nobody on call.
		</p>
		<p>
			Your practice chooses when the window starts, either at a week of pregnancy or on the day a doula
			takes the birth. The window ends on the day the pregnancy ended, or on the due date plus the days
			you allow.
		</p>
	</PageSection>

	<PageSection heading="When a doula can't be reached">
		<p>
			Say one of your doulas is at a wedding four hours away on Saturday night. Record those hours
			with Add time away. Time away is the stretch of hours inside the window when that doula
			can't be reached.
		</p>
		<p>
			You can pick a covering doula who is already on that birth, or leave it open. If you leave
			it open, it says "Nobody covering" and your practice's owners and admins get an email saying
			a birth needs on-call cover, with a link to the screen.
		</p>
		<p>
			Owners and admins can record time away for any doula on the birth. If you're a doula, you
			can record your own.
		</p>
	</PageSection>

	<PageSection heading="When two doulas share clients">
		<p>
			Say you and another doula in your practice are both on each birth. You could be on call through
			March 10, and the other doula from March 11 on.
		</p>
		<p>
			On the On call screen, you can each see who's on call tonight and whose days come next.
		</p>
		<p>
			The two of you can also alternate nights or weeks. An owner or an admin picks who goes first,
			and DoulaCloud fills in the days to the end of the window. An owner or an admin can change
			any of those days later.
		</p>
		<p>
			Your practice picks what time the next doula takes over. If you pick 8am, whoever has Monday
			night is on call from 8am Monday to 8am Tuesday.
		</p>
		<p>
			If one night doesn't work for you, record it with Add time away and pick the other doula to
			cover.
		</p>
	</PageSection>

	<PageSection heading="What's still up to you">
		<p>
			Finding a backup is up to you. DoulaCloud won't pick one, and naming a covering doula sends
			that doula no email. To bring someone new onto a birth, an owner or an admin presses Add a
			Doula, which puts a doula on call or sends a contractor an offer.
		</p>
		<p>
			If the primary's and the backup's days don't meet, no email goes out. You'd see the missing
			day when you open the On call screen.
		</p>
		<p>This is for births. Postpartum care has no on-call days.</p>
	</PageSection>

	<PageSection heading="Get an email when DoulaCloud opens">
		<p>Put your name down below and I'll write to you when it's open.</p>
		<WaitlistCard action={WAITLIST_FORM_ACTION} />
	</PageSection>
</SearchPageFrame>
