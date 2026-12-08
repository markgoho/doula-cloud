<script lang="ts">
	/*
	 * PROTOTYPE (#3033): the Contract pane. Where the Contract is, in facts
	 * (`facts`) or as three steps (`steps`); a void request as a decision at
	 * the top with both answers beside it; voiding as a quiet last act that
	 * says what it does only when pressed. Acts are inert.
	 */
	import type { Snippet } from 'svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Icon from '#lib/components/atoms/Icon.svelte';

	interface Stamp {
		at: string;
		by: string;
	}

	interface Props {
		variant: 'facts' | 'steps' | 'stack';
		status: string;
		sent?: Stamp;
		signed?: Stamp;
		fee: string;
		say: (instant: string) => string;
		request?: { requestedByName: string; reason: string; createdAt: string };
		canDecide: boolean;
		clientName: string;
		text: Snippet;
	}

	let { variant, status, sent, signed, fee, say, request, canDecide, clientName, text }: Props = $props();

	let isVoiding = $state(false);
	let isReading = $state(false);

	const steps = $derived([
		{ name: 'Draft', done: true, detail: status === 'draft' ? 'Not sent yet' : '' },
		{ name: 'Sent', done: status !== 'draft', detail: sent ? `${say(sent.at)} by ${sent.by}` : '' },
		{ name: 'Signed', done: status === 'signed', detail: signed ? `${say(signed.at)} by ${signed.by}` : status === 'sent' ? `Waiting for ${clientName}` : '' }
	]);

	const where = $derived(status === 'draft' ? 'Draft, not sent yet' : status === 'sent' ? `Sent, waiting for ${clientName} to sign` : 'Signed');
</script>

{#snippet voidWarning()}
	<p class="quiet">
		Voiding ends this Contract for good. Nothing more can be invoiced under it, and an Invoice already raised stays owed until it is paid or
		written off. A new Contract starts again from a Draft.
	</p>
{/snippet}

<div class="column pane">
	{#if request}
		<section class="decide">
			<h3><Icon name="warning" size={20} />{request.requestedByName} asked to void this Contract</h3>
			<p class="quiet">{say(request.createdAt)}</p>
			<p>{request.reason}</p>
			{#if canDecide}
				{@render voidWarning()}
				<span class="acts">
					<Button label="Void this Contract" variant="destructive" />
					<Button label="Decline" variant="secondary" />
				</span>
			{/if}
		</section>
	{/if}

	{#if variant === 'stack'}
		<div class="stack">
			<p class="fee"><span class="quiet">Fee</span><strong>{fee}</strong></p>
			<ol>
				{#each steps as step (step.name)}
					<li class:done={step.done}>
						<span class="dot">{#if step.done}<Icon name="check" size={16} />{/if}</span>
						<span class="name">{step.name}</span>
						<span class="quiet">{step.detail}</span>
					</li>
				{/each}
			</ol>
		</div>
	{:else if variant === 'steps'}
		<ol class="steps">
			{#each steps as step (step.name)}
				<li class:done={step.done}>
					<span class="name">{#if step.done}<Icon name="check" size={16} />{/if}{step.name}</span>
					{#if step.detail}<span class="quiet">{step.detail}</span>{/if}
				</li>
			{/each}
		</ol>
		<dl class="facts"><div><dt>Fee</dt><dd>{fee}</dd></div></dl>
	{:else}
		<dl class="facts">
			<div><dt>Contract</dt><dd>{where}</dd></div>
			<div><dt>Fee</dt><dd>{fee}</dd></div>
			{#if sent}<div><dt>Sent</dt><dd>{say(sent.at)} by {sent.by}</dd></div>{/if}
			{#if signed}<div><dt>Signed</dt><dd>{say(signed.at)} by {signed.by}</dd></div>{/if}
		</dl>
	{/if}

	<span class="acts">
		{#if status === 'draft'}
			<Button label="Send Contract" />
			<Button label="Change the Draft Contract" variant="secondary" />
		{:else if status === 'sent'}
			<Button label="Send it again" variant="secondary" />
		{:else}
			<Button label="Download signed Contract (PDF)" icon="file-text" variant="secondary" />
		{/if}
		<Button label={isReading ? 'Hide the Contract text' : 'Read the Contract text'} variant="secondary" expanded={isReading} onClick={() => (isReading = !isReading)} />
	</span>
	{#if isReading}<div class="text">{@render text()}</div>{/if}

	{#if status !== 'draft' && !request}
		<div class="last">
			{#if isVoiding}
				{@render voidWarning()}
				<span class="acts">
					<Button label={canDecide ? 'Void this Contract' : 'Ask to void it'} variant="destructive" />
					<Button label="Cancel" variant="secondary" onClick={() => (isVoiding = false)} />
				</span>
			{:else}
				<Button label={canDecide ? 'Void this Contract' : 'Ask to void this Contract'} variant="link" onClick={() => (isVoiding = true)} />
			{/if}
		</div>
	{/if}
</div>

<style>
	dl,
	dd,
	p,
	h3,
	ol {
		margin: 0;
		padding: 0;
	}

	.pane {
		container-type: inline-size;
		display: grid;
		gap: var(--space-4);
		justify-items: start;
	}

	.quiet,
	dt {
		color: var(--color-on-surface-variant);
	}

	.decide {
		display: grid;
		gap: var(--space-2);
		justify-items: start;
		inline-size: 100%;
		padding-block: var(--space-4);
		border-block: var(--border-thin) solid var(--color-outline-variant);
	}

	.decide p {
		max-inline-size: var(--measure);
	}

	h3 {
		display: flex;
		gap: var(--space-2);
		align-items: center;
		font-size: var(--text-subheading-size);
		font-weight: 600;
	}

	h3 :global(svg) {
		color: var(--color-warning);
	}

	.facts {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 13rem), 1fr));
		inline-size: 100%;
		border-block: var(--border-thin) solid var(--color-outline-variant);
	}

	.facts div {
		display: grid;
		gap: var(--space-1);
		padding-block: var(--space-3);
		padding-inline-end: var(--space-4);
	}

	.facts dd {
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}

	.steps {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: var(--space-2);
		inline-size: 100%;
		list-style: none;
	}

	.steps li {
		display: grid;
		gap: var(--space-1);
		align-content: start;
		padding-block-start: var(--space-2);
		border-block-start: var(--space-1) solid var(--color-outline-variant);
		color: var(--color-on-surface-variant);
	}

	.steps li.done {
		border-block-start-color: var(--color-on-surface);
		color: var(--color-on-surface);
	}

	.name {
		display: flex;
		gap: var(--space-1);
		align-items: center;
		font-weight: 600;
	}

	.stack {
		display: grid;
		inline-size: min(100%, 30rem);
		border-block: var(--border-thin) solid var(--color-outline-variant);
	}

	.fee {
		display: flex;
		gap: var(--space-4);
		align-items: baseline;
		justify-content: space-between;
		padding-block: var(--space-3);
		border-block-end: var(--border-thin) solid var(--color-outline-variant);
	}

	.fee strong {
		font-size: var(--text-subheading-size);
		font-variant-numeric: tabular-nums;
	}

	.stack ol {
		display: grid;
		padding-block: var(--space-3);
		list-style: none;
	}

	.stack li {
		position: relative;
		display: grid;
		grid-template-columns: 1.5rem 4.5rem minmax(0, 1fr);
		gap: var(--space-2);
		align-items: baseline;
		padding-block: var(--space-2);
		color: var(--color-on-surface-variant);
	}

	.stack li.done {
		color: var(--color-on-surface);
	}

	.dot {
		display: grid;
		place-items: center;
		inline-size: 1.5rem;
		block-size: 1.5rem;
		align-self: center;
		border: var(--border-thin) solid var(--color-outline);
		border-radius: var(--radius-pill);
		background-color: var(--color-surface);
		z-index: 1;
	}

	.stack li.done .dot {
		border-color: var(--color-on-surface);
		background-color: var(--color-on-surface);
		color: var(--color-surface);
	}

	.stack li:not(:last-child)::after {
		content: '';
		position: absolute;
		inset-inline-start: calc(0.75rem - var(--border-thin) / 2);
		inset-block: 50% -50%;
		border-inline-start: var(--border-thin) solid var(--color-outline);
	}

	.acts {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2) var(--space-3);
	}

	.text {
		inline-size: 100%;
		max-inline-size: var(--measure);
	}

	.last {
		display: grid;
		gap: var(--space-2);
		justify-items: start;
		padding-block-start: var(--space-4);
	}

	.last p {
		max-inline-size: var(--measure);
	}

	@container (max-width: 30rem) {
		.steps {
			grid-template-columns: 1fr;
		}

		.steps li {
			padding-block: 0;
			padding-inline-start: var(--space-3);
			border-block-start: 0;
			border-inline-start: var(--space-1) solid var(--color-outline-variant);
		}

		.steps li.done {
			border-inline-start-color: var(--color-on-surface);
		}
	}
</style>
