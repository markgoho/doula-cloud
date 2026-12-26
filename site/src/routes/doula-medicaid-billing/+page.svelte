<!--
/doula-medicaid-billing: written to a New York doula who sends her own
Medicaid claims (ADR-0088). Copy, each fact and where it was read:
docs/copy/doula-medicaid-billing.md.

The `medicaid-billing` Flag is off until the founder turns it on for a
practice (docs/flags.md), so the page says that before it lists anything.
The price is printed from the Terms in force (#1841), never typed.
-->
<script lang="ts">
	import AskLine from '#lib/components/AskLine.svelte';
	import EntrySection from '#lib/components/EntrySection.svelte';
	import SearchPageFrame from '#lib/components/SearchPageFrame.svelte';
	import WaitlistPanel from '#lib/components/WaitlistPanel.svelte';
	import { TERMS, creditPriceForCopy, versionInForce } from '#lib/legal.js';
	import { PRODUCT_NAME } from '#lib/product.js';
	import page from './search.js';

	const price = creditPriceForCopy(versionInForce(TERMS, new Date()));
</script>

<SearchPageFrame {page}>
	{#snippet pitch()}
		<p class="lead">
			It's 10 p.m. and you're on the state's billing site, looking up your claims. The visit dates are in your
			notebook. You're trying to work out which visit didn't get paid, and why.
		</p>
		<p class="lead">
			With {PRODUCT_NAME}, you'll start a claim from the visits you've already written down. If it isn't paid,
			you'll see why, and what to do next. Medicaid billing is for New York first, and it isn't on yet.
		</p>
		<p>
			{PRODUCT_NAME} is software for running a doula practice. It opens in January 2027, and after that I'll
			turn on Medicaid billing for one practice at a time.
		</p>
		<a class="start" href="#waitlist">Join the waitlist</a>
	{/snippet}

	<EntrySection heading="What New York Medicaid pays, and how long you have to bill it">
		<p>
			New York Medicaid pays for the birth and up to 8 visits. That's up to $1,500 for one pregnancy in New
			York City, and up to $1,350 in the rest of the state. For a claim to the state, you have to send it in
			time:
		</p>
		<ul class="prose-list">
			<li>You have <strong>90 days</strong> after a visit or a birth to send the claim for it.</li>
			<li>If the claim is denied, you have <strong>60 days</strong> to fix it and send it again.</li>
			<li>You can send it again <strong>twice</strong>. After that, the state doesn't have to pay it.</li>
		</ul>
		<p>
			Each of those visits has its own 90 days, and you're counting them while you're on call for someone else.
		</p>
		<p>
			Most people on New York Medicaid are in a Medicaid plan, such as Fidelis Care or Healthfirst. For them,
			look in your contract with the plan for what it pays and how long you have.
		</p>
		<p><a href="/tools/medicaid-doula-fees/new-york">Add up what New York Medicaid pays for a pregnancy</a></p>
	</EntrySection>

	<EntrySection heading="Why it's hard to keep track of a claim">
		<p>
			The state's billing site is free, and you type every claim into it yourself. It can't see your visit
			notes. A spreadsheet has your dates, but it can't tell you that a claim was denied.
		</p>
		<p>
			A billing service sends the claims for you and charges you for it. You still have to send it the dates.
		</p>
		<p>
			When your client is in a Medicaid plan, the claim goes to the plan and not to the state. So you look for
			the answer there.
		</p>
	</EntrySection>

	<EntrySection heading="How you'll bill Medicaid from DoulaCloud">
		<p>Once it's on for your practice, this is what you do:</p>
		<ol class="prose-list">
			<li>
				<strong>Check your client's Medicaid.</strong> You see if your client is covered, and by which plan.
			</li>
			<li>
				<strong>Choose the visits.</strong> The dates and the billing codes are filled in. For a claim to the state,
				so is what the state should pay.
			</li>
			<li>
				<strong>Fix what's missing.</strong> {PRODUCT_NAME} tells you before you send it, such as when your
				client's ZIP code isn't there.
			</li>
			<li><strong>Send it</strong> to the state, or to your client's plan.</li>
			<li>
				<strong>See the answer.</strong> It says paid, paid in part or not paid. If it wasn't paid, you see the
				reason and what to do next. For a claim to the state, you also see the last day to do it.
			</li>
		</ol>
		<p>For a plan, {PRODUCT_NAME} can't show what it should pay or the last day.</p>
	</EntrySection>

	<EntrySection heading="Which Medicaid plans you can bill">
		<p>Once Medicaid billing is on for your practice, you can send claims to New York Medicaid and to these 12 plans:</p>
		<ul class="prose-list">
			<li>CDPHP</li>
			<li>EmblemHealth</li>
			<li>Excellus BlueCross BlueShield</li>
			<li>Fidelis Care</li>
			<li>Healthfirst</li>
			<li>HealthPlus (Anthem)</li>
			<li>Highmark</li>
			<li>Independent Health</li>
			<li>MetroPlus</li>
			<li>Molina</li>
			<li>MVP Health Care</li>
			<li>UnitedHealthcare Community Plan</li>
		</ul>
	</EntrySection>

	<EntrySection heading="What you need before your first claim">
		<p>
			Each doula <a
				href="https://www.health.ny.gov/health_care/medicaid/program/doula/enrollment.htm?utm_source=doula.cloud&utm_medium=referral"
				>enrolls in New York Medicaid</a
			>, and you don't pay the state to do it. Each doula also signs a form every year, in front of a notary, so the
			state will take claims sent online.
		</p>
		<p>To bill a Medicaid plan, you also need a contract with that plan.</p>
		<p>If you send claims online, you usually have to follow HIPAA, the federal health privacy law. If you do, and you send them from {PRODUCT_NAME}, you also need a business associate agreement (BAA) with me, which covers your clients' health information. It's in the Terms of Service, and an owner of your practice agrees to it before the first coverage check or claim.</p>
		<p>
			If you work with other doulas, your practice can enroll as a group and bill for each enrolled doula in
			it. In {PRODUCT_NAME}, one screen shows where each doula stands with New York Medicaid and each plan.
		</p>
	</EntrySection>

	<EntrySection heading="What DoulaCloud doesn't do">
		<p>
			{PRODUCT_NAME} can't make Medicaid pay you sooner, and it doesn't enroll you. Medicaid pays you or your
			group, and the money doesn't go through {PRODUCT_NAME}.
		</p>
		<p>
			It doesn't send claims to private insurance. You can make a superbill, the itemized receipt your client
			sends to the insurance company.
		</p>
		<p>
			New York doesn't let you charge a client for care that Medicaid covers. So {PRODUCT_NAME} doesn't let you
			invoice a client whose care Medicaid pays for.
		</p>
		<AskLine line="ask-needs" />
	</EntrySection>

	<EntrySection heading="What it costs">
		<p>
			A Credit is {price}. One Credit covers one birth, with the visits before and after it, and once Medicaid
			billing is on for your practice, you get that with it. You don't pay extra for a claim, a coverage check,
			or sending a denied claim again.
		</p>
		<p>Your first three births are free, and you can save them until Medicaid billing is on for you. There's no monthly fee, and sales tax is added where it applies.</p>
		<p><a href="/pricing">Pricing</a></p>
	</EntrySection>

	<EntrySection heading="If you bill Medicaid in another state">
		<p>
			Tell me which state at <a href="mailto:hello@doula.cloud">hello@doula.cloud</a>. That's how I'll pick the
			next one. The contracts, the birth plans, the visit notes and the invoices will work in any state.
		</p>
		<p><a href="/tools/medicaid-doula-fees">See what Medicaid pays a doula in your state</a></p>
	</EntrySection>

	<div id="waitlist">
		<WaitlistPanel>
			<p class="lead">
				Put your name down and I'll write to you when {PRODUCT_NAME} opens. You won't need a credit card to set up
				your practice.
			</p>
			<p>
				Medicaid billing comes after that, for one practice at a time. If you want it early, tell me at
				<a href="mailto:hello@doula.cloud">hello@doula.cloud</a>.
			</p>
		</WaitlistPanel>
	</div>
</SearchPageFrame>
