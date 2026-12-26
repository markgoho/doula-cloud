import { page as testPage } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import TermsOfService20261003 from './TermsOfService20261003.svelte';
import TermsOfService20261226 from './TermsOfService20261226.svelte';

/*
 * The sentences of one version of the Terms that do legal work, by their
 * words, read from the version's own text so that the assertion does not
 * move when /terms moves to a newer version on its date.
 * docs/copy/terms-of-service-page.md says why each is there.
 */
describe('the Terms of 2026-10-03 (#1556)', () => {
	it('say no business associate agreement is signed, and ask to be told before the first electronic claim', async () => {
		await render(TermsOfService20261003, { effective: '2026-10-03' });
		await expect
			.element(testPage.getByText('it signs no business associate agreement today', { exact: false }))
			.toBeVisible();
		await expect
			.element(testPage.getByText('Tell us before your practice sends its first electronic claim', { exact: false }))
			.toBeVisible();
	});
});

describe('the Terms of 2026-12-26 (#3409)', () => {
	it('make a practice covered from its first electronic eligibility check or claim, through DoulaCloud or not, in any electronic format', async () => {
		const { container } = await render(TermsOfService20261226, { effective: '2026-12-26' });
		const text = normalized(container.textContent);
		expect(text).toContain(
			'A practice becomes a covered entity under HIPAA the first time it sends a transaction electronically, such as an eligibility check'
		);
		expect(text).toContain('whether it sends it through DoulaCloud or any other way, and in whatever electronic format');
		expect(text).not.toContain('standard transaction electronically');
		expect(text).toContain('whether or not an Owner has agreed to this version yet');
		expect(text).toContain('before your first electronic eligibility check or claim through DoulaCloud');
		expect(text).not.toContain('signs no business associate agreement');
		expect(text).not.toContain('Tell us before');
	});

	it('keep care added for the same birth, up to a year after it, on the one Credit (ADR-0090)', async () => {
		const { container } = await render(TermsOfService20261226, { effective: '2026-12-26' });
		expect(normalized(container.textContent)).toContain(
			'Care you add for the same client and the same birth, up to one year after that birth, is part of the same engagement and uses no other Credit. Care for another birth is another engagement.'
		);
	});

	it('say a disputed purchase loses its unspent Credits and pauses new engagements only (#4320)', async () => {
		const { container } = await render(TermsOfService20261226, { effective: '2026-12-26' });
		const text = normalized(container.textContent);
		expect(text).toContain("we remove that purchase's unspent Credits, and you cannot start a new engagement until the dispute closes");
		expect(text).toContain('Engagements you have already started carry on.');
		expect(text).toContain('If it is not, we put them back, at the same price and with the same refund date.');
	});

	it('bar Stripe Invoicing, Billing and Tax, and a Dashboard invoice, for a covered practice', async () => {
		await render(TermsOfService20261226, { effective: '2026-12-26' });
		await expect
			.element(testPage.getByRole('heading', { level: 2, name: 'The Stripe services a covered practice does not use' }))
			.toBeVisible();
		await expect
			.element(
				testPage.getByText(
					'must not use Stripe Invoicing, Stripe Billing or Stripe Tax for its clients, or raise an invoice to a client from its own Stripe Dashboard',
					{ exact: false }
				)
			)
			.toBeVisible();
	});

	// One sentence for each term 45 CFR 164.504(e)(2), 164.314(a) and
	// 162.923(c) ask of a business associate agreement; the table in
	// docs/copy/terms-of-service-page.md maps each to its rule.
	it.each([
		['the scope', 'it applies only to the extent your practice is a covered entity'],
		['permitted uses', 'only to provide DoulaCloud to your practice'],
		['management and administration', 'for our own proper management and administration'],
		[
			'no use beyond the Privacy Rule',
			"Apart from our own management and administration as allowed above, we never use or disclose it in a way that would break HIPAA's Privacy Rule if your practice did it"
		],
		['safeguards', 'as the Security Rule (45 CFR part 164, subpart C) requires of a business associate'],
		['reporting a breach', 'no later than 30 calendar days after we discover it'],
		['subcontractors', 'it agrees in writing to the same restrictions and conditions that bind us here'],
		['Stripe as a payment processor', 'Stripe does not act as our subcontractor when it processes a payment'],
		['access, amendment and accounting', 'within 5 business days of its asking'],
		['a copy to the client', 'we send a copy straight to the client or to the person the client names'],
		['Privacy Rule duties', 'we do it as the Rule requires of your practice'],
		['transaction standards', 'we comply with 45 CFR part 162'],
		['the Secretary', 'available to the Secretary of Health and Human Services'],
		['termination', 'If we break a material term of this agreement, your practice may end these terms'],
		['destruction of the records of care', "your practice's records of care are erased as well when deletion finishes"],
		['destruction', 'When your practice is deleted, we destroy what Leaving says is erased'],
		[
			'what is not destroyed',
			'The protections of this agreement continue for any protected health information in them for as long as we hold them'
		],
		['breach report contents', 'with the name of each person affected']
	])('hold the business associate term on %s', async (_term, words) => {
		const { container } = await render(TermsOfService20261226, { effective: '2026-12-26' });
		expect(normalized(container.textContent)).toContain(words);
	});
});

function normalized(text: string | null | undefined): string {
	return (text ?? '').replaceAll(/\s+/g, ' ').trim();
}
