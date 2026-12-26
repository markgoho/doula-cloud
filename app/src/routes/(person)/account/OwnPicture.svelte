<script lang="ts">
	/*
	 * A person's own picture (#3671), which belongs to them and not to a
	 * Practice. The circle shows the file they chose while it is being saved,
	 * and goes back to what it showed if the save is refused.
	 */
	import { apiFetchWithSession } from '#lib/api.js';
	import { SERVICE_PROBLEM } from '#lib/formErrors.js';
	import { rememberOwnPicture, rememberPictureAddress } from '#lib/personPictures.svelte.js';
	import { PICTURE_ACCEPT, removePicture, savePicture } from '#lib/profilePicture.js';
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';

	interface Properties {
		staffId: string;
		version: string | undefined;
		onSaved: (version: string | undefined) => void;
	}

	let { staffId, version, onSaved }: Properties = $props();

	let input = $state<HTMLInputElement>();
	let isSaving = $state(false);
	let done = $state('');
	let refusal = $state('');

	/**
	`act` answers the version now held, or nothing where there is none.
	*/
	async function save(act: () => Promise<string | void>, words: string) {
		done = '';
		refusal = '';
		isSaving = true;
		try {
			onSaved((await act()) || undefined);
			done = words;
		} catch (error) {
			refusal = error instanceof Error ? error.message : SERVICE_PROBLEM;
		} finally {
			rememberOwnPicture(staffId, version);
			isSaving = false;
		}
	}

	async function handleChosen({ currentTarget }: Event & { currentTarget: HTMLInputElement }) {
		const file = currentTarget.files?.[0];
		currentTarget.value = '';
		if (file === undefined) return;
		const preview = URL.createObjectURL(file);
		rememberPictureAddress(staffId, preview);
		await save(() => savePicture(apiFetchWithSession, file), version ? 'Picture changed' : 'Picture added');
		URL.revokeObjectURL(preview);
	}

	const handleRemove = () => save(() => removePicture(apiFetchWithSession), 'Picture removed');
</script>

<div class="picture">
	<Avatar size="xl" pictureOf={staffId} />
	<div class="acts">
		<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- no atom exists for a file input (#492); it is visually hidden and the button beside it opens it, so keyboard, focus and screen reader keep the native control -->
		<input
			bind:this={input}
			class="visually-hidden"
			type="file"
			accept={PICTURE_ACCEPT}
			tabindex="-1"
			aria-hidden="true"
			onchange={handleChosen}
		/>
		<Button variant="link" label={version ? 'Change picture' : 'Add a picture'} loading={isSaving} onClick={() => input?.click()} />
		{#if version}
			<Button variant="link" label="Remove picture" disabled={isSaving} onClick={handleRemove} />
		{/if}
	</div>
	<!-- The circle shows it; this says it to someone who can't see the circle. -->
	<span class="visually-hidden" role="status">{done}</span>
	{#if refusal}
		<Notice variant="error" message={refusal} />
	{/if}
</div>

<style>
	@layer components {
		.picture {
			/* tokens:ignore -- the one place a person's picture is the subject, so it is larger than on any record. */
			--avatar-size-xl: 7rem;

			display: grid;
			justify-items: center;
			gap: var(--space-2);
		}

		.acts {
			display: flex;
			flex-wrap: wrap;
			justify-content: center;
			column-gap: var(--space-4);
		}
	}
</style>
