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
	import { onMount } from 'svelte';
	import Button from '$ui/atoms/Button.svelte';
	import TextInput from '$ui/atoms/TextInput.svelte';
	import ErrorSummary, { type FormError } from '$ui/molecules/ErrorSummary.svelte';
	import LabeledField from '$ui/molecules/LabeledField.svelte';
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
	const answers = $state({ name: '', email: '', phone: '' });

	onMount(() => {
		isHydrated = true;
	});

	const refused = $derived<FormError[]>(
		REQUEST_FIELDS.filter((field) => errors[field] !== undefined).map((field) => ({
			targetId: `request-${field}`,
			message: String(errors[field])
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
		} catch {
			navigate('/request/try-later');
		} finally {
			isSending = false;
		}
	}
</script>

<ErrorSummary errors={refused} />

<form class="stack-l" method="post" action={requestEndpoint(slug)} novalidate={isHydrated} onsubmit={submit}>
	<LabeledField id="request-name" label={LABELS.name} error={errors.name}>
		{#snippet children({ id, describedBy, invalid })}
			<TextInput
				{id}
				{describedBy}
				{invalid}
				name="name"
				autocomplete="name"
				maxlength={100}
				required
				value={answers.name}
				onInput={(next) => (answers.name = next)}
			/>
		{/snippet}
	</LabeledField>

	<LabeledField id="request-email" label={LABELS.email} error={errors.email}>
		{#snippet children({ id, describedBy, invalid })}
			<TextInput
				{id}
				{describedBy}
				{invalid}
				name="email"
				type="email"
				autocomplete="email"
				inputmode="email"
				maxlength={254}
				required
				value={answers.email}
				onInput={(next) => (answers.email = next)}
			/>
		{/snippet}
	</LabeledField>

	<LabeledField id="request-phone" label={LABELS.phone} error={errors.phone}>
		{#snippet children({ id, describedBy, invalid })}
			<TextInput
				{id}
				{describedBy}
				{invalid}
				name="phone"
				type="tel"
				autocomplete="tel"
				maxlength={30}
				value={answers.phone}
				onInput={(next) => (answers.phone = next)}
			/>
		{/snippet}
	</LabeledField>

	<LabeledField
		id="request-message"
		label={LABELS.message}
		hint="You could say what support you're looking for and when your baby is due or was born. Don't include medical details."
		error={errors.message}
	>
		{#snippet children({ id, describedBy, invalid })}
			<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- the Textarea atom draws a character counter against maxLength, which adds words to this page; the courtesy maxlength stays on the native control -->
			<textarea {id} name="message" rows="6" maxlength="1000" aria-invalid={invalid ? 'true' : undefined} aria-describedby={describedBy}></textarea>
		{/snippet}
	</LabeledField>

	<!-- eslint-disable svelte/no-restricted-html-elements -- the honeypot is a field nobody sees or types in: TextInput is a visible control with no tabindex, and this one must stay out of the tab order -->
	<div class="visually-hidden">
		<label for="request-website">Leave this empty</label>
		<input id="request-website" name="website" type="text" tabindex="-1" autocomplete="off" />
	</div>
	<!-- eslint-enable svelte/no-restricted-html-elements -->

	<p class="privacy">
		{`Your request goes to ${name}. ${PRODUCT_NAME} is the software the practice uses and stores the request for the practice. ${PRODUCT_NAME} doesn't sell it or use it to advertise to you.`}
		The <a href="/privacy">Privacy Policy</a> says more.
	</p>

	<Button label="Send request" type="submit" loading={isSending} />
</form>

<style>
	textarea {
		inline-size: 100%;
		max-inline-size: var(--measure);
		padding: var(--space-2) var(--space-3);
		border: var(--border-thin) solid var(--color-outline);
		border-radius: var(--radius-field);
		background-color: var(--color-surface-bright);
		color: var(--color-on-surface);
		font: inherit;
		resize: vertical;
	}

	textarea[aria-invalid='true'] {
		border-color: var(--color-error);
		box-shadow: inset 0 0 0 var(--border-thin) var(--color-error);
	}

	textarea:focus-visible,
	a:focus-visible {
		outline: var(--focus-ring-width) solid var(--color-primary);
		outline-offset: var(--focus-ring-offset);
	}

	.privacy {
		color: var(--color-on-surface-variant);
	}

	a {
		color: var(--color-primary);
	}

	form {
		gap: var(--space-group);
	}
</style>
