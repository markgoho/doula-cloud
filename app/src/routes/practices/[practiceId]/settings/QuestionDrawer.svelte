<script lang="ts" generics="F extends Listed">
	/*
	 * One of a Practice's own questions, in the shared Drawer over its list
	 * (#3617): the Practice questions and both plan templates open it. The
	 * question keeps its address, so a link, Back and a reload land on it
	 * open, and closing the drawer goes back to the list's address.
	 *
	 * Closing while something typed is not saved is Settings' own question
	 * ("Leave without saving?"). Kept editing, the drawer opens again where
	 * it was; `isLeaveHeld` says when that question is still open, so the
	 * drawer does not open over it.
	 */
	import { onDestroy } from 'svelte';
	import { goto } from '$app/navigation';
	import { settingLeaveHeld } from '#lib/settingContext.js';
	import type { Listed, PracticeQuestion } from '#lib/practiceQuestion.svelte.js';
	import PageTitle from '#lib/components/PageTitle.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import Drawer from '#lib/components/organisms/Drawer.svelte';
	import QuestionActions from '#lib/components/organisms/QuestionActions.svelte';
	import QuestionFields from '#lib/components/organisms/QuestionFields.svelte';

	interface Properties {
		question: PracticeQuestion<F>;
		listHref: string;
		/**
		Why this reader sees the question and cannot change it, in place of
		the form.
		*/
		readOnly?: string;
		/**
		One line under Save.
		*/
		note?: string;
	}

	let { question, listHref, readOnly, note }: Properties = $props();

	const isLeaveHeld = settingLeaveHeld();
	let isOpen = $state(true);
	let isHeld = $state(false);

	$effect(() => {
		if (!isHeld || isLeaveHeld()) return;
		isHeld = false;
		isOpen = true;
	});

	async function close() {
		await goto(listHref);
		isHeld = true;
	}

	// A dialog taken out of the page closes itself; leaving for another
	// setting is not a close that goes back to the list.
	let isMounted = true;
	onDestroy(() => {
		isMounted = false;
	});

	function setOpen(isWanted: boolean) {
		isOpen = isWanted;
		if (!isWanted && isMounted) void close();
	}

	const read = $derived(question.read.frame('Loading the question'));
</script>

<PageTitle page={question.title} isError={question.submission.errors.length > 0} />

<Drawer bind:open={() => isOpen, setOpen} heading={question.title} initialFocus="first-field">
	{#if readOnly}
		<Notice variant="info" message={readOnly} />
	{:else if read.status === 'failed'}
		<Notice variant="error" message={read.message} />
	{:else if read.status === 'loading'}
		<Skeleton variant="text" lines={4} label={read.label} />
	{:else}
		<StackedForm onSubmit={(event) => question.save(event)} keeps="question">
			<ErrorSummary errors={question.submission.errors} />
			<QuestionFields {question} />
			<FormActions>
				<QuestionActions {question} />
			</FormActions>
			{#if note}
				<Text text={note} step="body-sm" tone="muted" />
			{/if}
		</StackedForm>
	{/if}
</Drawer>
