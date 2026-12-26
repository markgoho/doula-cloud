<script lang="ts">
	/*
	 * Archetype E -- the long form. ADR-0018.
	 *
	 * `fieldsets` is ADR-0017's shape: the twelve-column structural core is
	 * one fieldset, and each Practice-defined section is another appended
	 * below it -- the pattern the #406 survey found in Cliniko and endorsed as
	 * the one matching ADR-0017. So the count is not knowable in advance and
	 * the region is an array.
	 *
	 * This Template renders no <form> element and owns no submit handler. The
	 * route wraps the Template in its own <form>, which is valid HTML and is
	 * how GOV.UK builds the same page. Submission is behavior, and a Template
	 * owns page-level arrangement and nothing else.
	 *
	 * `errorSummary` renders **above** the title, which is GOV.UK's own
	 * position for it and the one `QuestionPage` already takes. It sat
	 * under the title until #467: the reader has to meet the problem
	 * before the page's own name, because on a refused submit the problem
	 * is why she is back here at all. This Template owns *where* it goes
	 * and none of what goes in it -- ADR-0018's rule that a fixed region is
	 * a named Snippet prop, so `ErrorSummary` lives in exactly one place
	 * (#467) rather than being rebuilt by each Template that positions it.
	 */
	import { orReload } from '#lib/readWords.js';
	import type { Snippet } from 'svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import BackLink from '#lib/components/molecules/BackLink.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import PageTitle from '#lib/components/PageTitle.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import { LOADED_PAGE, type PageReadState } from '#lib/pageRead.svelte.js';

	/*
	 * `legend` is optional because a form can have a group that names
	 * nothing: `invite` (#425) asks for one email address and then a
	 * Membership, and neither group has a Practice-given name to print.
	 * A <fieldset> whose <legend> is empty announces a group with no name,
	 * which is worse than no group at all, so an unnamed entry renders as
	 * a plain stack and no <fieldset> element is emitted.
	 */
	interface Fieldset {
		legend?: string;
		content: Snippet;
	}

	interface Properties {
		title: string;
		/**
		 * The Staff side leaves this unset and gets the product name; the
		 * Client portal passes its Practice's name (#431, #487).
		 */
		serviceName?: string;
		/**
		 * A screen's fixed purpose sentence, not its data -- so it renders
		 * beside the title in all three states of `read` (loading, failed,
		 * loaded), not only once the fieldsets do. #256 needed a
		 * Getting-paid screen to say what it is for before its Stripe
		 * Connect status has resolved.
		 */
		intro?: Snippet;
		/**
		 * What the save that led here did, such as "Pat saved as a
		 * Client." (#1710): `takeOutcome`'s message. A status `Notice`
		 * before the <h1>, GOV.UK's position for a notification banner,
		 * focused on arrival, and only once the form is loaded, the same as
		 * `RecordDetail`'s own `outcome`.
		 */
		outcome?: string;
		fieldsets: Fieldset[];
		/**
		 * GOV.UK's error summary, positioned by this Template and built by
		 * the route (#467). Nothing renders here when it is absent -- not an
		 * empty box, not a hidden live region.
		 *
		 * Distinct from a failed `read` below: this is a validation failure
		 * on a form the person is actively filling in; a failed `read` is
		 * the page's own data failing to arrive at all, before there is a
		 * form to fail.
		 */
		errorSummary?: Snippet;
		/**
		 * Absent on a page with nothing to submit (#2710): a saved answer
		 * read back, or a record that takes no more details.
		 */
		actions?: Snippet;
		/**
		 * The page's one act beside its title (#3617), such as "Add a
		 * question" over a list that has no Save of its own.
		 */
		titleAction?: Snippet;
		/**
		 * A Settings page's one help block (`SettingHelp`, #4345), last in the
		 * page.
		 */
		help?: Snippet;
		/**
		 * The page's own read (#480, `pageRead.svelte.ts`): loading, with
		 * the Skeleton's accessible label; failed, with the Notice's
		 * message; or loaded, which is also what leaving it out means. One
		 * value, so a page is never loading and failed at once. `title`
		 * renders in every state: every `FormPage` route names its page
		 * statically ("Your account", "Your website"), so the heading is
		 * never itself data-dependent the way a hub's welcome line is.
		 */
		read?: PageReadState;
		/**
		 * The title takes focus as it appears (#2561): for a route whose
		 * steps swap in place at one address, so a screen reader is told the
		 * new step's heading, as a navigation would. Off on a first arrival,
		 * which the browser announces itself, and while an error summary
		 * holds focus.
		 */
		isTitleFocused?: boolean;
		/**
		 * Where a Back link above the title goes, in every state of `read`
		 * and above the error summary, GOV.UK's position (`RecordDetail`
		 * and `DocumentPage` draw theirs the same way). Absent, no link.
		 * The settings screens are its consumers, the Timezone screen
		 * first: each is a step in from the settings hub and says so.
		 */
		backHref?: string;
		/**
		 * The Back link's words when it names where it goes ("Settings");
		 * `BackLink`'s own "Back" when absent.
		 */
		backLabel?: string;
		/**
		 * The screen the page was opened from, on a page that is one form
		 * with one save: its Cancel, beside that button, goes there. A read
		 * that failed has no button to stand beside, so there it is the Back
		 * link. A page with nothing to save, or with several, takes
		 * `backHref`.
		 */
		cancelHref?: string;
		/**
		 * Drops the `--form-max` cap for a screen that is a summary of
		 * settings, not a form to fill in: its rows spend the room a window
		 * gives them (#3437). Getting paid and the Two-factor
		 * authentication screen are its consumers.
		 */
		isWide?: boolean;
	}

	let {
		title,
		serviceName,
		intro,
		outcome,
		fieldsets,
		errorSummary,
		actions,
		titleAction,
		help,
		read = LOADED_PAGE,
		isTitleFocused = false,
		backHref,
		backLabel,
		cancelHref,
		isWide = false
	}: Properties = $props();

	const linkBackHref = $derived(backHref ?? (read.status === 'failed' ? cancelHref : undefined));
</script>

<PageTitle page={title} {serviceName} isError={Boolean(errorSummary)} isPending={read.status === 'loading'} />

<!-- Shared by all three states below (#256): a fixed purpose sentence,
     not data, so it renders the same way whether the fieldsets, a
     Skeleton, or a load-failure Notice sit beneath it. -->
{#snippet introRegion()}
	{#if intro}
		<div class="intro">{@render intro()}</div>
	{/if}
{/snippet}

<container-l>
	<center-l max={isWide ? 'none' : 'var(--form-max)'} gutters="var(--page-gutter)">
		{#if linkBackHref}
			<div class="back"><BackLink href={linkBackHref} label={backLabel} /></div>
		{/if}
		{#if read.status === 'failed'}
			<!-- data-load-error: a fact this Template already has about its
			     own state, not a test hook -- app/e2e/accessibility.e2e.ts
			     reads it to refuse scanning this branch as though it were the
			     loaded screen (#1258). Presence-only, like Skeleton's own
			     aria-busy, and invisible to sight and to assistive tech: the
			     Notice below still carries role="alert" on its own. -->
			<stack-l space="var(--space-group)" data-load-error>
				<div class="title"><Heading level={1} variant="page" text={title} /></div>
				{@render introRegion()}
				<Notice variant="error" message={orReload(read.message)} />
			</stack-l>
		{:else if read.status === 'loading'}
			<stack-l space="var(--space-group)">
				<div class="title"><Heading level={1} variant="page" text={title} /></div>
				{@render introRegion()}
				<Skeleton variant="text" lines={4} label={read.label} />
			</stack-l>
		{:else}
			<stack-l space="var(--space-group)">
				{#if errorSummary}
					{@render errorSummary()}
				{/if}

				{#if outcome}
					<Notice variant="status" message={outcome} isFocusedOnAppear />
				{/if}

				<div class="title">
					<Heading
						level={1}
						variant="page"
						text={title}
						focusOnAppearing={isTitleFocused && !errorSummary}
					/>
					{@render titleAction?.()}
				</div>

				{@render introRegion()}

				<!--
					Keyed on index, not on the legend: two groups may share a
					legend, and two unnamed groups share `undefined`, so a
					legend key collides. The array is positional anyway -- a
					fieldset has no identity beyond where it sits.
				-->
				{#each fieldsets as fieldset, index (index)}
					{#if fieldset.legend === undefined}
						<stack-l space="var(--space-field)">{@render fieldset.content()}</stack-l>
					{:else}
						<fieldset>
							<legend>{fieldset.legend}</legend>
							<stack-l space="var(--space-field)">{@render fieldset.content()}</stack-l>
						</fieldset>
					{/if}
				{/each}

				<FormActions {cancelHref}>{@render actions?.()}</FormActions>

				{@render help?.()}
			</stack-l>
		{/if}
	</center-l>
</container-l>

<style>
	@layer components {
		container-l {
			padding-block: var(--page-top, var(--space-8)) var(--space-8);
		}

		.back {
			margin-block-end: var(--space-4);
		}

		.title {
			display: flex;
			flex-wrap: wrap;
			gap: var(--space-2) var(--space-4);
			align-items: center;
			min-block-size: var(--first-row-block-size, var(--start-button-block-size));
			min-inline-size: 0;
		}

		/* Starts at the page gutter, never centered (#3440). */
		center-l {
			margin-inline: 0;
		}

		/*
		 * The brief's "airy forms" half: consecutive fields 20px apart
		 * (--space-field, on the stack inside each fieldset) and a labeled group
		 * 28px from the next (--space-group, on the outer stack). A fieldset
		 * carries no border of its own -- the Law of Proximity does the
		 * grouping, and the direction drops boxes that only exist to look
		 * busy.
		 */
		fieldset {
			margin: 0;
			padding: 0;
			border: 0;
			min-inline-size: 0;
		}

		/* Capped at --measure, not --form-max (#609): the column is sized
		   for a field, but the intro is read as prose, and --form-max
		   alone would run it to roughly 90ch. No margin-inline: auto --
		   the intro stays flush left with the heading above it. */
		.intro {
			max-inline-size: var(--measure);
		}

		/*
		 * A region whose snippet rendered nothing draws nothing (#2020).
		 * An intro or a fieldset can be all conditions -- Delete this
		 * Practice's intro is a Badge only while a deletion is pending, its
		 * body a Notice only while something needs saying, and its actions
		 * a button only for an Owner -- and an empty flex child still takes
		 * the stack's gap on each side, which left a blank band between the
		 * title and the button. `display: none` takes the box out of the
		 * flex layout, its gaps with it.
		 *
		 * "Holds no element", not `:empty`: the whitespace between two
		 * `{#if}` blocks in a route's snippet is a text node, which
		 * `:empty` counts. So a region's content is elements -- a `Text`,
		 * a `Notice` -- never a bare string, which this rule would hide;
		 * every region in the app already is. `:global(*)` because the
		 * elements are the route's, outside this component's scope.
		 */
		.intro:not(:has(:global(*))),
		stack-l:not(:has(:global(*))),
		center-l :global(cluster-l:not(:has(*))) {
			display: none;
		}

		legend {
			padding: 0;
			margin-block-end: var(--space-field);
			font-family: var(--font-family-base);
			font-size: var(--text-heading-size);
			font-weight: var(--text-heading-weight);
			line-height: var(--text-heading-leading);
			letter-spacing: var(--text-heading-tracking);
			color: var(--color-on-surface);
		}
	}
</style>
