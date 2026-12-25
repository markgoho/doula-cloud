<script lang="ts">
	/*
	 * One Plan Template question in its drawer over the list (#2193, #3617):
	 * its words, its kind of answer, its answers to choose from, and its
	 * place in the list (`PracticeQuestion`). `new` is a question not yet
	 * saved; its kind is chosen in the same form, or arrives as `?kind=`.
	 *
	 * The template's write replaces the whole list
	 * (`PUT .../plan-templates/{planType}`), so this reads the list as it
	 * stands, puts this one question into it, and sends the list back. Its
	 * save, and its Remove, land on the list, which says what changed
	 * (#1710). ADR-0001 holds as before: a plan already filled in keeps the
	 * questions it was filled in against.
	 */
	import { onMount } from 'svelte';
	import { page } from '#lib/appState.svelte.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { gotoWithOutcome } from '#lib/outcome.js';
	import { onSettingSaved } from '#lib/settingContext.js';
	import { loadTemplate, removeField, saveTemplate, type Field } from '#lib/planTemplate.js';
	import { PracticeQuestion } from '#lib/practiceQuestion.svelte.js';
	import QuestionDrawer from '../../../QuestionDrawer.svelte';
	import {
		isPlanType,
		planLabel,
		planTemplateRemovedMessage,
		planTemplateSavedMessage,
		planTemplatesHref,
		type PlanType
	} from '../../planTemplatePages.js';

	const practiceId = $derived(page.params.practiceId!);
	const planType = $derived(page.params.planType as PlanType);
	const label = $derived(isPlanType(planType) ? planLabel(planType) : '');
	const listHref = $derived(planTemplatesHref(practiceId, isPlanType(planType) ? planType : 'care_plan'));
	const saved = onSettingSaved();

	async function load() {
		if (!isPlanType(planType)) {
			throw new Error('There is no plan of that kind.');
		}
		const template = await loadTemplate(apiFetchWithSession, practiceId, planType);
		return template.fields;
	}

	async function send(fields: Field[], message: string) {
		await saveTemplate(apiFetchWithSession, practiceId, planType, fields);
		saved();
		await gotoWithOutcome(listHref, message);
	}

	const question = new PracticeQuestion<Field>({
		name: 'plan-question',
		get questionId() {
			return page.params.questionId!;
		},
		get kind() {
			return page.url.searchParams.get('kind') ?? undefined;
		},
		load,
		loadFailure: "We couldn't load the plan template.",
		get notOnList() {
			return `This question isn't on your ${label} anymore.`;
		},
		toField: (draft) => ({ ...draft, order: 0 }),
		onSave: (fields) => send(fields, planTemplateSavedMessage(planType)),
		retire: {
			verb: 'Remove',
			get consequence() {
				return `New ${label}s won't ask this. ${label}s you've already filled in keep the question and the answer.`;
			},
			apply: removeField,
			onDone: (fields, removed) => send(fields, planTemplateRemovedMessage(removed))
		}
	});

	onMount(() => question.load());
</script>

<QuestionDrawer {question} {listHref} note="Plans you've already filled in won't change." />
