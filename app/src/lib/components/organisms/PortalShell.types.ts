import type { IconName } from '#lib/components/atoms/Icon/manifest.js';
import type { Snippet } from 'svelte';
import type { SignOutOutcome } from '#lib/signOut.js';

export interface Properties {
	practiceName: string;
	/**
	The accessible name for the portal-root link, built by
	`clientRegister.ts`'s `engagementLabel` from the Practice's name and
	when this Engagement began (#310).
	*/
	switcherLabel: string;
	navItems: PortalNavItem[];
	/**
	What the places are about: "Your care", or whose care it is for a person it is shared with.
	*/
	navLabel?: string;
	/**
	The one name the portal knows the person signed in by (#1537).
	*/
	name: string;
	accountHref?: string;
	onOpenFeedback?: () => void;
	signOut: () => Promise<SignOutOutcome>;
	children: Snippet;
}

export interface PortalNavItem {
	label: string;
	href: string;
	current: boolean;
	icon: IconName;
	/**
	The places a Client reaches most are in the phone's bar. The rest are
	behind More, with her account.
	*/
	isInBar: boolean;
}

/**
The first two words of a name, for the name its account shows.
*/
export function nameParts(name: string): { first: string; last: string } {
	const [first, last = ''] = name.trim().split(/\s+/, 2) as [string, string?];
	return { first, last };
}
