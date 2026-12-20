import { CALCULATOR_STATE_SLUGS } from '#lib/medicaidCalculatorStates.js';
import { STATE_COPY, type StateCopy } from '#lib/medicaidFeeCopy.js';
import { checkStates, type FeeService, type StateFees } from '#lib/medicaidFees.js';
import { codeOf, countLimit, medicaidPayer, rateOn, type Payer } from '#lib/payerRates.js';
import type { SearchPageSource } from '#lib/searchPage.js';

/**
 * Each state's page (#3326): the facts from the shared rates file (ADR-0074, payerRates.json: codes,
 * rates in force today, limits, sources and the date each was read) joined by state and service id to
 * the sentences in medicaidFeeCopy.ts. docs/research/medicaid-doula-fees.md records the line each
 * figure was read from.
 */

function source(url: string, title: string, checked: string): SearchPageSource {
	const parsed = new URL(url);
	parsed.searchParams.set('utm_source', 'doula.cloud');
	parsed.searchParams.set('utm_medium', 'referral');
	return { url: parsed.href, title, checked };
}

// joinFees has already checked that the file and the copy name the same services.
function service(copy: StateCopy, payer: Payer, today: string, id: string): FeeService {
	const shared = payer.services.find((candidate) => candidate.id === id)!; // #3797: the id came from payer.services
	const words = copy.services![id]!; // #3797: joinFees matched the ids
	const cents: Record<string, number> = {};
	for (const region of payer.regions) {
		const rate = rateOn(shared, region, today);
		if (rate !== undefined) cents[region] = rate;
	}
	return { ...words, id, code: codeOf(shared), max: countLimit(shared), cents };
}

export function joinFees(copy: StateCopy, payer: Payer | undefined, today: string): StateFees {
	if (payer === undefined) throw new Error(`Medicaid fees: ${copy.code} is not in the rates file.`);
	const ids = payer.services.map((candidate) => candidate.id);
	const named = Object.keys(copy.services ?? {});
	if (ids.join(',') !== named.join(',')) throw new Error(`Medicaid fees: ${copy.code} lists ${named.join(', ')} and the rates file ${ids.join(', ')}.`);
	const pool = payer.pools.at(0);
	return {
		code: copy.code,
		status: payer.status as StateFees['status'],
		intro: copy.intro,
		notice: copy.notice,
		regions: copy.regions,
		services: ids.map((id) => service(copy, payer, today, id)),
		pools: pool === undefined ? undefined : [{ ids: pool.serviceIds, max: pool.max, units: copy.poolUnits as string }],
		hasCalculator: copy.hasCalculator,
		maximumLabel: copy.maximumLabel,
		caption: copy.caption,
		sections: copy.sections,
		findLegislator: copy.findLegislator,
		sources: payer.sources.map((shared) => source(shared.url, shared.title, shared.checked)),
		updated: payer.checkedOn
	};
}

const today = new Date().toISOString().slice(0, 10);

export const STATE_FEES: StateFees[] = checkStates(
	STATE_COPY.map((copy) => joinFees(copy, medicaidPayer(copy.code), today)),
	CALCULATOR_STATE_SLUGS
);
