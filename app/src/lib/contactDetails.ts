/**
 * How an address and a phone number read on a screen (#2147).
 *
 * Both are stored as they were typed; the display here is the way
 * `dates.ts` turns a stored "1988-02-09" into words, and the format check
 * on save mirrors `api/internal/contact`. Every screen that
 * shows either one goes through here, so the check page, the record and
 * the intake name page cannot read one value two ways.
 */

export interface AddressParts {
	addressLine1?: string;
	addressLine2?: string;
	addressLocality?: string;
	addressRegion?: string;
	addressPostalCode?: string;
}

/**
 * An address on one line, the way a US address is written (USPS
 * Publication 28): "12 Park Avenue, Apt 2, Rochester, NY 14607". Commas
 * between the lines and between the city and the state, and a space, not a
 * comma, before the ZIP code. A part left empty leaves no separator
 * behind. Nothing at all gives "", so a caller keeps its own fallback.
 */
function part(value: string | undefined): string {
	return (value ?? '').trim();
}

export function formatAddress(address: AddressParts): string {
	const cityAndState = [part(address.addressLocality), part(address.addressRegion)].filter(Boolean).join(', ');
	const lastLine = [cityAndState, part(address.addressPostalCode)].filter(Boolean).join(' ');
	return [part(address.addressLine1), part(address.addressLine2), lastLine].filter(Boolean).join(', ');
}

/*
 * What may sit between the digits of a US number as people type it:
 * spaces, parentheses, hyphens, dots and slashes. Anything else -- a
 * letter, an "x" or "ext" before an extension, a "+" that is not "+1" --
 * means the number is not one this can read safely, so it is shown as
 * typed.
 */
const SEPARATORS = /[\s().\-/]/g;

/*
 * Ten digits in the North American Numbering Plan's shape: neither the
 * area code nor the exchange starts with a 0 or a 1. A ten-digit number
 * that breaks that rule is not a US number, whatever its length.
 */
const NANP = /^([2-9]\d{2})([2-9]\d{2})(\d{4})$/;

export const EMAIL_REFUSAL = 'Enter an email address in the correct format, like name@example.com';
export const PHONE_REFUSAL = 'Enter a phone number in the correct format, like 585 555 0101';

const ATEXT = /[\w!#$%&'*+\-/=?^`{|}~\u{80}-\u{FFFF}]+/u.source;
const EMAIL = new RegExp(String.raw`^${ATEXT}(?:\.${ATEXT})*@${ATEXT}(?:\.${ATEXT})+$`, 'u');

/**
 * Whether an email address is one bare address with a dotted domain, the
 * rule of `api/internal/contact`. Empty is not an address; a caller that
 * allows none checks for it first.
 */
export function isReadableEmail(email: string): boolean {
	return !/[\s\p{Cc}<>,;"]/u.test(email) && EMAIL.test(email);
}

/**
 * Whether a phone number is ten digits, eleven starting with 1, or 8 to 15
 * after a "+", with only spaces and ( ) - . between them: the rule of
 * `api/internal/contact`.
 */
export function isReadablePhone(phone: string): boolean {
	const typed = phone.trim();
	if (/[^\d\s()\-.+]/.test(typed)) return false;
	const digits = typed.replaceAll(/\D/g, '');
	if (typed.startsWith('+')) return digits.length >= 8 && digits.length <= 15;
	return digits.length === 10 || (digits.length === 11 && digits.startsWith('1'));
}

/**
 * The address a phone opens to dial a number, country code and all
 * ("tel:+15855550142"): a bare ten-digit number is read as a US one. Nothing
 * dialable gives undefined.
 */
export function callHref(phone: string): string | undefined {
	const digits = phone.replaceAll(/\D/g, '');
	if (digits.length === 0) return undefined;
	if (phone.trimStart().startsWith('+')) return `tel:+${digits}`;
	return digits.length === 10 ? `tel:+1${digits}` : `tel:+${digits}`;
}

/**
 * A link that calls one person: the number is its text, and its name says
 * whom it calls.
 */
export function callLink(name: string, phone: string): { href: string; label: string; ariaLabel: string } {
	const label = formatPhoneNumber(phone);
	return { href: callHref(phone)!, label, ariaLabel: `Call ${name}, ${label}` };
}

/**
 * The address a phone opens to dial 911: a short code, so no country code.
 */
export const EMERGENCY_CALL_HREF = 'tel:911';

/**
 * The address a phone opens to text a number, the same number `callHref` dials.
 */
export function smsHref(phone: string): string | undefined {
	return callHref(phone)?.replace(/^tel:/, 'sms:');
}

/**
 * A phone number as a person reads it. A US number -- ten digits, or
 * eleven with a leading 1 or +1, and nothing between them but spaces,
 * parentheses, hyphens, dots or slashes -- reads "(585) 555-0142",
 * whichever way it was typed. Every other number (another country's, one
 * with an extension, one too short) is shown exactly as typed, trimmed:
 * GOV.UK's Phone numbers pattern accepts any format, and a number this
 * cannot read is never rewritten.
 */
export function formatPhoneNumber(phone: string): string {
	const typed = phone.trim();
	const withoutCountryCode = typed.startsWith('+1') ? typed.slice(2) : typed;
	if (withoutCountryCode.includes('+')) return typed;
	const stripped = withoutCountryCode.replaceAll(SEPARATORS, '');
	if (!/^\d+$/.test(stripped)) return typed;
	const digits = stripped.length === 11 && stripped.startsWith('1') ? stripped.slice(1) : stripped;
	const match = NANP.exec(digits);
	if (!match) return typed;
	return `(${match[1]}) ${match[2]}-${match[3]}`;
}
