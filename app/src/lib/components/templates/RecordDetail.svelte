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
	import { orReload } from '#lib/readWords.js';
	import { createRawSnippet, tick, untrack, type Snippet } from 'svelte';
	import { on } from 'svelte/events';
	import { LOADED_PAGE, type PageReadState } from '#lib/pageRead.svelte.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Icon from '#lib/components/atoms/Icon.svelte';
	import type { IconName } from '#lib/components/atoms/Icon/manifest.js';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import BackLink from '#lib/components/molecules/BackLink.svelte';
	import PageTitle from '#lib/components/PageTitle.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import RecordFacts from '#lib/components/molecules/RecordFacts.svelte';
	import LinkRows from '#lib/components/molecules/LinkRows.svelte';
	import Tabs from '#lib/components/molecules/Tabs.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import type { FlaggedState, PendingFact, Properties, RecordPage, Section, SectionList, SectionState } from './RecordDetail.types.js';

	function flagOf(state: SectionState | undefined): FlaggedState | undefined {
		return state && 'tone' in state && state.tone ? (state as FlaggedState) : undefined;
	}

	let {
		title,
		serviceName,
		outcome,
		backHref,
		backLabel,
		onBack,
		isBackPending = false,
		underTitle,
		pendingUnderTitle,
		pendingUnderTitleAct,
		summary,
		summaryRows,
		summaryLinks,
		statusLine,
		pendingFacts,
		pendingFactLines,
		tabTitle,
		actions,
		loadingActions,
		sections,
		read = LOADED_PAGE,
		onRetry,
		sectionList,
		recordPage,
		lead,
		pendingSections,
		pendingSummary
	}: Properties = $props();

	const pickedId = $derived(recordPage ? recordPage.picked : sectionList?.picked);
	const openId = $derived(sectionList?.picked ?? sectionList?.first);
	const pickedSection = $derived(recordPage && pickedId ? sections.find((section) => anchorId(section.heading) === pickedId) : undefined);
	const isPaneOpen = $derived(pickedSection !== undefined && !pickedSection.isHome);
	const pickedTab = $derived(isPaneOpen ? pickedSection?.tab : undefined);
	let splitElement = $state<HTMLElement>();
	let isPaneShown = $state(false);
	let lastPicked = untrack(() => (recordPage ? recordPage.picked : sectionList?.picked));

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
		const onPick = recordPage ? recordPage.onPick : sectionList?.onPick;
		if (onPick) onPick(id);
		else location.hash = id ?? '';
	}

	function revealOnFind(id: string) {
		return (section: HTMLElement) => {
			return on(section, 'beforematch', () => pick(id));
		};
	}

	function followCardLink(event: MouseEvent) {
		const link = (event.target as Element).closest<HTMLAnchorElement>('a[href^="#"]');
		if (!link || event.metaKey || event.ctrlKey) return;
		event.preventDefault();
		pick(link.getAttribute('href')!.slice(1));
	}

	function pickFromCard(card: HTMLElement) {
		return on(card, 'click', followCardLink);
	}

	function goBackToList(event: MouseEvent) {
		event.preventDefault();
		pick();
	}

	// A section put away with `hidden="until-found"` keeps its box, so one that
	// kept its name too would be read out as an empty region.
	function isShown(section: Section): boolean {
		if (!isPaneOpen) return section.isHome === true;
		return pickedTab === undefined ? section === pickedSection : section.tab === pickedTab;
	}

	/**
	The heading a tab above it already says. It stays for a screen reader, and for a page too narrow for the tabs.
	*/
	const isSaidByTab = (section: Section) => recordPage!.tabs.some((tab) => tab.id === anchorId(section.heading));

	// A frame later: the browser's own fragment navigation runs after the click and would blur the heading.
	function afterNavigation() {
		return new Promise((resolve) => { requestAnimationFrame(resolve); });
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
			if (document.activeElement?.closest('.rp-tabs')) return;
			if (id) {
				const heading = splitElement?.querySelector<HTMLElement>(`#${CSS.escape(id)}-heading`);
				if (!heading) return;
				heading.tabIndex = -1;
				heading.focus({ preventScroll: true });
				void afterNavigation().then(() => {
					if (document.activeElement === document.body) heading.focus({ preventScroll: true });
				});
				const nav = splitElement?.querySelector('nav');
				if (recordPage) {
					const top = heading.getBoundingClientRect().top;
					if (top < 0 || top > window.innerHeight - 96) heading.scrollIntoView({ block: 'start' });
				} else if (nav && getComputedStyle(nav).display === 'none') {
					splitElement?.querySelector<HTMLElement>('.split-back')?.scrollIntoView({ block: 'start' });
				} else if (heading.getBoundingClientRect().top < 0) {
					heading.scrollIntoView({ block: 'start' });
				}
			} else {
				const link = [...document.querySelectorAll<HTMLElement>(`:is(.rp, .split) a[href="#${CSS.escape(String(previous))}"]`)].find((row) => row.offsetParent !== null);
				link?.focus();
			}
		});
	});

	function bar(text: string, extra = '') {
		return `<span class="value-placeholder${extra}"><span data-words="${text.replaceAll('&', '&amp;').replaceAll('"', '&quot;')}"></span></span>`;
	}

	function pendingCell(fact: PendingFact) {
		return createRawSnippet(() => {
			const words = bar(fact.words);
			const act = fact.act ? bar(fact.act, ' pending-act') : '';
			let html = words;
			if (fact.hasTrack && fact.before?.length) {
				const before = fact.before.map((text) => bar(text, ' pending-before')).join('');
				html = `<span class="pending-pregnancy"><span class="pending-words">${before}<span class="pending-row">${words}${act}</span></span><span class="pending-track"></span></span>`;
			} else if (fact.hasTrack) {
				html = `<span class="pending-pregnancy">${words} <span class="pending-track"></span></span>`;
			} else if (act) {
				html = `<span class="pending-row">${words}${act}</span>`;
			}
			return { render: () => html };
		});
	}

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
		if (!id || outcome || isPaneOpen) return;
		void tick().then(() => document.querySelector(`#${CSS.escape(id)}`)?.scrollIntoView());
	});
</script>

<PageTitle page={title || tabTitle || ''} {serviceName} isPending={read.status === 'loading'} />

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
				<div class="record-header" class:gives-way={isPaneOpen}>
					{#if backHref}
						<div class="back"><BackLink href={backHref} label={backLabel} onClick={onBack} /></div>
					{/if}
					{#if outcome}
						<div class="notice"><Notice variant="status" message={outcome} isFocusedOnAppear /></div>
					{/if}
					<cluster-l space="var(--space-group)" align="center">
						{#snippet name()}
							{#if underTitle}
								<div class="title-with-line">
									<Heading level={1} variant="page" text={title} />
									{@render underTitle()}
								</div>
							{:else}
								<Heading level={1} variant="page" text={title} />
							{/if}
						{/snippet}
						{#if lead && actions && !underTitle}
							<div class="with-lead">
								<span class="lead">{@render lead()}</span>
								<div class="title-inline">
									<Heading level={1} variant="page" text={title} />
									<span class="inline-acts">{@render actions()}</span>
								</div>
							</div>
						{:else if lead}
							<div class="with-lead">
								<span class="lead">{@render lead()}</span>
								{@render name()}
							</div>
						{:else}
							{@render name()}
						{/if}
						{#if actions && !(lead && !underTitle)}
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
				{#snippet loadingName()}
					{#if title}
						<Heading level={1} variant="page" text={title} />
					{:else if loadingActions}
						<!-- A name's words as a bar, so the actions keep the
						     baseline and the wrap a loaded name gives them. -->
						<span class="title-placeholder" aria-hidden="true"><span data-words="Given Family"></span></span>
					{:else}
						<Skeleton variant="heading" lines={1} />
					{/if}
				{/snippet}
				{#snippet loadingTitle()}
					{#snippet loadingLine()}
						{#if pendingUnderTitle}
							<div class="title-with-line">
								{@render loadingName()}
								{#if pendingUnderTitleAct}
									<span class="under-placeholder"><span>{pendingUnderTitle}</span><span class="action-placeholder">{pendingUnderTitleAct}</span></span>
								{:else}
									<span class="action-placeholder">{pendingUnderTitle}</span>
								{/if}
							</div>
						{:else}
							{@render loadingName()}
						{/if}
					{/snippet}
					{#if recordPage || lead}
						<div class="with-lead">
							<span class="lead lead-placeholder" aria-hidden="true"></span>
							{@render loadingLine()}
						</div>
					{:else}
						{@render loadingLine()}
					{/if}
				{/snippet}
				{#if loadingActions}
					<cluster-l space="var(--space-group)" align="center">
						{@render loadingTitle()}
						<cluster-l space="var(--space-2)" align="center">{@render loadingActions()}</cluster-l>
					</cluster-l>
				{:else}
					{@render loadingTitle()}
				{/if}
				{#if recordPage && statusLine}
					<div class="status-line reserved" aria-hidden="true"></div>
				{/if}
				{#if pendingSummary}
					<div class="summary" aria-hidden="true">{@render pendingSummary()}</div>
				{/if}
				{#if pendingFacts?.length}
					<div class="status-line pending-facts" aria-hidden="true">
						<RecordFacts
							facts={pendingFacts.map((fact) => ({
								label: fact.label,
								rich: pendingCell(fact),
								isWide: fact.isWide,
								isGrowing: fact.isGrowing
							}))}
							minLines={pendingFactLines}
							isPacked
						/>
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
			<div>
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
				<div>
					<stack-l space="var(--space-section)">
						{#each sections as section (section.heading)}
							<section id={anchorId(section.heading)} aria-labelledby="{anchorId(section.heading)}-heading"> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
								<stack-l space="var(--space-4)">
									{#if section.aside}
										<div class="heading-with-act">
											<Heading level={2} variant="section" text={section.heading} id="{anchorId(section.heading)}-heading" />
											{@render section.aside()}
										</div>
									{:else}
										<Heading level={2} variant="section" text={section.heading} id="{anchorId(section.heading)}-heading" />
									{/if}
									{@render section.content()}
								</stack-l>
							</section>
						{/each}
					</stack-l>
				</div>
		{/snippet}

		{#snippet lineMark(tone: 'warning' | 'error')}
			<span class="line-mark" data-tone={tone} aria-hidden="true">
				<Icon name={tone === 'error' ? 'warning-circle' : 'warning'} size={20} />
			</span>
		{/snippet}

		{#snippet recordSplit(state: PageReadState)}
			<div class="split" bind:this={splitElement}>
				<div class="split-grid" data-picked={pickedId ? '' : undefined}>
					<nav aria-label={sectionList?.backLabel}>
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
											<span class="value-placeholder"><span data-words="Birth Plan"></span></span>
										</span>
									</li>
								{/each}
							{:else}
								{#each sections as section (section.heading)}
									{@const id = anchorId(section.heading)}
									{@const flag = flagOf(section.state)}
									<li>
										<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- a line is one target holding an icon, a name and a mark, which the Link atom's single label cannot draw -->
										<a
											class="line"
											href="#{id}"
											aria-current={currentLine(id)}
											aria-label={flag ? `${section.heading}, ${flag.label ?? flag.words}` : undefined}
										>
											{#if section.icon}<Icon name={section.icon} size={20} />{/if}
											<span class="line-name">{section.heading}</span>
											{#if flag}
												{@render lineMark(flag.tone)}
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
								<section {id} aria-labelledby={id === openId ? `${id}-heading` : undefined} data-open={id === openId ? '' : undefined} data-width={section.width ?? 'measure'} data-caps-cards={section.capsCards ? '' : undefined} hidden={id === openId ? undefined : 'until-found'} {@attach revealOnFind(id)}> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
									<stack-l space="var(--space-4)">
										<div class="pane-heading">
											{#if section.icon}<Icon name={section.icon} size={20} />{/if}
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

		{#snippet recordSection(section: Section)}
			{@const id = anchorId(section.heading)}
			<section {id} aria-labelledby={isShown(section) ? `${id}-heading` : undefined} data-width={section.width ?? 'measure'} data-home={section.isHome ? '' : undefined} data-caps-cards={section.capsCards ? '' : undefined} data-said-by-tab={isSaidByTab(section) ? '' : undefined} hidden={isShown(section) ? undefined : 'until-found'} {@attach revealOnFind(id)}> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
				<stack-l space="var(--space-4)">
					{#if section.aside}
						<div class="heading-line">
							<Heading level={2} variant={section.place === 'beside' ? 'card' : 'section'} text={section.heading} id="{id}-heading" />
							{@render section.aside()}
						</div>
					{:else}
						<Heading level={2} variant={section.place === 'beside' ? 'card' : 'section'} text={section.heading} id="{id}-heading" />
					{/if}
					{@render section.content()}
				</stack-l>
			</section>
		{/snippet}

		{#snippet recordTabs(page: RecordPage)}
			<div class="rp-tabs">
				<Tabs
					label={page.backLabel || title || tabTitle || page.firstTab}
					tabs={[
						{ href: recordAddress(), label: page.firstTab, current: pickedTab === undefined ? (isPaneOpen ? 'true' : true) : false, onClick: goBackToList },
						...page.tabs.map((tab) => ({ href: `#${tab.id}`, label: tab.label, current: tab.id === pickedTab }))
					]}
				/>
			</div>
		{/snippet}

		{#snippet recordPageLayout(state: PageReadState, page: RecordPage)}
			{@const isLoading = state.status === 'loading'}
			<div class="rp" bind:this={splitElement} {@attach pickFromCard}>
				{@render recordTabs(page)}
				<div class="rp-grid" data-pane={isPaneOpen ? '' : undefined}>
					{#if isPaneOpen && !isLoading}
						<!-- Narrow, there are no tabs, so a part names the record it goes back to. Wide, only a page under the first tab has a way up. -->
						<div class="split-back narrow-only">
							<BackLink href={recordAddress()} label={page.backLabel} onClick={goBackToList} />
						</div>
						{#if pickedTab === undefined}
							<div class="split-back wide-only">
								<BackLink href={recordAddress()} label={page.firstTab} onClick={goBackToList} />
							</div>
						{/if}
					{/if}
					{#if isLoading}
						<div class="rp-top">
							<LinkRows rows={page.tabs.map((tab) => ({ label: tab.label, value: '', href: `#${tab.id}` }))} />
							<div class="rp-sections">
								{#each page.pendingHome as heading, index (heading)}
									<section>
										<stack-l space="var(--space-4)">
											<Heading level={2} variant="section" text={heading} />
											<div class="loading-bars">
												<Skeleton variant="text" lines={3} label={index === 0 ? state.label : undefined} />
											</div>
										</stack-l>
									</section>
								{/each}
							</div>
						</div>
					{:else}
						<div class="rp-sections">
							{#each sections.filter((section) => section.isHome && section.place === 'first') as section (section.heading)}
								{@render recordSection(section)}
							{/each}
						</div>
						<div class="rp-top" hidden={isPaneOpen ? 'until-found' : undefined}>
							<LinkRows rows={page.tabs.map((tab) => ({ label: tab.label, value: tab.value ?? '', tone: tab.tone, href: `#${tab.id}` }))}>
								{#snippet value(row)}<span class="row-value" data-tone={row.tone}>{row.value}</span>{/snippet}
							</LinkRows>
							<div class="rp-sections">
								{#each sections.filter((section) => section.isHome && section.place === 'beside') as section (section.heading)}
									{@render recordSection(section)}
								{/each}
							</div>
						</div>
						<div class="rp-sections">
							{#each sections.filter((section) => !section.isHome || !section.place) as section (section.heading)}
								{@render recordSection(section)}
							{/each}
						</div>
					{/if}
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
			{#if recordPage}
				<div class="record">
					<stack-l space="var(--space-6)">
						{@render recordHeader()}
						{@render recordPageLayout(read, recordPage)}
					</stack-l>
				</div>
			{:else if sectionList}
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
			{#if backHref}
				<div class="back"><BackLink href={backHref} label={backLabel} onClick={onBack} /></div>
			{/if}
			<Notice variant="error" message={onRetry ? read.message : orReload(read.message)} />
			{#if onRetry}
				<div class="retry"><Button label="Try again" variant="secondary" onClick={onRetry} /></div>
			{/if}
		{:else if read.status === 'loading'}
			{#if recordPage}
				<div class="record">
					<stack-l space="var(--space-6)">
						{@render loadingHeader()}
						{@render recordPageLayout(read, recordPage)}
					</stack-l>
				</div>
			{:else if sectionList}
				<stack-l space="var(--space-4)">
					{@render loadingHeader()}
					{@render recordSplit(read)}
				</stack-l>
			{:else}
				<stack-l space="var(--space-section)">
					{@render loadingHeader()}
					{#if pendingSections}
						<div role="status" aria-busy="true" aria-label={read.label}>{@render pendingSections()}</div>
					{:else}
						{@render loadingSections(read.label)}
					{/if}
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
			padding-block: var(--page-top, var(--space-8)) var(--space-8);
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

		.notice :global(p) {
			scroll-margin-block-start: calc(var(--top-bar-height) + var(--space-4));
		}

		/* The drawing's --space-4 between the Back link and the title row. */
		.back {
			margin-block-end: var(--space-4);
		}

		.retry {
			margin-block-start: var(--space-4);
		}

		.record-header cluster-l :global(a.outline) {
			--link-inset-start: var(--space-3);
			--link-inset-end: var(--space-3);
		}

		/* As tall as the name over a line that ends in an act, which is what
		   the loading header draws (#3043): a line without an act, or no line,
		   then leaves what is under the header where it was. */
		.title-with-line {
			display: grid;
			grid-template-columns: minmax(0, 1fr);
			align-content: center;
			min-block-size: calc(var(--text-heading-lg-size) * var(--text-heading-lg-leading) + var(--hit-target-min));
			justify-items: start;
			min-inline-size: 0;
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
		.value-placeholder,
		.pending-facts :global(.value-placeholder) {
			display: block;
		}

		.value-placeholder + .value-placeholder {
			font-size: var(--text-meta-size);
			line-height: var(--text-meta-leading);
		}

		/* The words are generated content, so no text query or page
		   search meets a placeholder's sample value. */
		.value-placeholder > span::before,
		.pending-facts :global(.value-placeholder > span::before),
		.title-placeholder > span::before {
			content: attr(data-words);
		}

		.value-placeholder > span,
		.pending-facts :global(.value-placeholder > span),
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

		.status-line:not(:has(:not(dialog))) {
			display: none;
		}

		.status-line.reserved {
			display: flow-root;
		}

		.under-placeholder {
			display: inline-flex;
			flex-wrap: wrap;
			align-items: baseline;
			gap: 0 var(--space-3);
			visibility: hidden;
		}

		.under-placeholder .action-placeholder {
			margin-inline-start: calc(-1 * var(--space-2));
		}

		.pending-facts :global(dt) {
			visibility: hidden;
		}

		.pending-facts :global(.pending-pregnancy) {
			display: grid;
			gap: var(--space-2);
		}

		.pending-facts :global(.pending-track) {
			block-size: calc(2 * var(--space-1));
		}

		.pending-facts :global(.pending-row) {
			display: flex;
			flex-wrap: wrap;
			gap: var(--space-1) var(--space-3);
			align-items: center;
		}

		.pending-facts :global(.pending-words) {
			display: flex;
			flex-direction: column;
		}

		.pending-facts :global(.pending-act) {
			display: inline-flex;
			align-items: center;
			min-block-size: var(--hit-target-min);
		}

		.pending-facts :global(.pending-before + .pending-before) {
			display: none;
		}

		@container (min-width: 34rem) {
			.pending-facts :global(.pending-act) {
				min-block-size: 0;
			}

			.pending-facts :global(.pending-words) {
				flex-flow: row wrap;
				column-gap: var(--space-4);
			}

			.pending-facts :global(.pending-before + .pending-before) {
				display: block;
			}
		}


		/*
		 * The record's sections as a list and a pane (#3022). The grid is inside
		 * the container because a container cannot be queried by its own style.
		 * Narrow, the list is the page, or the picked section is, with its Back
		 * link; the container query below draws both side by side.
		 */
		.split {
			container: record-split / inline-size;
		}

		center-l {
			--outer-text-size: var(--text-body-size);
		}

		center-l > * {
			--text-body-size: var(--outer-text-size);
			--text-body-sm-size: var(--outer-text-size);
			--text-label-size: var(--outer-text-size);
			--text-meta-size: var(--outer-text-size);
		}

		.split-grid {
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
			flex: none;
			color: var(--color-on-surface-muted);
		}

		.line-name {
			flex: 1 1 0;
			min-inline-size: 0;
			overflow-wrap: anywhere;
		}

		.line-mark {
			flex: none;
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

		.line-mark {
			display: inline-flex;
			margin-inline-start: auto;
		}

		.line-mark[data-tone='warning'] > :global(svg) {
			color: var(--color-warning);
		}

		.line-mark[data-tone='error'] > :global(svg) {
			color: var(--color-error);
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
			scroll-margin-block-start: calc(var(--top-bar-height) + var(--space-4));
		}

		.pane section > stack-l {
			--pane-measure: var(--measure);
		}

		.pane section[data-width='entries'] > stack-l {
			--pane-measure: var(--entry-measure);
		}

		.pane section > stack-l > :global(*:not(.frame, .cards, dialog)) {
			max-inline-size: var(--pane-measure);
		}

		.pane section[data-caps-cards] > stack-l > :global(.cards) {
			max-inline-size: var(--measure);
		}

		.with-lead {
			display: flex;
			align-items: center;
			gap: var(--space-4);
			min-inline-size: 0;
		}

		.title-inline {
			min-inline-size: 0;
		}

		.title-inline :global(h1) {
			display: inline;
			margin-inline-end: var(--space-3);
		}

		.inline-acts {
			display: inline-flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-2);
			vertical-align: middle;
		}

		.lead {
			display: inline-flex;
			flex: none;
		}

		.lead-placeholder {
			inline-size: var(--avatar-size-xl);
			block-size: var(--avatar-size-xl);
			border-radius: 50%;
			background-color: var(--color-surface-container-high);
		}

		.rp {
			display: grid;
			grid-template-columns: minmax(0, 1fr);
			gap: var(--space-6);
			font-size: var(--text-body-size);
		}

		.rp-grid,
		.rp-top {
			display: grid;
			grid-template-columns: minmax(0, 1fr);
			gap: var(--space-section);
			align-items: start;
		}

		.rp-grid[data-pane] {
			gap: var(--space-4);
		}

		.rp-top[hidden],
		.rp-grid > .rp-sections:not(:has(> :global(section:not([hidden])))) {
			display: none;
		}

		.rp-tabs,
		.wide-only {
			display: none;
		}

		.row-value[data-tone='attention'] {
			color: var(--color-warning);
			font-weight: var(--font-weight-semibold);
		}

		.row-value[data-tone='overdue'] {
			color: var(--color-error);
			font-weight: var(--font-weight-semibold);
		}

		.rp-sections > :global(section:not([hidden]) ~ section:not([hidden])) {
			margin-block-start: var(--space-section);
		}

		.rp :global(h2[id$='-heading']) {
			inline-size: fit-content;
		}

		.rp :global(h2[id$='-heading']:focus-visible) {
			outline: var(--focus-ring-width) solid var(--color-primary);
			outline-offset: var(--focus-ring-offset);
		}

		.rp :global(h2[id$='-heading']:focus:not(:focus-visible)) {
			outline: none;
		}

		.rp section > stack-l > :global(:has(> dialog)) {
			margin-block-end: calc(-1 * var(--space-4));
		}

		.record {
			container: record-tabs / inline-size;
		}

		/*
		 * Narrow, an open part is its own screen under its own heading, so the
		 * record's header gives way to the link back. It takes no room and is
		 * not drawn, and its name stays for a screen reader.
		 */
		.record-header {
			position: relative;
			/* The browser picks what is under the header to hold the page's place by (#1931): held by the header, the page jumps when a line above it goes. */
			overflow-anchor: none;
		}

		.record-header.gives-way > :global(:not(.status-line, .notice)) {
			position: absolute;
			inset: 0;
			overflow: clip;
			clip-path: inset(50%);
		}

		.record-header.gives-way > :global(:not(.status-line, .notice)) :global(:is(a, button)) {
			visibility: hidden;
		}

		/*
		 * Unavoidable (ADR-0024): a row of tabs and a list of rows are two
		 * different trees, and no intrinsic mechanism swaps one for the other.
		 * 40rem holds seven tabs by their own names on one line.
		 */
		@container record-tabs (min-width: 40rem) {
			.rp-tabs,
			.wide-only {
				display: block;
			}

			.narrow-only {
				display: none;
			}

			.rp-top {
				grid-template-columns: repeat(2, minmax(0, 1fr));
				column-gap: var(--space-8);
			}

			.record-header > cluster-l {
				justify-content: space-between;
			}

			.record-header.gives-way > :global(:not(.status-line, .notice)) {
				position: static;
				overflow: visible;
				clip-path: none;
			}

			.record-header.gives-way > :global(:not(.status-line, .notice)) :global(:is(a, button)) {
				visibility: visible;
			}

			/* The open tab already says the part's heading, so it is there for a screen reader alone. */
			.rp section[data-said-by-tab] :global(h2[id$='-heading']) {
				position: absolute;
				clip-path: inset(50%);
			}
		}

		/* What stands beside the tabs' rows is short, so it sits closer. */
		.rp-top > .rp-sections > :global(section:not([hidden]) ~ section:not([hidden])) {
			margin-block-start: var(--space-6);
		}

		.heading-with-act {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-1) var(--space-4);
			min-block-size: var(--hit-target-min);
		}

		.heading-line {
			display: flex;
			flex-wrap: wrap;
			align-items: baseline;
			gap: var(--space-1) var(--space-4);
		}

		.rp section[data-caps-cards] > stack-l > :global(.cards) {
			max-inline-size: var(--measure);
		}

		.record-header {
			scroll-margin-block-start: calc(var(--top-bar-height) + var(--space-4));
		}

		/*
		 * 50rem is the floor of two columns, not a device: the list's 13rem (an
		 * icon, the longest section name and a mark on one line), the gap (3rem
		 * at its widest), and 34rem for the pane (the reading measure its prose,
		 * threads and forms are built to), which sum to exactly 50rem (#3042).
		 * A container query, never the viewport (ADR-0024). The list's lines are
		 * the system's row height where they sit beside the pane, and the
		 * hit-target floor where the list is the page.
		 */
		@container record-split (min-width: 50rem) {
			.split-grid {
				/* The list is as wide as its widest entry, an icon, a name and a mark; a longer name wraps at the cap. */
				/* tokens:ignore -- the most of the row the section list takes before a name wraps. */
				grid-template-columns: fit-content(20rem) minmax(0, 1fr);
				column-gap: var(--space-8);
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

			.line {
				box-sizing: border-box;
				min-block-size: var(--row-height);
				padding-block: var(--space-1);
			}

			/* Beside the list, a picked section scrolls only as far as it
			   must to show its first lines, so the record's header stays on
			   screen wherever the window is tall enough to hold both. */
			.pane section {
				scroll-margin-block-start: calc(100lvb - 4 * var(--space-12));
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
