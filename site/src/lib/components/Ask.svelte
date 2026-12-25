<!--
@component
Asking at /ask (#4578, design C on #4427): every answer stays on the page in
the order it was asked, and the box follows the last one. Three questions to
press stand above it until the first is asked.

The ids of earlier questions are held here and nowhere else, so a reload
starts again. Focus goes to the question just asked, and a status line says
when its answer is being written and when it is there.
-->
<script lang="ts">
	import { onMount, tick } from 'svelte';
	import Button from '$ui/atoms/Button.svelte';
	import Textarea from '$ui/atoms/Textarea.svelte';
	import LabeledField from '$ui/molecules/LabeledField.svelte';
	import { ASK_ENDPOINT, COUNT_WITHIN, EARLIER, lengthOf, MAX_QUESTION, replyOf, type AskPageCopy, type Refused, type Shown } from '#lib/ask.js';
	import type { PressQuestion } from '#lib/askCopy.js';
	import AskAnswer from '#lib/components/AskAnswer.svelte';
	import PressQuestions from '#lib/components/PressQuestions.svelte';

	interface Properties {
		copy: AskPageCopy;
		// The network, for a spec to replace.
		send?: typeof fetch;
	}

	let { copy, send = fetch }: Properties = $props();

	interface Exchange {
		question: string;
		reply?: Shown;
	}

	const BOX = 'ask-question';
	// Past the BFF's own 25 seconds, so its answer is always the one shown.
	const GIVE_UP_MS = 40_000;

	let exchanges = $state.raw<Exchange[]>([]);
	let draft = $state('');
	let website = $state('');
	let error = $state<string>();
	let isReady = $state(false);
	let isWriting = $state(false);
	let list = $state<HTMLOListElement>();
	// A pressed question whose answer never came: its words are in the box,
	// and sent unchanged it is still the pressed one.
	let unanswered: PressQuestion | undefined;

	const starters = $derived(copy.questions.filter((question) => question.page === '/ask'));
	const isOver = $derived(exchanges.at(-1)?.reply?.isLast === true);
	const isNearLimit = $derived(lengthOf(draft) > MAX_QUESTION - COUNT_WITHIN);
	const status = $derived.by(() => {
		if (isWriting) return copy.page.writing;
		return error === undefined && exchanges.length > 0 ? copy.page.ready : '';
	});

	onMount(() => {
		isReady = true;
		const name = location.hash.slice(1);
		const pressed = copy.questions.find((question) => question.name === name);
		if (pressed === undefined) return;
		// Off the address first, so that a reload asks nothing.
		history.replaceState(history.state, '', location.pathname);
		void ask(pressed.question, pressed);
	});

	async function post(question: string, pressed?: PressQuestion): Promise<Shown | Refused> {
		const earlier = exchanges.flatMap(({ reply }) => reply?.id ?? []).slice(-EARLIER);
		try {
			const response = await send(ASK_ENDPOINT, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ ...(pressed === undefined ? { question } : { pressed: pressed.name }), earlier, website }),
				signal: AbortSignal.timeout(GIVE_UP_MS)
			});
			return replyOf(response.status, await response.json(), copy.lines);
		} catch {
			return { kind: 'refused', message: copy.lines['try-again'] };
		}
	}

	async function refuse(message: string) {
		error = message;
		await tick();
		document.querySelector<HTMLElement>(`#${BOX}`)?.focus();
	}

	async function ask(question: string, pressed?: PressQuestion) {
		if (isWriting) return;
		const before = exchanges;
		const answering = post(question, pressed);
		isWriting = true;
		error = undefined;
		exchanges = [...before, { question }];
		await tick();
		list?.querySelector<HTMLElement>(':scope > li:last-child h2')?.focus();

		const reply = await answering;
		isWriting = false;
		if (reply.kind === 'shown') {
			unanswered = undefined;
			exchanges = [...before, { question, reply }];
			return;
		}
		unanswered = pressed;
		exchanges = before;
		// Words typed while the answer was being written stay, after these.
		draft = draft.trim() === '' ? question : `${question}\n${draft}`;
		await refuse(reply.message);
	}

	function submit(event: SubmitEvent) {
		event.preventDefault();
		const question = draft.trim();
		if (question === '') void refuse(copy.lines.empty);
		else if (lengthOf(question) > MAX_QUESTION) void refuse(copy.lines['too-long']);
		else {
			draft = '';
			void ask(question, unanswered?.question === question ? unanswered : undefined);
		}
	}
</script>

<p class="visually-hidden status" role="status">{status}</p>

{#if exchanges.length > 0}
	<ol bind:this={list}>
		{#each exchanges as { question, reply }, index (index)}
			<li class="stack-l">
				<h2 tabindex="-1">{question}</h2>
				<div class="answer stack-l">
					{#if reply}
						<AskAnswer {reply} source={copy.page.source} />
					{:else}
						<p class="writing" aria-hidden="true">{copy.page.writing}</p>
					{/if}
				</div>
			</li>
		{/each}
	</ol>
{:else}
	<section class="starters stack-l needs-script">
		<h2>{copy.page.starters}</h2>
		<PressQuestions questions={starters} onPress={(question) => void ask(question.question, question)} />
	</section>
{/if}

{#if !isOver}
	<form class="stack-l needs-script" novalidate onsubmit={submit}>
		<LabeledField id={BOX} label={copy.page.label} {error}>
			{#snippet children({ id, describedBy, invalid })}
				<Textarea
					{id}
					{describedBy}
					{invalid}
					rows={3}
					maxLength={isNearLimit ? MAX_QUESTION : undefined}
					value={draft}
					onInput={(next) => (draft = next)}
				/>
			{/snippet}
		</LabeledField>

		<!-- eslint-disable svelte/no-restricted-html-elements -- the honeypot is a field nobody sees or types in: TextInput is a visible control with no tabindex, and this one must stay out of the tab order -->
		<div class="visually-hidden">
			<label for="ask-website">Leave this empty</label>
			<input id="ask-website" type="text" tabindex="-1" autocomplete="off" bind:value={website} />
		</div>
		<!-- eslint-enable svelte/no-restricted-html-elements -->

		<!-- Off until the script runs: a form sent without it would put the question in the address. -->
		<Button label={copy.page.button} type="submit" size="lg" disabled={!isReady} loading={isWriting} />
	</form>
{/if}

<style>
	/* ReadingPage gives a paragraph the column's width, and a hidden one that
	   wide scrolls a 320px page sideways. */
	.status {
		inline-size: min-content;
	}

	ol {
		display: flex;
		flex-direction: column;
		gap: var(--space-8);
		padding: 0;
		list-style: none;
	}

	h2 {
		scroll-margin-block-start: var(--space-4);
		font-size: var(--text-heading-size);
		font-weight: var(--text-heading-weight);
		line-height: var(--text-heading-leading);
		letter-spacing: var(--text-heading-tracking);
		overflow-wrap: anywhere;
		outline: none;
	}

	.starters h2 {
		font-size: var(--text-subheading-size);
		line-height: var(--text-subheading-leading);
		letter-spacing: var(--text-subheading-tracking);
	}

	.answer {
		padding: var(--space-5);
		border-radius: var(--radius-card);
		background-color: var(--color-surface-bright);
	}

	.writing {
		color: var(--color-on-surface-variant);
	}

	form {
		gap: var(--space-4);
	}

	@media (scripting: none) {
		.needs-script {
			display: none;
		}
	}
</style>
