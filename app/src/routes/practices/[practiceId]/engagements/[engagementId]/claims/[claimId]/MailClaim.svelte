<script lang="ts">
	import { page } from '#lib/appState.svelte.js';
	import { isAmbientContractor } from '#lib/roles.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import { mailingRows, paperRemittanceRows, type ClaimDraft, type ClaimLateReason } from '../claim.js';
	import type { PracticeSession } from '../../../../+layout.js';

	interface Properties {
		claim: ClaimDraft;
		reason: ClaimLateReason;
		arrives: string;
		isRecording: boolean;
		onRecord: (mailedOn: string) => void;
	}

	let { claim, reason, arrives, isRecording, onRecord }: Properties = $props();

	let mailedOn = $state('');
	let error = $state('');

	const paper = $derived(claim.late?.paper);
	const session = $derived((page.data as { session: PracticeSession }).session);

	function record() {
		error = mailedOn ? '' : 'Enter the day you mailed it';
		if (mailedOn) onRecord(mailedOn);
	}
</script>

{#if paper}
	<Heading level={3} variant="card" text="Mail this Claim yourself" />
	<SummaryList rows={mailingRows(claim.patientControlNumber, paper, reason, arrives, isAmbientContractor(session))} />
	<div>
		<Link href={paper.coverUrl} label="Open the {paper.cover}" />
	</div>
	<Heading level={3} variant="card" text="To get the payer's answer in DoulaCloud" />
	<SummaryList rows={paperRemittanceRows(paper)} />
	<div>
		<Link href={paper.answer.formUrl} label="Open the {paper.answer.form}" />
	</div>
	<LabeledField id="claim-mailed-on" label="Day you mailed it" {error}>
		{#snippet children(control)}
			<TextInput {...control} type="date" value={mailedOn} onInput={(value) => (mailedOn = value)} />
		{/snippet}
	</LabeledField>
	<div>
		<Button label="Record the mailing" loading={isRecording} onClick={record} />
	</div>
{/if}
