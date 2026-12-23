<script lang="ts">
	import Button from '#lib/components/atoms/Button.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import { formatInstant } from '#lib/dates.js';
	import { npiCheckRows, npiCheckTitle, type NpiCheck } from '#lib/payerEnrollments.js';

	interface Properties {
		check: NpiCheck;
		timezone: string;
		billingDetails: string;
		isSubmitting: boolean;
		isFocusedOnAppear: boolean;
		onGoOn: () => void;
	}

	let { check, timezone, billingDetails, isSubmitting, isFocusedOnAppear, onGoOn }: Properties = $props();

	const rows = $derived([...npiCheckRows(check), { label: 'Checked', value: formatInstant(check.checkedAt, timezone) }]);
</script>

<Notice variant="warning" message={npiCheckTitle(check)} {isFocusedOnAppear}>
	<div class="facts">
		<SummaryList {rows} />
	</div>
	<Link href={billingDetails} label="Open Billing details" />
	{#if check.canGoOn}
		<Button variant="secondary" label="Go on with this NPI" loading={isSubmitting} onClick={onGoOn} />
	{/if}
</Notice>

<style>
	@layer components {
		.facts {
			color: var(--color-on-surface);
		}
	}
</style>
