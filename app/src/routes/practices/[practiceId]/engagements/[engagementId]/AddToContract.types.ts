import type { Snippet } from 'svelte';
import type { ContractSection } from './contractSection.svelte.js';

export interface AddingProperties {
	section: Pick<ContractSection, 'contract' | 'canDecide' | 'addHours' | 'withdrawHours'>;
	clientName: string;
	firstName: string;
	timeZone: string;
	/**
	Care goes on and the Client's record stands.
	*/
	canAdd: boolean;
	children: Snippet;
}
