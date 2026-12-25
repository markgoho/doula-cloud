/**
 * The Settings list (#3617): every setting a person may see, in short
 * groups, each with the address it opens at. A setting keeps its own
 * address, so a link, Back and a reload land on it; `settingAt` is the
 * inverse, which setting an address is.
 */
import { resolve } from '$app/paths';
import { billingSetupName } from '#lib/medicaidBilling.js';
import { shownSettings, type SettingKey } from '#lib/settingsSummary.js';
import { planTypeFromQuery } from './plan-templates/planTemplatePages.js';

export type RowKey = SettingKey | 'activity';

export interface SettingRow {
	key: RowKey;
	label: string;
	href: string;
}

export interface SettingGroup {
	heading: string;
	rows: SettingRow[];
}

type Session = Parameters<typeof shownSettings>[0];

const settingsAddress = (practiceId: string, segment: string) =>
	`${resolve('/practices/[practiceId]/settings', { practiceId })}/${segment}`;

export function settingGroups(practiceId: string, session: Session): SettingGroup[] {
	const at = (segment: string) => settingsAddress(practiceId, segment);
	const planTemplates = at('plan-templates');
	const all: SettingGroup[] = [
		{
			heading: 'Practice',
			rows: [
				{ key: 'name', label: 'Practice name', href: at('name') },
				{ key: 'website', label: 'Website', href: at('website') },
				{ key: 'requestLink', label: 'Request link', href: at('request-link') },
				{ key: 'timezone', label: 'Timezone', href: at('timezone') }
			]
		},
		{
			heading: 'Care',
			rows: [
				{ key: 'clientFields', label: 'Practice questions', href: at('client-fields') },
				{ key: 'carePlan', label: 'Care Plan', href: planTemplates },
				{ key: 'birthPlan', label: 'Birth Plan', href: `${planTemplates}?plan=birth_plan` },
				{ key: 'contractTemplate', label: 'Contract', href: at('contract-template') },
				{ key: 'onCall', label: 'On-call rule', href: at('on-call') },
				{ key: 'urgentCalls', label: 'Urgent calls', href: at('urgent-calls') }
			]
		},
		{
			heading: 'Getting paid',
			rows: [
				{ key: 'gettingPaid', label: 'Stripe and invoices', href: at('payments') },
				{ key: 'rates', label: 'Rates', href: at('rates') }
			]
		},
		{
			heading: 'Insurance',
			rows: [
				{ key: 'billingDetails', label: 'Billing details', href: at('billing-details') },
				{ key: 'claimCharges', label: 'Claim charges', href: at('claim-charges') },
				{ key: 'billingSetup', label: billingSetupName(session), href: at('billing-setup') }
			]
		},
		{
			heading: 'Security',
			rows: [
				{ key: 'mfa', label: 'Two-factor authentication for all Staff', href: at('mfa') },
				{ key: 'blockedAddresses', label: 'Blocked email addresses', href: at('blocked-addresses') },
				{ key: 'assistants', label: 'AI assistants', href: at('assistants') }
			]
		},
		{
			heading: 'DoulaCloud account',
			rows: [
				{ key: 'credits', label: 'Credits', href: at('credits') },
				{ key: 'activity', label: 'Activity', href: resolve('/practices/[practiceId]/activity', { practiceId }) },
				{ key: 'export', label: 'Download your data', href: at('export') }
			]
		}
	];
	const shown = new Set<RowKey>([...shownSettings(session), 'activity']);
	return all
		.map((group) => ({ ...group, rows: group.rows.filter((row) => shown.has(row.key)) }))
		.filter((group) => group.rows.length > 0);
}

export function deleteRow(practiceId: string): SettingRow {
	return { key: 'delete', label: 'Delete this Practice', href: settingsAddress(practiceId, 'delete') };
}

const SEGMENTS: Readonly<Record<string, SettingKey>> = {
	name: 'name',
	website: 'website',
	'request-link': 'requestLink',
	timezone: 'timezone',
	'client-fields': 'clientFields',
	'contract-template': 'contractTemplate',
	'on-call': 'onCall',
	'urgent-calls': 'urgentCalls',
	payments: 'gettingPaid',
	rates: 'rates',
	'billing-details': 'billingDetails',
	'claim-charges': 'claimCharges',
	'billing-setup': 'billingSetup',
	credits: 'credits',
	mfa: 'mfa',
	'blocked-addresses': 'blockedAddresses',
	assistants: 'assistants',
	suggestions: 'assistants',
	export: 'export',
	delete: 'delete'
};

/**
 * What is after `/settings/` in an address, a segment each.
 */
export function settingPath(pathname: string): string[] {
	return pathname.split('/settings', 2)[1]?.split('/').filter(Boolean) ?? [];
}

/**
 * A question of the Practice questions or of a plan template, which opens
 * in a drawer over its list rather than as a page of its own.
 */
export function isQuestionPath(steps: readonly string[]): boolean {
	return (steps[0] === 'client-fields' && steps.length === 2) || (steps[0] === 'plan-templates' && steps.length === 3);
}

/**
 * The setting an address is: a plan template by the plan the address names,
 * and a step inside a setting (a question, the payment terms) by the
 * setting it belongs to.
 */
export function settingAt(url: { readonly pathname: string; readonly searchParams: Pick<URLSearchParams, 'get'> }): SettingKey | undefined {
	const path: (string | undefined)[] = settingPath(url.pathname);
	const [segment, planType] = path;
	if (segment === 'plan-templates') {
		const plan = planType ?? planTypeFromQuery(url);
		return plan === 'birth_plan' ? 'birthPlan' : 'carePlan';
	}
	return segment === undefined ? undefined : SEGMENTS[segment];
}
