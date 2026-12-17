<script lang="ts">
	/*
	 * The title row's "Download CSV" for a list (#2871, #2954). A list with
	 * nothing in it does not draw it; `description` says how many rows the
	 * file will hold and is read with the button.
	 */
	import Button from '../atoms/Button.svelte';

	interface Properties {
		isExporting: boolean;
		description: string;
		onDownload: () => Promise<void>;
		isFlush?: boolean;
	}

	let { isExporting, description, onDownload, isFlush = false }: Properties = $props();

	const noteId = $props.id();
</script>

<div class="download" class:flush={isFlush}>
	<Button label="Download CSV" variant={isFlush ? 'text' : 'secondary'} loading={isExporting} describedBy={noteId} onClick={onDownload} />
	<span class="visually-hidden" id={noteId}>{description}</span>
</div>

<style>
	@layer components {
		/* The title row holds a start button's height, a little under a button's
		   target, so the button takes the difference out of its own margin and the
		   row, and the list under it, stay where they were. */
		.download {
			margin-block: calc((var(--start-button-block-size) - var(--hit-target-min)) / 2);
		}

		.flush {
			margin-block: 0;
		}
	}
</style>
