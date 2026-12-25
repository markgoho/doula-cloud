<script lang="ts">
	/*
	 * The AI assistants connected to this Practice (ADR-0086): the address to
	 * give one, each connection and who made it, the Suggestions waiting, and
	 * an Owner's way to turn assistants off for everyone here.
	 *
	 * Off ends every connection, so it asks first, and it is a button and not a
	 * switch, as requiring two-factor authentication is.
	 */
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { settingHelpHref } from '#lib/helpPage.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import {
		allowAssistants,
		ASSISTANTS_NOT_ON,
		ASSISTANTS_NOT_YOURS,
		assistantName,
		disconnectAssistant,
		hasAssistants,
		loadAssistants,
		loadSuggestions,
		suggestionTargetLabel,
		type Assistants,
		type Connection,
		type Suggestion
	} from '#lib/assistants.js';
	import { formatInstant } from '#lib/dates.js';
	import { takeOutcome } from '#lib/outcome.js';
	import { LOADED_PAGE, PageRead } from '#lib/pageRead.svelte.js';
	import { isOwner, isOwnerOrAdmin } from '#lib/roles.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import ConfirmDialog from '#lib/components/molecules/ConfirmDialog.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import LinkRows from '#lib/components/molecules/LinkRows.svelte';
	import SettingHelp from '#lib/components/molecules/SettingHelp.svelte';
	import DataTable, { type DataTableColumns, type DataTableView } from '#lib/components/organisms/DataTable.svelte';
	import FormPage from '#lib/components/templates/FormPage.svelte';
	import type { PracticeSession } from '../../+layout.js';

	const session = $derived((page.data as { session: PracticeSession }).session);
	const practiceId = $derived(page.params.practiceId!);
	const refusal = $derived.by(() => {
		if (!isOwnerOrAdmin(session)) return ASSISTANTS_NOT_YOURS;
		return hasAssistants(session) ? undefined : ASSISTANTS_NOT_ON;
	});

	interface Shown {
		assistants: Assistants;
		suggestions: Suggestion[];
	}

	let outcome = $state(takeOutcome(page.url));
	const shownRead = new PageRead<Shown>();
	const LOAD_FAILURE = "We couldn't load your AI assistants.";

	let notice = $state('');
	let actError = $state('');
	let isTurnOffOpen = $state(false);
	let isTurningOn = $state(false);
	let disconnecting = $state<Connection>();

	async function readShown(): Promise<Shown> {
		const [assistants, suggestions] = await Promise.all([
			loadAssistants(apiFetchWithSession, practiceId),
			loadSuggestions(apiFetchWithSession, practiceId)
		]);
		return { assistants, suggestions };
	}

	onMount(async () => {
		if (refusal === undefined) await shownRead.load(readShown, LOAD_FAILURE);
	});

	const read = $derived(refusal === undefined ? shownRead.frame('Loading your AI assistants') : LOADED_PAGE);

	/*
	 * Rethrown, so a ConfirmDialog stays open and says why (#804).
	 */
	async function act(run: () => Promise<void>, done: string) {
		outcome = undefined;
		notice = '';
		actError = '';
		try {
			await run();
		} catch (error) {
			actError = (error as Error).message;
			throw error;
		}
		notice = done;
		await shownRead.refresh(readShown, LOAD_FAILURE);
	}

	const allow = (isAllowed: boolean) =>
		act(
			() => allowAssistants(apiFetchWithSession, practiceId, isAllowed),
			isAllowed ? 'AI assistants are on.' : 'AI assistants are off, and none is connected.'
		);

	async function turnOn() {
		isTurningOn = true;
		try {
			await allow(true);
		} catch {
			// `act` has put the reason on the page.
		} finally {
			isTurningOn = false;
		}
	}

	const disconnect = ({ id, name }: Connection) =>
		act(() => disconnectAssistant(apiFetchWithSession, practiceId, id), `${name} disconnected.`);

	const suggestionRows = $derived(
		shownRead.value?.suggestions.map(({ target, assistant, suggestedAt }) => ({
			label: suggestionTargetLabel(target),
			value: `From ${assistantName(assistant)}, ${formatInstant(suggestedAt, session.timezone)}`,
			href: resolve('/practices/[practiceId]/settings/suggestions/[target]', { practiceId, target })
		})) ?? []
	);

	const columns: DataTableColumns<Connection> = [
		{ label: 'Assistant', accessor: (row: Connection) => row.name },
		{ label: 'Connected by', accessor: (row: Connection) => row.connectedBy },
		{
			label: 'Connected',
			accessor: (row: Connection) => formatInstant(row.connectedAt, session.timezone),
			datetimeAccessor: (row: Connection) => row.connectedAt,
			variant: 'meta' as const
		},
		{
			label: 'Last used',
			accessor: (row: Connection) =>
				row.lastUsedAt ? formatInstant(row.lastUsedAt, session.timezone) : 'Not used yet',
			variant: 'meta' as const
		}
	];
</script>

{#snippet refused()}
	<Notice variant="info" message={refusal!} />
{/snippet}

{#snippet notices()}
	{#if notice}
		<Notice variant="status" message={notice} />
	{/if}
	{#if actError && !isTurnOffOpen && disconnecting === undefined}
		<Notice variant="error" message={actError} />
	{/if}
	{#if shownRead.refreshError}
		<Notice variant="error" message={shownRead.refreshError} />
	{/if}
{/snippet}

{#snippet suggestions()}
	{#if suggestionRows.length > 0}
		<section>
			<Heading level={3} variant="card" text="Suggestions waiting" />
			<LinkRows rows={suggestionRows} />
		</section>
	{/if}
{/snippet}

{#snippet rowActions(connection: Connection, view: DataTableView)}
	<Button
		label="Disconnect"
		variant="secondary"
		size="sm"
		describedBy="{view}-{connection.id}-name"
		onClick={() => {
			actError = '';
			disconnecting = connection;
		}}
	/>
	<span class="visually-hidden" id="{view}-{connection.id}-name">
		{connection.name}, connected by {connection.connectedBy}
	</span>
{/snippet}

{#snippet connections()}
	{@const { allowed, address, items } = shownRead.value!.assistants}
	{#if allowed}
		<section>
			<Heading level={3} variant="card" text="Connect an assistant" />
			<Text text="In Claude or ChatGPT, add a custom connector with this address:" />
			<code>{address}</code>
		</section>
		<section>
			<Heading level={3} variant="card" text="Connected" />
			<DataTable
				{columns}
				rows={items}
				rowActions={{ label: 'Actions', content: rowActions }}
				hasMore={false}
				emptyMessage="None connected"
			/>
		</section>
	{:else}
		<Text text={isOwner(session) ? 'Off for this Practice' : 'Off for this Practice. An Owner can turn them on.'} />
	{/if}
{/snippet}

{#snippet actions()}
	{#if refusal === undefined && isOwner(session)}
		<FormActions>
			{#if shownRead.value!.assistants.allowed}
				<Button
					label="Turn off AI assistants"
					variant="secondary"
					onClick={() => {
						actError = '';
						isTurnOffOpen = true;
					}}
				/>
			{:else}
				<Button label="Turn on AI assistants" loading={isTurningOn} onClick={turnOn} />
			{/if}
		</FormActions>
	{/if}
{/snippet}

{#snippet help()}
	<SettingHelp
		href={settingHelpHref('assistants', session)}
		name="AI assistants"
		text="Claude or ChatGPT can look up your setup and your totals, and suggest wording for you to save. It isn't given a Client's record, and it can't send, pay, save or delete anything."
	/>
{/snippet}

<FormPage
	title="AI assistants"
	isWide
	{help}
	{outcome}
	fieldsets={refusal === undefined
		? [{ content: notices }, { content: suggestions }, { content: connections }]
		: [{ content: refused }]}
	{actions}
	{read}
/>

<ConfirmDialog
	bind:open={isTurnOffOpen}
	title="Turn off AI assistants for this Practice?"
	consequence="Every connected assistant is disconnected. Turning them on again brings none back."
	confirmLabel="Turn off AI assistants"
	error={isTurnOffOpen ? actError : undefined}
	onConfirm={() => allow(false)}
/>

<ConfirmDialog
	bind:open={
		() => disconnecting !== undefined,
		(isOpen) => {
			if (!isOpen) disconnecting = undefined;
		}
	}
	title="Disconnect {disconnecting?.name ?? 'this assistant'}?"
	consequence="{disconnecting?.name ?? 'It'} can't look up or suggest anything here until it's connected again."
	confirmLabel="Disconnect"
	error={disconnecting ? actError : undefined}
	onConfirm={() => disconnect(disconnecting!)}
/>

<style>
	@layer components {
		section {
			display: grid;
			grid-template-columns: minmax(0, 1fr);
			gap: var(--space-2);
		}

		code {
			overflow-wrap: anywhere;
		}
	}
</style>
