<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '#lib/appState.svelte.js';
	import { onSavedInPanel } from '#lib/panelContext.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { isOwner } from '#lib/roles.js';
	import ContractTemplateEditor from '#lib/components/organisms/ContractTemplateEditor.svelte';
	import { loadContractTemplate, saveContractTemplate, validateProse } from '#lib/contractTemplate.js';
	import Text from '#lib/components/atoms/Text.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import { startHref } from '../../clients/new/intake.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import SetByPractice from '#lib/components/molecules/SetByPractice.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import SettingHelp from '#lib/components/molecules/SettingHelp.svelte';
	import FormPage from '#lib/components/templates/FormPage.svelte';
	import type { PracticeSession } from '../../+layout.js';

	const onSaved = onSavedInPanel();

	// #970: the mount now refuses this write to everyone but an Owner
	// (staffauth.OwnerOnly). The read stays open to every Staff member, so
	// this screen keeps showing the template to all of them -- a
	// non-Owner reads it, with no field and no Save she could never
	// complete (#2244), in addition to the API's own refusal, never
	// instead of it.
	const session = $derived((page.data as { session: PracticeSession }).session);
	const isPracticeOwner = $derived(isOwner(session));

	let prose = $state('');
	let error = $state('');
	let isSaved = $state(false);

	async function load() {
		error = '';
		isSaved = false;
		try {
			const template = await loadContractTemplate(apiFetchWithSession, page.params.practiceId!);
			prose = template.prose;
		} catch (error_) {
			error = error_ instanceof Error ? error_.message : 'Failed to load contract template';
		}
	}

	async function save() {
		error = '';
		isSaved = false;
		const validationError = validateProse(prose);
		if (validationError) {
			error = validationError;
			return;
		}
		try {
			const template = await saveContractTemplate(apiFetchWithSession, page.params.practiceId!, prose);
			prose = template.prose;
			isSaved = true;
			onSaved();
		} catch (error_) {
			error = error_ instanceof Error ? error_.message : 'Failed to save contract template';
		}
	}

	onMount(() => {
		void load();
	});
</script>

<!--
	#865, the sibling of the Plan Templates intro. The reassurance is the
	same shape but a different mechanism: `contracts/contract.go` copies
	this prose into the Contract row at **creation**, so the freeze happens
	when a Contract is written, earlier than sending and earlier than
	signing. The copy says "already written" for that reason -- "already
	sent" would under-claim what is actually safe. The seeded prose is real
	boilerplate (`staffauth/signup.go`), so "meant to be replaced" is true
	rather than aspirational.
-->
{#snippet intro()}
	{#if !isPracticeOwner}
		<SetByPractice practiceName={session.practiceName} />
	{/if}
	<Text
		text={isPracticeOwner ? "Contracts you've already written won't change" : "Contracts already written won't change"}
		tone="muted"
	/>
{/snippet}

{#snippet editor()}
	{#if error}
		<Notice variant="error" message={error} />
	{/if}
	<!-- #2244: a non-Owner reads the terms; she is handed no field whose
		typing nothing would save. -->
	<ContractTemplateEditor
		{prose}
		onProseChange={isPracticeOwner ? (value: string) => (prose = value) : undefined}
	/>
{/snippet}

{#snippet actions()}
	<!--
		#2194 (MO-G13): what was saved and what it reaches from here, in the
		intro's own words, then what is next. The status sits under Save, not
		at the top of the form, which the prose field puts a screen away at
		320px: there, with Save scrolled into view, the status's first line
		shows beside it without a scroll, and Save does not move from under
		the pointer, as it would with the status above it. A polite
		status in place, never focused: Save is still there
		(docs/design/govuk-alignment.md, Notification banner).

		This screen ends a new Practice's setup (stage 2 of the solo doula's
		journey), and the next stage is her first Client. The way on sits
		under Save, as Plan Templates' does (#2193), and only while the
		Practice holds no Client: from the first one on, the search is the
		door to intake (ADR-0017's amendment for #1516).
	-->
	{#if isPracticeOwner}
		<stack-l space="var(--space-4)">
			<Button label="Save" onClick={save} />
			{#if isSaved}
				<Notice variant="status" message="Terms saved. New Contracts will use them." />
			{/if}
			{#if session.hasClients === false}
				<Link href={startHref(page.params.practiceId!, 'contract-template')} label="Next, add your first Client" />
			{/if}
		</stack-l>
	{/if}
{/snippet}

{#snippet help()}
	<SettingHelp
		name="the Contract"
		text={isPracticeOwner
			? "Every new Contract starts from these terms. We wrote the first version to get you started, so replace it with your own. The Client's name and the price are filled in for you."
			: "Every new Contract starts from these terms. The Client's name and the price are filled in for you."}
	/>
{/snippet}

<FormPage {help} title="Contract" {intro} fieldsets={[{ content: editor }]} {actions} />
