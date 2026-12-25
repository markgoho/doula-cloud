<script module lang="ts">
	/*
	 * The question, and the two shapes it takes. A discriminated union
	 * rather than a flag plus a nullable id, so the `for` that a label
	 * needs cannot be forgotten and cannot be supplied where it means
	 * nothing.
	 */
	export type Question =
		| { as: 'legend'; text: string }
		| { as: 'label'; text: string; for: string };
</script>

<script lang="ts">
	/*
	 * Archetype E, first half -- one question per page. ADR-0018, amended
	 * on #464.
	 *
	 * ## Why this is not a prop on `FormPage`
	 *
	 * `FormPage` renders `<Heading level={1}>` and, separately,
	 * `<fieldset><legend>`. A GOV.UK question page needs the legend -- or
	 * the label, where the page holds one input -- to *be* the <h1>, so a
	 * screen reader announces the question once instead of twice. That is a
	 * different tree, not a different attribute: the Dates pattern's own
	 * markup is `<legend><h1></h1></legend>`. #432 found it while drawing
	 * the intake sequence, and a mode flag on `FormPage` would have hidden
	 * two genuinely different page shapes behind a boolean -- which is the
	 * thing ADR-0018's "two named exits" rule exists to prevent.
	 *
	 * ## The error summary is a region and never markup
	 *
	 * This Template owns *where* the summary goes -- below the back link,
	 * above the <h1>, which is GOV.UK's position and is page-level
	 * arrangement. It owns none of what goes in it. #467 builds the
	 * component; rendering a `Notice` or an inline error box here would
	 * make this the second place that pattern lives, which is the
	 * duplication #467 exists to remove.
	 */
	import type { Snippet } from 'svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import BackLink from '#lib/components/molecules/BackLink.svelte';
	import PageTitle from '#lib/components/PageTitle.svelte';
	import StepRail, { type JourneyStep } from '#lib/components/organisms/StepRail.svelte';

	interface Properties {
		/**
		 * Names the rail's landmark. "Adding a client".
		 */
		journey: string;
		/**
		 * The Staff side leaves this unset and gets the product name; the
		 * Client portal passes its Practice's name (#431, #487).
		 */
		serviceName?: string;
		steps: JourneyStep[];
		backHref: string;
		/**
		 * GOV.UK's error summary, positioned by this Template and built by
		 * the route (#467). Nothing renders here when it is absent -- not an
		 * empty box, not a hidden live region.
		 */
		errorSummary?: Snippet;
		/**
		 * What the act that led here did (#1710): `takeOutcome`'s message. A
		 * status `Notice` before the <h1>, focused on arrival, the same as
		 * `FormPage`'s own `outcome`.
		 */
		outcome?: string;
		/**
		 * GOV.UK's section caption: where in the journey this question sits.
		 */
		caption?: string;
		question: Question;
		/**
		 * GOV.UK hint text: what the question is for, in the reader's words.
		 */
		hint?: string;
		/**
		 * GOV.UK's error message for a `label` question (#2044, #2045):
		 * what is wrong with the one control, between the hint and the
		 * control, and joined to the control's `describedBy` after the
		 * hint. A `legend` question ignores it, because each control in a
		 * group says its own (`LabeledField`, `RadioGroup`, `DateFields`).
		 */
		error?: string;
		/**
		 * The one thing the page asks -- a fieldset's controls, a single
		 * input, a radio group.
		 *
		 * `describedBy` is handed in the way `LabeledField` hands one to its
		 * children, and it is deliberately undefined in `legend` mode: a
		 * group's hint is announced from the <fieldset>, so repeating it on
		 * each of three date inputs would say it three times.
		 */
		content: Snippet<[{ describedBy: string | undefined }]>;
		/**
		 * `Continue`, or the one button that saves (`Save and continue`).
		 */
		actions: Snippet;
		/**
		 * Sets the page in a calm panel on the ground, for the screens a
		 * person meets before there is a Practice around them (ADR-0077).
		 */
		isPaneled?: boolean;
		/**
		 * Sets the page in the Staff frame: the heading in the row-height
		 * box every Staff page's heading sits in, and the Back link after
		 * the button, so nothing stands above the heading.
		 */
		isInFrame?: boolean;
	}

	let {
		journey,
		serviceName,
		steps,
		backHref,
		errorSummary,
		outcome,
		caption,
		question,
		hint,
		error,
		content,
		actions,
		isPaneled = false,
		isInFrame = false
	}: Properties = $props();

	const pageId = $props.id();
	const hintId = $derived(hint ? `${pageId}-hint` : undefined);
	const errorId = $derived(error ? `${pageId}-error` : undefined);
	// The hint, then the error: the order they are read on screen, the same
	// as `LabeledField`'s. Undefined rather than empty, so the attribute is
	// absent when there is neither.
	const labelDescribedBy = $derived([hintId, errorId].filter(Boolean).join(' ') || undefined);
</script>

<PageTitle page={question.text} {serviceName} isError={Boolean(errorSummary)} />

{#snippet questionCaption()}
	{#if caption}
		<span class="caption">{caption}</span>
	{/if}
{/snippet}

{#snippet questionHint()}
	{#if hint}
		<p class="hint" id={hintId}>{hint}</p>
	{/if}
{/snippet}

<container-l>
	<!-- No cap on the frame: the column carries the readability cap
	     itself (#541). -->
	<center-l max="none" gutters="var(--page-gutter)">
		<!--
			The journey sits ABOVE the question, full width, and this
			Template no longer uses sidebar-l (#585).

			It used to put the journey in a --page-rail column beside the
			question, and StepRail then guessed with a container query
			whether that column existed. It could not: the wrap is a
			flexbox event no selector reports, and the guess was measured
			wrong across a 125px band. Now nothing guesses. A question
			page asks one question, so a permanent rail beside it is the
			rail-column-and-nothing #543 already called out; collapsed
			above the question, the journey costs one line at every
			width and the reader opens it when they want it.
		-->
		<div class="column">
			<stack-l space="var(--space-field)">
				{#if !isInFrame}
					<BackLink href={backHref} />
				{/if}

				<div class:panel={isPaneled} class:in-frame={isInFrame}>
				<stack-l space="var(--space-field)">
				<!-- After the back link and before the question: the back link
				     is where the reader came from, the journey is where they
				     are, and the question is what is being asked. Inside the
				     stack, so it takes the same rhythm as everything else in
				     the column rather than needing spacing of its own. -->
				<!-- #1611: a journey of one question draws no rail. It
				     would only say "Step 1 of 1", which locates nobody. -->
				{#if steps.length > 1}
					<StepRail {journey} {steps} expand="current" />
				{/if}

					{#if errorSummary}
						{@render errorSummary()}
					{/if}

					{#if outcome}
						<Notice variant="status" message={outcome} isFocusedOnAppear />
					{/if}

					{#if question.as === 'legend'}
						<!--
							The <fieldset> wraps the question and the controls it
							groups, and the hint is announced from the group rather
							than from any one control inside it -- GOV.UK's own
							markup for a multi-input question.
						-->
						<fieldset aria-describedby={hintId}>
							<legend>
								{@render questionCaption()}
								<h1>{question.text}</h1>
							</legend>
							{@render questionHint()}
							<div class="thing">{@render content({ describedBy: undefined })}</div>
						</fieldset>
					{:else}
						<!--
							Label-as-h1: the <h1> wraps the <label>, so the heading
							reads as the question and the control's accessible name
							is the question too, without either being said twice.
							The caption sits above the heading, as it does for a
							legend question, so the <h1> is the question alone.
						-->
						<!--
							A nested stack, not a margin on `.thing`: the question
							and the thing it asks for sit --space-group apart, wider
							than the --space-field the column keeps between its own
							items. Under the outer stack's `gap` (ADR-0039) a
							child's own margin ADDS to that gap instead of
							replacing it, so the wider step is a stack of its own.
						-->
						<stack-l space="var(--space-group)">
							<div>
								{@render questionCaption()}
								<h1>
									<label for={question.for}>{question.text}</label>
								</h1>
								{@render questionHint()}
							</div>
							<div class="thing">
								{#if error}
									<p class="error" id={errorId} role="alert">{error}</p>
								{/if}
								{@render content({ describedBy: labelDescribedBy })}
							</div>
						</stack-l>
					{/if}

					<cluster-l space="var(--space-4)" align="center">
						{@render actions()}
						{#if isInFrame}
							<BackLink href={backHref} />
						{/if}
					</cluster-l>
				</stack-l>
				</div>
				</stack-l>
		</div>
	</center-l>
</container-l>

<style>
	@layer components {
		container-l {
			padding-block: var(--page-top, var(--space-8)) var(--space-8);
		}

		/*
		 * The question column is capped at --form-max while the frame
		 * around it is not: the column is all controls, and a 1200px input
		 * is unreadable however wide the window is (#422). It starts at
		 * the page gutter, with the spare room to its right (#3440).
		 *
		 * The journey is inside this cap now rather than beside it. It is
		 * one collapsed line, so it costs the column nothing, and a
		 * summary line that ran to 1200px would be as unreadable as the
		 * inputs under it.
		 */
		.column {
			max-inline-size: var(--form-max);
			margin-inline: 0;
		}

		.panel {
			padding: var(--space-6);
			border-radius: var(--radius-panel);
			background-color: var(--color-surface-bright);
		}

		.in-frame h1 {
			display: flex;
			align-items: center;
			min-block-size: var(--first-row-block-size, var(--start-button-block-size));
		}

		fieldset {
			margin: 0;
			padding: 0;
			border: 0;
			min-inline-size: 0;
		}

		legend {
			padding: 0;
		}

		/*
		 * The question is the page title, so it takes the page step of the
		 * type scale. Not reached through `Heading`: that atom renders the
		 * element itself, and here the <h1> has to sit inside a <legend> or
		 * wrap a <label>, which is markup no prop on it can express.
		 */
		h1 {
			margin: 0;
			font-family: var(--font-family-base);
			font-size: var(--text-heading-lg-size);
			font-weight: var(--text-heading-lg-weight);
			line-height: var(--text-heading-lg-leading);
			letter-spacing: var(--text-heading-lg-tracking);
			color: var(--color-on-surface);
			/* A question can hold a name with nowhere to break, as `Heading` can. */
			overflow-wrap: anywhere;
		}

		/* Spelled out rather than `font: inherit`, per #417: the shorthand
		   silently resets font-variant-numeric, which is what carries the
		   tabular-figures rule. */
		h1 label {
			display: block;
			font-family: inherit;
			font-size: inherit;
			font-weight: inherit;
			line-height: inherit;
			letter-spacing: inherit;
			color: inherit;
		}

		/*
		 * Quieter and above the question, so it locates the reader without
		 * competing with what is being asked.
		 */
		.caption {
			display: block;
			margin-block-end: var(--space-1);
			font-size: var(--text-body-size);
			font-weight: var(--font-weight-normal);
			color: var(--color-on-surface-muted);
		}

		/* Capped at --measure, not --form-max (#609): the column is sized
		   for a field, but a hint is read as a sentence, and --form-max
		   alone would run it to roughly 90ch. No margin-inline: auto --
		   the hint stays flush left with the question above it. */
		.hint {
			margin: var(--space-2) 0 0;
			max-inline-size: var(--measure);
			color: var(--color-on-surface-muted);
			font-size: var(--text-body-sm-size);
		}

		/* 28px from the question to the thing it asks for -- the brief's gap
		   between a labeled group and the next, which is what this is.
		   Scoped to the fieldset branch: there `.thing` is a child of the
		   <fieldset>, which stacks nothing, so a margin is the only thing
		   that can space it. The label-as-h1 branch puts the same step on a
		   nested `stack-l` instead, because there it IS a stack child and a
		   margin would add to the stack's gap rather than replace it
		   (ADR-0039). It keeps the wrapper all the same: a `content`
		   snippet is free to emit more than one element, and the wrapper is
		   what makes those one block rather than two stack items the nested
		   stack would push --space-group apart. */
		fieldset .thing {
			margin-block-start: var(--space-group);
		}

		/* `LabeledField`'s error message, and its step to the control. */
		.error {
			margin: 0 0 var(--space-label);
			color: var(--color-error);
			font-size: var(--text-body-sm-size);
		}

	}
</style>
