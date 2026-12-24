<script lang="ts">
	import Button from './Button.svelte';

	interface Properties {
		/**
		 * Words a person typed, drawn as text with their own line breaks.
		 */
		text: string;
		/**
		 * Whose or which words, already on the screen: it tells one "Read more" from another in a list of controls.
		 */
		about?: string;
	}

	let { text, about }: Properties = $props();

	const MOST_LINES = 4;

	let isOpen = $state(false);
	let isClipped = $state(false);

	const label = $derived(isOpen ? 'Show less' : 'Read more');

	function linesWithWords(element: HTMLElement): number[] {
		const range = document.createRange();
		range.selectNodeContents(element);
		const { top } = element.getBoundingClientRect();
		const lineHeight = Number(getComputedStyle(element).lineHeight.replace('px', ''));
		return [...range.getClientRects()]
			.filter((rect) => rect.width > 0)
			.map((rect) => Math.ceil((rect.top + rect.height / 2 - top) / lineHeight));
	}

	function watchLines(element: HTMLElement) {
		let frame = 0;
		const measure = () => {
			const lines = linesWithWords(element);
			const lastShown = Math.max(1, ...lines.filter((line) => line <= MOST_LINES));
			element.style.setProperty('--shown-lines', String(lastShown));
			isClipped = lines.some((line) => line > MOST_LINES);
		};
		measure();
		const observer = new ResizeObserver(() => {
			cancelAnimationFrame(frame);
			frame = requestAnimationFrame(measure);
		});
		observer.observe(element);
		return () => {
			cancelAnimationFrame(frame);
			observer.disconnect();
		};
	}
</script>

<div>
	{#key text}
		<p dir="auto" class:clamped={!isOpen} {@attach watchLines}>{text}</p>
	{/key}
	{#if isClipped || isOpen}
		<Button {label} ariaLabel={about && `${label}: ${about}`} variant="link" expanded={isOpen} onClick={() => (isOpen = !isOpen)} />
	{/if}
</div>

<style>
	@layer components {
		p {
			margin: 0;
			max-inline-size: var(--measure);
			font-weight: var(--text-body-weight);
			overflow-wrap: anywhere;
			white-space: pre-line;
		}

		.clamped {
			display: -webkit-box;
			-webkit-box-orient: vertical;
			-webkit-line-clamp: var(--shown-lines);
			line-clamp: var(--shown-lines);
			overflow: hidden;
		}
	}
</style>
