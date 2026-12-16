<!--
@component
The form on a Practice's request page (#3178, ADR-0070): a name, an email
address, and optionally a phone number and a message.

It is a plain `<form method="post">` first. With JavaScript off, or before
the page has loaded its script, the browser checks `required` and the
email format, posts the fields URL-encoded to the endpoint, and follows the
`303` the BFF answers with to the page for the outcome. Nothing here is
needed for that.

Once the script has run, the form adds `novalidate` and posts JSON itself,
so a refusal can show GOV.UK's error summary and a message on each field
from the `details` the BFF wrote, with focus moved to the summary. The same
checks run on the server either way; `required` and `maxlength` here are a
courtesy.

The `website` field is a honeypot. It is hidden from the eye and out of the
tab order, and its label tells a person who meets it with a screen reader
to leave it empty.
-->
<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { PRODUCT_NAME } from '#lib/product.js';
	import { outcomeOf, requestEndpoint, REQUEST_FIELDS, type FieldErrors, type RequestField } from '#lib/requestLink.js';

	interface Properties {
		slug: string;
		name: string;
		// The move to the next page. The route passes `location.assign`; a
		// spec passes a spy, because a test page cannot be navigated away.
		navigate: (path: string) => void;
		// The network, for a spec to replace.
		send?: typeof fetch;
	}

	let { slug, name, navigate, send = fetch }: Properties = $props();

	const LABELS: Record<RequestField, string> = {
		name: 'Your name',
		email: 'Email address',
		phone: 'Phone number (optional)',
		message: 'Message (optional)'
	};

	let isHydrated = $state(false);
	let isSending = $state(false);
	let errors = $state<FieldErrors>({});
	let summary = $state<HTMLDivElement>();

	onMount(() => {
		isHydrated = true;
	});

	const refused = $derived(
		REQUEST_FIELDS.filter((field) => errors[field] !== undefined).map((field) => ({
			href: `#request-${field}`,
			message: errors[field]
		}))
	);

	// A body that is not JSON is read as no body at all, which outcomeOf
	// treats as a failure of ours.
	async function readJson(response: Response): Promise<unknown> {
		try {
			return await response.json();
		} catch {
			return undefined;
		}
	}

	async function submit(event: SubmitEvent & { currentTarget: HTMLFormElement }) {
		event.preventDefault();
		if (isSending) return;
		isSending = true;
		errors = {};
		try {
			const body = Object.fromEntries(new FormData(event.currentTarget));
			const response = await send(requestEndpoint(slug), {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(body)
			});
			const outcome = outcomeOf(response.status, await readJson(response));
			if (outcome.kind === 'sent') {
				navigate(`/p/${encodeURIComponent(slug)}/request/sent`);
				return;
			}
			if (outcome.kind === 'redirect') {
				navigate(outcome.path);
				return;
			}
			errors = outcome.errors;
			await tick();
			summary?.focus();
		} catch {
			navigate('/request/try-later');
		} finally {
			isSending = false;
		}
	}
</script>

{#if refused.length > 0}
	<div class="summary" bind:this={summary} tabindex="-1">
		<div class="stack-l" role="alert">
			<h2>There is a problem</h2>
			<ul>
				{#each refused as item (item.href)}
					<li><a href={item.href}>{String(item.message)}</a></li>
				{/each}
			</ul>
		</div>
	</div>
{/if}

<form class="stack-l" method="post" action={requestEndpoint(slug)} novalidate={isHydrated} onsubmit={submit}>
	<div class="field">
		<label for="request-name">{LABELS.name}</label>
		{#if errors.name}<p id="request-name-error" class="error">{errors.name}</p>{/if}
		<input
			id="request-name"
			name="name"
			type="text"
			autocomplete="name"
			maxlength="100"
			required
			aria-invalid={errors.name ? 'true' : undefined}
			aria-describedby={errors.name ? 'request-name-error' : undefined}
		/>
	</div>

	<div class="field">
		<label for="request-email">{LABELS.email}</label>
		{#if errors.email}<p id="request-email-error" class="error">{errors.email}</p>{/if}
		<input
			id="request-email"
			name="email"
			type="email"
			autocomplete="email"
			inputmode="email"
			spellcheck="false"
			maxlength="254"
			required
			aria-invalid={errors.email ? 'true' : undefined}
			aria-describedby={errors.email ? 'request-email-error' : undefined}
		/>
	</div>

	<div class="field">
		<label for="request-phone">{LABELS.phone}</label>
		{#if errors.phone}<p id="request-phone-error" class="error">{errors.phone}</p>{/if}
		<input
			id="request-phone"
			name="phone"
			type="tel"
			autocomplete="tel"
			maxlength="30"
			aria-invalid={errors.phone ? 'true' : undefined}
			aria-describedby={errors.phone ? 'request-phone-error' : undefined}
		/>
	</div>

	<div class="field">
		<label for="request-message">{LABELS.message}</label>
		<p id="request-message-hint" class="hint">
			You could say what support you're looking for and when your baby is due or was born. Don't
			include medical details.
		</p>
		{#if errors.message}<p id="request-message-error" class="error">{errors.message}</p>{/if}
		<textarea
			id="request-message"
			name="message"
			rows="6"
			maxlength="1000"
			aria-invalid={errors.message ? 'true' : undefined}
			aria-describedby={errors.message ? 'request-message-hint request-message-error' : 'request-message-hint'}
		></textarea>
	</div>

	<div class="visually-hidden">
		<label for="request-website">Leave this empty</label>
		<input id="request-website" name="website" type="text" tabindex="-1" autocomplete="off" />
	</div>

	<p class="privacy">
		{`Your request goes to ${name}. ${PRODUCT_NAME} is the software the practice uses and stores the request for the practice. ${PRODUCT_NAME} doesn't sell it or use it to advertise to you.`}
		The <a href="/privacy">Privacy Policy</a> says more.
	</p>

	<button type="submit" disabled={isSending}>Send request</button>
</form>

<style>
	.field {
		display: flex;
		flex-direction: column;
		gap: var(--space-label);
	}

	label {
		font-weight: var(--font-weight-medium);
		color: var(--color-on-surface);
	}

	.hint {
		color: var(--color-on-surface-variant);
	}

	.error {
		color: var(--color-error);
		font-weight: var(--font-weight-medium);
	}

	input,
	textarea {
		inline-size: 100%;
		padding: var(--space-3);
		border: var(--border-thin) solid var(--color-outline);
		border-radius: var(--radius-field);
		background-color: var(--color-surface-bright);
		color: var(--color-on-surface);
		font: inherit;
	}

	textarea {
		resize: vertical;
	}

	input[aria-invalid='true'],
	textarea[aria-invalid='true'] {
		border: var(--border-active) solid var(--color-error);
	}

	.privacy {
		color: var(--color-on-surface-variant);
	}

	button {
		justify-self: start;
		padding: var(--space-3) var(--space-5);
		border: 0;
		min-block-size: var(--hit-target-min);
		border-radius: var(--radius-pill);
		background-color: var(--color-primary);
		color: var(--color-on-primary);
		font: inherit;
		font-weight: var(--text-label-weight);
		cursor: pointer;
	}

	button:hover {
		background-color: var(--color-primary-hover);
	}

	button:disabled {
		cursor: progress;
	}

	input:focus-visible,
	textarea:focus-visible,
	button:focus-visible,
	a:focus-visible {
		outline: var(--focus-ring-width) solid var(--color-primary);
		outline-offset: var(--focus-ring-offset);
	}

	form {
		gap: var(--space-group);
	}

	.summary [role='alert'] {
		gap: var(--space-3);
	}

	.summary {
		padding: var(--space-5);
		border: var(--border-active) solid var(--color-error);
		border-radius: var(--radius);
		color: var(--color-on-surface);
	}

	.summary:focus {
		outline: var(--focus-ring-width) solid var(--color-error);
		outline-offset: var(--focus-ring-offset);
	}

	.summary h2 {
		font-size: var(--text-heading-size);
		font-weight: var(--text-heading-weight);
		line-height: var(--text-heading-leading);
	}

	.summary ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.summary li + li {
		margin-block-start: var(--space-2);
	}

	.summary a {
		color: var(--color-error);
	}
</style>
