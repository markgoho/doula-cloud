/**
 * What the Settings index shows beside each setting (#2028): its current
 * value, in words, read through the same loaders each setting's own
 * screen uses. No endpoint of its own: every value is already one GET
 * away, and the reads run side by side, so the index waits for the
 * slowest of them rather than their sum.
 *
 * Each setting is drawn only for someone who may change it (#2028's
 * "a Doula sees only what she may change"), bar the templates every Staff
 * role reads, so `MAY_CHANGE` mirrors each
 * setting's write guard on the BFF -- the mount line named beside it.
 * Drawing only, like every predicate in `roles.ts`: the BFF is what
 * refuses the write. A value is read only for a setting the caller is
 * shown, so nobody's index asks for a read the BFF would refuse.
 */
import type { FlagKey } from './bff.generated.js';
import type { Fetcher } from './fetcher.js';
import { assistantsValue, hasAssistants, loadAssistants, loadSuggestions } from './assistants.js';
import { creditCount, loadBalance } from './billing.js';
import { billingSetupValue, loadClaimsAgreement } from './billingSetup.js';
import { claimChargesValue, loadClaimCharges } from './claimCharges.js';
import { loadTemplate as loadClientFieldTemplate } from './clientFieldTemplate.js';
import { loadContractTemplate } from './contractTemplate.js';
import { loadEmailSuppressions } from './emailSuppression.js';
import { formatAmount } from './invoice.js';
import { hasMedicaidBilling } from './medicaidBilling.js';
import { loadMfaRequirementImpact } from './mfaRequirement.js';
import { changeoverWords, loadOnCallSettings, type OnCallSettings } from './onCallRule.js';
import { loadRequestLink, requestLinkValue } from './requestLink.js';
import { CONNECT_STATUS_BADGES, loadConnectStatus } from './payments.js';
import { loadTemplate as loadPlanTemplate, type Field as PlanField } from './planTemplate.js';
import { loadPracticeBilling } from './practiceBilling.js';
import { loadPracticeTimezone } from './practiceTimezone.js';
import { hoursWords, loadRates, type Rate, type RatesResponse } from './rates.js';
import { isOwner, isOwnerOrAdmin, type RoleSession } from './roles.js';
import { zoneLabel } from './timezones.js';
import { formatPhoneNumber } from './contactDetails.js';
import { loadUrgentCalls } from './urgentCalls.js';
import { loadWebsite, type PracticeWebsite } from './website.js';

export type SettingKey =
	| 'name'
	| 'website'
	| 'requestLink'
	| 'timezone'
	| 'clientFields'
	| 'planTemplates'
	| 'carePlan'
	| 'birthPlan'
	| 'contractTemplate'
	| 'onCall'
	| 'urgentCalls'
	| 'gettingPaid'
	| 'rates'
	| 'billingDetails'
	| 'claimCharges'
	| 'billingSetup'
	| 'credits'
	| 'mfa'
	| 'blockedAddresses'
	| 'assistants'
	| 'export'
	| 'delete';

type Session = Pick<RoleSession, 'roles'> & { flags?: readonly FlagKey[] };

/**
Who may change each setting: the role list on its write's mount line.
*/
export const MAY_CHANGE: Readonly<Record<SettingKey, (session: Session) => boolean>> = {
	// practicename/mount.go: OwnerAndAdmin.
	name: isOwnerOrAdmin,
	// website/mount.go: OwnerAndAdmin.
	website: isOwnerOrAdmin,
	// requestlink/mount.go: OwnerAndAdmin, read and write.
	requestLink: isOwnerOrAdmin,
	// practicetimezone/mount.go: OwnerAndAdmin.
	timezone: isOwnerOrAdmin,
	// clientfieldtemplate/mount.go: OwnerAndAdmin.
	clientFields: isOwnerOrAdmin,
	// plans/mount.go: OwnerAndAdmin. Every Staff role reads them (ADR-0008).
	planTemplates: isOwnerOrAdmin,
	carePlan: isOwnerOrAdmin,
	birthPlan: isOwnerOrAdmin,
	// contracts/mount.go: OwnerAndAdmin.
	contractTemplate: isOwnerOrAdmin,
	// oncall/mount.go: OwnerAndAdmin.
	onCall: isOwnerOrAdmin,
	// urgentcall/mount.go: OwnerAndAdmin, read and write.
	urgentCalls: isOwnerOrAdmin,
	// payments/mount.go: payment terms are OwnerAndAdmin.
	gettingPaid: isOwnerOrAdmin,
	// practicerate/mount.go: OwnerAndAdmin.
	rates: isOwnerOrAdmin,
	// practicebilling/mount.go: OwnerAndAdmin, read and write.
	billingDetails: isOwnerOrAdmin,
	// claimcharge/handlers.go: OwnerAndAdmin, read and write.
	claimCharges: isOwnerOrAdmin,
	// claimsagreement/mount.go: read is OwnerAndAdmin; accepting and withdrawing are OwnerOnly.
	billingSetup: isOwnerOrAdmin,
	// billing/mount.go: purchases are OwnerAndAdmin.
	credits: isOwnerOrAdmin,
	// staffauth/mount.go: OwnerOnly.
	mfa: isOwner,
	// mailsuppress/mount.go: OwnerAndAdmin.
	blockedAddresses: isOwnerOrAdmin,
	// assistant/assistant.go: OwnerAndAdmin; turning them off is OwnerOnly.
	assistants: isOwnerOrAdmin,
	// The export and erasure are Owner-only (#288, #871).
	export: isOwner,
	delete: isOwner
};

/**
The templates every Staff role reads (ADR-0008), whoever may change them.
*/
const EVERY_STAFF_READS: ReadonlySet<SettingKey> = new Set(['carePlan', 'birthPlan', 'contractTemplate']);

/**
The settings a caller is shown: the ones she may change, and the templates.
With Medicaid billing off (#4608) its one row says so; assistants have none until
their Flag is on.
*/
export function shownSettings(session: Session): readonly SettingKey[] {
	return (Object.keys(MAY_CHANGE) as SettingKey[]).filter(
		(key) =>
			key !== 'planTemplates' &&
			(key !== 'claimCharges' || hasMedicaidBilling(session)) &&
			(key !== 'assistants' || hasAssistants(session)) &&
			(EVERY_STAFF_READS.has(key) || MAY_CHANGE[key](session))
	);
}

/**
One setting's value. `href` makes the value a link: a web address.
*/
export interface SettingValue {
	text: string;
	href?: string;
}

/**
 * A value the index read, `'unavailable'` where its read failed (the row
 * says so rather than vanishing), and absent where the caller is not
 * shown the setting at all.
 */
export type SettingsSummary = Partial<Record<SettingKey, SettingValue | 'unavailable'>>;

/**
The API's pool is four connections an instance, so the values are read three
at a time rather than all at once.
*/
const READ_CONCURRENCY = 3;

function count(n: number, noun: string, plural = `${noun}s`): string {
	return `${n} ${n === 1 ? noun : plural}`;
}

/**
Where a Client and Stripe find the Practice, as the index says it.
*/
export function websiteValue(website: PracticeWebsite): SettingValue {
	if (website.mode === 'undeclared') return { text: 'Not answered yet' };
	if (website.mode === 'own') return { text: website.ownUrl, href: website.ownUrl };
	if (website.pageState === 'live') return { text: website.pageUrl, href: website.pageUrl };
	if (website.pageState === 'failed') return { text: 'Your page could not be loaded' };
	return { text: 'Your page is being published' };
}

/**
The questions a template asks: a section heading is not one.
*/
function questionCount(fields: readonly Pick<PlanField, 'type'>[]): number {
	return fields.filter((field) => field.type !== 'section_header').length;
}

export function questionsValue(n: number): string {
	return n === 0 ? 'No questions yet' : count(n, 'question');
}

export function onCallValue(settings: OnCallSettings): string {
	const start =
		settings.startRule === 'gestational_week'
			? `From week ${settings.startWeek}`
			: 'From the day a doula takes the birth';
	return `${start}, until ${count(settings.graceDays, 'day')} past the due date, changes over at ${changeoverWords(settings.changesAt)}`;
}

/**
What the Practice sells, as one line: empty where it has set no rate.
*/
export function ratesWords({ rates, postpartumHours }: RatesResponse): string {
	const { includedMinutes, hourlyCents, overnightHourlyCents } = postpartumHours;
	const flat = (kind: Rate['kind']) => rates.find((rate) => rate.kind === kind)?.amountCents;
	const birth = flat('birth');
	const postpartum = flat('postpartum');
	const included = includedMinutes === undefined ? '' : hoursWords(includedMinutes).replace(' ', ' postpartum ');
	const parts = [
		birth !== undefined && [`birth ${formatAmount(birth)}`, included].filter(Boolean).join(' with '),
		birth === undefined && included && `${included} with a birth`,
		postpartum !== undefined && `postpartum ${formatAmount(postpartum)}`,
		hourlyCents !== undefined && `postpartum ${formatAmount(hourlyCents)} an hour`,
		overnightHourlyCents !== undefined && `${formatAmount(overnightHourlyCents)} overnight`
	];
	const words = parts.filter(Boolean).join(', ');
	return words.charAt(0).toUpperCase() + words.slice(1);
}

export function ratesValue(card: RatesResponse): string {
	return ratesWords(card) || 'Not set';
}

export function blockedAddressesValue(n: number): string {
	return n === 0 ? 'None' : count(n, 'address', 'addresses');
}

async function read(load: () => Promise<SettingValue | string>): Promise<SettingValue | 'unavailable'> {
	try {
		const value = await load();
		return typeof value === 'string' ? { text: value } : value;
	} catch {
		return 'unavailable';
	}
}

/**
 * Every value the caller's index shows that has to be read. The Practice
 * name comes off the session and the export and deletion rows have no
 * value to read, so none of the three is here.
 */
function settingReads(
	fetcher: Fetcher,
	practiceId: string,
	session: Session
): Partial<Record<SettingKey, () => Promise<SettingValue | string>>> {
	return {
		website: async () => websiteValue(await loadWebsite(fetcher, practiceId)),
		requestLink: async () => requestLinkValue(await loadRequestLink(fetcher, practiceId)),
		timezone: async () => {
			const { timezone } = await loadPracticeTimezone(fetcher, practiceId);
			return timezone === '' ? 'Not set' : zoneLabel(timezone);
		},
		clientFields: async () => {
			const { fields } = await loadClientFieldTemplate(fetcher, practiceId);
			return questionsValue(questionCount(fields.filter((field) => !field.archived)));
		},
		carePlan: async () => {
			const { fields } = await loadPlanTemplate(fetcher, practiceId, 'care_plan');
			return questionsValue(questionCount(fields));
		},
		birthPlan: async () => {
			const { fields } = await loadPlanTemplate(fetcher, practiceId, 'birth_plan');
			return questionsValue(questionCount(fields));
		},
		contractTemplate: async () => {
			const { prose, isStarting } = await loadContractTemplate(fetcher, practiceId);
			if (isStarting) return 'Starting terms';
			return prose.trim() === '' ? 'Not written yet' : 'Written';
		},
		onCall: async () => onCallValue(await loadOnCallSettings(fetcher, practiceId)),
		urgentCalls: async () => {
			const { phone } = await loadUrgentCalls(fetcher, practiceId);
			return phone === '' ? 'Not set' : formatPhoneNumber(phone);
		},
		gettingPaid: async () => {
			const { status } = await loadConnectStatus(fetcher, practiceId);
			return CONNECT_STATUS_BADGES[status].label;
		},
		rates: async () => ratesValue(await loadRates(fetcher, practiceId)),
		billingDetails: async () => {
			const { billingName, ein, npi } = await loadPracticeBilling(fetcher, practiceId);
			return billingName === '' && ein === '' && npi === '' ? 'Not set' : 'Entered';
		},
		claimCharges: async () => {
			const { charges } = await loadClaimCharges(fetcher, practiceId);
			return claimChargesValue(charges);
		},
		billingSetup: async () =>
			hasMedicaidBilling(session) ? billingSetupValue(await loadClaimsAgreement(fetcher, practiceId)) : 'Off',
		credits: async () => creditCount(await loadBalance(fetcher, practiceId)),
		mfa: async () => {
			const { required } = await loadMfaRequirementImpact(fetcher, practiceId);
			return required ? 'On for every Staff member' : 'Off';
		},
		blockedAddresses: async () => {
			const suppressions = await loadEmailSuppressions(fetcher, practiceId);
			return blockedAddressesValue(suppressions.length);
		},
		assistants: async () => {
			const connected = await loadAssistants(fetcher, practiceId);
			const waiting = await loadSuggestions(fetcher, practiceId);
			return assistantsValue(connected, waiting.length);
		}
	};
}

/**
One setting's value, read again: the Settings list draws it again after the
panel beside it saved.
*/
export async function loadSettingValue(
	fetcher: Fetcher,
	practiceId: string,
	session: Session,
	key: SettingKey
): Promise<SettingValue | 'unavailable' | undefined> {
	const load = settingReads(fetcher, practiceId, session)[key];
	return load === undefined ? undefined : read(load);
}

export async function loadSettingsSummary(
	fetcher: Fetcher,
	practiceId: string,
	session: Session,
	onValue?: (key: SettingKey, value: SettingValue | 'unavailable') => void
): Promise<SettingsSummary> {
	const reads = settingReads(fetcher, practiceId, session);
	const queue = shownSettings(session).flatMap((key) => {
		const load = reads[key];
		return load === undefined ? [] : [{ key, load }];
	});
	const summary: SettingsSummary = {};
	async function worker() {
		for (let item = queue.shift(); item !== undefined; item = queue.shift()) {
			const value = await read(item.load);
			summary[item.key] = value;
			onValue?.(item.key, value);
		}
	}
	await Promise.all(Array.from({ length: Math.min(READ_CONCURRENCY, queue.length) }, worker));
	return summary;
}
