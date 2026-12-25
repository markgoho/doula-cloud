<script lang="ts">
	import type { ActivityEntryView } from '#lib/activityEntry.js';
	import { historyEntries } from '#lib/historyEntries.js';
	import ActivityDays from '#lib/components/molecules/ActivityDays.svelte';
	import ActivityEntries from '#lib/components/molecules/ActivityEntries.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Text from '#lib/components/atoms/Text.svelte';

	const at = '2026-12-16T14:40:00Z';
	const href = '#opens';

	const entries: ActivityEntryView[] = [
		{
			id: 'moved',
			at,
			icon: 'calendar-blank',
			title: 'Visit moved',
			href,
			subject: 'Persephone Adeyemi-Wollstonecraft',
			value: { was: 'Dec 17, 1:00pm', now: 'Dec 18, 10:00am' },
			meta: 'https://portal.highland-midwifery-group.example.org/referrals/2027/persephone, 9:40am',
			isSmall: false,
			isAlarm: false
		},
		{
			id: 'failed',
			at,
			icon: 'warning',
			title: 'Payment failed',
			href,
			subject: 'Quinn Estrada',
			value: { fact: '$1,000.00, by card' },
			meta: 'DoulaCloud, 8:52am',
			isSmall: false,
			isAlarm: true
		},
		{
			id: 'declined',
			at,
			icon: 'handshake',
			title: 'Offer declined',
			href,
			subject: 'Tamsin Reyes',
			value: {
				typed:
					'I am already on call for two births that month, and the second is a planned home birth an hour south of the city. If either one runs long, Tamsin would be the one who goes without.\n\nMy backup is away until the ninth, and her backup is on the other birth, so nobody could take over from me in the night. The details are at https://example.org/calendars/november-2027/on-call-and-backup-arrangements-for-the-whole-team if you want to check them first. Ask me again for anything from mid-February on.'
			},
			meta: 'Fern Abernathy, 8:40am',
			isSmall: false,
			isAlarm: false
		},
		{
			id: 'declined-short',
			at,
			icon: 'handshake',
			title: 'Offer declined',
			href,
			subject: 'Tamsin Reyes',
			value: { typed: 'I am away that week' },
			meta: 'Yolanda Pruitt, 8:31am',
			isSmall: false,
			isAlarm: false
		},
		{
			id: 'notes-1',
			at,
			icon: 'notebook',
			title: 'Visit notes changed 3 times',
			href,
			meta: 'Imogen Achterberg, 1:30pm',
			isSmall: true,
			isAlarm: false
		},
		{
			id: 'notes-2',
			at,
			icon: 'clipboard-text',
			title: 'Care Plan changed',
			href,
			meta: 'Joss Adeyemi, 8:20am',
			isSmall: true,
			isAlarm: false
		},
		{
			id: 'downloaded',
			at,
			icon: 'users',
			title: 'Clients downloaded',
			value: { fact: '16 Clients: who owe money' },
			meta: 'Dee Whitlock, 2:44pm',
			isSmall: false,
			isAlarm: false
		}
	];

	const now = Date.now();
	const hoursAgo = (hours: number) => new Date(now - hours * 3_600_000).toISOString();
	const zone = 'America/New_York';
	const history = historyEntries(
		[
			{ at: hoursAgo(1), icon: 'receipt', title: 'Invoice paid', who: 'Camille Boyd' },
			{
				at: hoursAgo(26),
				icon: 'pencil-simple',
				title: 'Answers changed: Allergies, Birth setting, Care provider and 3 more',
				who: 'Renata Alvarez',
				lists: [
					{
						summary: 'All 6 answers changed',
						items: [
							'Allergies',
							'Birth setting',
							'Care provider',
							'Consents to photos at the birth, including of the newborn in the first hour',
							'Pronouns',
							'Support people'
						]
					}
				]
			},
			{ at: hoursAgo(24 * 400), icon: 'notebook', title: 'Birth outcome corrected: Birth, Nov 3 to Loss, Nov 3', who: 'Maya Torres' }
		],
		zone
	);
</script>

<stack-l space="var(--space-6)">
	<Heading level={2} variant="section" text="Activity entries" />
	<Text
		text="What happened, whom it concerns, the value, then who and when, each under the one before. A title that opens something is underlined and its icon sits in a filled circle; one that only happened is plain, with a bare icon. Words a person typed are body text at every size, four lines of them until opened."
		tone="variant"
	/>

	<stack-l space="var(--space-4)">
		<h2>Stacked, every entry the same size</h2>
		<ActivityEntries {entries} />
	</stack-l>

	<stack-l space="var(--space-4)">
		<h2>Moments, small edits folded</h2>
		<ActivityEntries {entries} size="moments" folds />
	</stack-l>

	<stack-l space="var(--space-4)">
		<h2>Moments in a row, as a Client's latest three</h2>
		<ActivityEntries entries={entries.filter((_, index) => [0, 1, 2].includes(index))} size="moments" arrangement="row" />
	</stack-l>

	<stack-l space="var(--space-4)">
		<h2>Activity days, a record's history read a page at a time</h2>
		<ActivityDays entries={history} timeZone={zone} more={{ hasMore: true, isLoading: false, error: "We couldn't load more activity.", onLoadMore: () => {} }} />
	</stack-l>
</stack-l>
