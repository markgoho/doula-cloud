import history from '../../../api/internal/legal/history.json';

/**
 * The version history of the Terms of Service and the Privacy Policy, for
 * the pages at /terms and /privacy to print.
 *
 * A version is the date it takes effect (ADR-0053). `material` is true
 * when the version changes what a Practice pays, what she gets, or what
 * occurs with her data, and `change` is one line of what changed.
 * `creditPriceCents` is the price of a Credit a version of the Terms
 * states, in cents before tax; checkout charges the one in force (#1834),
 * and the Privacy Policy leaves it out.
 * `priceRise` is there only on a version that raises the price of a
 * Credit, and it is the reason the email before the version gives: the
 * Terms promise "at least 60 days before, with the reason" (#1817).
 *
 * The histories are api/internal/legal/history.json, the one copy (#2189):
 * the BFF, which records the version an Owner agreed to, embeds the same
 * file. A new version is one entry there, in the same commit as the new
 * text, which is its own component in `legalTexts.ts`.
 */
export interface LegalVersion {
	effective: string;
	material: boolean;
	change: string;
	creditPriceCents?: number;
	priceRise?: string;
}

export interface LegalDocument {
	name: string;
	path: string;
	// Oldest first.
	versions: LegalVersion[];
}

export const TERMS: LegalDocument = { name: 'Terms of Service', path: '/terms', versions: history.terms };

export const PRIVACY: LegalDocument = { name: 'Privacy Policy', path: '/privacy', versions: history.privacy };

/**
 * The version in force at `now`: the newest one that has started, which
 * is not always the newest one. A material version is in the history 30
 * days or more before it starts (#1816). A version starts at midnight UTC
 * on its date, the reading the BFF gives it too, so in the United States
 * it starts on the evening before.
 *
 * The site has no clock of its own: every page is HTML built ahead of
 * time and ships no JavaScript, so `now` is the moment of the build, and
 * a daily build moves /terms and /privacy to a new version within a day
 * of its start (`.github/workflows/firebase-hosting-merge.yml`). Every
 * sentence that carries a date says when a version takes effect, never
 * that it is or is not in force yet, so a page built the day before
 * still says what is true.
 */
export function versionInForce(legalDocument: LegalDocument, now: Date): LegalVersion {
	const today = now.toISOString().slice(0, 10);
	const version = legalDocument.versions.findLast(({ effective }) => effective <= today);
	if (!version) throw new Error(`no version of the ${legalDocument.name} is in force on ${today}`);
	return version;
}

// The price of a Credit that a version of the Terms states, the way the
// Terms write it: "$20.00". Every page that states the price prints it
// from here rather than typing it, so a rise is one new version and not
// a search for each copy (#1841). The locale is fixed, so the page is the
// same whichever machine builds it.
const CREDIT_PRICE = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

function priceInCents(version: LegalVersion): number {
	if (version.creditPriceCents === undefined) {
		throw new Error(`the version of ${version.effective} states no price of a Credit`);
	}
	return version.creditPriceCents;
}

export function creditPrice(version: LegalVersion): string {
	return CREDIT_PRICE.format(priceInCents(version) / 100);
}

const WHOLE_DOLLARS = new Intl.NumberFormat('en-US', {
	style: 'currency',
	currency: 'USD',
	maximumFractionDigits: 0
});

// The price of `credits` Credits the way the marketing copy writes it:
// "$20", with no cents when the amount is whole dollars, and "$20.50"
// when it is not.
export function creditPriceForCopy(version: LegalVersion, credits = 1): string {
	const cents = priceInCents(version) * credits;
	return cents % 100 === 0 ? WHOLE_DOLLARS.format(cents / 100) : CREDIT_PRICE.format(cents / 100);
}

// Every version after `version`, oldest first, by date rather than by
// identity, so a version that came through a load function is matched
// too. It reads no clock: a version's page names the versions after it
// whenever it was built.
export function laterVersions(legalDocument: LegalDocument, version: LegalVersion): LegalVersion[] {
	return legalDocument.versions.filter(({ effective }) => effective > version.effective);
}

// The address of one version's own text, such as /terms/2026-11-01. The
// email before a material change links it (api/internal/legalnotice), so
// it is the new text itself and not /terms, which shows the version in
// force until the date.
export function versionPath(legalDocument: LegalDocument, version: LegalVersion): string {
	return `${legalDocument.path}/${version.effective}`;
}
