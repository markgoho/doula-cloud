<!--
PROTOTYPE (#4427): three versions of the Q&A page, every state it can be in,
and three ways into it from the home, pricing and comparison pages. The bar
at the foot is not part of the design.
-->
<script lang="ts">
	import SiteFooter from '../src/lib/components/SiteFooter.svelte';
	import SiteHeader from '../src/lib/components/SiteHeader.svelte';
	import Compare from '../src/routes/compare/honeybook/+page.svelte';
	import Home from '../src/routes/+page.svelte';
	import Pricing from '../src/routes/pricing/+page.svelte';
	import VariantA from './VariantA.svelte';
	import VariantB from './VariantB.svelte';
	import VariantC from './VariantC.svelte';
	import { ask, type Entry, type View } from './ask.svelte.js';

	const VARIANTS = [
		{ key: 'A', name: 'One at a time', page: VariantA },
		{ key: 'B', name: 'Common questions first', page: VariantB },
		{ key: 'C', name: 'Answers stay on the page', page: VariantC }
	];
	const STATES = [
		['start', 'Before asking'],
		['writing', 'Answer being written'],
		['answer', 'Answered'],
		['several', 'Three questions asked'],
		['unknown', "The site doesn't say"],
		['care', 'Turned away: care'],
		['law', 'Turned away: law'],
		['person', 'Turned away: for a person'],
		['else', 'Turned away: anything else'],
		['empty', 'Nothing typed'],
		['long', 'Too long'],
		['limit', '10 questions in an hour'],
		['spent', 'The $50 is spent']
	];
	const PATHS: Record<string, View> = { '/ask': 'ask', '/': 'home', '/pricing': 'pricing', '/compare/honeybook': 'compare' };

	let index = $state(0);
	let isOpen = $state(true);
	let shown = $state('start');
	const variant = $derived(VARIANTS[index]!);

	function turn(by: number) {
		index = (index + by + VARIANTS.length) % VARIANTS.length;
		ask.show(shown);
		scrollTo(0, 0);
	}

	function go(view: View) {
		if (view === 'ask') ask.show('start');
		shown = 'start';
		ask.view = view;
		// A page the bar opens starts at its way in.
		requestAnimationFrame(() => {
			const entry = document.querySelector('[data-entry]');
			if (entry) entry.scrollIntoView({ block: 'center' });
			else scrollTo(0, 0);
		});
	}

	// The site's links stay inside the prototype; a page it does not hold goes nowhere.
	function follow(event: MouseEvent) {
		const link = (event.target as Element).closest('a');
		const href = link?.getAttribute('href');
		if (!href || event.defaultPrevented || href.startsWith('#')) return;
		event.preventDefault();
		const view = PATHS[href.split('#')[0]!];
		if (view) go(view);
	}

	// The waitlist form posts to a live list, so nothing here is sent.
	function hold(event: SubmitEvent) {
		event.preventDefault();
	}

	function keys(event: KeyboardEvent) {
		if ((event.target as Element).closest('input, textarea, select')) return;
		if (event.key === 'ArrowLeft') turn(-1);
		if (event.key === 'ArrowRight') turn(1);
	}
</script>

<svelte:window onkeydown={keys} />
<svelte:document onclick={follow} onsubmit={hold} />

<SiteHeader />
{#if ask.view === 'home'}<Home />
{:else if ask.view === 'pricing'}<Pricing />
{:else if ask.view === 'compare'}<Compare />
{:else}
	{@const Page = variant.page}
	<Page />
{/if}
<SiteFooter />
<div class="room"></div>

<aside class="bar" aria-label="Prototype controls">
	{#if isOpen}
		<label>Page
			<select value={ask.view} onchange={(event) => go(event.currentTarget.value as View)}>
				<option value="ask">Ask page</option>
				<option value="home">Home</option>
				<option value="pricing">Pricing</option>
				<option value="compare">HoneyBook comparison</option>
			</select>
		</label>
		{#if ask.view === 'ask'}
			<div class="turn">
				<button type="button" aria-label="Previous version" onclick={() => turn(-1)}>←</button>
				<strong>{variant.key}: {variant.name}</strong>
				<button type="button" aria-label="Next version" onclick={() => turn(1)}>→</button>
			</div>
			<label>State
				<select bind:value={shown} onchange={() => { ask.show(shown); scrollTo(0, 0); }}>
					{#each STATES as [value, name] (value)}<option {value}>{name}</option>{/each}
				</select>
			</label>
		{:else}
			<label>Way in
				<select value={ask.entry} onchange={(event) => (ask.entry = event.currentTarget.value as Entry)}>
					<option value="link">1: A link</option>
					<option value="questions">2: Questions to press</option>
					<option value="box">3: The box itself</option>
				</select>
			</label>
		{/if}
	{/if}
	<button type="button" onclick={() => (isOpen = !isOpen)}>{isOpen ? 'Hide' : 'Prototype controls'}</button>
</aside>

<style>
	.room {
		block-size: 11rem;
	}

	.bar {
		position: fixed;
		inset-block-end: 0.75rem;
		inset-inline: 0.75rem;
		z-index: 10;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: center;
		gap: 0.5rem 1rem;
		inline-size: fit-content;
		margin-inline: auto;
		padding: 0.5rem 0.75rem;
		border-radius: 0.75rem;
		background: #111;
		color: #fff;
		font: 500 0.875rem/1.3 system-ui, sans-serif;
		box-shadow: 0 4px 20px rgb(0 0 0 / 40%);
	}

	.turn {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}

	select,
	button {
		min-block-size: 2.25rem;
		max-inline-size: 13rem;
		padding-inline: 0.5rem;
		border: 1px solid #777;
		border-radius: 0.375rem;
		background: #2a2a2a;
		color: #fff;
		font: inherit;
	}
</style>
