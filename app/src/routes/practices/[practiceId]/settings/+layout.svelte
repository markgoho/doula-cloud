<script lang="ts">
	/*
	 * Settings (#4792, ADR-0089): an overview page of every setting, each
	 * opening as a page of its own with "All Settings" above its heading. The
	 * page at the address draws itself; this layout adds the way up, keeps
	 * the values the overview read while a setting is open, and asks before
	 * something typed and not saved is left.
	 *
	 * A question opens in a drawer over its list, so it is still that
	 * setting's page. A step inside a setting (the payment terms, a review of
	 * a suggestion) has its own Back to the setting, and no second way up.
	 *
	 * Leaving a setting with something typed asks first (`isDirty`), rather
	 * than dropping it. Only a save that succeeded forgets the typing: the
	 * page says so through `provideOnSaved`, and a refused save leaves it to
	 * be asked about.
	 */
	import type { Snippet } from 'svelte';
	import { on } from 'svelte/events';
	import { afterNavigate, beforeNavigate, goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { provideLeaveHeld, provideOnChanged, provideOnSaved } from '#lib/settingContext.js';
	import BackLink from '#lib/components/molecules/BackLink.svelte';
	import ConfirmDialog from '#lib/components/molecules/ConfirmDialog.svelte';
	import { provideSettingValues } from './settingValues.svelte.js';
	import { isQuestionPath, settingPath } from './settingsList.js';

	let { children }: { children: Snippet } = $props();

	const settingsHref = $derived(resolve('/practices/[practiceId]/settings', { practiceId: page.params.practiceId! }));
	const steps = $derived(settingPath(page.url.pathname));
	const isSetting = $derived(steps.length === 1 || isQuestionPath(steps));

	provideSettingValues();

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

	provideOnChanged(() => {
		isDirty = true;
	});

	provideOnSaved(() => {
		isDirty = false;
	});

	function watchTyping(node: HTMLElement) {
		const stops = [on(node, 'input', typed), on(node, 'change', typed)];
		return () => {
			for (const stop of stops) stop();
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

	afterNavigate(() => {
		isDirty = false;
		isLeaving = false;
	});

	function leave() {
		isDirty = false;
		isLeaving = true;
		if (wanted) void goto(wanted.pathname + wanted.search + wanted.hash);
	}
</script>

{#if isSetting}
	<div class="up"><BackLink href={settingsHref} label="All Settings" /></div>
{/if}
<div class="setting" class:under-link={isSetting} {@attach watchTyping}>
	{@render children()}
</div>

<ConfirmDialog
	bind:open={isLeaveAsked}
	title="Leave without saving?"
	consequence="What you changed here isn't saved."
	confirmLabel="Leave without saving"
	cancelLabel="Keep editing"
	onConfirm={leave}
/>

<style>
	@layer components {
		.up {
			padding: var(--page-top, var(--space-8)) var(--page-gutter) 0;
		}

		.setting {
			min-inline-size: 0;
		}

		.under-link {
			--page-top: var(--space-4);
		}
	}
</style>
