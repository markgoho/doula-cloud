// PROTOTYPE (#3026): what the switcher bar chose. Read by EngagementScreen on this branch only.
export type HeaderVariant = 'A' | 'B' | 'C' | 'D';

export const proto = $state<{
	isActive: boolean;
	header: HeaderVariant;
	list: 'states' | 'trimmed' | 'flags';
	flag: 'badge' | 'short' | 'line' | 'summary' | 'mark';
	pane: 'built' | 'plain' | 'nights' | 'calendar';
	plan: 'built' | 'whole' | 'parts';
	care: 'built' | 'whole' | 'parts' | 'brief';
	contract: 'built' | 'facts' | 'steps' | 'stack';
	invoices: 'built' | 'slim' | 'open' | 'icons';
	offers: 'built' | 'rows' | 'list' | 'story' | 'groups' | 'strip' | 'cards' | 'wide' | 'band' | 'lead';
	outcome: 'built' | 'dialog' | 'ask';
	fees: 'built' | 'band';
	activity: 'built' | 'days' | 'lines';
	details: 'built' | 'rows' | 'groups' | 'tiles' | 'profile' | 'header' | 'acts';
	messages: 'built' | 'ledger' | 'bubbles' | 'chat' | 'chatquiet';
	visits: 'built' | 'log' | 'rail';
	edit: 'under' | 'place' | 'dialog';
	hasPhone: boolean;
	hasBack: boolean;
	section: string | undefined;
	onCallFrom: string | undefined;
	startedOn: string | undefined;
}>({
	isActive: false,
	header: 'D',
	list: 'flags',
	flag: 'mark',
	pane: 'plain',
	plan: 'parts',
	care: 'brief',
	contract: 'stack',
	invoices: 'icons',
	offers: 'band',
	outcome: 'ask',
	fees: 'band',
	activity: 'days',
	details: 'header',
	messages: 'chatquiet',
	visits: 'rail',
	edit: 'place',
	hasPhone: true,
	hasBack: false,
	section: undefined,
	onCallFrom: undefined,
	startedOn: undefined
});
