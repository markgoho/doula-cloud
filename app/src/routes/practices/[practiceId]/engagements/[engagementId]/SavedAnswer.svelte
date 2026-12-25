<script module lang="ts">
	import { clientFieldTargetId } from '#lib/components/organisms/ClientFieldAnswers.types.js';
	import type { FormError } from '#lib/formErrors.js';
	import type { AnswerConflict } from './planSection.svelte.js';

	const CHANGED = 'Changed since you opened it';

	/**
	What a save refused over a colleague's answer says, in either plan: the summary's lines and each field's own.
	*/
	export function conflictView(conflicts: AnswerConflict[], idPrefix: string) {
		const errors: FormError[] =
			conflicts.length === 0
				? []
				: [
						{ message: 'Nothing was saved. Save again to replace the saved answers with yours.' },
						...conflicts.map(({ field }) => ({
							message: `${CHANGED}: ${field.label}`,
							targetId: clientFieldTargetId(idPrefix, field)
						}))
					];
		return { errors, fieldErrors: Object.fromEntries(conflicts.map(({ field }) => [field.id, CHANGED])) };
	}
</script>

<script lang="ts">
	/*
	 * Under a question a colleague answered while it was open: what is saved
	 * now, and the way to take it.
	 */
	import { tick } from 'svelte';
	import Button from '#lib/components/atoms/Button.svelte';

	interface Properties {
		conflict: AnswerConflict;
		idPrefix: string;
		onUse: (fieldId: string) => void;
	}

	let { conflict, idPrefix, onUse }: Properties = $props();

	async function useSaved(): Promise<void> {
		const { field } = conflict;
		onUse(field.id);
		await tick();
		document.querySelector<HTMLElement>(`#${CSS.escape(clientFieldTargetId(idPrefix, field))}`)?.focus();
	}
</script>

<stack-l space="var(--space-2)">
	<p class="saved">Saved now: {conflict.saved}</p>
	<cluster-l>
		<Button
			label="Use the saved answer"
			ariaLabel="Use the saved answer: {conflict.field.label}"
			variant="secondary"
			size="sm"
			onClick={useSaved}
		/>
	</cluster-l>
</stack-l>

<style>
	@layer components {
		.saved {
			white-space: pre-line;
			overflow-wrap: anywhere;
		}
	}
</style>
