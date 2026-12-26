<script lang="ts">
	// PROTOTYPE (#2435): support access, from the Owner's page to Ops to what support sees and back. The dark bar on top is not the app.
	import { on } from 'svelte/events';
	import { untrack } from 'svelte';
	import { apiBaseURL } from '#lib/api.js';
	import { clearPageOverride, overridePage } from '#lib/appState.svelte.js';
	import { toPageState } from '../routeFixture.js';
	import { respondWith } from '../style-guide/drag-surface/dragSurface.js';
	import { fixture } from '../practices/[practiceId]/engagements/[engagementId]/page.fixture.js';
	import Access from './Access.svelte';
	import Ops from './Ops.svelte';
	import StaffFrame from './StaffFrame.svelte';
	import Support from './Support.svelte';
	import { PRACTICE, respondAs, sessionOf } from './world.js';

	const STEPS = [
		{ key: 'off', label: '1. Owner gives access' }, { key: 'on', label: '2. Access is on' }, { key: 'ops', label: '3. In Ops' },
		{ key: 'support', label: '4. What support sees' }, { key: 'ended', label: '5. Afterwards' }
	] as const;
	const asked = (key: string) => new RegExp(String.raw`[&?]${key}=([\w-]+)`).exec(location.hash)?.[1];

	let step = $state<string>(asked('step') ?? 'off');
	let isInitials = $state(asked('names') !== 'full');
	let isPhone = $state(asked('phone') === '1');
	let staffId = $state(asked('as') ?? 'staff-1');
	let height = $state(800);
	let scroller = $state<HTMLElement>();

	$effect.pre(() => {
		const answer = respondAs(staffId, isInitials);
		const session = sessionOf(staffId);
		untrack(() => {
			overridePage({ ...toPageState(fixture as never), data: { session } } as never);
			fixture.beforeMount?.();
		});
		const realFetch = fetch;
		globalThis.fetch = respondWith(answer as never, apiBaseURL(), 'support');
		return () => {
			globalThis.fetch = realFetch;
			clearPageOverride();
		};
	});

	// The birth page's own tabs: each is an address, so the drawing changes the address the page reads.
	function show(section: string) {
		const state = toPageState(fixture as never);
		state.url.hash = section;
		overridePage({ ...state, data: { session: sessionOf(staffId) } } as never);
	}

	function go(next: string) {
		step = next;
		scroller?.scrollTo(0, 0);
	}

	// No link leaves the page.
	function stay(frame: HTMLElement) {
		return on(frame, 'click', (event) => {
			const link = (event.target as Element).closest('a');
			if (!link) return;
			event.preventDefault();
			event.stopPropagation();
			const section = /#([a-z-]+)$/.exec(link.getAttribute('href') ?? '')?.[1];
			if (step === 'support' && link.closest('main') && section) show(section);
			else if (step === 'support' && link.closest('main') && link.textContent?.trim() === 'Summary') show('');
		}, { capture: true });
	}
</script>

<div class="stage" class:is-phone={isPhone}>
	<header class="bar">
		<div class="set" role="group" aria-label="Step">
			{#each STEPS as each (each.key)}
				<button type="button" aria-pressed={step === each.key} onclick={() => go(each.key)}>{each.label}</button>
			{/each}
		</div>
		<div class="set" role="group" aria-label="Client names">
			<button type="button" aria-pressed={isInitials} onclick={() => (isInitials = true)}>Initials</button>
			<button type="button" aria-pressed={!isInitials} onclick={() => (isInitials = false)}>Full names</button>
		</div>
		<div class="set widths" role="group" aria-label="Width">
			<button type="button" aria-pressed={!isPhone} onclick={() => (isPhone = false)}>Full width</button>
			<button type="button" aria-pressed={isPhone} onclick={() => (isPhone = true)}>Phone</button>
		</div>
	</header>
	<div class="ground">
		<div class="frame">
			<div class="scroller" bind:this={scroller} bind:clientHeight={height} style:--frame-height="{height}px" {@attach stay}>
				{#if step === 'ops'}
					<Ops onOpen={() => go('support')} />
				{:else if step === 'support'}
					<Support {staffId} {isInitials} onPerson={(id) => (staffId = id)} onLeave={() => go('ops')} />
				{:else}
					<StaffFrame place="Settings" person="Renata Alvarez" practiceName={PRACTICE}>
						<Access step={step as 'off'} {isInitials} onGive={() => go('on')} onEnd={() => go('ended')} />
					</StaffFrame>
				{/if}
			</div>
		</div>
	</div>
</div>

<style>
	:global(html) { scrollbar-gutter: auto; }
	.stage { container: prototype-stage / inline-size; position: fixed; inset: 0; display: flex; flex-direction: column; }
	.bar { flex: none; display: flex; flex-wrap: wrap; gap: 0.5rem 1.5rem; padding: 0.5rem 1rem; background: oklch(24% 0.031 311); color: oklch(95% 0.01 321); font-size: 0.9375rem; }
	.set { display: flex; gap: 0.25rem; }
	.widths { display: none; }
	button { min-block-size: 2.25rem; padding-inline: 0.75rem; border: 0; border-radius: 999px; background: none; color: inherit; font: inherit; cursor: pointer; }
	button:focus-visible { outline: 2px solid currentcolor; outline-offset: 1px; }
	button[aria-pressed='true'] { background: oklch(95% 0.01 321); color: oklch(24% 0.031 311); }
	.ground { flex: 1 1 auto; min-block-size: 0; background: oklch(40% 0.02 311); }
	.frame { block-size: 100%; margin-inline: auto; overflow: hidden; transform: translate(0); }
	.is-phone .frame { inline-size: 390px; }
	.scroller { display: flex; flex-direction: column; block-size: 100%; overflow: hidden auto; }
	.scroller :global(.shell header.side) { block-size: var(--frame-height); }
	.scroller :global(main) { --stage-block-size: calc(var(--frame-height) - 2 * var(--shell-ground)); }
	/* A dialog opens over the whole window, so Phone keeps it to the frame. */
	:global(.is-phone dialog) { max-inline-size: 358px !important; }
	:global(.is-phone .scope > dialog) { inline-size: 390px !important; max-inline-size: 390px !important; inset-inline-end: calc(50vw - 195px) !important; inset-block-start: 3.25rem !important; block-size: calc(100% - 3.25rem) !important; border-radius: 0 !important; }
	:global(.is-phone .scope > dialog:not([open])) { display: none !important; }
	:global(.is-phone dialog::backdrop) { inset: 3.25rem calc(50vw - 195px) 0; }
	@container prototype-stage (min-width: 48rem) { .widths { display: flex; } }
</style>
