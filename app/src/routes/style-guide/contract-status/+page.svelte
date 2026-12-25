<script lang="ts">
	import ContractStatus from '#lib/components/molecules/ContractStatus.svelte';

	const clientName = 'Oluwaseun Adebayo-Montgomery Fitzwilliam';
	const sent = { at: '2026-08-12T15:00:00Z', by: 'Anne-Marie Ochieng-Whitfield' };
	const signed = { at: '2026-08-14T20:12:00Z', by: clientName };
	const request = {
		id: 'request-1',
		requestedBy: 'staff-2',
		requestedByName: 'Priyanka Venkataraman-Solberg',
		reason: 'The Client moved to a hospital outside our service area and asked to end the agreement.',
		status: 'open' as const,
		createdAt: '2026-08-20T00:00:00Z'
	};
</script>

<stack-l space="var(--space-6)">
	<h1>Contract status</h1>

	<!--
		No hostile value exists for this component (ADR-0025): it takes a
		status and a few stamps, not free text, so its longest realistic value
		is the longest of the sections below. The stamps carry a person's
		name, so the sections give the longest a roster holds.
	-->

	<section>
		<h2>Draft</h2>
		<ContractStatus
			timeZone="America/New_York"
			{clientName}
			status="draft"
			hasSignedPdf={false}
			price="$12,620.00"
			rows={[
				{ label: 'Postpartum hours, daytime', value: '120.25 hours at $45.00 an hour' },
				{ label: 'Postpartum hours, overnight', value: '104 hours at $55.00 an hour' }
			]}
		/>
	</section>

	<section>
		<h2>Draft, beside an earlier signed-and-voided Contract (#1229) &mdash; the PDF is named as the earlier Contract's</h2>
		<ContractStatus timeZone="America/New_York" {clientName} status="draft" hasSignedPdf onDownloadPdf={async () => {}} />
	</section>

	<section>
		<h2>Sent, not signed &mdash; the latest send, the first one, and Send a reminder</h2>
		<ContractStatus
			timeZone="America/New_York"
			{clientName}
			status="sent"
			hasSignedPdf={false}
			{sent}
			reminded={{ at: '2026-08-16T15:00:00Z', by: 'Priyanka Venkataraman-Solberg', delivery: 'queued' }}
			price="$12,620.00"
			onRemind={async () => {}}
		/>
	</section>

	<section>
		<h2>Signed, seen by an Owner or Admin &mdash; download, and Void as the last act</h2>
		<ContractStatus
			timeZone="America/New_York"
			{clientName}
			status="signed"
			hasSignedPdf
			amountChangedAt="2026-08-19T00:00:00Z"
			{sent}
			{signed}
			price="$12,620.00"
			onVoid={async () => {}}
			onDownloadPdf={async () => {}}
		/>
	</section>

	<section>
		<h2>Signed, a contractor's own fee and terms</h2>
		<ContractStatus
			timeZone="America/New_York"
			{clientName}
			status="signed"
			hasSignedPdf
			{sent}
			{signed}
			rows={[
				{ label: 'Your fee', value: '$12,620.00, the fee you accepted on Jul 22, 2026' },
				{ label: 'Your terms', value: 'Paid within 30 days of the birth, in two parts.' }
			]}
			onRequestVoid={async () => {}}
		/>
	</section>

	<section>
		<h2>Signed with a void request open &mdash; the request first, both answers beside it</h2>
		<ContractStatus
			timeZone="America/New_York"
			{clientName}
			status="signed"
			hasSignedPdf
			{sent}
			{signed}
			voidRequests={[request]}
			price="$12,620.00"
			onVoid={async () => {}}
			onDeclineVoidRequest={async () => {}}
		/>
	</section>

	<section>
		<h2>Voided, the terminal state &mdash; the agreement is over, the copy of it is not</h2>
		<ContractStatus
			timeZone="America/New_York"
			{clientName}
			status="voided"
			hasSignedPdf
			{sent}
			{signed}
			voided={{ at: '2026-11-09T15:00:00Z', by: 'Anne-Marie Ochieng-Whitfield' }}
			onDownloadPdf={async () => {}}
		/>
	</section>
</stack-l>
