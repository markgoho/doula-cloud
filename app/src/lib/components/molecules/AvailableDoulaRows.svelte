<script lang="ts">
	/*
	 * The Doulas who could take some days, one row each: an avatar, a name,
	 * the one fact that decides it, and the act. An employee is put on call;
	 * a contractor is sent an Offer. The drawer lists them plain; a record
	 * draws them as tinted rows under its gap in cover. One list, so the two
	 * cannot say it differently.
	 */
	import type { AvailableDoula } from '#lib/availableDoulas.js';
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import Button from '#lib/components/atoms/Button.svelte';

	interface Properties {
		doulas: readonly AvailableDoula[];
		onPut: (doula: AvailableDoula) => void;
		onOffer: (doula: AvailableDoula) => void;
		busyId?: string;
		/**
		The contractor whose Offer was just canceled: the act takes focus back.
		*/
		refocusedId?: string;
		isTinted?: boolean;
	}

	let { doulas, onPut, onOffer, busyId = '', refocusedId, isTinted = false }: Properties = $props();
</script>

<ul class="people" class:tinted={isTinted}>
	{#each doulas as doula, index (doula.staffId)}
		<li>
			<Avatar personId={doula.staffId} pictureOf={doula.staffId} size="md" />
			<span class="who">
				<span class="name">{doula.name}</span>
				<span class="fact">{doula.why}</span>
			</span>
			{#if doula.isContractor}
				<Button label="Send an Offer" variant="secondary" size="sm" ariaLabel="Send an Offer, {doula.name}" focusOnAppearing={refocusedId === doula.staffId} onClick={() => onOffer(doula)} />
			{:else}
				<Button
					label="Add"
					variant={index === 0 ? 'primary' : 'secondary'}
					size="sm"
					ariaLabel="Add, {doula.name}"
					loading={busyId === doula.staffId}
					disabled={busyId !== '' && busyId !== doula.staffId}
					onClick={() => onPut(doula)}
				/>
			{/if}
		</li>
	{/each}
</ul>

<style>
	@layer components {
		.people {
			display: grid;
			gap: var(--space-3);
			margin: 0;
			padding: 0;
			list-style: none;
		}

		.people li {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-2) var(--space-3);
		}

		.tinted {
			gap: var(--space-2);
		}

		.tinted li {
			padding: var(--space-3) var(--space-4);
			border-radius: var(--radius-card);
			background-color: var(--color-surface-container);
		}

		.who {
			display: grid;
			flex: 1 1 calc(15 * var(--digit-width));
			max-inline-size: calc(20 * var(--digit-width));
			min-inline-size: 0;
			overflow-wrap: break-word;
		}

		.name {
			font-weight: var(--font-weight-semibold);
		}

		.fact {
			color: var(--color-on-surface-variant);
		}
	}
</style>
