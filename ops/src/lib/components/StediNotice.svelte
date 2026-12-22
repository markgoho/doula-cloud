<script lang="ts">
	import Button from '$ui/atoms/Button.svelte';
	import Heading from '$ui/atoms/Heading.svelte';
	import Link from '$ui/atoms/Link.svelte';
	import ErrorSummary from '$ui/molecules/ErrorSummary.svelte';
	import SummaryList from '$ui/molecules/SummaryList.svelte';
	import { CheckAct } from '../checkAct.svelte.ts';
	import {
		CHANGE_LABELS,
		noticeEmail,
		recordNoticeSent,
		type ClearinghouseNotice,
		type ClearinghouseNoticeSent
	} from '../clearinghouseNotices.ts';
	import { newYorkDay } from '../dates.ts';
	import { practiceLabel } from '../practices.ts';

	let {
		notice,
		onsignedout,
		fetcher = fetch
	}: { notice: ClearinghouseNotice; onsignedout: () => void; fetcher?: typeof fetch } = $props();

	const act = new CheckAct<ClearinghouseNoticeSent>({ onsignedout: () => onsignedout() });
	const name = $derived(practiceLabel({ name: notice.practiceName, forTesting: notice.forTesting }));
	const headingId = $props.id();

	async function record(event: SubmitEvent) {
		event.preventDefault();
		await act.run((key) => recordNoticeSent(notice, key, fetcher));
	}
</script>

{#if act.value}
	<stack-l role="status">
		<Heading level={2} variant="card" text="Notice recorded as sent" focusOnAppearing />
		<SummaryList
			rows={[
				{ label: 'Practice', value: name },
				{ label: 'Sent', value: newYorkDay(act.value.sentAt) }
			]}
		/>
	</stack-l>
{:else}
	<stack-l>
		<ErrorSummary errors={act.errors} />
		<div id={headingId}><Heading level={2} variant="card" text={name} /></div>
		<SummaryList
			rows={[
				{ label: CHANGE_LABELS[notice.change], value: newYorkDay(notice.changedAt) },
				{ label: 'To', value: notice.to },
				{ label: 'Cc', value: notice.copyTo },
				{ label: 'Subject', value: notice.subject }
			]}
		/>
		<div class="body">{notice.body}</div>
		<Link variant="outline" icon="envelope-simple" href={noticeEmail(notice)} label="Open the email" describedBy={headingId} />
		<form novalidate onsubmit={record}>
			<Button label="Record as sent" describedBy={headingId} type="submit" loading={act.isSending} />
		</form>
	</stack-l>
{/if}

<style>
	@layer components {
		.body {
			max-inline-size: var(--measure);
			padding: var(--space-4);
			border-radius: var(--radius-card);
			background-color: var(--color-surface-bright);
			overflow-wrap: anywhere;
			white-space: pre-wrap;
		}
	}
</style>
