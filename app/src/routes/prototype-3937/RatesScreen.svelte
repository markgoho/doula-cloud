<script lang="ts">
	// PROTOTYPE (#3937): Settings, Rates.
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import CheckboxGroup from '#lib/components/molecules/CheckboxGroup.svelte';
	import FieldRow from '#lib/components/molecules/FieldRow.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import FormPage from '#lib/components/templates/FormPage.svelte';
	import TwoLayer from '#lib/components/templates/TwoLayer.svelte';
	import PanelScope from '../practices/[practiceId]/settings/PanelScope.svelte';
	import Field from '../prototype-shared/Field.svelte';
	import { cents, money, type Rates } from './walk.svelte.js';

	let { rates, practiceName }: { rates: Rates; practiceName: string } = $props();

	let isSaved = $state(false);

	const summary = $derived(
		[
			cents(rates.birth) > 0 ? `Birth ${money(cents(rates.birth))}` : '',
			rates.soldBy.includes('price') && cents(rates.price) > 0 ? `postpartum ${money(cents(rates.price))}` : '',
			rates.soldBy.includes('hour') && cents(rates.hourly) > 0 ? `postpartum ${money(cents(rates.hourly))} an hour` : ''
		]
			.filter(Boolean)
			.join(', ')
	);
	const groups = $derived([
		{ heading: 'Practice', rows: [['Practice name', practiceName], ['Website', 'Not added'], ['Request link', 'On'], ['Timezone', 'Eastern Time']] },
		{ heading: 'Care', rows: [['Practice questions', '6 questions'], ['Care Plan', '4 sections'], ['Birth Plan', '7 sections'], ['Contract', 'Saved'], ['On-call rule', '38 to 42 weeks']] },
		{ heading: 'Getting paid', rows: [['Stripe and invoices', 'Card payments on'], ['Rates', summary]] },
		{ heading: 'Security', rows: [['Two-factor authentication', 'On']] }
	]);

	function set(key: Exclude<keyof Rates, 'soldBy'>, value: string) {
		rates[key] = value;
		isSaved = false;
	}

	function save(event: SubmitEvent) {
		event.preventDefault();
		isSaved = true;
	}
</script>

{#snippet list()}
	<stack-l space="var(--space-group)">
		{#each groups as group (group.heading)}
			<section>
				<Heading level={2} variant="card" text={group.heading} />
				<ul>
					{#each group.rows as [name, value] (name)}
						<li>
							<a href="#/setting" class="row" aria-current={name === 'Rates' ? 'true' : undefined}>
								<span class="name">{name}</span>
								<span class="value">{value}</span>
							</a>
						</li>
					{/each}
				</ul>
			</section>
		{/each}
	</stack-l>
{/snippet}

{#snippet fields()}
	{#if isSaved}<Notice variant="status" message="Rates saved. {summary}." />{/if}
	<StackedForm onSubmit={save}>
		<Field label="Birth rate" hint="In dollars. A new birth Contract is drafted at this amount." kind="money" width={10} value={rates.birth} onInput={(value) => set('birth', value)} />
		<Field label="Postpartum hours included with a birth (optional)" hint="Part of the birth rate" kind="number" width={4} suffix="hours" value={rates.included} onInput={(value) => set('included', value)} />
		<CheckboxGroup
			legend="Postpartum care on its own (optional)"
			hint="Tick each way you sell it."
			options={[
				{ value: 'price', label: 'One price' },
				{ value: 'hour', label: 'By the hour' }
			]}
			value={rates.soldBy}
			onChange={(value) => {
				rates.soldBy = value;
				isSaved = false;
			}}
		/>
		{#if rates.soldBy.includes('price')}
			<Field label="Postpartum price" hint="In dollars, for all of the care" kind="money" width={10} value={rates.price} onInput={(value) => set('price', value)} />
		{/if}
		{#if rates.soldBy.includes('hour')}
			<FieldRow>
				<Field label="Hourly rate" hint="In dollars" kind="money" width={10} value={rates.hourly} onInput={(value) => set('hourly', value)} />
				<Field label="Night hourly rate (optional)" hint="For a Visit that runs past midnight" kind="money" width={10} value={rates.night} onInput={(value) => set('night', value)} />
			</FieldRow>
		{/if}
		<cluster-l space="var(--space-3)"><Button type="submit" label="Save" /></cluster-l>
	</StackedForm>
{/snippet}

{#snippet detail()}
	<PanelScope><FormPage title="Rates" fieldsets={[{ content: fields }]} /></PanelScope>
{/snippet}

<TwoLayer title="Settings" {list} {detail} hasSelection listHref="#/settings" listLabel="All settings" isTitleFoldedWhenChosen />

<style>
	/* jscpd:ignore-start -- a prototype copies the shipped look, and never merges. */
	section {
		display: grid;
		gap: var(--space-2);
	}

	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}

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

	.row[aria-current='true'] {
		--row-tint: var(--color-surface-bright);
	}

	.name {
		font-weight: var(--font-weight-semibold);
	}

	.value {
		overflow-wrap: anywhere;
		color: var(--color-on-surface-muted);
	}
	/* jscpd:ignore-end */
</style>
