<script lang="ts">
	import { keepsAnswers } from '#lib/components/keepsTyped.svelte.js';
	import { onMount } from 'svelte';
	import { page } from '#lib/appState.svelte.js';
	import { settingHelpHref } from '#lib/helpPage.js';
	import { onSettingChanged, onSettingSaved } from '#lib/settingContext.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { isOwnerOrAdmin } from '#lib/roles.js';
	import { readTerms, termsProblems, writeTerms, type Terms, type TermsProblem } from '#lib/contractProse.js';
	import { loadContractTemplate, sampleValues, saveContractTemplate } from '#lib/contractTemplate.js';
	import { careSold, type CareSold } from '#lib/contractTopics.js';
	import { loadRates } from '#lib/rates.js';
	import { LOADED_PAGE, type PageReadState } from '#lib/pageRead.svelte.js';
	import ContractTermsEditor from '#lib/components/organisms/ContractTermsEditor.svelte';
	import ContractTermsStart from '#lib/components/organisms/ContractTermsStart.svelte';
	import ContractView from '#lib/components/molecules/ContractView.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import RadioGroup from '#lib/components/molecules/RadioGroup.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import { startHref } from '../../clients/new/intake.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import SetByPractice from '#lib/components/molecules/SetByPractice.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import SettingHelp from '#lib/components/molecules/SettingHelp.svelte';
	import FormPage from '#lib/components/templates/FormPage.svelte';
	import type { PracticeSession } from '../../+layout.js';

	const onSaved = onSettingSaved();
	const onChanged = onSettingChanged();

	// An Owner or an Admin may write the terms (#4605), so
	// a Doula reads them, with no field and no Save (#2244).
	const session = $derived((page.data as { session: PracticeSession }).session);
	const canChange = $derived(isOwnerOrAdmin(session));

	const VIEWS = [
		{ value: 'write', label: 'Write' },
		{ value: 'read', label: 'Read as a Client' }
	] as const;

	let read = $state<PageReadState>({ status: 'loading', label: 'Loading the Contract' });
	let terms = $state<Terms>({ opening: '', sections: [] });
	let savedTerms = $state('');
	let isStarting = $state(false);
	let sold = $state<CareSold>();
	let view = $state<(typeof VIEWS)[number]['value']>('write');
	let problems = $state.raw<TermsProblem[]>([]);
	let isSaved = $state(false);

	const isWriting = $derived(canChange && !isStarting);

	const kept = keepsAnswers('contract-terms', () => (isWriting && read.status === 'loaded' ? terms : undefined), (typedTerms) => (terms = typedTerms));

	// A section moved, added or removed by its button is a change like a typed one.
	$effect(() => {
		if (isWriting && read.status === 'loaded' && JSON.stringify(terms) !== savedTerms) onChanged();
	});

	// Rates only choose which sections are offered, so a failed read leaves
	// the question unanswered and every section on offer.
	async function readSold() {
		try {
			return careSold(await loadRates(apiFetchWithSession, page.params.practiceId!));
		} catch {
			return;
		}
	}

	async function load() {
		try {
			const selling = canChange ? readSold() : undefined;
			const template = await loadContractTemplate(apiFetchWithSession, page.params.practiceId!);
			terms = readTerms(template.prose);
			savedTerms = JSON.stringify(terms);
			isStarting = canChange && template.isStarting && !kept.isKept;
			sold = await selling;
			read = LOADED_PAGE;
		} catch (error) {
			read = { status: 'failed', message: (error as Error).message };
		}
	}

	function start(prose?: string, care?: CareSold) {
		sold = care;
		if (prose !== undefined) terms = readTerms(prose);
		isStarting = false;
	}

	async function save() {
		isSaved = false;
		problems = termsProblems(terms);
		if (problems.length > 0) {
			view = 'write';
			return;
		}
		const sent = JSON.stringify(terms);
		try {
			await saveContractTemplate(apiFetchWithSession, page.params.practiceId!, writeTerms(terms));
			kept.sent();
			savedTerms = sent;
			isSaved = true;
			onSaved();
		} catch (error) {
			problems = [{ message: (error as Error).message }];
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
	sent" would under-claim what is actually safe.
-->
{#snippet intro()}
	{#if !canChange}
		<SetByPractice practiceName={session.practiceName} />
	{/if}
	<Text
		text={canChange ? "Contracts you've already written won't change" : "Contracts already written won't change"}
		tone="muted"
	/>
{/snippet}

{#snippet errorSummary()}
	<ErrorSummary errors={problems} />
{/snippet}

{#snippet views()}
	<RadioGroup legend="View" isLegendHidden name="contract-view" options={VIEWS} value={view} onChange={(next) => (view = next)} />
{/snippet}

{#snippet body()}
	{#if isStarting}
		<ContractTermsStart practiceName={session.practiceName} {sold} onDone={start} />
	{:else if !canChange}
		<ContractView prose={writeTerms(terms)} />
	{:else if view === 'read'}
		<Text text="Sample Client: Sarah Lee" tone="muted" />
		<ContractView prose={writeTerms(terms)} values={sampleValues(session.practiceName)} />
	{:else}
		<ContractTermsEditor bind:terms {problems} {sold} />
	{/if}
{/snippet}

{#snippet actions()}
	<!--
		#2194 (MO-G13): what was saved and what it reaches from here, in the
		intro's own words, then what is next. The status sits under Save, not
		at the top of the form, which the sections put a screen away at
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
	{#if isWriting}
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
		href={settingHelpHref('contract-template', session)}
		name="the Contract"
		text={canChange
			? "Every new Contract starts from these terms. Add a section for anything else you want a Client to agree to. The Client's name and the price are filled in for you."
			: "Every new Contract starts from these terms. The Client's name and the price are filled in for you."}
	/>
{/snippet}

<FormPage
	{help}
	title="Contract"
	{intro}
	{read}
	errorSummary={problems.length > 0 ? errorSummary : undefined}
	titleAction={isWriting ? views : undefined}
	fieldsets={[{ content: body }]}
	{actions}
/>
