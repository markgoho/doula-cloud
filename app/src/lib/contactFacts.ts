import type { RecordFact } from './components/molecules/RecordFacts.types.js';
import { callHref, formatPhoneNumber } from './contactDetails.js';

/**
 * The email and the phone, each pressed to write or to call: replying is
 * what a doula does first.
 */
export function contactFacts(person: { email?: string; phone?: string }): RecordFact[] {
	const facts: RecordFact[] = [];
	if (person.email) {
		facts.push({ label: 'Email', icon: 'envelope-simple', value: person.email, href: `mailto:${person.email}` });
	}
	if (person.phone) {
		facts.push({ label: 'Phone', icon: 'phone-call', value: formatPhoneNumber(person.phone), href: callHref(person.phone) });
	}
	return facts;
}
