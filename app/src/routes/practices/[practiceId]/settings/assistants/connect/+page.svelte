<script lang="ts">
	/*
	 * Where an Owner or an Admin approves an AI assistant for this Practice
	 * (ADR-0086). `/connect-assistant` signs the person in and sends them here.
	 *
	 * Yes answers with an address at the assistant's own site, which carries a
	 * code only it can use; no goes back there with nothing.
	 */
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import {
		ASSISTANT_LINK_INCOMPLETE,
		ASSISTANTS_NOT_ON,
		ASSISTANTS_NOT_YOURS,
		ASSISTANTS_OFF,
		connectAssistant,
		declineAddress,
		hasAssistants,
		loadAssistants,
		readAssistantRequest
	} from '#lib/assistants.js';
	import { FormSubmission, orThrownMessage } from '#lib/formSubmission.svelte.js';
	import { LOADED_PAGE, PageRead } from '#lib/pageRead.svelte.js';
	import { isOwner, isOwnerOrAdmin } from '#lib/roles.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import FormPage from '#lib/components/templates/FormPage.svelte';
	import type { PracticeSession } from '../../../+layout.js';

	const session = $derived((page.data as { session: PracticeSession }).session);
	const practiceId = $derived(page.params.practiceId!);
	const request = $derived(readAssistantRequest(page.url.searchParams));
	const name = $derived(request ? request.name : 'an AI assistant');
	const settingsHref = $derived(resolve('/practices/[practiceId]/settings/assistants', { practiceId }));

	const cannotAsk = $derived.by(() => {
		if (!isOwnerOrAdmin(session)) return ASSISTANTS_NOT_YOURS;
		if (!hasAssistants(session)) return ASSISTANTS_NOT_ON;
		return request === undefined ? ASSISTANT_LINK_INCOMPLETE : undefined;
	});

	const allowedRead = new PageRead<boolean>();
	onMount(async () => {
		if (cannotAsk !== undefined) return;
		await allowedRead.load(async () => {
			const { allowed } = await loadAssistants(apiFetchWithSession, practiceId);
			return allowed;
		}, 'Failed to load this page');
	});
	const read = $derived(cannotAsk === undefined ? allowedRead.frame('Loading this page') : LOADED_PAGE);
	const refusal = $derived(cannotAsk ?? (allowedRead.value === false ? ASSISTANTS_OFF : undefined));

	const can = $derived([
		"See your Practice's name and what's left to set up",
		'Read your Contract terms, Care Plan questions and Birth Plan questions',
		'See totals, like how many Invoices are unpaid and what they add up to',
		isOwner(session)
			? 'Suggest wording for your Contract terms and plan questions, for you to read and save'
			: 'Suggest wording for your plan questions, for you to read and save'
	]);
	const cannot = ["See a Client's record", 'Send, pay, save or delete anything', 'Give anyone access'];

	const submission = new FormSubmission();

	async function connect(event: SubmitEvent) {
		event.preventDefault();
		await submission.run(async () => {
			location.assign(await connectAssistant(apiFetchWithSession, practiceId, request!));
		}, orThrownMessage);
	}
</script>

{#snippet errorSummary()}
	<ErrorSummary errors={submission.errors} />
{/snippet}

{#snippet refused()}
	<Notice variant={request === undefined ? 'error' : 'info'} message={refusal!} />
{/snippet}

{#snippet list(items: string[])}
	<ul>
		{#each items as item (item)}<li>{item}</li>{/each}
	</ul>
{/snippet}

{#snippet terms()}
	<SummaryList rows={[{ label: 'Practice', value: session.practiceName }]} />
	<section>
		<Heading level={2} variant="card" text="{name} can" />
		{@render list(can)}
	</section>
	<section>
		<Heading level={2} variant="card" text="{name} can't" />
		{@render list(cannot)}
	</section>
	<Text
		text="{request!.maker} makes {name}, and gets what {name} reads. If a Client's name is in your wording, {request!.maker} gets that too."
	/>
{/snippet}

{#snippet actions()}
	<stack-l space="var(--space-related)">
		<FormActions>
			<Button type="submit" label="Connect {name}" loading={submission.isSubmitting} />
			<!-- The BFF answers this address, not the router. -->
			<span class="reload" data-sveltekit-reload><Link href={declineAddress(request!)} label="Don't connect" variant="outline" /></span>
		</FormActions>
		<Text text="Either way, you'll go back to {request!.site}." tone="muted" />
	</stack-l>
{/snippet}

{#if refusal}
	<FormPage title="Connect {name}" backHref={settingsHref} backLabel="AI assistants" fieldsets={[{ content: refused }]} />
{:else}
	<!-- stacked-form:ignore: this form wraps a Template, which arranges its own regions; it exists to put the submit button in a form. -->
	<form onsubmit={connect} novalidate>
		<FormPage
			title="Connect {name}"
			errorSummary={submission.errors.length > 0 ? errorSummary : undefined}
			fieldsets={[{ content: terms }]}
			{read}
			{actions}
		/>
	</form>
{/if}

<style>
	@layer components {
		.reload {
			display: contents;
		}

		section {
			display: grid;
			gap: var(--space-2);
		}

		ul {
			display: grid;
			gap: var(--space-1);
			margin: 0;
			padding-inline-start: var(--space-5);
			list-style: disc;
			max-inline-size: var(--measure);
			overflow-wrap: anywhere;
		}
	}
</style>
