<script lang="ts">
	/*
	 * Find a Client (#498, #539, ADR-0017, #2754): the search that fronts
	 * intake, and the door to "same person as another record".
	 *
	 * None of what is typed is ever in a URL (#1829). The search posts it
	 * in a request body, "Add a new Client" hands it to intake in module
	 * memory as it is followed, and the boxes and results a reader comes
	 * back to are held in module memory for the tab's life (`searchMemory`),
	 * never in the address and never on the device (#1934).
	 *
	 * `?for=` carries one id, never a typed value: the Client whose record
	 * the reader is finding a twin for. Each result then links to that
	 * Client's `details/duplicate` page instead of to its own record.
	 */
	import { page } from '#lib/appState.svelte.js';
	import { resolve } from '$app/paths';
	import { afterNavigate } from '$app/navigation';
	import type { RouteId } from '$app/types';
	import { apiFetchWithSession } from '#lib/api.js';
	import type { ClientSearchMatch, ClientSearchFields } from '#lib/client.js';
	import { loadClientDetail } from '#lib/clientDetail.js';
	import { rememberOpenedFromSearch } from '#lib/clientSearchStore.js';
	import { CONNECTION_PROBLEM, RefusalError } from '#lib/formErrors.js';
	import { fullName } from '#lib/personName.js';
	import { practiceTimeZone } from '#lib/practiceZone.js';
	import { carriedGivenName, searchedName } from '#lib/intakeJourney.js';
	import { handOffToIntake } from '#lib/intakeHandoff.js';
	import { intakeDraft } from '#lib/intakeDraft.svelte.js';
	import FormPage from '#lib/components/templates/FormPage.svelte';
	import ClientCard from '#lib/components/molecules/ClientCard.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import DateFields from '#lib/components/molecules/DateFields.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import {
		EMPTY_DATE_PARTS,
		dateGroupRefusal,
		dateRefusalError,
		joinDate,
		splitDate,
		type DateParts
	} from '#lib/intakeDate.js';
	import { FormSubmission, orThrownMessage } from '#lib/formSubmission.svelte.js';
	import ContractorDoor from '../ContractorDoor.svelte';
	import type { PageProps as PageProperties } from './$types';
	import { forgetSearch, recallSearch, rememberSearch } from './searchMemory.js';
	import { searchPage } from './searchPage.js';
	import { addedMoreLine, careLine, matchedLine, moreLine } from './searchResult.js';

	// #501 (ADR-0017): +page.ts's load already decided, before this
	// component mounted, whether the caller is a contractor Doula with
	// neither the owner nor the admin role. `data` is optional only so
	// this component's own spec (which renders it directly, bypassing
	// SvelteKit's load cycle) keeps working without a fixture -- every
	// real navigation always supplies it.
	let { data }: { data?: PageProperties['data'] } = $props();
	const isContractorDoor = $derived(data?.isContractor ?? false);

	const nameId = 'client-search-name';
	const dateOfBirthId = 'client-search-date-of-birth';
	const emailId = 'client-search-email';
	const phoneId = 'client-search-phone';

	const ID_PATTERN = /^[\w-]+$/;
	const NOT_SEARCHED = 'We could not search. What you typed is kept. Try again.';
	const NOT_SHOWN_MORE = 'We could not show more Clients. The ones above are kept. Try again.';
	const NOTHING_TYPED = 'Type a name, a date of birth, an email address or a phone number.';

	const practiceId = $derived(page.params.practiceId!);
	const pairedId = $derived.by(() => {
		const value = page.url.searchParams.get('for') ?? '';
		return data?.canJoin && ID_PATTERN.test(value) ? value : undefined;
	});
	let pairedName = $state('');
	async function readPairedName(id: string): Promise<void> {
		try {
			const record = await loadClientDetail(apiFetchWithSession, practiceId, id);
			if (pairedId === id) {
					pairedName = fullName(record);
					if (name === '') name = pairedName;
				}
		} catch {
			pairedName = '';
		}
	}
	$effect(() => {
		const id = pairedId;
		pairedName = '';
		if (id) void readPairedName(id);
	});

	let name = $state('');
	let dateOfBirthParts = $state<DateParts>({ ...EMPTY_DATE_PARTS });
	const composedDateOfBirth = $derived(joinDate(dateOfBirthParts));
	const dateOfBirth = $derived(composedDateOfBirth.ok ? composedDateOfBirth.value : '');
	let email = $state('');
	let phone = $state('');

	const submission = new FormSubmission();
	let failure = $state('');
	let isOnline = $state(navigator.onLine);
	const shownFailure = $derived(!isOnline && failure === CONNECTION_PROBLEM ? '' : failure);

	const dateOfBirthRefusal = $derived(dateGroupRefusal(submission.errors, dateOfBirthId));
	let hasSearched = $state(false);
	let found = $state<ClientSearchMatch[]>([]);
	let moreCount = $state(0);
	let nextCursor = $state<string | undefined>();
	let searchedFields = $state<ClientSearchFields | undefined>();
	let moreFailure = $state('');
	let isLoadingMore = $state(false);
	let searchToken = $state(0);
	let focusedAfterMore = $state<string | undefined>();
	let addedLine = $state('');
	const matches = $derived(found.filter((match) => match.id !== pairedId));

	function currentFields(): ClientSearchFields {
		return {
			name: name.trim(),
			dateOfBirth: dateOfBirth.trim(),
			email: email.trim(),
			phone: phone.trim()
		};
	}

	function detailHref(clientId: string): string {
		return resolve('/practices/[practiceId]/clients/[clientId]', { practiceId, clientId });
	}

	function resultHref(clientId: string): string {
		if (!pairedId) return detailHref(clientId);
		const base = resolve('/practices/[practiceId]/clients/[clientId]/details/duplicate', {
			practiceId,
			clientId: pairedId
		});
		return `${base}?match=${encodeURIComponent(clientId)}`;
	}

	function startIntakeHref(): string {
		return resolve('/practices/[practiceId]/clients/new', { practiceId });
	}

	function handOffSearchFields(): void {
		handOffToIntake(practiceId, currentFields());
	}

	function openedResult(clientId: string): void {
		if (!pairedId) rememberOpenedFromSearch(practiceId, clientId);
	}

	function failureWords(error: unknown): string {
		if (error instanceof RefusalError && error.status !== undefined && error.status < 500 && !error.message.startsWith('{')) {
			return error.message;
		}
		return error instanceof RefusalError ? NOT_SEARCHED : CONNECTION_PROBLEM;
	}

	async function handleSearch(event: SubmitEvent) {
		event.preventDefault();
		await search();
	}

	async function search() {
		failure = '';
		hasSearched = false;
		found = [];
		moreCount = 0;
		nextCursor = undefined;
		moreFailure = '';
		addedLine = '';
		focusedAfterMore = undefined;
		await submission.run(async () => {
			if (!composedDateOfBirth.ok) {
				return [dateRefusalError(dateOfBirthId, composedDateOfBirth)];
			}

			const fields = currentFields();
			if (!fields.name && !fields.dateOfBirth && !fields.email && !fields.phone) {
				return [{ message: NOTHING_TYPED, targetId: nameId }];
			}
			try {
				const result = await searchPage(apiFetchWithSession, practiceId, fields);
					found = result.matches;
					moreCount = result.moreCount;
					nextCursor = result.nextCursor;
					searchedFields = fields;
					if (!pairedId) rememberSearch({ practiceId, fields, result });
			} catch (error) {
				failure = failureWords(error);
				return;
			}
			hasSearched = true;
			searchToken += 1;
		}, orThrownMessage);
	}

	function restore(fields: ClientSearchFields): void {
		name = fields.name;
		dateOfBirthParts = splitDate(fields.dateOfBirth);
		email = fields.email;
		phone = fields.phone;
	}

	const NAME_QUESTION_ROUTE = '/practices/[practiceId]/clients/new/name' satisfies RouteId;
	const RECORD_ROUTE = '/practices/[practiceId]/clients/[clientId]' satisfies RouteId;
	afterNavigate(({ from, type }) => {
		if (from?.route.id === NAME_QUESTION_ROUTE) {
			if (intakeDraft.scope !== practiceId) return;
			const typed = intakeDraft.searched;
			if (!typed) return;
			restore(typed);
			void search();
			return;
		}
		if (pairedId) return;
		const remembered = type === 'popstate' || from?.route.id === RECORD_ROUTE ? recallSearch(practiceId) : undefined;
		if (!remembered) {
			forgetSearch();
			return;
		}
		restore(remembered.fields);
		found = remembered.result.matches;
		moreCount = remembered.result.moreCount;
		nextCursor = remembered.result.nextCursor;
		searchedFields = remembered.fields;
		moreFailure = '';
		addedLine = '';
		focusedAfterMore = undefined;
		hasSearched = true;
		searchToken += 1;
		void refreshRemembered(remembered.fields, searchToken);
	});

	async function refreshRemembered(fields: ClientSearchFields, token: number): Promise<void> {
		try {
			const result = await searchPage(apiFetchWithSession, practiceId, fields);
			if (searchToken !== token || isLoadingMore) return;
			const hasLaterPages = found.length > result.matches.length;
			const freshIds = new Set(result.matches.map((match) => match.id));
			found = [
				...result.matches,
				...found.slice(result.matches.length).filter((match) => !freshIds.has(match.id))
			];
			if (!hasLaterPages) {
				moreCount = result.moreCount;
				nextCursor = result.nextCursor;
			}
			rememberSearch({ practiceId, fields, result: { matches: found, moreCount, nextCursor } });
		} catch {
			return;
		}
	}

	async function showMore() {
		if (!searchedFields || !nextCursor || isLoadingMore) return;
		const fields = searchedFields;
		const token = searchToken;
		isLoadingMore = true;
		moreFailure = '';
		addedLine = '';
		try {
			const result = await searchPage(apiFetchWithSession, practiceId, fields, nextCursor);
			if (searchToken !== token) return;
			const held = new Set(found.map((match) => match.id));
			const added = result.matches.filter((match) => !held.has(match.id));
			found = [...found, ...added];
			moreCount = result.moreCount;
			nextCursor = result.nextCursor;
			const firstShown = added.find((match) => match.id !== pairedId);
			if (firstShown) {
				focusedAfterMore = firstShown.id;
				addedLine = addedMoreLine(added.filter((match) => match.id !== pairedId).length);
			}
			if (!pairedId) rememberSearch({ practiceId, fields, result: { matches: found, moreCount, nextCursor } });
		} catch (error) {
			if (searchToken === token) moreFailure = error instanceof RefusalError ? NOT_SHOWN_MORE : CONNECTION_PROBLEM;
		} finally {
			isLoadingMore = false;
		}
	}

	function showResults(section: Element) {
		section.scrollIntoView({ block: 'start' });
	}

	function focusWhenAdded(clientId: string) {
		return (row: Element) => {
			if (focusedAfterMore === clientId) row.querySelector('a')?.focus();
		};
	}

	function noMatchWords(typedName: string): string {
		const lead = 'Nothing at this Practice matches what was typed. Add a new Client instead.';
		if (carriedGivenName(typedName)) return `${lead} The name goes into Given name on the next page.`;
		if (searchedName(typedName)) return `${lead} You will type the name on the next page.`;
		return lead;
	}

	function resultsHeading(): string {
		if (matches.length === 0) return 'No Clients match.';
		if (moreCount > 0) return `${matches.length} of ${matches.length + moreCount} matches`;
		return matches.length === 1 ? '1 match' : `${matches.length} matches`;
	}
</script>

<svelte:window ononline={() => (isOnline = true)} onoffline={() => (isOnline = false)} />

{#snippet errorSummary()}
	<ErrorSummary errors={submission.errors} />
{/snippet}

{#snippet content()}
	{#if !isOnline}
		<Notice variant="error" message={CONNECTION_PROBLEM} />
	{/if}

	<StackedForm onSubmit={handleSearch}>
		<LabeledField id={nameId} label="Name" error={submission.errorFor(nameId)}>
			{#snippet children({ id, describedBy, invalid })}
				<TextInput
					{id}
					{describedBy}
					{invalid}
					value={name}
					onInput={(v) => (name = v)}
					autocomplete="off"
				/>
			{/snippet}
		</LabeledField>
		<DateFields
			name={dateOfBirthId}
			legend="Date of birth"
			hint="For example, 3 12 1988."
			parts={dateOfBirthParts}
			onChange={(next) => (dateOfBirthParts = next)}
			error={dateOfBirthRefusal?.message}
			invalidField={dateOfBirthRefusal?.fields}
		/>
		<LabeledField id={emailId} label="Email address">
			{#snippet children({ id, describedBy })}
				<TextInput
					{id}
					{describedBy}
					type="email"
					value={email}
					onInput={(v) => (email = v)}
					autocomplete="off"
				/>
			{/snippet}
		</LabeledField>
		<!-- GOV.UK's Telephone numbers width (#1216). -->
		<LabeledField id={phoneId} label="Phone number" width={20}>
			{#snippet children({ id, describedBy, width })}
				<TextInput
					{id}
					{describedBy}
					{width}
					type="tel"
					value={phone}
					onInput={(v) => (phone = v)}
					autocomplete="off"
				/>
			{/snippet}
		</LabeledField>
		<cluster-l space="var(--space-3)" align="center">
			<Button
				type="submit"
				label={submission.isSubmitting ? 'Searching…' : 'Search'}
				loading={submission.isSubmitting}
			/>
		</cluster-l>
	</StackedForm>

	{#if shownFailure}
		<Notice variant="error" message={shownFailure} />
	{/if}

	{#if hasSearched}
		{#key searchToken}
		<section class="results" aria-labelledby="client-search-results-heading" {@attach showResults}> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
			<stack-l space="var(--space-6)">
				<Heading
					level={2}
					variant="section"
					text={resultsHeading()}
					id="client-search-results-heading"
					focusOnAppearing
				/>

				{#if matches.length > 0}
					<ul class="matches">
						{#each matches as match (match.id)}
							<li {@attach focusWhenAdded(match.id)}>
								<ClientCard
									href={resultHref(match.id)}
									name={fullName(match)}
									line={match.erasedAt ? undefined : matchedLine(match)}
									note={careLine(match, practiceTimeZone())}
									clientId={match.id}
									onOpen={() => openedResult(match.id)}
								/>
							</li>
						{/each}
					</ul>
					{#if addedLine}
						<Notice variant="status" message={addedLine} />
					{/if}
					{#if moreCount > 0}
							<Text tone="variant" text={moreLine(moreCount)} />
							{#if nextCursor}
								<cluster-l space="var(--space-3)" align="center">
									<Button
										label={isLoadingMore ? 'Showing more…' : 'Show more'}
										variant="secondary"
										loading={isLoadingMore}
										onClick={showMore}
									/>
								</cluster-l>
							{/if}
							{#if moreFailure}
								<Notice variant="error" message={moreFailure} />
							{/if}
						{/if}
					{#if !pairedId}
						<stack-l space="var(--space-4)">
							<Text
								text={matches.length === 1
									? 'Not the right Client?'
									: 'None of these is the right Client?'}
							/>
							<cluster-l space="var(--space-3)" align="center">
								<Link href={startIntakeHref()} label="Add a new Client" onClick={handOffSearchFields} />
							</cluster-l>
						</stack-l>
					{/if}
				{:else if !pairedId}
					<stack-l space="var(--space-4)">
						<Text tone="variant" text={noMatchWords(name)} />
						<cluster-l space="var(--space-3)" align="center">
							<Link href={startIntakeHref()} label="Add a new Client" onClick={handOffSearchFields} />
						</cluster-l>
					</stack-l>
				{/if}
			</stack-l>
		</section>
		{/key}
	{/if}
{/snippet}

{#snippet intro()}
	<stack-l space="var(--space-related)">
		{#if pairedId && pairedName}
			<Text text={`Find the record that is the same person as ${pairedName}.`} />
		{/if}
		<Text tone="variant" text="Use whatever you have. One box is enough, and a name can be typed in any order." />
	</stack-l>
{/snippet}

{#if isContractorDoor}
	<ContractorDoor />
{:else}
	<FormPage
		title="Find or add a Client"
		{intro}
		backHref={pairedId ? `${detailHref(pairedId)}#details` : undefined}
		errorSummary={submission.errors.length > 0 ? errorSummary : undefined}
		fieldsets={[{ content }]}
	/>
{/if}

<style>
	@layer components {
		.results {
			scroll-margin-block-start: calc(var(--top-bar-height) + var(--space-4));
		}

		/* jscpd:ignore-start -- the Clients page's own grid of cards */
		.matches {
			display: grid;
			grid-template-columns: repeat(auto-fill, minmax(min(100%, calc(32 * var(--digit-width))), 1fr));
			gap: var(--space-related);
			margin: 0;
			padding: 0;
			list-style: none;
		}

		.matches > li {
			min-inline-size: 0;
		}
		/* jscpd:ignore-end */
	}
</style>
