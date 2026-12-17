<script lang="ts">
	/*
	 * One Client on the Clients page (ADR-0077, #3613): one circle of
	 * initials beside her name, then a line for each fact, each led by an
	 * icon that says what the line is: where her care stands, the next Visit,
	 * what she owes, what needs doing, and the Doulas where there are several,
	 * each a heart in a hand in the Doula's hue with the full name.
	 * The whole card opens her record through the one link, her name,
	 * stretched over the card, so the link's name stays hers and nothing else
	 * on the card is a control. The other facts describe the link, so a screen
	 * reader hears them after the name. With one Doula the Clients carry the
	 * hues (`clientId`); with several, the Doulas do and the Client's circle
	 * is neutral.
	 */
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import Icon from '#lib/components/atoms/Icon.svelte';
	import type { CardDoula, Status } from '#lib/clientCard.js';
	import { hueOfPerson } from '#lib/personHue.js';

	interface Properties {
		href: string;
		name: string;
		line?: string;
		visit?: string;
		owed?: string;
		/**
		 * Labeled facts, one to a line, such as what a search matched on.
		 */
		facts?: readonly { label: string; value: string }[];
		doulas?: readonly CardDoula[];
		status?: Status;
		/**
		 * Given, the Client's circle takes her hue.
		 */
		clientId?: string;
		linkId?: string;
	}

	let { href, name, line, visit, owed, facts = [], doulas = [], status, clientId, linkId }: Properties = $props();

	const uid = $props.id();
	const hasFacts = $derived(Boolean(line || visit || owed || status || facts.length > 0) || doulas.length > 0);
	const parts = $derived(name.trim().split(/\s+/));
	const firstName = $derived(parts[0]!);
	const lastName = $derived(parts.length > 1 ? parts.at(-1)! : '');
</script>

<div class="card">
	<div class="head">
		<Avatar {firstName} {lastName} size="lg" personId={clientId} />
		<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- the card stretches its one link over itself with the anchor's own ::after, which the Link atom does not draw -->
		<a id={linkId} {href} class="name" aria-describedby={hasFacts ? `${uid}-facts` : undefined}><span>{name}</span></a>
	</div>
	{#if hasFacts}
		<ul id="{uid}-facts" class="facts">
			{#if line}<li><Icon name="baby" size={20} /><span>{line}</span></li>{/if}
			{#each facts as fact (fact.label)}
				<li class="fact"><span class="label">{fact.label}</span> {fact.value}</li>
			{/each}
			{#if visit}<li><Icon name="calendar-blank" size={20} /><span>{visit}</span></li>{/if}
			{#if owed}<li><Icon name="coins" size={20} /><span>{owed}</span></li>{/if}
			{#if status}
				<li class="status {status.variant}"><Icon name={status.icon} size={20} weight="fill" /><span>{status.label}</span></li>
			{/if}
			{#each doulas as doula (doula.id)}
				<li class="doula {hueOfPerson(doula.id)}">
					<Icon name="hand-heart" size={20} />
					<span>{doula.name}</span>
				</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	@layer components {
		.card {
			position: relative;
			display: flex;
			flex-direction: column;
			gap: var(--space-3);
			block-size: 100%;
			min-inline-size: 0;
			padding: var(--space-4) var(--space-5);
			border-radius: var(--radius-card);
			background-color: var(--color-surface-container);
		}

		.card:hover {
			background-color: var(--color-surface-container-high);
		}

		.card:focus-within {
			outline: var(--border-active) solid var(--color-primary);
			outline-offset: var(--focus-ring-offset);
		}

		.head {
			display: flex;
			align-items: center;
			gap: var(--space-3);
			min-inline-size: 0;
		}

		.name {
			min-inline-size: 0;
			color: var(--color-on-surface);
			font-size: var(--text-subheading-size);
			font-weight: var(--font-weight-semibold);
			text-decoration: none;
			overflow-wrap: anywhere;
		}

		.name:focus-visible {
			outline: none;
		}

		.name::after {
			content: '';
			position: absolute;
			inset: 0;
			border-radius: inherit;
		}

		.facts {
			display: grid;
			gap: var(--space-2);
			margin: 0;
			padding: 0;
			list-style: none;
			color: var(--color-on-surface-variant);
			min-inline-size: 0;
		}

		.facts > li {
			display: flex;
			align-items: flex-start;
			gap: var(--space-3);
			min-inline-size: 0;
			overflow-wrap: anywhere;
		}

		.facts > li > :global(svg) {
			flex-shrink: 0;
			block-size: 1lh;
		}

		.label {
			color: var(--color-on-surface-variant);
		}

		.fact {
			color: var(--color-on-surface);
		}

		.status {
			font-weight: var(--font-weight-medium);
		}

		.status.warning {
			color: var(--color-warning);
		}

		.status.accent {
			color: var(--color-primary);
		}

		.status.error {
			color: var(--color-error);
		}

		.doula {
			color: var(--color-on-surface);
		}

		.doula.teal > :global(svg) {
			color: var(--color-on-person-teal);
		}

		.doula.blue > :global(svg) {
			color: var(--color-on-person-blue);
		}

		.doula.green > :global(svg) {
			color: var(--color-on-person-green);
		}

		.doula.violet > :global(svg) {
			color: var(--color-on-person-violet);
		}

		.doula.olive > :global(svg) {
			color: var(--color-on-person-olive);
		}
	}
</style>
