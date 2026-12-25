import type { IconName } from '#lib/components/atoms/Icon/manifest.js';
import type { Snippet } from 'svelte';
import type { PracticeOption } from '#lib/components/molecules/PracticeSwitcher.svelte';
import type { SignOutOutcome } from '#lib/signOut.js';

export interface Properties {
	navItems: StaffNavItem[];
	practices: PracticeOption[];
	currentPracticeId: string;
	firstName: string;
	lastName: string;
	pictureOf?: string;
	email?: string;
	accountHref?: string;
	helpHref?: string;
	onOpenFeedback?: () => void;
	signOut: () => Promise<SignOutOutcome>;
	/**
	The search for a Client: under the lockup in the left nav, above the page on a phone.
	*/
	find?: Snippet;
	children: Snippet;
}

export interface StaffNavItem {
	label: string;
	href: string;
	current: boolean;
	icon: IconName;
	/**
	`daily` places come first, under the lockup. `practice` places sit
	under the Practice's own name.
	*/
	group: 'daily' | 'practice';
	/**
	A number drawn at the right of the item. The layout passes one only
	where it already holds the number.
	*/
	count?: number;
}

export const PLACES_IN_BAR = 4;

/*
 * The places the phone's bottom bar carries: the first four, daily
 * places before the Practice's own. Everything after them is behind
 * More.
 */
export function placesInBar(items: StaffNavItem[]): StaffNavItem[] {
	return [...items.filter((item) => item.group === 'daily'), ...items.filter((item) => item.group === 'practice')].slice(
		0,
		PLACES_IN_BAR
	);
}
