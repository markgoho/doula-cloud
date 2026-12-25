<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { CheckRead } from '../checkRead.svelte.ts';
	import {
		arrivalLabel,
		modeLabel,
		outboxLabel,
		readSystem,
		refusalBreakdown,
		refusalTotal,
		routeLabel,
		typeArrivalLabel,
		undeliveredLabel,
		type System
	} from '../system.ts';
	import { sentAt } from '../feedback.ts';
	import Heading from '$ui/atoms/Heading.svelte';
	import Link from '$ui/atoms/Link.svelte';
	import DataTable from '$ui/organisms/DataTable.svelte';
	import ErrorSummary from '$ui/molecules/ErrorSummary.svelte';
	import SummaryList from '$ui/molecules/SummaryList.svelte';

	let { onsignedout, fetcher = fetch }: { onsignedout: () => void; fetcher?: typeof fetch } = $props();

	const check = new CheckRead<System>(() => onsignedout());
	const read = $derived(check.value);

	const NOT_READ = 'Stripe did not answer';

	const refused = (refusals: System['webhooks'][number]['refusals']) =>
		refusalTotal(refusals) > 0 ? `${refusalTotal(refusals)} (${refusalBreakdown(refusals)})` : String(refusalTotal(refusals));

	onMount(() => check.load(() => readSystem(fetcher)));
</script>

<ErrorSummary errors={check.errors} />

{#if read}
	<stack-l>
		<section>
			<stack-l>
				<Heading level={2} text="Stripe" />
				<SummaryList
					rows={[
						{ label: 'Mode', value: modeLabel(read.stripe.mode) },
						{ label: 'Platform account', value: read.stripe.platformAccountId ?? NOT_READ },
						{
							label: 'Events Stripe could not deliver in the last 7 days',
							value: read.stripe.undelivered ? undeliveredLabel(read.stripe.undelivered) : NOT_READ
						}
					]}
				/>
			</stack-l>
		</section>

		<section>
			<stack-l>
				<Heading level={2} text="Webhooks" />
				<DataTable
					caption="Each route’s last arrival and its refusals in the last 7 days"
					emptyMessage=""
					columns={[
						{ label: 'Route', accessor: (route) => routeLabel(route.route) },
						{ label: 'Last arrival', accessor: (route) => arrivalLabel(route.lastArrivalAt) },
						{ label: 'Refused', accessor: (route) => refused(route.refusals) }
					]}
					rows={read.webhooks}
				/>
			</stack-l>
		</section>

		<section>
			<stack-l>
				<Heading level={2} text="Stripe event types" />
				<DataTable
					caption="The last arrival of each event type DoulaCloud handles"
					emptyMessage=""
					columns={[
						{ label: 'Event type', accessor: (event) => event.type },
						{ label: 'Route', accessor: (event) => routeLabel(event.route) },
						{ label: 'Last arrival', accessor: (event) => typeArrivalLabel(event.lastArrivalAt) }
					]}
					rows={read.eventTypes}
				/>
			</stack-l>
		</section>

		<section>
			<stack-l>
				<Heading level={2} text="Outboxes" />
				<DataTable
					caption="Rows waiting, sent, skipped with nothing to send, and failed for good"
					emptyMessage=""
					columns={[
						{ label: 'Outbox', accessor: (outbox) => outboxLabel(outbox.name) },
						{ label: 'Pending', accessor: (outbox) => String(outbox.pending), numeric: true },
						{ label: 'Sent', accessor: (outbox) => String(outbox.sent), numeric: true },
						{ label: 'Skipped', accessor: (outbox) => String(outbox.skipped), numeric: true },
						{ label: 'Dead-lettered', accessor: (outbox) => String(outbox.deadLettered), numeric: true },
						{ label: 'Bounced', accessor: (outbox) => String(outbox.bounced), numeric: true },
						{ label: 'Marked as spam', accessor: (outbox) => String(outbox.complained), numeric: true },
						{ label: 'Oldest due', accessor: (outbox) => (outbox.oldestDueAt ? sentAt(outbox.oldestDueAt) : 'None due') }
					]}
					rows={read.outboxes}
				/>
				<Link href={resolve('/system/outbox-failures')} label="Failed outbox rows" />
			</stack-l>
		</section>

		<section>
			<stack-l>
				<Heading level={2} text="Signup gate" />
				{#if read.signup.gate.openedAt}
					<p>
						Open since {sentAt(read.signup.gate.openedAt)}{read.signup.gate.openedBy
							? `, opened by ${read.signup.gate.openedBy}`
							: ''}.
					</p>
				{:else}
					<p>Closed. Only an address on the allowlist can create a Practice.</p>
				{/if}
			</stack-l>
		</section>

		<section>
			<stack-l>
				<Heading level={2} text="Signup allowlist" />
				{#if read.signup.allowlist.items.length === 0}
					<p>No address is on the allowlist.</p>
				{:else}
					{#if read.signup.allowlist.total > read.signup.allowlist.items.length}
						<p>The newest {read.signup.allowlist.items.length} of {read.signup.allowlist.total} addresses.</p>
					{/if}
					<DataTable
						caption="Addresses that can create a Practice while the gate is closed"
						emptyMessage=""
						columns={[
							{ label: 'Address', accessor: (item) => item.address },
							{ label: 'For a test Practice', accessor: (item) => (item.forTesting ? 'Yes' : 'No') },
							{ label: 'Added', accessor: (item) => sentAt(item.addedAt) },
							{ label: 'Added by', accessor: (item) => item.addedBy ?? 'Not recorded' }
						]}
						rows={read.signup.allowlist.items}
					/>
				{/if}
			</stack-l>
		</section>
	</stack-l>
{/if}
