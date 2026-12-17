<script lang="ts">
	/*
	 * Settings (#3617): one long list beside the panel that shows the setting
	 * chosen, as Overview, Schedule and Invoices are (TwoLayer). Each setting
	 * keeps its own address and its own load, so a link, Back and a reload
	 * land on it; this layout draws the list, and the route is the panel.
	 *
	 * The list shows each setting's value, read once for the list
	 * (`loadSettingsSummary`, three reads at a time: the API holds four
	 * connections an instance) and again for the one a save changed.
	 *
	 * A row is drawn only for someone who may see it (`shownSettings`). A
	 * question opens in a drawer over its list, which stays in the panel
	 * (`isStep` is false for it); the payment terms are a page of their own
	 * with their own Back, drawn without the list around them.
	 *
	 * Moving to another setting with something typed and not saved asks first
	 * (`isDirty`), rather than dropping it: the panel's page unmounts with its
	 * fields. Only a save that succeeded forgets the typing: the page says so
	 * through `provideOnSaved`, and a refused save leaves it to be asked about.
	 */
	import { onMount, type Snippet } from 'svelte';
	import { afterNavigate, beforeNavigate, goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { provideLeaveHeld, provideOnSaved } from '#lib/panelContext.js';
	import { hasSecondFactor } from '#lib/roles.js';
	import {
		loadSettingsSummary,
		loadSettingValue,
		MAY_CHANGE,
		type SettingKey,
		type SettingValue
	} from '#lib/settingsSummary.js';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import ConfirmDialog from '#lib/components/molecules/ConfirmDialog.svelte';
	import TwoLayer from '#lib/components/templates/TwoLayer.svelte';
	import type { PracticeSession } from '../+layout.js';
	import PanelScope from './PanelScope.svelte';
	import {
		deleteRow,
		isQuestionPath,
		settingAt,
		settingGroups,
		settingPath,
		type RowKey,
		type SettingRow
	} from './settingsList.js';

	let { children }: { children: Snippet } = $props();

	const practiceId = $derived(page.params.practiceId!);
	const session = $derived((page.data as { session: PracticeSession }).session);
	const groups = $derived(settingGroups(practiceId, session));
	const deletion = $derived(MAY_CHANGE.delete(session) ? deleteRow(practiceId) : undefined);
	const settingsHref = $derived(resolve('/practices/[practiceId]/settings', { practiceId }));

	const steps = $derived(settingPath(page.url.pathname));
	const isStep = $derived(steps.length > 1 && !isQuestionPath(steps));
	const chosen = $derived(settingAt(page.url));
	const firstKey = $derived(groups[0]?.rows[0]?.key);
	const shown = $derived<RowKey | undefined>(chosen ?? (steps.length === 0 ? firstKey : undefined));

	let values = $state<Partial<Record<SettingKey, SettingValue | 'unavailable'>>>({});

	onMount(() => {
		void loadSettingsSummary(apiFetchWithSession, practiceId, session, (key, value) => {
			values[key] = value;
		});
	});

	let refreshTimers: ReturnType<typeof setTimeout>[] = [];
	async function refresh(key: SettingKey | undefined) {
		if (key === undefined) return;
		const value = await loadSettingValue(apiFetchWithSession, practiceId, key);
		if (value !== undefined) values[key] = value;
	}
	function refreshAfterSave() {
		for (const timer of refreshTimers) clearTimeout(timer);
		const key = chosen;
		refreshTimers = [700, 2500].map((wait) => setTimeout(() => void refresh(key), wait));
	}

	let isDirty = false;
	let isLeaveAsked = $state(false);
	let isLeaving = $state(false);
	provideLeaveHeld(() => isLeaveAsked || isLeaving);
	let wanted: URL | undefined;

	function isSwitch(target: EventTarget | null): boolean {
		return target instanceof HTMLElement && target.getAttribute('role') === 'switch';
	}

	function typed(event: Event) {
		if (!isSwitch(event.target)) isDirty = true;
	}

	function changed(event: Event) {
		if (isSwitch(event.target)) refreshAfterSave();
		else isDirty = true;
	}

	function pressed(event: Event) {
		if (event.target instanceof Element && event.target.closest('button') !== null) refreshAfterSave();
	}

	provideOnSaved(() => {
		isDirty = false;
		refreshAfterSave();
	});

	function watchPanel(node: HTMLElement) {
		node.addEventListener('input', typed);
		node.addEventListener('change', changed);
		node.addEventListener('submit', refreshAfterSave);
		node.addEventListener('click', pressed);
		return {
			destroy() {
				node.removeEventListener('input', typed);
				node.removeEventListener('change', changed);
				node.removeEventListener('submit', refreshAfterSave);
				node.removeEventListener('click', pressed);
			}
		};
	}

	beforeNavigate((navigation) => {
		if (!isDirty) return;
		if (navigation.type === 'leave') {
			navigation.cancel();
			return;
		}
		const to = navigation.to?.url;
		const from = navigation.from?.url;
		if (!to || (to.pathname === from?.pathname && to.search === from?.search)) return;
		navigation.cancel();
		wanted = to;
		isLeaveAsked = true;
	});

	let left: SettingKey | undefined;
	afterNavigate(() => {
		isDirty = false;
		isLeaving = false;
		if (left !== undefined && left !== chosen) void refresh(left);
		left = chosen;
	});

	function leave() {
		isDirty = false;
		isLeaving = true;
		if (wanted) void goto(wanted.pathname + wanted.search);
	}

	const isWithoutTwoFactor = $derived(!hasSecondFactor(session));

	function valueOf(row: SettingRow): 'loading' | 'unavailable' | undefined | { text: string } {
		if (row.key === 'name') return { text: session.practiceName };
		if (row.key === 'export') return isWithoutTwoFactor ? { text: 'Needs two-factor authentication' } : undefined;
		if (row.key === 'activity' || row.key === 'delete') return undefined;
		const read = values[row.key];
		return read === undefined ? 'loading' : read;
	}
</script>

{#snippet row(entry: SettingRow, isQuiet = false)}
	{@const value = valueOf(entry)}
	<li>
		<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- a list entry is a whole-row link with its own two-line shape, which Link does not draw -->
		<a
			href={entry.href}
			class="row"
			class:quiet={isQuiet}
			aria-current={entry.key === shown ? 'true' : undefined}
			data-sveltekit-noscroll
			data-sveltekit-keepfocus
		>
			<span class="name">{entry.label}</span>
			{#if value === 'loading'}
				<Skeleton variant="text" lines={1} label="Loading {entry.label}" />
			{:else if value === 'unavailable'}
				<span class="value">Could not load</span>
			{:else if value !== undefined && value.text !== ''}
				<span class="value">{value.text}</span>
			{/if}
		</a>
	</li>
{/snippet}

{#snippet list()}
	<stack-l space="var(--space-group)">
		{#each groups as group (group.heading)}
			<section>
				<Heading level={2} variant="card" text={group.heading} />
				<ul>
					{#each group.rows as entry (entry.key)}
						{@render row(entry)}
					{/each}
				</ul>
			</section>
		{/each}
		{#if deletion}
			<ul class="last">
				{@render row(deletion, true)}
			</ul>
		{/if}
	</stack-l>
{/snippet}

{#snippet detail()}
	<div class="scope" use:watchPanel>
		<PanelScope>{@render children()}</PanelScope>
	</div>
{/snippet}

{#if isStep}
	{@render children()}
{:else}
	<TwoLayer
		title="Settings"
		{list}
		{detail}
		nothingChosen={detail}
		hasSelection={steps.length > 0}
		listHref={settingsHref}
		listLabel="All settings"
		isTitleFoldedWhenChosen
	/>
{/if}

<ConfirmDialog
	bind:open={isLeaveAsked}
	title="Leave without saving?"
	consequence="What you changed here is not saved."
	confirmLabel="Leave without saving"
	cancelLabel="Keep editing"
	onConfirm={leave}
/>

<style>
	@layer components {
		section {
			display: grid;
			gap: var(--space-2);
		}

		ul {
			margin: 0;
			padding: 0;
			list-style: none;
		}

		/* The row's text lines up with the headings; its tint reaches past
		   the text on both sides as a shadow, which takes no room. */
		.row {
			--row-tint: transparent;
			display: grid;
			padding-block: var(--space-2);
			line-height: var(--text-subheading-leading);
			border-radius: var(--radius-field);
			background-color: var(--row-tint);
			box-shadow:
				calc(-1 * var(--space-3)) 0 0 0 var(--row-tint),
				var(--space-3) 0 0 0 var(--row-tint);
			color: var(--color-on-surface);
			text-decoration: none;
		}

		.row:hover {
			--row-tint: var(--color-surface-container);
		}

		.row[aria-current='true'] {
			--row-tint: var(--color-surface-bright);
		}

		.name {
			overflow-wrap: anywhere;
			font-weight: var(--font-weight-semibold);
		}

		.value {
			overflow-wrap: anywhere;
			color: var(--color-on-surface-muted);
		}

		.quiet .name {
			color: var(--color-error);
			font-weight: var(--font-weight-medium);
		}

		.scope {
			min-inline-size: 0;
		}
	}
</style>
