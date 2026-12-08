// PROTOTYPE (#3026): what the switcher bar chose. Read by EngagementScreen on this branch only.
export type HeaderVariant = 'A' | 'B' | 'C' | 'D';

export const proto = $state<{
	isActive: boolean;
	header: HeaderVariant;
	hasPhone: boolean;
	hasBack: boolean;
	section: string | undefined;
	onCallFrom: string | undefined;
	startedOn: string | undefined;
}>({
	isActive: false,
	header: 'A',
	hasPhone: false,
	hasBack: false,
	section: undefined,
	onCallFrom: undefined,
	startedOn: undefined
});
