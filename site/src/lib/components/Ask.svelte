<!--
@component
Asking at /ask (#4578; the founder picked this layout, "One screen", on
2026-12-25): the box at the top, and under it either the questions to press
or one answer. Typing brings up the ready questions like it, and the
questions already asked stay at the foot, one press away.

By keyboard: the box has focus from the start and gets it back after every
question. Enter asks, Shift+Enter starts a line, Down goes into the list,
Up in an empty box brings back the last question, Escape clears.

A question to press has its answer in the page, so it shows at once. The BFF
is told of it only to keep the record, which a follow-up needs.

The ids of earlier questions are held here and nowhere else, so a reload
starts again.
-->
<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { on } from 'svelte/events';
	import Button from '$ui/atoms/Button.svelte';
	import Textarea from '$ui/atoms/Textarea.svelte';
	import LabeledField from '$ui/molecules/LabeledField.svelte';
	import {
		ASK_ENDPOINT,
		COUNT_WITHIN,
		EARLIER,
		lengthOf,
		listedQuestions,
		MAX_QUESTION,
		questionsLike,
		replyOf,
		sameQuestion,
		savedReply,
		type AskPageCopy,
		type Refused,
		type Shown
	} from '#lib/ask.js';
	import type { PressQuestion } from '#lib/askCopy.js';
	import AskAnswer from '#lib/components/AskAnswer.svelte';
	import LinkedWords from '#lib/components/LinkedWords.svelte';

	interface Properties {
		copy: AskPageCopy;
		// The network, for a spec to replace.
		send?: typeof fetch;
	}

	let { copy, send = fetch }: Properties = $props();

	interface Exchange {
		question: string;
		pressed?: PressQuestion;
		reply?: Shown;
	}

	const BOX = 'ask-question';
	// Past the BFF's own 25 seconds, so its answer is always the one shown.
	const GIVE_UP_MS = 40_000;

	let exchanges = $state.raw<Exchange[]>([]);
	let shown = $state.raw<Exchange>();
	let draft = $state('');
	let website = $state('');
	let error = $state<string>();
	let isReady = $state(false);
	let isWriting = $state(false);
	let isListOpen = $state(false);
	let list = $state<HTMLUListElement>();
	let answerHeading = $state<HTMLHeadingElement>();

	const listed = $derived(listedQuestions(copy.questions));
	const alike = $derived(questionsLike(draft, listed));
	const isOver = $derived(exchanges.at(-1)?.reply?.isLast === true);
	const isListed = $derived(!isOver && (shown === undefined || isListOpen || alike.length > 0));
	const isNearLimit = $derived(lengthOf(draft) > MAX_QUESTION - COUNT_WITHIN);
	const status = $derived.by(() => {
		if (isWriting) return copy.page.writing;
		if (error !== undefined || isListed || shown?.reply === undefined) return '';
		return `${copy.page.ready}. ${shown.reply.answer}`;
	});

	onMount(() => {
		isReady = true;
		returnToBox();
		const name = location.hash.slice(1);
		const pressed = copy.questions.find((question) => question.name === name);
		if (pressed === undefined) return;
		// Off the address first, so that a reload asks nothing.
		history.replaceState(history.state, '', location.pathname);
		void ask(pressed.question, pressed);
	});

	const box = () => document.querySelector<HTMLTextAreaElement>(`#${BOX}`);

	// On a touch screen, focus in the box brings the keyboard up over the
	// answer, so there it is let go instead.
	function returnToBox() {
		if (matchMedia('(pointer: coarse)').matches) box()?.blur();
		else box()?.focus({ preventScroll: true });
	}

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
		box()?.focus();
	}

	// Its record can fail or be refused with nothing to say: the answer stands.
	async function keep(reply: Shown, recording: Promise<Shown | Refused>) {
		const recorded = await recording;
		if (recorded.kind === 'shown' && recorded.id !== undefined) reply.id = recorded.id;
	}

	async function ask(question: string, pressed?: PressQuestion) {
		const saved = savedReply(pressed, copy.saved);
		if (pressed !== undefined && saved !== undefined) {
			void keep(saved, post(question, pressed));
			const answered: Exchange = { question, pressed, reply: saved };
			exchanges = [...exchanges, answered];
			show(answered);
			return;
		}
		const before = exchanges;
		const shownBefore = shown;
		const answering = post(question, pressed);
		isWriting = true;
		isListOpen = false;
		error = undefined;
		const asked: Exchange = { question, ...(pressed && { pressed }) };
		exchanges = [...before, asked];
		shown = asked;
		returnToBox();

		const reply = await answering;
		isWriting = false;
		if (reply.kind === 'shown') {
			const answered = { ...asked, reply };
			exchanges = [...before, answered];
			// An earlier answer opened while this one was written stays.
			if (shown === asked) shown = answered;
			if (!reply.isLast) return;
			// The box is gone, and focus with it.
			shown = answered;
			await tick();
			answerHeading?.focus();
			return;
		}
		exchanges = before;
		if (shown === asked) shown = shownBefore;
		// Words typed while the answer was being written stay, after these.
		draft = draft.trim() === '' ? question : `${question}\n${draft}`;
		await refuse(reply.message);
	}

	function submit(event: SubmitEvent) {
		event.preventDefault();
		const question = draft.trim();
		if (question === '') void refuse(copy.lines.empty);
		else if (lengthOf(question) > MAX_QUESTION) void refuse(copy.lines['too-long']);
		else if (!isWriting) {
			draft = '';
			const known = sameQuestion(question, copy.questions);
			void ask(known?.question ?? question, known);
		}
	}

	function press(event: MouseEvent, question: PressQuestion) {
		// A press that opens a new tab is the browser's.
		if (event.metaKey || event.ctrlKey || event.shiftKey) return;
		event.preventDefault();
		if (isWriting) return;
		if (alike.includes(question)) draft = '';
		const before = exchanges.find(({ pressed, reply }) => pressed === question && reply?.isAnswer);
		if (before === undefined) void ask(question.question, question);
		else show(before);
	}

	function show(exchange: Exchange) {
		if (alike.length > 0) draft = '';
		isListOpen = false;
		error = undefined;
		shown = exchange;
		returnToBox();
	}

	async function openList() {
		isListOpen = true;
		await tick();
		list?.querySelector('a')?.focus();
	}

	function clear() {
		draft = '';
		error = undefined;
		isListOpen = false;
	}

	function boxKeys(event: KeyboardEvent) {
		// Enter that accepts a word in Japanese or Chinese is not a send.
		if (!(event.target instanceof HTMLTextAreaElement) || event.isComposing) return;
		if (event.key === 'Enter' && !event.shiftKey) {
			event.preventDefault();
			event.target.form?.requestSubmit();
		} else if (event.key === 'ArrowDown' && !event.target.value.slice(event.target.selectionEnd).includes('\n')) {
			event.preventDefault();
			void openList();
		} else if (draft === '' && exchanges.length > 0 && event.key === 'ArrowUp') {
			event.preventDefault();
			draft = exchanges.at(-1)!.question;
		} else if (event.key === 'Escape') clear();
	}

	function listKeys(event: KeyboardEvent) {
		if (event.metaKey || event.ctrlKey || event.altKey) return;
		const link = event.currentTarget as HTMLAnchorElement;
		const links = [...link.closest('ul')!.querySelectorAll('a')];
		const at = links.indexOf(link);
		if (event.key === 'ArrowDown') links[at + 1]?.focus();
		else if (at > 0 && event.key === 'ArrowUp') links[at - 1]?.focus();
		else if (event.key === 'ArrowUp') box()?.focus();
		else if (event.key === 'Escape') {
			clear();
			box()?.focus();
		} else {
			// A letter typed here lands in the box.
			if (event.key.length === 1 && event.key !== ' ') box()?.focus();
			return;
		}
		event.preventDefault();
	}
</script>

<div class="screen">
	<div class="band">
		<div class="column">
			<h1>{copy.page.heading}</h1>
			{#if !isOver}
				<form class="stack-l needs-script" novalidate onsubmit={submit}>
					<LabeledField id={BOX} label={copy.page.label} isLabelHidden {error}>
						{#snippet children({ id, describedBy, invalid })}
							<div class="field" {@attach (element) => on(element, 'keydown', boxKeys)}>
								<div class="words">
									<Textarea
										{id}
										{describedBy}
										{invalid}
										rows={1}
										maxLines={5}
										maxLength={isNearLimit ? MAX_QUESTION : undefined}
										value={draft}
										onInput={(next) => (draft = next)}
									/>
								</div>
								<!-- Off until the script runs: a form sent without it would put the question in the address. -->
								<Button label={copy.page.button} type="submit" size="sm" disabled={!isReady} loading={isWriting} />
							</div>
						{/snippet}
					</LabeledField>

					<!-- eslint-disable svelte/no-restricted-html-elements -- the honeypot is a field nobody sees or types in: TextInput is a visible control with no tabindex, and this one must stay out of the tab order -->
					<div class="visually-hidden">
						<label for="ask-website">Leave this empty</label>
						<input id="ask-website" type="text" tabindex="-1" autocomplete="off" bind:value={website} />
					</div>
					<!-- eslint-enable svelte/no-restricted-html-elements -->

					<p class="keys">
						<span><kbd>Enter</kbd> {`${copy.page['key-enter']}`}</span>
						<span><kbd aria-label={copy.page['key-down-name']}>↓</kbd> {`${copy.page['key-down']}`}</span>
						<span><kbd>Esc</kbd> {`${copy.page['key-escape']}`}</span>
					</p>
				</form>
			{/if}
		</div>
	</div>

	<p class="visually-hidden" role="status">{status}</p>

	<div class="column under">
		<noscript>
			<p><LinkedWords words={copy.lines['no-script']} pages={[]} /></p>
		</noscript>
		{#if isListed || shown === undefined}
			<ul class="list needs-script" aria-label={copy.page.starters} bind:this={list}>
				{#each alike.length > 0 ? alike : listed as question (question.name)}
					<li><a href={`/ask#${question.name}`} onclick={(event) => press(event, question)} onkeydown={listKeys}>{question.question}</a></li>
				{/each}
			</ul>
		{:else}
			<h2 tabindex="-1" bind:this={answerHeading}>{shown.question}</h2>
			<div class="shown">
				<div class="answer stack-l">
					{#if shown.reply}
						<AskAnswer reply={shown.reply} />
					{:else}
						<p class="writing" aria-hidden="true">{copy.page.writing}</p>
					{/if}
				</div>
				<div class="beside">
					{#if shown.reply && shown.reply.pages.length > 0}
						<div class="from">
							<p>{copy.page.source}</p>
							<ul>
								{#each shown.reply.pages as page (page.path)}
									<li><a href={page.path}>{page.title}</a></li>
								{/each}
							</ul>
						</div>
					{/if}
					{#if !isOver}
						<Button label={copy.page.more} variant="secondary" onClick={openList} />
					{/if}
				</div>
			</div>
		{/if}
	</div>

	<div class="column foot">
		{#if exchanges.length > 1 || (exchanges.length === 1 && isListed)}
			<section>
				<h2>{copy.page.asked}</h2>
				<ul class="asked">
					{#each exchanges.toReversed() as exchange (exchange)}
						<li>
							<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- a question as long as it was typed, on one line that is cut short; Button wraps its label and draws a control's pill -->
							<button type="button" aria-current={exchange === shown && !isListed ? 'true' : undefined} onclick={() => show(exchange)}>{exchange.question}</button>
						</li>
					{/each}
				</ul>
			</section>
		{:else if exchanges.length === 0}
			<p>{copy.page.lead}</p>
		{/if}
		<p>{`${copy.page.notice} `}<a href="/privacy">{copy.page['notice-link']}</a></p>
	</div>
</div>

<style>
	/* All of it scrolls under the band when the window is too short for it. */
	.screen {
		position: relative;
		display: flex;
		flex-direction: column;
		block-size: 100%;
		overflow-y: auto;
	}

	/* The header's own two edges. */
	.column {
		padding-inline: max(var(--page-gutter), (100% - var(--page-wide)) / 2);
	}

	.band {
		position: sticky;
		inset-block-start: 0;
		z-index: 1;
		padding-block: var(--space-6) var(--space-4);
		background-color: light-dark(var(--color-primary), var(--color-primary-container));
		color: light-dark(var(--color-on-primary), var(--color-on-surface));
	}

	h1 {
		font-size: var(--text-heading-size);
		font-weight: var(--text-heading-weight);
		line-height: var(--text-heading-leading);
		letter-spacing: var(--text-heading-tracking);
	}

	form {
		gap: var(--space-3);
		margin-block-start: var(--space-3);
	}

	/* On the band the error is the band's own ink, and the field's edge
	   says it in red. */
	form :global([role='alert']) {
		color: inherit;
		font-weight: var(--font-weight-semibold);
	}

	/* One white field around the words and the button: the band is the
	   button's own color. */
	.field {
		display: flex;
		align-items: end;
		gap: var(--space-1);
		padding: var(--space-1);
		border: var(--border-active) solid transparent;
		border-radius: var(--radius-field);
		background-color: var(--color-surface-bright);
		color: var(--color-on-surface);
	}

	.field:has(:global([aria-invalid='true'])) {
		border-color: var(--color-error);
	}

	.field:has(:global(textarea:focus-visible)) {
		outline: var(--focus-ring-width) solid currentcolor;
		outline-color: light-dark(var(--color-on-primary), var(--color-on-surface));
		outline-offset: var(--focus-ring-offset);
	}

	.words {
		flex: 1;
		min-inline-size: 0;
	}

	.words :global(textarea) {
		display: block;
		max-inline-size: none;
		min-block-size: var(--hit-target-min);
		padding-block: var(--space-1);
		align-content: center;
		border: 0;
		outline: 0;
		box-shadow: none;
		background: none;
		resize: none;
	}

	.words :global(.count) {
		padding-inline: var(--space-3);
	}

	.keys {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1) var(--space-4);
		font-size: var(--text-meta-size);
		line-height: var(--text-meta-leading);
	}

	kbd {
		padding-inline: var(--space-1);
		border: var(--border-thin) solid currentcolor;
		border-radius: var(--radius);
		font-family: inherit;
		font-weight: var(--font-weight-semibold);
	}

	@media (pointer: coarse) {
		.keys {
			display: none;
		}
	}

	.under {
		flex: 1 0 auto;
		padding-block: var(--space-2);
	}

	.list,
	.asked {
		padding: 0;
		list-style: none;
	}

	/* Two columns where there is room, each read downward as the arrows go. */
	.list {
		columns: 2 var(--list-column-max);
		column-gap: var(--space-6);
	}

	.list li {
		break-inside: avoid;
	}

	.list a {
		display: flex;
		align-items: center;
		min-block-size: var(--hit-target-min);
		padding: var(--space-1) var(--space-3);
		border-block-end: var(--border-thin) solid var(--color-outline-variant);
		color: var(--color-on-surface);
		text-decoration: none;
	}

	.list a:hover {
		background-color: var(--color-surface-container-high);
	}

	.list a:focus-visible {
		border-radius: var(--radius);
		background-color: var(--color-primary-container);
		color: var(--color-on-primary-container);
		outline-offset: calc(-1 * var(--focus-ring-width));
	}

	h2 {
		margin-block: var(--space-2) var(--space-3);
		font-size: var(--text-heading-size);
		font-weight: var(--text-heading-weight);
		line-height: var(--text-heading-leading);
		letter-spacing: var(--text-heading-tracking);
		overflow-wrap: anywhere;
		outline: none;
	}

	/* What the answer came from stands beside it, or under it when narrow. */
	.shown {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3) var(--space-8);
	}

	.beside {
		display: flex;
		flex: 1 1 16rem;
		flex-direction: column;
		align-items: start;
		gap: var(--space-3);
	}

	.from {
		color: var(--color-on-surface-variant);
		font-size: var(--text-meta-size);
		line-height: var(--text-meta-leading);
	}

	.from ul {
		padding: 0;
		list-style: none;
	}

	.from a {
		display: inline-flex;
		align-items: center;
		min-block-size: var(--hit-target-min);
	}

	.answer {
		flex: 3 1 30rem;
		gap: var(--space-3);
		font-size: var(--text-subheading-size);
	}

	.writing {
		color: var(--color-on-surface-variant);
	}

	/* Button fills a narrow column, which here would leave no room to type. */
	.field :global(button),
	.beside :global(button) {
		flex: none;
		inline-size: auto;
	}

	.foot {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		padding-block: var(--space-2) var(--space-4);
		color: var(--color-on-surface-variant);
		font-size: var(--text-meta-size);
		line-height: var(--text-meta-leading);
	}

	.foot h2 {
		margin-block: 0 var(--space-1);
		font-size: inherit;
		letter-spacing: var(--text-meta-tracking);
	}

	.foot section {
		min-inline-size: 0;
	}

	/* One line, however many there are, so the answer keeps its room. */
	.asked {
		display: flex;
		gap: var(--space-2);
		padding: var(--space-1);
		overflow-x: auto;
	}

	.asked li {
		flex: none;
		max-inline-size: 100%;
	}

	button {
		max-inline-size: 100%;
		min-block-size: var(--hit-target-min);
		padding-inline: var(--space-4);
		overflow: hidden;
		border: var(--border-thin) solid var(--color-outline-variant);
		border-radius: var(--radius-pill);
		background-color: var(--color-surface-bright);
		color: var(--color-on-surface);
		font: inherit;
		text-overflow: ellipsis;
		white-space: nowrap;
		cursor: pointer;
	}

	button:hover,
	button[aria-current] {
		border-color: var(--color-primary);
		background-color: var(--color-primary-container);
		color: var(--color-on-primary-container);
	}

	a {
		color: var(--color-primary);
	}

	a:focus-visible,
	button:focus-visible {
		outline: var(--focus-ring-width) solid var(--color-primary);
		outline-offset: var(--focus-ring-offset);
	}

	@media (scripting: none) {
		.needs-script {
			display: none;
		}
	}
</style>
