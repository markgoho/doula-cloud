<script lang="ts">
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import Badge from '#lib/components/atoms/Badge.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import { firstNameOf, pickHeading, type DoulaPick } from '#lib/doulaPick.js';

	/*
	 * The Doulas a Client picks from (#4289, ADR-0008): a picture, a name and
	 * a button each. The pick can change until somebody is booked. A Doula who
	 * was picked and can no longer do it stays, as not available and no more.
	 */
	interface Properties {
		pick: DoulaPick;
		/**
		Keeps the pick and brings `pick` up to date, on a refusal too.
		*/
		onPick: (id: string) => Promise<void>;
	}

	let { pick, onPick }: Properties = $props();

	let pickingId = $state('');
	let error = $state('');
	let hasPicked = $state(false);

	const heading = $derived(pickHeading(pick));

	async function choose(id: string) {
		error = '';
		pickingId = id;
		hasPicked = true;
		try {
			await onPick(id);
		} catch (error_) {
			error = error_ instanceof Error ? error_.message : "We couldn't save your pick. Try again.";
		} finally {
			pickingId = '';
		}
	}
</script>

<section>
	{#key heading}
		<Heading level={2} text={heading} focusOnAppearing={hasPicked} />
	{/key}
	<ul>
		{#each pick.doulas as doula (doula.id)}
			<li>
				<span class="who">
					<Avatar personId={doula.name} pictureOf={doula.picture} size="md" />
					<strong>{doula.name}</strong>
				</span>
				{#if !doula.isAvailable}
					<Badge label="Not available" variant="neutral" />
				{:else if doula.isPicked}
					<Badge label="Picked" variant="success" />
				{:else}
					<Button
						label="Pick {firstNameOf(doula)}"
						ariaLabel="Pick {doula.name}"
						variant="secondary"
						loading={pickingId === doula.id}
						onClick={() => choose(doula.id)}
					/>
				{/if}
			</li>
		{/each}
	</ul>
	{#if error}
		<Notice variant="error" message={error} />
	{/if}
</section>

<style>
	@layer components {
		section {
			display: flex;
			flex-direction: column;
			gap: var(--space-3);
		}

		ul {
			display: grid;
			gap: var(--space-5);
			margin: 0;
			padding: var(--space-5);
			border-radius: var(--radius-card);
			background-color: var(--color-surface-container);
			list-style: none;
		}

		li {
			display: flex;
			flex-wrap: wrap;
			gap: var(--space-3) var(--space-4);
			align-items: center;
		}

		.who {
			display: flex;
			/* tokens:ignore -- a name's own width before the button wraps under it. */
			flex: 1 1 12rem;
			gap: var(--space-3);
			align-items: center;
			min-inline-size: 0;
			overflow-wrap: anywhere;
		}
	}
</style>
