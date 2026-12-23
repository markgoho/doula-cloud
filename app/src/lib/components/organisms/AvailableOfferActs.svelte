<script lang="ts">
	import Button from '#lib/components/atoms/Button.svelte';
	import InPlaceDate from '#lib/components/molecules/InPlaceDate.svelte';
	import type { Offer } from '#lib/offer.js';

	/*
	 * What Staff can do with a Doula who said yes to work the family picks for
	 * (#4289, ADR-0008): book in one press, record the day the family met them,
	 * and choose whether the family sees them. Each act reports its own refusal here.
	 */
	interface Properties {
		offer: Offer;
		name: string;
		isPrimary: boolean;
		onBook: () => Promise<void>;
		onShow: (isShown: boolean) => Promise<void>;
		onFamilyMet: (day: string) => Promise<void>;
		onWithdraw: () => void;
		isWithdrawFocused?: boolean;
	}

	let { offer, name, isPrimary, onBook, onShow, onFamilyMet, onWithdraw, isWithdrawFocused = false }: Properties = $props();

	const firstName = $derived(name.split(' ', 1)[0]!);

	let busy = $state<'book' | 'show'>();
	let error = $state('');
	let shownStatus = $state('');
	let isDating = $state(false);
	let wasDating = $state(false);

	async function run(act: 'book' | 'show', send: () => Promise<void>, fallback: string) {
		error = '';
		shownStatus = '';
		busy = act;
		try {
			await send();
		} catch (error_) {
			error = error_ instanceof Error ? error_.message : fallback;
		} finally {
			busy = undefined;
		}
	}

	function show() {
		const isShown = !offer.isShown;
		return run('show', async () => {
			await onShow(isShown);
			shownStatus = isShown ? `${name} shown to the family` : `${name} not shown to the family`;
		}, 'We could not change who the family sees.');
	}

	function closeDate() {
		isDating = false;
		wasDating = true;
	}
</script>

{#if isDating}
	<InPlaceDate
		label="Date the family met {firstName}"
		value={offer.familyMetOn}
		blankError={offer.familyMetOn ? undefined : `Enter the date the family met ${firstName}`}
		onSave={async (day) => {
			await onFamilyMet(day);
			closeDate();
		}}
		onCancel={closeDate}
	/>
{:else}
	<stack-l space="var(--space-3)">
		<cluster-l space="var(--space-3)">
			<Button
				label="Book {firstName}"
				ariaLabel="Book {name}"
				variant={isPrimary ? 'primary' : 'secondary'}
				loading={busy === 'book'}
				onClick={() => run('book', onBook, 'We could not book this Doula.')}
			/>
			<Button
				label={offer.isShown ? 'Stop showing' : 'Show to the family'}
				ariaLabel={offer.isShown ? `Stop showing ${name} to the family` : `Show to the family: ${name}`}
				variant="secondary"
				loading={busy === 'show'}
				onClick={show}
			/>
		</cluster-l>
		<cluster-l space="var(--space-3)">
			<Button
				label={offer.familyMetOn ? 'Change the date' : 'Family met'}
				ariaLabel={offer.familyMetOn ? `Change the date the family met ${name}` : `Family met ${name}`}
				variant="text"
				focusOnAppearing={wasDating}
				onClick={() => {
					error = '';
					isDating = true;
				}}
			/>
			<Button label="Withdraw" ariaLabel="Withdraw the Offer to {name}" variant="text" focusOnAppearing={isWithdrawFocused} onClick={onWithdraw} />
		</cluster-l>
		{#if error}
			<p role="alert">{error}</p>
		{/if}
		<span class="visually-hidden" role="status">{shownStatus}</span>
	</stack-l>
{/if}

<style>
	@layer components {
		p {
			margin: 0;
			color: var(--color-error);
		}
	}
</style>
