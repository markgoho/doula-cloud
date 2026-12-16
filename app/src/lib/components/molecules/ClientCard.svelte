<script lang="ts">
	/*
	 * One Client on the Clients page (ADR-0077): her avatar, her name, where
	 * her care stands, the next Visit, the Doulas where there are several, and
	 * at most one status pill saying what needs doing, always on the line
	 * under the name. The whole card opens
	 * her record through the one link, her name, stretched over the card, so
	 * the link's name stays hers and nothing else on the card is a control.
	 * The other facts describe the link, so a screen reader hears them after
	 * the name. With one Doula the Clients carry the hues (`clientId`); with
	 * several, the Doulas do and the Client's circle is neutral.
	 */
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import Badge from '#lib/components/atoms/Badge.svelte';
	import Icon from '#lib/components/atoms/Icon.svelte';
	import type { CardDoula, Status } from '#lib/clientCard.js';

	interface Properties {
		href: string;
		name: string;
		line?: string;
		visit?: string;
		/**
		 * Labeled facts, one to a line, such as what a search matched on.
		 */
		facts?: readonly { label: string; value: string }[];
		onOpen?: () => void;
		doulas?: readonly CardDoula[];
		status?: Status;
		/**
		 * Given, the Client's circle takes her hue.
		 */
		clientId?: string;
		linkId?: string;
	}

	let { href, name, line, visit, facts = [], onOpen, doulas = [], status, clientId, linkId }: Properties = $props();

	const uid = $props.id();
	const hasFacts = $derived(Boolean(line || visit || facts.length > 0) || doulas.length > 0);
	const parts = $derived(name.trim().split(/\s+/));
	const firstName = $derived(parts[0]!);
	const lastName = $derived(parts.length > 1 ? parts.at(-1)! : '');
</script>

<div class="card">
	<Avatar {firstName} {lastName} size="lg" personId={clientId} />
	<div class="body">
		<div class="head">
			<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- the card stretches its one link over itself with the anchor's own ::after, which the Link atom does not draw -->
			<a id={linkId} {href} onclick={onOpen} class="name" aria-describedby={hasFacts ? `${uid}-facts` : undefined}><span>{name}</span></a>
			{#if status}
				<Badge label={status.label} variant={status.variant} />
			{/if}
		</div>
		{#if hasFacts}
			<div id="{uid}-facts" class="facts">
				{#if line}<span class="line">{line}</span>{/if}
				{#each facts as fact (fact.label)}
					<span class="fact"><span class="label">{fact.label}</span> {fact.value}</span>
				{/each}
				{#if visit}
					<span class="visit"><Icon name="calendar-blank" size={16} /><span>{visit}</span></span>
				{/if}
				{#if doulas.length > 0}
					<span class="doulas">
						<span class="faces" aria-hidden="true">
							{#each doulas as doula (doula.id)}<Avatar firstName={doula.firstName} lastName={doula.lastName} size="xs" personId={doula.id} />{/each}
						</span>
						<span aria-hidden="true">{doulas.map((doula) => doula.firstName).join(', ')}</span>
						<span class="visually-hidden">{doulas.map((doula) => doula.name).join(', ')}</span>
					</span>
				{/if}
			</div>
		{/if}
	</div>
</div>

<style>
	@layer components {
		.card {
			position: relative;
			display: flex;
			align-items: flex-start;
			gap: var(--space-4);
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

		.body {
			display: grid;
			gap: var(--space-1);
			flex: 1;
			min-inline-size: 0;
		}

		.head {
			display: grid;
			justify-items: start;
			gap: var(--space-1);
		}

		.name {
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
			gap: var(--space-1);
			color: var(--color-on-surface-variant);
			min-inline-size: 0;
		}

		.label {
			color: var(--color-on-surface-variant);
		}

		.fact {
			color: var(--color-on-surface);
			overflow-wrap: anywhere;
		}

		.visit,
		.doulas {
			display: inline-flex;
			align-items: center;
			gap: var(--space-2);
			flex-wrap: wrap;
		}

		.faces {
			display: inline-flex;
			gap: var(--space-1);
		}

	}
</style>
