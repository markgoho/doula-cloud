<script lang="ts">
	/*
	 * Archetype D -- the multi-section record detail. ADR-0018.
	 *
	 * `sections` is an array rather than a run of named Snippet props because
	 * the page that forced this Template has a *variable* number of them: the
	 * staff Engagement detail is Contract, Visits, then N Plan sections, then
	 * Invoices, Offers and Messages. Named regions cannot express N. It is
	 * `DataTable.rowActions`'s shape generalized -- the third confirmed use of
	 * Snippets as an API, after `LabeledField` and `DataTable`.
	 *
	 * A section with nothing in it yet keeps its heading and places an
	 * `EmptyState` in its `content` (#2015), so the list of sections still
	 * names it and the reader learns it is empty rather than missing.
	 */
	import { tick, untrack, type Snippet } from 'svelte';
	import { LOADED_PAGE, type PageReadState } from '#lib/pageRead.svelte.js';
	import Badge from '#lib/components/atoms/Badge.svelte';
	// PROTOTYPE (#3026)
	import { proto } from '#lib/prototype3026.svelte.js';

	const AT_A_GLANCE = new Set(['On call', 'Visits', 'Messages', 'Contract', 'Invoices']);
	// A flagged line's words, two ways: a short state, and a sentence a person would say.
	function flagOf(heading: string, state: SectionState): { short: string; sentence: string; tone: 'warning' | 'error' } | undefined {
		if (!('tone' in state) || (state.tone !== 'warning' && state.tone !== 'error')) return undefined;
		const tone = state.tone;
		const first = (sectionList?.backLabel ?? '').split(' ')[0];
		if (heading === 'On call') return { short: 'Needs cover', sentence: 'No one is on call tonight.', tone };
		if (heading === 'Messages') return { short: 'Unanswered', sentence: `${first} wrote ${state.words.replace(/^Since/, 'on')}. No reply yet.`, tone };
		if (heading === 'Invoices') return { short: 'Overdue', sentence: `${state.label ?? state.words}.`, tone };
		return { short: state.words, sentence: `${state.label ?? state.words}.`, tone };
	}

	function showsState(heading: string, state: SectionState): boolean {
		if (proto.list === 'flags') return 'tone' in state && Boolean(state.tone);
		if (proto.list === 'trimmed') return AT_A_GLANCE.has(heading) || ('tone' in state && Boolean(state.tone));
		return true;
	}
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Icon from '#lib/components/atoms/Icon.svelte';
	import type { IconName } from '#lib/components/atoms/Icon/manifest.js';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import BackLink from '#lib/components/molecules/BackLink.svelte';
	import PageTitle from '#lib/components/PageTitle.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';

	/**
	 * A line's state in a few words: the words, with `tone` when the line needs
	 * someone to act (`warning`) or is late (`error`), or the sample words of a
	 * placeholder bar while the read is in flight. `label` is what the line's
	 * name says when the words shown are shorter than the state they stand for.
	 */
	type SectionState = { words: string; label?: string; tone?: 'warning' | 'error' } | { pending: string };

	interface Section {
		heading: string;
		content: Snippet;
		/**
		With `sectionList`: the line's icon, drawn at 20px in the `light` weight.
		*/
		icon?: IconName;
		/**
		With `sectionList`: the line's state.
		*/
		state?: SectionState;
	}

	/**
	 * The record's sections as a named list beside a pane (#3022). Opt-in: a
	 * record without it is laid out as it always was.
	 */
	interface SectionList {
		/**
		The section id the address names, or undefined on a bare address.
		*/
		picked?: string;
		/**
		The section opened on a bare address where the list sits beside the pane.
		*/
		first: string;
		/**
		The narrow back control's words: the record's name.
		*/
		backLabel: string;
		/**
		How many lines the loading frame holds, so the list's height is settled before the read lands.
		*/
		pendingLines?: number;
		/**
		 * Called with a section the browser's find-in-page revealed, and with
		 * `undefined` for the narrow back control. Left out, the address hash
		 * is set.
		 */
		onPick?: (id: string | undefined) => void;
	}

	interface Properties {
		title: string;
		/**
		 * The Staff side leaves this unset and gets the product name; the
		 * Client portal passes its Practice's name (#431, #487).
		 */
		serviceName?: string;
		/**
		 * What the save that led here did, such as "Work with Pat
		 * started." (#1611, #1710): `takeOutcome`'s message. Rendered as a
		 * status `Notice` before the <h1>, which is GOV.UK's position for a
		 * notification banner, and focused on arrival, as GOV.UK asks of a
		 * success banner on the page a form leads to. A string and not a
		 * Snippet: every page a save leads to says it the same way.
		 */
		outcome?: string;
		/**
		 * GOV.UK's Back link, above everything else on the record, the
		 * outcome banner included (#1998): the Engagement's drawing has
		 * "← Clients" there. Page arrangement is the Template's, so the
		 * place is here and the words are the route's.
		 */
		backHref?: string;
		backLabel?: string;
		/**
		 * The route's own move for the Back link, when a plain navigation
		 * would drop something the page it returns to keeps in history state.
		 * It owns `preventDefault()`; with no script the href still works.
		 */
		onBack?: (event: MouseEvent) => void;
		/**
		 * The record will have a Back link whose target is its own data,
		 * such as the Practice Your account came from (#2251). While `read` is
		 * loading, its line is held so the title does not move when it
		 * lands.
		 */
		isBackPending?: boolean;
		summary?: Snippet;
		/**
		 * The shape of a `SummaryList` summary, known before its data
		 * (#2251): one entry per row, with its
		 * label, a value as long as a usual one (with a note under it as
		 * a second line, such as "Last confirmed"), and the words of its
		 * row action if it has one.
		 * While `read` is loading, a bordered card of these rows holds the
		 * summary's space, each value drawn as bars that wrap where its
		 * words would. A summary of another shape, or none, passes nothing
		 * and gets no placeholder.
		 */
		summaryRows?: readonly { label: string; value: string | readonly string[]; action?: string }[];
		/**
		 * The words of the links a summary has under its card, such as the
		 * Engagement's "View Client" (#2258), held as a line while loading.
		 */
		summaryLinks?: readonly string[];
		/**
		 * One line under the title, before the sections: the header's own
		 * facts (#2755). It holds no control.
		 */
		statusLine?: Snippet;
		/**
		 * The status line as one line of bars, while `read` is loading, so
		 * nothing below it moves when the line lands.
		 */
		isStatusLinePending?: boolean;
		actions?: Snippet;
		/**
		 * The actions to draw beside the title while `read` is loading, for a
		 * route whose actions do not wait on its record (#2251), so the
		 * title row does not grow when they land. Usually `actions` itself.
		 */
		loadingActions?: Snippet;
		sections: Section[];
		/**
		 * The record's own read (#480, `pageRead.svelte.ts`): loading, with
		 * the Skeleton's accessible label; failed, with the Notice's
		 * message; or loaded, which is also what leaving it out means.
		 */
		read?: PageReadState;
		/**
		 * The sections as a named list beside the picked section's pane, from a
		 * 60rem container, and as the list alone, with a Back link on the
		 * section, below it.
		 */
		sectionList?: SectionList;
	}

	let {
		title,
		serviceName,
		outcome,
		backHref,
		backLabel,
		onBack,
		isBackPending = false,
		summary,
		summaryRows,
		summaryLinks,
		statusLine,
		isStatusLinePending = false,
		actions,
		loadingActions,
		sections,
		read = LOADED_PAGE,
		sectionList
	}: Properties = $props();

	const pickedId = $derived(sectionList?.picked);
	const openId = $derived(sectionList?.picked ?? sectionList?.first);
	let splitElement = $state<HTMLElement>();
	let isPaneShown = $state(false);
	let lastPicked = untrack(() => sectionList?.picked);

	function currentLine(id: string) {
		if (id === pickedId) return 'location';
		return isPaneShown && !pickedId && id === sectionList?.first ? 'location' : undefined;
	}

	function trackPane(pane: HTMLElement) {
		let frame = 0;
		const observer = new ResizeObserver(() => {
			cancelAnimationFrame(frame);
			frame = requestAnimationFrame(() => {
				isPaneShown = getComputedStyle(pane).display !== 'none';
			});
		});
		observer.observe(pane);
		return () => {
			cancelAnimationFrame(frame);
			observer.disconnect();
		};
	}

	function pick(id?: string) {
		if (sectionList?.onPick) sectionList.onPick(id);
		else location.hash = id ?? '';
	}

	function revealOnFind(id: string) {
		return (section: HTMLElement) => {
			section.addEventListener('beforematch', () => pick(id));
		};
	}

	function goBackToList(event: MouseEvent) {
		event.preventDefault();
		pick();
	}

	// A frame later: the browser's own fragment navigation runs after the click and would blur the heading.
	function afterNavigation() {
		return new Promise((resolve) => requestAnimationFrame(resolve));
	}

	function recordAddress() {
		return location.pathname + location.search;
	}

	$effect(() => {
		const id = pickedId;
		if (id === lastPicked) return;
		const previous = lastPicked;
		lastPicked = id;
		void tick().then(() => {
			if (id) {
				const heading = splitElement?.querySelector<HTMLElement>(`#${CSS.escape(id)}-heading`);
				if (!heading) return;
				heading.tabIndex = -1;
				heading.focus({ preventScroll: true });
				void afterNavigation().then(() => {
					if (document.activeElement === document.body) heading.focus({ preventScroll: true });
				});
				const nav = splitElement?.querySelector('nav');
				if (nav && getComputedStyle(nav).display === 'none') {
					splitElement?.querySelector('.split-back')?.scrollIntoView({ block: 'start' });
				} else if (heading.getBoundingClientRect().top < 0) {
					heading.scrollIntoView({ block: 'start' });
				}
			} else {
				splitElement?.querySelector<HTMLElement>(`a[href="#${CSS.escape(String(previous))}"]`)?.focus();
			}
		});
	});

	// The `#each` below is already keyed on the heading, so two sections
	// sharing one is a pre-existing error rather than a new one this
	// introduces -- the anchor simply inherits that same uniqueness.
	function anchorId(heading: string) {
		return heading
			.toLowerCase()
			.replaceAll(/[^a-z0-9]+/g, '-')
			.replaceAll(/^-|-$/g, '');
	}



	// #2508: a link from another screen to one section (the Overview's
	// declined Offers, to `#offers`) arrives before the record has loaded,
	// so the browser's own jump lands on the loading bars and the section
	// then moves down. Once the record is drawn, the section is scrolled
	// to again, once.
	let hasLanded = false;
	$effect(() => {
		if (hasLanded || read.status === 'loading') return;
		hasLanded = true;
		const id = location.hash.slice(1);
		if (!id) return;
		void tick().then(() => document.querySelector(`#${CSS.escape(id)}`)?.scrollIntoView());
	});
</script>

<PageTitle page={title} {serviceName} isPending={read.status === 'loading'} />

<container-l>
	<!-- No cap: a record is a contents rail beside description lists and
	     tables, not prose, and past the ramp's plateau more room buys more
	     content (#531, #541). -->
	<center-l max="none" gutters="var(--page-gutter)">
		{#snippet recordHeader()}
				<!--
					A plain div, not <header>: a <header> outside article/aside/main/
					nav/section maps to the `banner` landmark, and the banner is the
					shell's (#431), not a page's. A Template renders no chrome.
				-->
				<div class="record-header">
					{#if backHref}
						<div class="back"><BackLink href={backHref} label={backLabel} onClick={onBack} /></div>
					{/if}
					{#if outcome}
						<div class="notice"><Notice variant="status" message={outcome} isFocusedOnAppear /></div>
					{/if}
					<cluster-l space="var(--space-group)" align="center">
						<Heading level={1} variant="page" text={title} />
						{#if actions}
							<cluster-l space="var(--space-2)" align="center">{@render actions()}</cluster-l>
						{/if}
					</cluster-l>
					{#if statusLine}
						<div class="status-line">{@render statusLine()}</div>
					{/if}
					{#if summary}
						<div class="summary">{@render summary()}</div>
					{/if}
				</div>
		{/snippet}



		<!-- What the header is before the record loads (#2248): the back
		     link and the title, which a route knows first, and a
		     heading-shaped bar where the title is the record's own data
		     (the route passes it empty until then). -->
		{#snippet loadingHeader()}
			<div class="record-header">
				{#if backHref}
					<div class="back"><BackLink href={backHref} label={backLabel} onClick={onBack} /></div>
				{:else if isBackPending}
					<div class="back back-placeholder" aria-hidden="true"></div>
				{/if}
				{#if loadingActions}
					<cluster-l space="var(--space-group)" align="center">
						{#if title}
							<Heading level={1} variant="page" text={title} />
						{:else}
							<!-- A name's words as a bar, so the actions keep the
							     baseline and the wrap a loaded name gives them. -->
							<span class="title-placeholder" aria-hidden="true"><span data-words="Given Family"></span></span>
						{/if}
						<cluster-l space="var(--space-2)" align="center">{@render loadingActions()}</cluster-l>
					</cluster-l>
				{:else if title}
					<Heading level={1} variant="page" text={title} />
				{:else}
					<Skeleton variant="heading" lines={1} />
				{/if}
				{#if isStatusLinePending}
					<div class="status-line" aria-hidden="true">
						<span class="value-placeholder"><span data-words="Care phase Active    Due Dec 5, 2026, 37 weeks    Doulas Priya Raman, Bethany Kroll"></span></span>
					</div>
				{/if}
				{#if summaryRows?.length}
					<div class="summary" aria-hidden="true">
						<SummaryList
							rows={summaryRows.map((row) => ({
								label: row.label,
								value: '',
								changes: row.action,
								lines: typeof row.value === 'string' ? [row.value] : row.value
							}))}
							isBordered
						>
							{#snippet value(row)}
								{#each row.lines as line, index (index)}
									<span class="value-placeholder"><span data-words={line}></span></span>
								{/each}
							{/snippet}
							{#snippet action(row)}<span class="action-placeholder">{row.changes}</span>{/snippet}
						</SummaryList>
						{#if summaryLinks?.length}
							<div class="summary-links">
								{#each summaryLinks as link (link)}<span class="action-placeholder">{link}</span>{/each}
							</div>
						{/if}
					</div>
				{/if}
			</div>
		{/snippet}



		<!-- The sections a route already names while its record loads, each
		     heading with bars under it (#2248); one load, so only the first
		     announces. A route that names none yet gets one block of bars. -->
		{#snippet loadingSections(label: string)}
			<div class="sections">
				<stack-l space="var(--space-section)">
					{#each sections as section, index (section.heading)}
						<section id={anchorId(section.heading)}>
							<stack-l space="var(--space-4)">
								<Heading level={2} variant="section" text={section.heading} />
								<div class="loading-bars">
									<Skeleton variant="text" lines={3} label={index === 0 ? label : undefined} />
								</div>
							</stack-l>
						</section>
					{:else}
						<div class="loading-bars"><Skeleton variant="text" lines={6} {label} /></div>
					{/each}
				</stack-l>
			</div>
		{/snippet}


		{#snippet recordSections()}
				<div class="sections">
					<stack-l space="var(--space-section)">
						{#each sections as section (section.heading)}
							<section id={anchorId(section.heading)} aria-labelledby="{anchorId(section.heading)}-heading"> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
								<stack-l space="var(--space-4)">
									<Heading level={2} variant="section" text={section.heading} id="{anchorId(section.heading)}-heading" />
									{@render section.content()}
								</stack-l>
							</section>
						{/each}
					</stack-l>
				</div>
		{/snippet}

		{#snippet lineState(state: SectionState)}
			{#if 'pending' in state}
				<span class="value-placeholder" aria-hidden="true"><span data-words={state.pending}></span></span>
			{:else if state.tone}
				<Badge label={state.words} variant={state.tone} />
			{:else}
				<span class="line-state">{state.words}</span>
			{/if}
		{/snippet}

		{#snippet recordSplit(state: PageReadState)}
			<div class="split" bind:this={splitElement}>
				<div class="split-grid" data-picked={pickedId ? '' : undefined} data-list={proto.list} data-flag={proto.flag}>
					<nav aria-label={sectionList?.backLabel} data-sveltekit-noscroll>
						{#if proto.list === 'flags' && proto.flag === 'summary' && sections}
							{@const flags = sections.flatMap((section) => {
								const flagged = section.state ? flagOf(section.heading, section.state) : undefined;
								return flagged ? [{ ...flagged, id: anchorId(section.heading) }] : [];
							})}
							{#if flags.length > 0}
								<ul class="attention">
									{#each flags as each (each.id)}
										<li>
											<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- PROTOTYPE -->
											<a href="#{each.id}" data-tone={each.tone}><Icon name={each.tone === 'error' ? 'warning-circle' : 'warning'} size={20} /><span>{each.sentence}</span></a>
										</li>
									{/each}
								</ul>
							{/if}
						{/if}
						<div
							role={state.status === 'loading' ? 'status' : undefined}
							aria-busy={state.status === 'loading' ? 'true' : undefined}
							aria-label={state.status === 'loading' ? state.label : undefined}
						>
						<ul>
							{#if state.status === 'loading'}
								{#each Array.from({ length: sectionList?.pendingLines ?? 0 }).keys() as index (index)}
									<li>
										<span class="line" aria-hidden="true">
											<span class="value-placeholder"><span data-words="Birth Plan    4 of 6 answered"></span></span>
										</span>
									</li>
								{/each}
							{:else}
								{#each sections as section (section.heading)}
									{@const id = anchorId(section.heading)}
									<li>
										<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- a line is one target holding an icon, a name and a state, which the Link atom's single label cannot draw -->
										<a
											class="line"
											href="#{id}"
											aria-current={currentLine(id)}
											aria-label={section.state && 'words' in section.state ? `${section.heading}, ${section.state.label ?? section.state.words}` : undefined}
										>
											{#if section.icon}<Icon name={section.icon} size={20} weight="light" />{/if}
											<span class="line-name">{section.heading}</span>
											{#if section.state && showsState(section.heading, section.state)}
												{@const flagged = proto.list === 'flags' ? flagOf(section.heading, section.state) : undefined}
												{#if flagged && proto.flag === 'short'}
													<Badge label={flagged.short} variant={flagged.tone} />
												{:else if flagged && proto.flag === 'mark'}
													<span class="flag-mark" data-tone={flagged.tone}><Icon name={flagged.tone === 'error' ? 'warning-circle' : 'warning'} size={20} /><span class="visually-hidden">{flagged.sentence}</span></span>
												{:else if flagged && proto.flag === 'line'}
													<span class="flag-line" data-tone={flagged.tone}><Icon name={flagged.tone === 'error' ? 'warning-circle' : 'warning'} size={16} /><span>{flagged.sentence}</span></span>
												{:else if flagged && proto.flag === 'summary'}
													<span class="flag-mark" data-tone={flagged.tone}><Icon name={flagged.tone === 'error' ? 'warning-circle' : 'warning'} size={20} /></span>
												{:else}
													{@render lineState(section.state)}
												{/if}
											{/if}
										</a>
									</li>
								{/each}
							{/if}
						</ul>
						</div>
					</nav>
					<div class="pane" {@attach trackPane}>
						{#if state.status === 'loading'}
							<div class="loading-bars"><Skeleton variant="text" lines={3} /></div>
						{:else}
							<div class="split-back">
								<BackLink href={recordAddress()} label={sectionList?.backLabel} onClick={goBackToList} />
							</div>
							{#each sections as section (section.heading)}
								{@const id = anchorId(section.heading)}
								<section {id} aria-labelledby="{id}-heading" data-open={id === openId ? '' : undefined} hidden={id === openId ? undefined : 'until-found'} {@attach revealOnFind(id)}> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
									<stack-l space="var(--space-4)">
										<div class="pane-heading">
											{#if section.icon}<Icon name={section.icon} size={20} weight="light" />{/if}
											<Heading level={2} variant="section" text={section.heading} id="{id}-heading" />
										</div>
										{@render section.content()}
									</stack-l>
								</section>
							{/each}
						{/if}
					</div>
				</div>
			</div>
		{/snippet}

		{#snippet recordContent()}
			<!--
				The stack is the snippet's own, not each caller's (#1711): a
				record with no contents rail used to render the header and the
				sections as bare siblings, so the summary's last block touched
				the first section heading. Every record now puts the same
				--space-section between its header and its first section as between
				two sections.
			-->
			{#if sectionList}
				<stack-l space="var(--space-4)">
					{@render recordHeader()}
					{@render recordSplit(read)}
				</stack-l>
			{:else}
				<stack-l space="var(--space-section)">
					{@render recordHeader()}
					{@render recordSections()}
				</stack-l>
			{/if}
		{/snippet}

		{#if read.status === 'failed'}
			<Notice variant="error" message={read.message} />
		{:else if read.status === 'loading'}
			{#if sectionList}
				<stack-l space="var(--space-4)">
					{@render loadingHeader()}
					{@render recordSplit(read)}
				</stack-l>
			{:else}
				<stack-l space="var(--space-section)">
					{@render loadingHeader()}
					{@render loadingSections(read.label)}
				</stack-l>
			{/if}
		{:else}
			{@render recordContent()}
		{/if}
	</center-l>
</container-l>

<style>
	@layer components {
		container-l {
			padding-block: var(--space-8);
		}

		/*
		 * Law of Proximity: the summary belongs to the title, so it sits
		 * nearer to it than the first section does -- --space-4 here against
		 * the --space-section the stack puts between sections. That difference is
		 * what groups the header, not a border.
		 */
		.summary {
			margin-block-start: var(--space-4);
		}

		.notice {
			margin-block-end: var(--space-6);
		}

		/* The drawing's --space-4 between the Back link and the title row. */
		.back {
			margin-block-end: var(--space-4);
		}

		.title-placeholder {
			font-size: var(--text-heading-lg-size);
			font-weight: var(--text-heading-lg-weight);
			line-height: var(--text-heading-lg-leading);
			letter-spacing: var(--text-heading-lg-tracking);
		}

		.summary-links {
			display: flex;
			flex-wrap: wrap;
			gap: var(--space-4);
			margin-block-start: var(--space-4);
		}

		.back-placeholder {
			min-block-size: var(--hit-target-min);
		}

		/*
		 * A value's words as bars: transparent text on the Skeleton's own
		 * color, broken per line, so a placeholder wraps where its words
		 * would and holds their height at every width. Held back by
		 * `--loading-delay`, as `Skeleton` is.
		 */
		.value-placeholder {
			display: block;
		}

		.value-placeholder + .value-placeholder {
			font-size: var(--text-meta-size);
			line-height: var(--text-meta-leading);
		}

		/* The words are generated content, so no text query or page
		   search meets a placeholder's sample value. */
		.value-placeholder > span::before,
		.title-placeholder > span::before {
			content: attr(data-words);
		}

		.value-placeholder > span,
		.title-placeholder > span {
			color: transparent;
			background-color: var(--color-surface-container-high);
			border-radius: var(--radius);
			box-decoration-break: clone;
			/* motion:ignore -- Skeleton's held-back reveal: nothing moves. */
			animation: value-placeholder-appears 0s var(--loading-delay) backwards;
		}

		/* motion:ignore -- the reveal above; it changes opacity once. */
		@keyframes value-placeholder-appears {
			from {
				opacity: 0;
			}
		}

		/* Holds a row's action: its words, and its 44px target. */
		.action-placeholder {
			display: inline-flex;
			align-items: center;
			min-block-size: var(--hit-target-min);
			visibility: hidden;
		}

		/* A section is a summary list or prose, capped at a reading measure
		   once loaded, so its bars stop there too. */
		.loading-bars {
			max-inline-size: var(--measure);
		}

		.status-line {
			margin-block-start: var(--space-2);
		}


		/*
		 * The record's sections as a list and a pane (#3022). The grid is inside
		 * the container because a container cannot be queried by its own style.
		 * Narrow, the list is the page, or the picked section is, with its Back
		 * link; the container query below draws both side by side.
		 */
		.split {
			container: record-split / inline-size;
			--outer-text-size: var(--text-body-size);
		}

		.split-grid {
			--text-body-size: var(--outer-text-size);
			--text-body-sm-size: var(--outer-text-size);
			--text-label-size: var(--outer-text-size);
			--text-meta-size: var(--outer-text-size);
			font-size: var(--text-body-size);
			display: grid;
			grid-template-columns: minmax(0, 1fr);
			align-items: start;
		}

		.split-grid:not([data-picked]) .pane,
		.split-grid[data-picked] nav {
			display: none;
		}

		.split-grid ul {
			margin: 0;
			padding: 0;
			list-style: none;
		}

		.line {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			column-gap: var(--space-2);
			min-block-size: var(--hit-target-min);
			padding-block: var(--space-2);
			padding-inline: var(--space-2);
			border-block-end: var(--border-thin) solid var(--color-outline-variant);
			border-inline-start: var(--border-active) solid transparent;
			color: var(--color-on-surface);
			text-decoration: none;
		}

		.line > :global(svg) {
			color: var(--color-on-surface-muted);
		}

		a.line:hover {
			background-color: var(--color-surface-container);
		}

		a.line:focus-visible {
			outline: var(--focus-ring-width) solid var(--color-primary);
			outline-offset: calc(-1 * var(--focus-ring-width));
		}

		.line[aria-current] {
			background-color: var(--color-surface-container);
			border-inline-start-color: var(--color-primary);
			color: var(--color-primary);
		}

		.line[aria-current] > :global(svg) {
			color: var(--color-primary);
		}

		.line-state {
			color: var(--color-on-surface-muted);
			text-align: end;
		}

		.line > :global(span:last-child:not(.line-name)) {
			margin-inline-start: auto;
		}

		/* PROTOTYPE (#3026): how a line asks for attention. */
		.flag-mark,
		.flag-line,
		.attention a {
			--flag: var(--color-warning);
		}

		[data-tone='error'] {
			--flag: var(--color-error);
		}

		.flag-mark {
			display: inline-flex;
			color: var(--flag);
		}

		.line > .flag-line.flag-line.flag-line {
			display: flex;
			flex-basis: 100%;
			align-items: baseline;
			gap: var(--space-1);
			margin-inline-start: 0;
			padding-inline-start: calc(1.25rem + var(--space-2));
			color: var(--color-on-surface-variant);
		}

		.flag-line > :global(svg) {
			flex: none;
			align-self: center;
			color: var(--flag);
		}

		.attention {
			display: grid;
			gap: var(--space-1);
			margin: 0 0 var(--space-3);
			padding: var(--space-2) 0;
			border-block: var(--border-thin) solid var(--color-outline-variant);
			list-style: none;
		}

		.attention a {
			display: flex;
			gap: var(--space-2);
			align-items: baseline;
			min-block-size: var(--hit-target-min);
			padding: var(--space-2);
			color: var(--color-on-surface);
			text-decoration: none;
		}

		.attention a:hover {
			background-color: var(--color-surface-container);
		}

		.attention a > :global(svg) {
			flex: none;
			align-self: center;
			color: var(--flag);
		}

		.pane-heading {
			display: flex;
			align-items: center;
			gap: var(--space-2);
		}

		.pane-heading > :global(svg) {
			color: var(--color-on-surface-muted);
		}

		.split-back {
			margin-block-end: var(--space-4);
		}

		.pane section > stack-l > :global(*:not(.frame, .column)) {
			max-inline-size: var(--measure);
		}

		/*
		 * 60rem is the floor of two columns, not a device: the list's 22rem (a
		 * state on one line), the gap (2.5rem at this width), and 34rem for the
		 * pane (the reading measure its prose, threads and forms are built to).
		 * A container query, never the viewport (ADR-0024). The list's lines are
		 * the system's row height where they sit beside the pane, and the
		 * hit-target floor where the list is the page.
		 */
		@container record-split (min-width: 60rem) {
			.split-grid {
				/* tokens:ignore -- the list's own width, from the floor above: a state on one line. */
				grid-template-columns: 22rem minmax(0, 1fr);
				column-gap: var(--space-8);
			}

			/* PROTOTYPE (#3026): what the list's width becomes with fewer states. */
			.split-grid[data-list='trimmed'] {
				grid-template-columns: 20rem minmax(0, 1fr);
			}

			.split-grid[data-list='flags'] {
				grid-template-columns: 19rem minmax(0, 1fr);
			}

			.split-grid[data-list='flags'][data-flag='short'] {
				grid-template-columns: 19rem minmax(0, 1fr);
			}

			.split-grid[data-list='flags'][data-flag='line'],
			.split-grid[data-list='flags'][data-flag='summary'] {
				grid-template-columns: 19rem minmax(0, 1fr);
			}

			.split-grid[data-list='flags'][data-flag='mark'] {
				grid-template-columns: 13rem minmax(0, 1fr);
			}

			.split-grid:not([data-picked]) .pane,
			.split-grid[data-picked] nav {
				display: block;
			}

			.split-grid nav {
				position: sticky;
				inset-block-start: var(--space-4);
				max-block-size: calc(100dvb - 2 * var(--space-4));
				overflow-y: auto;
			}

			.split-back {
				display: none;
			}
		}

		/* An in-page anchor lands the heading at the top of the viewport,
		   where the shell's top bar will be once #452 builds it. The offset
		   is paid now so the deep link PR-G5 asked for does not arrive
		   already broken. */
		section {
			scroll-margin-block-start: calc(var(--top-bar-height) + var(--space-4));
		}
	}
</style>
