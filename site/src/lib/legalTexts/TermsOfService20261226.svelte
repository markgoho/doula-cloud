<!--
@component
The text of the version of the Terms of Service that takes effect on 2026-12-26
(#3409): the 2026-10-03 text, with HIPAA and insurance billing rewritten, the
business associate agreement, and the Stripe services a covered practice
does not use. Copy, and the record behind each sentence:
docs/copy/terms-of-service-page.md. Once the version is in force this text never
changes: a change to a sentence is a new version, with its own component
beside this one and its entry in api/internal/legal/history.json,
all in one commit. The trigger sentence was corrected on 2026-12-17, before
the version started (ADR-0053, 2026-12-17 amendment).
-->
<script lang="ts">
	import PageSection from '#lib/components/PageSection.svelte';
	import { formatUpdated } from '#lib/practicePage.js';
	import { PRODUCT_NAME } from '#lib/product.js';

	interface Properties {
		// The date this version takes effect, which the text states.
		effective: string;
	}

	let { effective }: Properties = $props();

	const effectiveDate = $derived(formatUpdated(effective));
</script>

<stack-l>
	<p>
		These terms are the agreement between your practice and Elephantine LLC, a New York limited
		liability company that operates {PRODUCT_NAME}. In them, “we” and “us” mean Elephantine LLC, and
		“you” means your practice.
	</p>
	<p>
		Your practice agrees to these terms when its Owner creates it, by pressing Create your Practice
		under the sentence that links them. The Owner agrees for the practice, and must have the authority to
		do so.
	</p>
	<p>
		This version takes effect on <time datetime={effectiveDate.datetime}>{effectiveDate.text}</time>.
		The history of every version is at the end of this page.
	</p>
</stack-l>

<PageSection heading="What {PRODUCT_NAME} is">
	<p>
		{PRODUCT_NAME} is software a doula practice uses to run its business: its clients, engagements,
		visits, plans, contracts, invoices and messages. It is offered to practices in the United States.
	</p>
</PageSection>

<PageSection heading="What a Credit costs">
	<p>
		One Credit starts one engagement: a single client relationship centered on one birth, however
		many babies, from intake through the end of care. Birth and postpartum engagements cost the same.
	</p>
	<p>
		Care you add for the same client and the same birth, up to one year after that birth, is part of
		the same engagement and uses no other Credit. Care for another birth is another engagement.
	</p>
	<p>
		A Credit costs <strong>$20.00</strong>, plus sales tax where it applies. That is the one price,
		and every feature is included in it.
	</p>
	<p>
		There is no subscription, no minimum and no recurring charge. You buy Credits when you want them
		and are charged nothing in between. Credits do not expire, and the oldest are spent first.
	</p>
	<p>
		If the price of a Credit ever rises, we email each Owner at least 60 days before, with the
		reason. A rise never changes a Credit you already bought: it keeps the price you paid for it, and
		until the new price starts you can buy as many Credits as you like at the old one.
	</p>
	<p>When you buy Credits, Stripe takes the payment for us. We never see or store your card number.</p>
</PageSection>

<!-- The /support copy's refund rule in substance: a change to one is a
     change to both (ADR-0054). -->
<PageSection heading="Refunds">
	<p>Credits given free of charge are not refundable.</p>
	<p>
		Purchased Credits that have not been spent can be refunded within three years of the date they
		were bought, at the price paid for them and together with any sales tax charged on them, to the
		original payment method. A Credit already used to start an engagement has been spent, and is not
		refundable. To ask for a refund, email us. We do not need a reason.
	</p>
	<p>
		If you dispute a purchase of Credits with your bank or card company, we remove that purchase's
		unspent Credits, and you cannot start a new engagement until the dispute closes. Engagements you
		have already started carry on. If your money is returned to you, those Credits stay removed. If it
		is not, we put them back, at the same price and with the same refund date.
	</p>
</PageSection>

<PageSection heading="Your practice is the merchant">
	<p>
		{PRODUCT_NAME} is not a payment service. When your practice invoices a client, your practice is
		the merchant: it holds its own agreement with Stripe, the money is paid into its own account, and
		it is responsible for the care it provides and for what it charges. We never receive or hold your
		practice's money, and we take no part of any payment a client makes to you.
	</p>
</PageSection>

<PageSection heading="Stripe">
	<p>
		Payment processing services for your practice are provided by Stripe and are subject to the <a
			href="https://stripe.com/connect-account/legal/full">Stripe Connected Account Agreement</a
		>, which includes the Stripe Terms of Service. That agreement is between your practice and Stripe.
		Stripe asks your Owner to accept it on Stripe's own pages, when your practice is connected to
		Stripe, and Stripe can change it from time to time.
	</p>
	<p>
		You agree to give accurate and complete information about your practice, and you authorize us to
		share it, and information about the payments your practice takes through {PRODUCT_NAME}, with
		Stripe. Stripe tells us whether your practice's account can take payments.
	</p>
	<p>
		Stripe processes your data as <a href="https://stripe.com/privacy">Stripe's Privacy Policy</a>
		explains.
	</p>
</PageSection>

<PageSection heading="Leaving">
	<p>You can leave at any time, and you take everything with you.</p>
	<p>
		<strong>Export.</strong> An Owner can download everything your practice has put into
		{PRODUCT_NAME} as one archive, in formats you can open without {PRODUCT_NAME}. Take it before you
		start deletion: the archive cannot be downloaded while deletion is under way.
	</p>
	<p>
		<strong>Deletion.</strong> An Owner can delete your practice from its settings, with no call and
		no reason asked. Deletion starts a 30-day window. During it, the practice is locked for
		everyone, and an Owner can restore it. We email each Owner 7 days before the window ends. When
		it ends, the practice is closed. Each client's name, contact details, address and date of birth
		are erased, with that client's answers to your practice's questions, your practice's notes on
		the client's page, and everything kept for a Medicaid claim.
	</p>
	<p>
		<strong>Credits when you leave.</strong> Ask us for a refund of your unspent purchased Credits
		before you start deletion, as Refunds above says. A Credit still unspent when deletion finishes
		ends with the practice.
	</p>
	<p>
		<strong>What stays after deletion.</strong> The rest of your practice's records stay with us,
		and nobody at your practice can open them: its visits and visit notes, plans, messages and
		files, contracts, invoices and payments. They stay as they were written, even where they name a
		client. A signed contract keeps the client's name, signature and IP address.
	</p>
	<p>
		<strong>If an Owner has agreed to the business associate agreement in {PRODUCT_NAME}</strong>,
		your practice's records of care are erased as well when deletion finishes: its visits and visit
		notes, plans, messages and files, and the words, signatures and signed copies of its contracts.
		What stays is the amounts, dates and status of its contracts, invoices and payments, with no
		client's name in them, and our own records below.
	</p>
	<p>
		We also keep our own records of your practice: its name and details, the Credits it bought and
		spent, the record of what was done and by whom, with each client's details made unreadable, and
		the record of when your practice agreed to these terms and to the Privacy Policy. We keep them
		for our accounts and taxes, and to answer a question or a dispute about your practice after it
		has gone. Your practice's Stripe account is its own, and deletion does not close it.
	</p>
	<p>Nothing in these terms is there to make leaving cost you more.</p>
</PageSection>

<PageSection heading="What your practice is responsible for">
	<p>
		Your practice is responsible for the care it gives, for what it charges its clients, and for what
		it tells its clients about the records it keeps on them. {PRODUCT_NAME} gives no medical advice,
		and it is not responsible for the care your practice gives.
	</p>
	<p>
		Your practice decides what it records about its clients and who on its staff can see it. It must
		have the right to put that information into {PRODUCT_NAME}, and it must answer a client who asks
		to see, correct or erase their record.
	</p>
	<p>
		Each person at your practice must keep their sign-in details private. Tell us at once if you
		think someone else has used them.
	</p>
</PageSection>

<PageSection heading="What {PRODUCT_NAME} must not be used for">
	<p>Do not use {PRODUCT_NAME} to:</p>
	<ul class="prose-list">
		<li>break the law, or help someone else break it;</li>
		<li>store information about a person that your practice has no right to hold;</li>
		<li>send messages a person has not agreed to receive, or harass anyone;</li>
		<li>
			try to reach data that is not your practice's, or test, break or overload the security of
			{PRODUCT_NAME};
		</li>
		<li>resell {PRODUCT_NAME}, or copy it.</li>
	</ul>
	<p>
		If a practice does any of these, we can suspend or close its access. Unless the law or someone's
		safety stops us, we tell its Owners first and give them time to download their export.
	</p>
</PageSection>

<PageSection heading="HIPAA and insurance billing">
	<p>
		A practice becomes a covered entity under HIPAA the first time it sends a transaction
		electronically, such as an eligibility check that asks Medicaid or an insurer whether a client is
		covered, or a claim. That is true whether it sends it through {PRODUCT_NAME} or any other way, and
		in whatever electronic format. A practice that bills only its clients, and sends no such
		transaction, is not a covered entity.
	</p>
	<p>
		If your practice is a covered entity, we are its business associate (a company that handles
		health information for it), and the business associate agreement below applies. It is part of
		these terms, and it applies only to the extent your practice is a covered entity. It binds us from
		the date this version takes effect or the date your practice becomes a covered entity, whichever
		is later, whether or not an Owner has agreed to this version yet. Your practice does not need to
		tell us first.
	</p>
	<p>
		An Owner agrees to the business associate agreement in {PRODUCT_NAME} before your first
		electronic eligibility check or claim through {PRODUCT_NAME}. We send none for your practice until
		an Owner has.
	</p>
</PageSection>

<PageSection heading="The Stripe services a covered practice does not use">
	<p>
		A practice that is a covered entity under HIPAA must not use Stripe Invoicing, Stripe Billing or
		Stripe Tax for its clients, or raise an invoice to a client from its own Stripe Dashboard. Invoices
		to clients are raised in {PRODUCT_NAME}, and Stripe takes only the payment.
	</p>
	<p>
		Stripe's terms bar these Stripe services in connection with protected health information, and we
		have promised Stripe that the practices connected through {PRODUCT_NAME} honor that bar (Stripe
		Service Terms, Stripe Invoicing section 3, as last modified on November 18, 2025).
	</p>
</PageSection>

<PageSection heading="Business associate agreement">
	<p>
		This agreement is between your practice, as a covered entity, and Elephantine LLC, as its
		business associate. Words it uses that HIPAA's rules define, such as protected health
		information, breach, security incident and subcontractor, mean what they mean in 45 CFR parts
		160, 162 and 164. Where it and the rest of these terms differ about protected health information,
		this agreement wins.
	</p>
	<p>
		<strong>What we may do with protected health information.</strong> We create, receive, keep and
		send it only to provide {PRODUCT_NAME} to your practice, as these terms describe: its records of
		clients, visits, plans, contracts, invoices and messages, and the eligibility checks, claims and
		remittances {PRODUCT_NAME} handles for it. We may also use it for our own proper management and
		administration, and to carry out our legal responsibilities. We disclose it for those only where
		the law requires it. Otherwise, the person who receives it must first promise us in writing to
		keep it confidential, to use it only for the reason we gave it, and to tell us of any breach of
		that confidence. Apart from our own management and administration as allowed above, we never use
		or disclose it in a way that would break HIPAA's Privacy Rule if your practice did it. We use and
		disclose only the minimum necessary, and we never sell it.
	</p>
	<p>
		<strong>Safeguards.</strong> We protect electronic protected health information as the Security
		Rule (45 CFR part 164, subpart C) requires of a business associate, with administrative, physical
		and technical safeguards.
	</p>
	<p>
		<strong>Telling your practice what went wrong.</strong> We tell your practice's Owners of any use
		or disclosure of its protected health information that this agreement does not allow, and of any
		security incident, without unreasonable delay after we discover it. For a breach of unsecured
		protected health information, we tell them no later than 30 calendar days after we discover it,
		with the name of each person affected, as far as we can identify them, and what else 45 CFR
		164.410 asks for, as we learn it. This paragraph is already notice of the attempts that reach no
		protected health information, such as pings, port scans and failed sign-ins, and we do not report
		each one.
	</p>
	<p>
		<strong>Our subcontractors.</strong> Before a subcontractor creates, receives, keeps or sends
		protected health information for us, it agrees in writing to the same restrictions and conditions
		that bind us here. Google Cloud, where {PRODUCT_NAME} runs and keeps its data, has signed that
		agreement. The clearinghouse that carries eligibility checks and claims to payers signs it before
		it carries any.
	</p>
	<p>
		<strong>Stripe.</strong> We may disclose protected health information to Stripe as a payment
		processor, only to the extent needed to process a client's payment to your practice, and only the
		minimum necessary (45 CFR 164.502(b)). Stripe does not act as our subcontractor when it processes
		a payment, an activity that 42 U.S.C. 1320d-8 excepts from HIPAA's business associate rules (78 FR
		5575).
	</p>
	<p>
		<strong>A client's access, corrections and accounting.</strong> Your practice can see and correct
		its clients' records in {PRODUCT_NAME}, and download them, at any time. Where your practice needs
		something from us to answer a client under 45 CFR 164.524, 164.526 or 164.528, we give it to your
		practice, make the correction it asks for, or give it what it needs to account for our
		disclosures, within 5 business days of its asking. When your practice directs us to, we send a
		copy straight to the client or to the person the client names.
	</p>
	<p>
		<strong>Your practice's duties that we carry out.</strong> Where we carry out a duty your practice
		has under HIPAA's Privacy Rule, we do it as the Rule requires of your practice.
	</p>
	<p>
		<strong>Transactions.</strong> When we send an eligibility check, a claim or another standard
		transaction for your practice, we comply with 45 CFR part 162, and we require our subcontractors to
		comply too.
	</p>
	<p>
		<strong>The Secretary.</strong> We make our internal practices, books and records about protected
		health information available to the Secretary of Health and Human Services, to determine whether
		your practice complies with HIPAA.
	</p>
	<p>
		<strong>Ending the agreement.</strong> If we break a material term of this agreement, your
		practice may end these terms, and Leaving says how it takes everything with it. However these
		terms end, your Owners can download the export first. When your practice is deleted, we destroy
		what Leaving says is erased. That includes your practice's records of care where an Owner has agreed to this agreement in {PRODUCT_NAME}.
		We do not return or destroy the records that Leaving says stay, or
		our backups until they expire. The protections of this agreement continue for any protected
		health information in them for as long as we hold them, and we use it only for the reason it is
		kept.
	</p>
	<p>
		<strong>How it is read.</strong> We are not your practice's agent. This agreement is read so that
		it complies with HIPAA's rules as amended from time to time, including the Privacy Rule changes
		published on November 19, 2026 (91 FR 74848).
	</p>
</PageSection>

<PageSection heading="When these terms change">
	<p>
		We decide for each new version whether the change is material. A material change is a change to
		what your practice pays, what it gets, or what happens to its data. A corrected typing error is
		not.
	</p>
	<p>
		For a material change, we email each Owner at least 30 days before the new version takes effect,
		and say what changes. After that date, the first Owner who signs in is asked to agree to the new
		version. Your practice works as usual until then.
	</p>
	<p>A change never applies to a dispute, a claim or a purchase that came before it.</p>
	<p>
		If you do not want to agree to a change, you can leave before it takes effect, with your export
		and a refund of your unspent purchased Credits.
	</p>
	<p>
		A change that is not material, such as a clearer sentence or a new postal address, takes effect on
		the date of its version. The history below records every version.
	</p>
</PageSection>

<PageSection heading="Warranty">
	<p>
		We work to keep {PRODUCT_NAME} running and your data safe, and we fix what goes wrong. We cannot
		promise that it will never be unavailable or never have an error. {PRODUCT_NAME} is provided as it
		is, and we give no warranty beyond what these terms say, except where the law does not allow us to
		leave one out.
	</p>
	<p>Keep your own copy of what matters to your practice. The export is there for that.</p>
</PageSection>

<PageSection heading="Liability">
	<p>
		Neither your practice nor we are responsible to the other for a loss that could not reasonably
		have been foreseen, or for lost profits or lost business.
	</p>
	<p>
		Our total liability to your practice for all claims about {PRODUCT_NAME} is limited to the amount
		your practice paid us in the 12 months before the claim arose, or $100, whichever is more.
	</p>
	<p>These limits do not apply to a refund we owe you, or where the law does not allow them.</p>
</PageSection>

<PageSection heading="Disputes">
	<p>These terms are governed by the law of the State of New York.</p>
	<p>
		A lawsuit about these terms or about {PRODUCT_NAME} goes to the state or federal courts for Monroe
		County, New York, and your practice and we both agree to those courts.
	</p>
	<p>
		Nothing in these terms takes away your right to go to court, on your own or together with others.
		Before either of us goes to court, we ask that you write to us first, so that we can try to put it
		right.
	</p>
</PageSection>

<PageSection heading="Everything else">
	<p>
		These terms and the <a href="/privacy">Privacy Policy</a> are the whole agreement between your
		practice and us about {PRODUCT_NAME}. If a court finds that part of them cannot be enforced, the
		rest stays in force. If we do not enforce a term at once, we have not given it up.
	</p>
</PageSection>

<PageSection heading="Contact us">
	<p>
		Email <a href="mailto:hello@doula.cloud">hello@doula.cloud</a>. That address reaches a person.
	</p>
</PageSection>
