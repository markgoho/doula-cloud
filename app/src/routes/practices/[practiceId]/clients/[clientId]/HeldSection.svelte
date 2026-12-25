<script lang="ts">
	import Button from '#lib/components/atoms/Button.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import HeldRecords from './HeldRecords.svelte';
	import type { ClientRecordState } from './clientRecordState.svelte.js';

	interface Properties {
		record: ClientRecordState;
		zone: string;
	}

	let { record, zone }: Properties = $props();
</script>

{#if record.hold}
	<HeldRecords
		hold={record.hold}
		name={record.name}
		{zone}
		error={record.holdError}
		contact={record.toldContact}
		isTelling={record.isTelling}
		onTold={record.tell}
		onFinish={record.finish}
	/>
{:else}
	<Notice variant="error" message={record.holdError} />
	<div><Button label="Try again" variant="secondary" onClick={record.loadHold} /></div>
{/if}
