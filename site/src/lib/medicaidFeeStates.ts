import { CALCULATOR_STATE_SLUGS } from '#lib/medicaidCalculatorStates.js';
import { STATE_COPY, type ServiceCopy, type StateCopy } from '#lib/medicaidFeeCopy.js';
import { checkStates, type FeeService, type StateFees } from '#lib/medicaidFees.js';
import { codeOf, countLimit, medicaidPayer, rateOn, type Payer, type RatePool } from '#lib/payerRates.js';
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

interface ServicePair {
	shared: Payer['services'][number];
	words: ServiceCopy;
}

function service(payer: Payer, today: string, { shared, words }: ServicePair): FeeService {
	const id = shared.id;
	const cents: Record<string, number> = {};
	for (const region of payer.regions) {
		const rate = rateOn(shared, region, today);
		if (rate !== undefined) cents[region] = rate;
	}
	return { ...words, id, code: codeOf(shared), max: countLimit(shared), cents };
}

// What a shared cap counts, in the words of its first service unless the state has its own.
function poolUnits(copy: StateCopy, pool: RatePool): string {
	return copy.poolUnits ?? copy.services![pool.serviceIds[0]!]!.units;
}

export function joinFees(copy: StateCopy, payer: Payer | undefined, today: string): StateFees {
	if (payer === undefined) throw new Error(`Medicaid fees: ${copy.code} is not in the rates file.`);
	const ids = payer.services.map((candidate) => candidate.id);
	const named = Object.keys(copy.services ?? {});
	const pairs = payer.services.flatMap((shared) => {
		const words = copy.services?.[shared.id];
		return words === undefined ? [] : [{ shared, words }];
	});
	if (ids.join(',') !== named.join(',')) throw new Error(`Medicaid fees: ${copy.code} lists ${named.join(', ')} and the rates file ${ids.join(', ')}.`);
	const pool = payer.pools.find((shared) => 'max' in shared);
	return {
		code: copy.code,
		status: payer.status as StateFees['status'],
		intro: copy.intro,
		notice: copy.notice,
		regions: copy.regions,
		services: pairs.map((pair) => service(payer, today, pair)),
		pools: pool === undefined ? undefined : [{ ids: pool.serviceIds, max: pool.max, units: poolUnits(copy, pool) }],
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
