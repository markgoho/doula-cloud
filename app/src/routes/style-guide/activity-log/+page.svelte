<script lang="ts">
	import ActivityLog, { type ActivityLogLine } from '#lib/components/molecules/ActivityLog.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Text from '#lib/components/atoms/Text.svelte';

	const now = Date.now();
	const hoursAgo = (hours: number) => new Date(now - hours * 3_600_000).toISOString();

	const lines: ActivityLogLine[] = [
		{ at: hoursAgo(1), icon: 'receipt', text: 'Invoice paid: $450.00', who: 'Camille Boyd' },
		{ at: hoursAgo(3), icon: 'handshake', text: 'Offer sent to Lena Vasquez', who: 'Renata Alvarez' },
		{ at: hoursAgo(30), icon: 'signature', text: 'Contract signed by the Client', who: 'Camille Boyd' },
		{
			at: hoursAgo(26),
			icon: 'pencil-simple',
			text: 'Answers changed: Allergies, Birth setting, Care provider and 3 more',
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
		{ at: hoursAgo(24 * 20), icon: 'calendar-blank', text: 'Visit added for the Client', who: 'Maya Torres' },
		{ at: hoursAgo(24 * 400), icon: 'notebook', text: 'Birth outcome corrected: Birth, Nov 3 to Loss, Nov 3, with a note a Doula wrote for the Practice', who: 'Maya Torres' }
	];
</script>

<stack-l space="var(--space-6)">
	<Heading level={2} variant="section" text="Activity log" />
	<Text
		text="A record's history as ruled lines under a heading for each day, not a table. Each line is an icon, what happened, and at its end, quiet, who and the time; on a narrow screen who and the time wrap under the sentence. A line that counts what it did not name opens to name every one."
		tone="variant"
	/>

	<stack-l space="var(--space-4)">
		<h2>Across days and a year</h2>
		<ActivityLog {lines} timeZone="America/New_York" />
	</stack-l>

	<stack-l space="var(--space-4)">
		<h2>Narrowed by kind</h2>
		<ActivityLog
			lines={lines.slice(0, 2)}
			timeZone="America/New_York"
			kinds={{
				current: 'money',
				options: [
					{ kind: '', label: 'Everything', href: '#all' },
					{ kind: 'money', label: 'Money', href: '#money' },
					{ kind: 'visits', label: 'Visits', href: '#visits' },
					{ kind: 'messages', label: 'Messages', href: '#messages' }
				]
			}}
		/>
	</stack-l>

	<stack-l space="var(--space-4)">
		<h2>Read a page at a time</h2>
		<ActivityLog
			lines={lines.slice(0, 2)}
			timeZone="America/New_York"
			more={{ hasMore: true, isLoading: false, error: 'Failed to load more activity', onLoadMore: () => {} }}
		/>
	</stack-l>

	<stack-l space="var(--space-4)">
		<h2>One line</h2>
		<ActivityLog lines={lines.slice(0, 1)} timeZone="America/New_York" />
	</stack-l>
</stack-l>
