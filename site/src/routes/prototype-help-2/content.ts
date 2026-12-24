// PROTOTYPE (#4304), throwaway: what each kind of reader reads on three pages.
export interface Part { title: string; at?: [number, number]; text: string[]; steps?: string[]; missing?: [string, string][]; shot?: string; alt?: string }
export interface HelpPage { lead: string; shot?: string; alt?: string; parts: Part[]; absent?: true }
export const READERS = [
	{ id: 'solo', name: 'I work alone', hint: 'The only doula' },
	{ id: 'owner', name: 'I run a team', hint: 'Owner or Admin' },
	{ id: 'employee', name: 'I’m on a team', hint: 'Employed doula' },
	{ id: 'contractor', name: 'I’m a contractor', hint: 'Contracted doula' }
] as const;
export type Reader = (typeof READERS)[number]['id'];
const ALL = ['Overview', 'Clients', 'On call', 'Schedule', 'Invoices', 'Contracts', 'Offers', 'Staff', 'Settings'];
const without = (...names: string[]) => ALL.filter((each) => !names.includes(each));
// Read from the app's own menu for each of the four, 2026-12-24.
export const MENU: Record<Reader, string[]> = { solo: without('Offers'), owner: ALL, employee: without('Staff'), contractor: without('Invoices', 'Staff') };

const AWAY = { shot: 'away', alt: 'When can you not be reached? It asks for From, Until, and a reason, which is optional.' };
const RULE: Part = { title: 'On-call rule', at: [58.4, 4.7], text: ['Choose when on call starts and how long it lasts. One rule covers every birth at your Practice.'], shot: 'rule', alt: 'The on-call rule: on call starts at week 37 of pregnancy, lasts 14 days after the due date, and changes over at 8:00 AM.' };
const INVITE: Part = { title: 'Invite someone', at: [49.5, 5], text: [], steps: ['Press **Invite a Staff member**.', 'Enter an email address.', 'Choose what the person does: Owner, Admin, Doula, or more than one.', 'Choose Employee or Contractor, then send it.'] };
const NOT_YOURS: [string, string] = ['No On-call rule button?', 'Only an Owner or an Admin can change it.'];
export const NO_CLIENT: [string, string] = ['Not in your menu?', 'It shows up once your Practice has its first Client.'];

export const PAGES: Record<'on-call' | 'clients' | 'staff', Record<Reader, HelpPage>> = {
	'on-call': {
		solo: { lead: 'See the births you’re on call for tonight, and your days in the weeks ahead.', shot: 'screen-solo', alt: 'The On call screen for a doula who works alone: tonight’s births, then a row of on-call days for each birth.', parts: [
			{ title: 'Tonight', at: [18.9, 16.6], text: ['Each card is a birth you’re on call for tonight.'], shot: 'tonight-solo', alt: 'Tonight. Three births: Marguerite Ashworth, Philomena Okafor-Reyes and Tallulah Brightwater.' },
			{ title: 'The weeks ahead', at: [18.9, 57], text: ['Each row is a birth, and each bar is your days on call. The pin is the due date.', 'A dashed box is time you’re away. Press it to find a backup.'], shot: 'weeks-solo', alt: 'Two births. Philomena Okafor-Reyes, due March 6: on call to March 10, away March 11 to 13, then on call again.' },
			{ title: 'Add time away', at: [45.3, 4.7], text: ['Press **Add time away** when you can’t be reached, and say when.'], ...AWAY },
			RULE ] },
		owner: { lead: 'See who is on call for every birth, tonight and in the weeks ahead. Nights with nobody on call stand out.', shot: 'screen-owner', alt: 'The On call screen: tonight’s births as cards, then a row for each birth with bars for who is on call.', parts: [
			{ title: 'Tonight', at: [18.9, 15.7], text: ['Each card is a birth, and the Doula to call if labor starts tonight.', 'An orange card means nobody is on call. Press **Add a Doula** to pick someone.'], shot: 'tonight-owner', alt: 'Tonight. Millie Boyd: nobody on call, with a button, Add a Doula. Casey Estrada: on call, Rowan Petrosyan.' },
			{ title: 'The weeks ahead', at: [18.9, 75.5], text: ['Each row is a birth. The bars show who is on call and until when. The pin is the due date.', 'A dashed box is a gap. Press it to add a Doula. Press the pencil on a bar to change its days.'], shot: 'weeks-owner', alt: 'Millie Boyd, due March 22: nobody on call to March 3, then Priya Raman, then Bethany Kroll. Casey Estrada, due March 3: a gap from March 11 to 17.' },
			{ title: 'Add time away', at: [45.3, 4.4], text: ['Press **Add time away** when a Doula can’t be reached. Choose the Doula, say when, then choose who covers.'] },
			{ ...RULE, at: [58.4, 4.4] } ] },
		employee: { lead: 'See who is on call for every birth, tonight and in the weeks ahead.', shot: 'screen-employee', alt: 'The On call screen as an employed doula sees it, with every birth.', parts: [
			{ title: 'Tonight', at: [18.9, 16.6], text: ['Each card is a birth, and the Doula to call if labor starts tonight.', 'An orange card means nobody is on call.'], missing: [['No Add a Doula button?', 'Only an Owner or an Admin can fill a gap. Ask one of them.']], shot: 'tonight-employee', alt: 'Tonight. Millie Boyd: nobody on call. Casey Estrada: on call, Rowan Petrosyan.' },
			{ title: 'The weeks ahead', at: [18.9, 78], text: ['Each row is a birth. The bars show who is on call and until when. The pin is the due date.', 'To see only your births, press **Any Doula** and choose **You**.'], missing: [['Can’t change the days?', 'Only an Owner or an Admin can.']], shot: 'weeks-employee', alt: 'Two births, Millie Boyd and Casey Estrada, with the days each Doula is on call.' },
			{ title: 'Add time away', at: [45.3, 4.7], text: ['Press **Add time away** when you can’t be reached. Say when, then choose who covers.'], missing: [NOT_YOURS], ...AWAY } ] },
		contractor: { lead: 'See who is on call for the births you’re on.', shot: 'screen-contractor', alt: 'The On call screen as a contractor sees it, with one birth.', parts: [
			{ title: 'Tonight', at: [18.9, 16.6], text: ['Each card is one of your births, and the Doula to call if labor starts tonight.'], missing: [['Is a birth missing?', 'You see only the births you’re on.']], shot: 'tonight-contractor', alt: 'Tonight. Morgan Grier: on call, Marisol Terrazas.' },
			{ title: 'The weeks ahead', at: [18.9, 60], text: ['When you share a birth, the bars show whose days are whose. The pin is the due date.'], missing: [['Can’t change the days?', 'Only an Owner or an Admin can.']], shot: 'weeks-contractor', alt: 'Morgan Grier, due March 20. Marisol Terrazas and Lena Vasquez share the days.' },
			{ title: 'Add time away', at: [45.3, 4.7], text: ['Press **Add time away** when you can’t be reached. Say when, then choose who covers.'], missing: [NOT_YOURS], ...AWAY } ] }
	},
	clients: {
		solo: { lead: 'Everyone you’re caring for, with the births you’re on call for first.', shot: 'clients-solo', alt: 'The Clients screen for a doula who works alone, with five Clients.', parts: [
			{ title: 'A Client’s card', at: [18.9, 32], text: ['The card shows weeks and due date, and anything that needs you. Press it to open the Client.'], shot: 'cards-solo', alt: 'Two cards. Philomena Okafor-Reyes, 39 weeks, has nobody on call.' },
			{ title: 'Add a Client', at: [44, 5], text: ['Press **Add a Client**. A first name is enough to start.'] },
			{ title: 'Find the ones you need', at: [18.9, 17.5], text: ['**Current** is who you’re caring for now. **Needs you** is who is waiting on you.'] } ] },
		owner: { lead: 'Everyone your Practice is caring for, with the births on call now first.', shot: 'clients-owner', alt: 'The Clients screen for someone who runs a team, with 56 Clients.', parts: [
			{ title: 'A Client’s card', at: [18.9, 49], text: ['The card shows weeks and due date, money owed, and each Doula. Press it to open the Client.'], shot: 'cards-owner', alt: 'Two cards. Quinn Estrada, 39 weeks, $1,000, 62 days overdue, with Rowan Petrosyan.' },
			{ title: 'Add a Client', at: [44, 5], text: ['Press **Add a Client**. A first name is enough to start.'] },
			{ title: 'Find the ones you need', at: [18.9, 25.5], text: ['**Current** is who you’re caring for now. To see one Doula’s Clients, press **Any Doula**.'] } ] },
		employee: { lead: 'The Clients you’re working with. You can see everyone else’s too.', shot: 'clients-employee', alt: 'The Clients screen as an employed doula sees it, with six Clients.', parts: [
			{ title: 'A Client’s card', at: [18.9, 38], text: ['The card shows weeks and due date, the next Visit, and each Doula. Press it to open the Client.'], shot: 'cards-employee', alt: 'Millie Boyd, 37 weeks, $750 owed, nobody on call, with you and Bethany Kroll.' },
			{ title: 'Add a Client', at: [44, 5], text: ['Press **Add a Client**. A first name is enough to start.'] },
			{ title: 'Find the ones you need', at: [18.9, 17.5], text: ['The list opens on your own Clients.'], missing: [['Is someone missing?', 'Press **You** and choose **Any Doula** to see every Client.'], ['No Download CSV?', 'Only an Owner or an Admin can download the list.']] } ] },
		contractor: { lead: 'The Clients you’re working with.', shot: 'clients-contractor', alt: 'The Clients screen as a contractor sees it, with two Clients.', parts: [
			{ title: 'A Client’s card', at: [18.9, 31], text: ['The card shows weeks and due date, your fee, and each Doula. Press it to open the Client.'], shot: 'cards-contractor', alt: 'Morgan Grier, 37 weeks, your fee $450, with you and Marisol Terrazas.' },
			{ title: 'Find the ones you need', at: [18.9, 17.5], text: ['**Current** is who you’re working with now. **Past** is everyone before.'], missing: [['Is someone missing?', 'You see only the Clients you’re working with.'], ['No Add a Client button?', 'Your Practice adds the Clients. New work comes to you in **Offers**.']] } ] }
	},
	staff: {
		solo: { lead: 'Just you, for now. This is where you add people when you bring someone in.', shot: 'staffscreen-solo', alt: 'The Staff screen with one person, Maya Okonkwo.', parts: [{ ...INVITE }] },
		owner: { lead: 'See who works at your Practice, and invite someone new.', shot: 'staffscreen-owner', alt: 'The Staff screen, with a card for each person.', parts: [
			{ title: 'Everyone at your Practice', at: [18.9, 21], text: ['Each person’s role is under the name. Press a name to see more or change it.'], missing: [['Can’t change someone?', 'Only an Owner can change an Owner.']], shot: 'staff-list', alt: 'The Staff list, with each person’s name and roles.' },
			{ ...INVITE, missing: [['No Owner to choose?', 'Only an Owner can make someone an Owner.']] } ] },
		employee: { absent: true, lead: 'Staff isn’t in your menu. Only an Owner or an Admin has it. Ask one of them if you need something changed.', parts: [] },
		contractor: { absent: true, lead: 'Staff isn’t in your menu. Only an Owner or an Admin has it. Ask one of them if you need something changed.', parts: [] }
	}
};
