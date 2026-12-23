<!--
@component
The text of the version of the Privacy Policy that takes effect on 2027-01-01
(#1556, #1816, #3138, #3178, #3671, #1393, #1930). Copy, and the record behind each sentence:
docs/copy/privacy-policy-page.md. This text never changes: a change to a
sentence is a new version, with its own component beside this one, its
entry in site/src/lib/legal.ts and api/internal/legal, and its line in
site/src/lib/legalTexts.ts, all in one commit.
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
		This policy says what Elephantine LLC, which operates {PRODUCT_NAME}, holds about each person who
		uses {PRODUCT_NAME} or visits this site: where it comes from, what it is used for, who else
		receives it, how long it is kept, and how you see it, correct it or have it erased. “We” and “us”
		mean Elephantine LLC.
	</p>
	<p>
		This version takes effect on <time datetime={effectiveDate.datetime}>{effectiveDate.text}</time>.
		The history of every version is at the end of this page.
	</p>
</stack-l>

<PageSection heading="Who decides about your data">
	<p>
		A practice's records about its clients belong to the practice. The practice decides what it
		records about a client, who on its staff sees it, and when it is erased. We hold those records for
		the practice, and use them only to run {PRODUCT_NAME} for it.
	</p>
	<p>
		A request that a person sends to a practice through the practice's request link
		belongs to the practice as well. The practice decides what to do with it. We store it for the practice, and
		delete it as the section "If you send a request to a practice" says.
	</p>
	<p>
		For the account of each person who owns or works at a practice, and for a visitor to this site
		who sends no request, we decide, and this policy says how.
	</p>
</PageSection>

<PageSection heading="What we never do">
	<ul class="prose-list">
		<li>We do not sell anyone's data.</li>
		<li>
			We do not use it to advertise to anyone, and {PRODUCT_NAME} shows no advertisements.
		</li>
		<li>
			No email we send is tracked for opens or clicks. A message from your doula is only a message.
		</li>
		<li>
			We do not study what a named person does in {PRODUCT_NAME}. The record of who changed what is
			there for the practice to read, and all we count is how many Credits each practice bought and
			spent, and where practices come from.
		</li>
	</ul>
</PageSection>

<PageSection heading="If you own a practice">
	<p>When you create a practice, and while you run it, we hold:</p>
	<ul class="prose-list">
		<li>
			your name and email address, and the password and any second sign-in factor you set. Google
			Identity Platform checks your password for us, and we do not store it;
		</li>
		<li>your practice's name, its time zone, and what else you enter about it;</li>
		<li>
			if you start your practice from one of our links, the label in that link, which says which
			site, email or ad it came from. We keep it with your practice, to count where practices come
			from. We do not use it for anything else, and we do not give it to an ad company;
		</li>
		<li>
			the Credits your practice buys and spends. Stripe takes the payment, and we never see your card
			number;
		</li>
		<li>your practice's Stripe account number, and whether Stripe says it can take payments;</li>
		<li>
			your practice's public page, if you publish one. It is public by design, and shows what you put
			on it, including the name and email address you give as its contact;
		</li>
		<li>
			the date, the time and the IP address when your practice agrees to our <a href="/terms"
				>Terms of Service</a
			> and to this policy;
		</li>
		<li>what you tell us through Feedback, with the name and version of your browser;</li>
		<li>a record of each change you make, with who made it and when.</li>
	</ul>
	<p>
		We use the rest to run {PRODUCT_NAME} for your practice, to charge for Credits, to email you
		about your practice's account, and to answer you.
	</p>
</PageSection>

<PageSection heading="If you work at a practice">
	<p>
		When a practice invites you to work with it, we hold your name and email address, your password
		and second sign-in factor as the section above says, the practices you work at and your role at
		each, and what you do at each: the visits you are given, the messages you write, and the changes
		you make, with when you made them. We also hold what you tell us through Feedback, with the name
		and version of your browser.
	</p>
	<p>
		You are one person with one login, even if you work at more than one practice. Each practice sees
		your name, your email address and the work you do for it. It does not see the other practices you
		work at, or what you do there.
	</p>
	<p>
		You can add a picture of yourself. We cut it to a square, make it smaller and remove any
		location data, and keep that copy, not the file you sent. People at a practice you work at see it
		beside your name, and so does a client of that practice who has or had a visit with you. You can
		change or remove it at any time.
	</p>
	<p>
		If you are an Owner or an Admin, we email you when a request to your practice is waiting. The
		email links to the request in {PRODUCT_NAME} and says nothing of what the person typed. We send
		at most one an hour for each practice.
	</p>
	<p>
		You can delete your login yourself. It is deleted at once, and your place at every practice ends.
		Your name and email address are replaced, your picture is deleted, and the work you did stays in
		each practice's records under “Deleted Staff Member”. If you are the last Owner of a practice, another person must become
		an Owner, or the practice must be deleted, first.
	</p>
	<p>
		The Feedback you sent us stays when your login is deleted, and when a practice you work at is
		deleted. Once your login is deleted, your Feedback no longer names you. It is deleted 24 months after you
		sent it.
	</p>
</PageSection>

<PageSection heading="If you are a client of a practice">
	<p>
		Your doula's practice uses {PRODUCT_NAME} to keep its records about you. This section is written to
		you.
	</p>
	<p>
		Your practice decides what it records. That can include your name, contact details, address and
		date of birth; what it records about your pregnancy, birth and care; your visits; your plans, such
		as a birth plan; the contracts you sign; your invoices and payments; and the messages and files
		you and your doula send each other. When you sign a contract, we record the time and the IP address
		it was signed from.
	</p>
	<p>You sign in to your practice's portal with a link we email to you. There is no password.</p>
	<p>
		You can share your care with one other person from your practice's portal. We then hold the name and email address you type for that person. The section "If someone shares their care with you" says what they see.
	</p>
	<p>
		When you pay an invoice, the payment form comes from Stripe, and your card details go straight to
		Stripe. We never see or store a card number. Stripe receives your name and email address with each
		invoice, and collects information about your device to prevent fraud.
	</p>
	<p>
		<strong>To see, correct or erase your record, ask your practice.</strong> It is your practice's
		record, and your practice decides. If your practice does not answer you, write to us at
		<a href="mailto:hello@doula.cloud">hello@doula.cloud</a>. We cannot change a practice's record
		ourselves, but we will send your request to your practice and ask it to answer you.
	</p>
	<p>
		When your practice erases your record, your name, contact details, address, date of birth and the
		details it recorded about you in its own fields are removed, Stripe's customer record of you is
		deleted, and the history of changes to those details becomes unreadable. What was written in
		messages, contracts and notes stays, because those are your practice's own records of the care it
		gave and what it charged.
	</p>
	<p>
		You can tell us what you think of {PRODUCT_NAME} through Feedback in the portal. It comes to us,
		never to your practice. We keep what you send, with the name and version of your browser, and
		erase it when your practice erases your record or is deleted. If more than one practice keeps a
		record of you, Feedback you sent from a portal page that is not about one practice is erased when
		the last of them erases your record.
	</p>
</PageSection>

<PageSection heading="If someone shares their care with you">
	<p>
		A client of a practice can invite you to follow their care in the practice's portal. The client gives us your name and your email address, and we email you an invite. The email does not say who sent it.
	</p>
	<p>
		You sign in with a link we email to you, never with the client's login. You can read the client's visits, due date and birth plan, the names of their doulas, and the practice's number for urgent calls. If the client says so, you can also read their messages with the practice and write your own, under your name. You never see a contract, an invoice or a payment.
	</p>
	<p>
		The practice can see your name, whether you have joined, and whether you can read messages. It cannot see your email address.
	</p>
	<p>
		The client can remove you at any time. Your access ends at once, and we delete your email address. Your name stays in the practice's record of who had access, and on any message you wrote, until the practice erases the client's record. If nothing else in {PRODUCT_NAME} uses your login, we delete that too.
	</p>
	<p>
		<strong>To be removed, ask the client.</strong> If that is not possible, write to us at
		<a href="mailto:hello@doula.cloud">hello@doula.cloud</a>.
	</p>
</PageSection>

<PageSection heading="If you send a request to a practice">
	<p>
		A practice can put a link on its own website that lets you ask it for a consultation.
	</p>
	<p>
		When you send a request, we collect what you type: your name, your email address, and your phone
		number and message if you give them. We also use your IP address, only to limit how many
		requests one address can send. We keep that address for up to a day, and it is never part of
		your request.
	</p>
	<p>
		Only the owners and admins of that practice can read your request. The practice decides what to
		do with it, and we store it for the practice.
	</p>
	<p>
		We email the practice to say a request is waiting. Mailgun sends that email. It carries none of
		what you typed, and the practice gets at most one an hour. We send you no email.
	</p>
	<p>
		If the practice adds you as a client, your request becomes part of your client record, and the
		section "If you are a client of a practice" applies to it. Your name, email address and phone number go into your
		client record, and only your message stays with the request.
	</p>
	<p>
		What you typed is deleted at once when the practice dismisses your request. If nobody at the
		practice acts on it, it is deleted 90 days after the practice received it. It is deleted
		when the practice is deleted.
	</p>
	<p>
		<strong>To ask for your request to be deleted, write to the practice.</strong> If it does not
		answer you, write to us at <a href="mailto:hello@doula.cloud">hello@doula.cloud</a>. We will
		send your message to the practice and ask it to answer you.
	</p>
</PageSection>

<PageSection heading="If you visit this site">
	<p>
		This site sets no cookies. Every page of doula.cloud runs a short script of ours that passes the
		label in a link you arrived by along to the next page and to signup. It stores nothing. A page
		with the waitlist form also runs a script of ours, which copies any campaign tags in the address
		you arrived by, such as <code>utm_source</code>, into the form. The home page also runs one from
		Pirsch, which counts visits to that page. Each of the three calculators under
		<code>/tools</code> also runs a script of ours, which does its math in your browser and sends
		nothing. A practice's request page also runs a script of ours, which sends your request when you
		press the button; with scripts off, the form sends it without one. No page runs any other
		script.
	</p>
	<p>
		Pirsch, a German company, counts how many people visit the home page, and holds its counts in
		Germany. It works out that two visits came from the same person by mixing your IP address, your
		browser's own description of itself, the date and a secret value into a fingerprint that cannot
		be unscrambled. Your IP address goes in and is thrown away, never stored. The secret changes daily
		and differs from site to site, so nothing can recognize you tomorrow or on another site. Your
		rough location comes from a list Pirsch holds on its own machines, not from keeping your address.
		Pirsch never sees your name or your email address, and it cannot connect a visit to a signup. We
		count visits because a waitlist number means little without knowing how many people saw the page.
		A tracker blocker stops the count, and nothing on the page breaks.
	</p>
	<p>Firebase Hosting, a Google service, delivers each page, and receives your IP address to do so.</p>
	<p>
		If you join the waitlist, your email address and first name are kept by Buttondown, the service
		that runs the list, together with the campaign tags from the address you arrived by, if it had
		any. After you confirm your address, the list sends you a welcome email straight away, and then
		writes to you when {PRODUCT_NAME} opens in January 2027. You can leave the list from any of its
		emails.
	</p>
	<p>
		{PRODUCT_NAME} does not follow you across other sites, so it treats every visit the same whether or
		not your browser sends a Do Not Track signal.
	</p>
</PageSection>

<PageSection heading="Who else receives data">
	<p>These companies receive data to run {PRODUCT_NAME}, and each receives only what its job needs:</p>
	<ul class="prose-list">
		<li>
			<strong>Google Cloud</strong> runs {PRODUCT_NAME} and stores all of its data, in the United
			States: the database, files such as contract documents and message attachments, and the jobs
			that send its email.
		</li>
		<li>
			<strong>Google Identity Platform</strong> checks the sign-in of each person who owns or works at
			a practice: the email address, the password and the second sign-in factor.
		</li>
		<li>
			<strong>Firebase Hosting</strong>, a Google service, delivers the {PRODUCT_NAME} app and this
			site, and receives the IP address of each request.
		</li>
		<li>
			<strong>Buttondown</strong> keeps the waitlist: the email address and first name of each person
			who joins, and the campaign tags from the address they arrived by. It sends the confirmation email, the welcome email, and the one email when
			{PRODUCT_NAME} opens.
		</li>
		<li>
			<strong>Pirsch</strong>, a German company, counts visits to the home page of this site, and
			holds its counts in Germany. It sets no cookie and keeps no IP address.
		</li>
		<li>
			<strong>Mailgun</strong> sends {PRODUCT_NAME}'s email. It receives each address and message, and
			deletes its logs of them within 30 days.
		</li>
		<li>
			<strong>Stripe</strong> takes payments: a practice's payment for Credits, and a client's payment
			of an invoice. It receives what each payment needs, including a client's name and email address
			with an invoice, and it holds each practice's own Stripe account. Stripe processes data as <a
				href="https://stripe.com/privacy">Stripe's Privacy Policy</a
			> explains.
		</li>
		<li>
			<strong>Your browser's push service</strong> — Google, Apple or Mozilla, depending on your
			browser — carries the signal that tells your device a new message is waiting. The signal says
			only that something is waiting, never what it is.
		</li>
		<li>
			<strong>GitHub</strong> keeps a note of each piece of Feedback in a private repository, so that we
			can sort it. The note holds only:
			<ul class="prose-list">
				<li>the kind of Feedback;</li>
				<li>the kind of page it was sent from, never that page's address;</li>
				<li>the version of the app, the width of the screen, and the name and version of the browser;</li>
				<li>the time it was sent;</li>
				<li>the role of the person who sent it, such as Owner or Client;</li>
				<li>a link that only we can open.</li>
			</ul>
			It never holds the words a person typed, a person's name, or a practice's name. The note names
			nobody, so it stays after the Feedback is erased or deleted.
		</li>
	</ul>
	<p>
		A company is added to this list, in a new version of this policy, before it receives anyone's
		data.
	</p>
</PageSection>

<PageSection heading="Cookies and storage on your device">
	<p>
		{PRODUCT_NAME} sets two cookies. <code>__session</code> keeps you signed in. A person who
		owns or works at a practice also gets <code>__Host-device</code>, which opens the copy of
		their clients kept on their device, described below. Neither is used for anything else, and
		both end when you sign out or your session expires.
	</p>
	<p>
		While a person who works at a practice is signed in, the app keeps an encrypted copy of data
		about the clients they are working with on their device, so they can read it with no signal.
		It holds only the clients that person is assigned to. The app cannot open the copy once they
		sign out or their session expires. It deletes the copy when they sign out, and after an
		expired session, the next time it is opened. If a client is erased, or the person stops
		working with that client, the copy of that client is deleted the next time the app on that
		device reaches us.
	</p>
	<p>
		When a person who owns or works at a practice signs in, Google's sign-in library keeps a record of
		the sign-in in the browser's own storage until they sign out. The app also keeps a form you have
		not sent yet, such as a new client's intake, in the browser tab's own storage until the tab is
		closed.
	</p>
	<p>
		While you set up a practice, the tab's storage also keeps what you have typed, never your
		password, and the label of the link you arrived by. Both are removed from it when the practice
		is created.
	</p>
	<p>This site sets no cookies.</p>
</PageSection>

<PageSection heading="How long we keep data">
	<ul class="prose-list">
		<li>We keep a practice's records for as long as the practice uses {PRODUCT_NAME}.</li>
		<li>A client's record is erased at once when the practice erases it, as described above.</li>
		<li>
			A practice's records are erased at the end of its 30-day deletion window, as the <a
				href="/terms">Terms of Service</a
			> describe.
		</li>
		<li>A login is deleted at once when its owner deletes it, as described above.</li>
		<li>
			A picture is deleted at once when you remove it or delete your login. The storage that holds it
			keeps a deleted file for up to 7 days, and it is then gone.
		</li>
		<li>
			A request sent to a practice is deleted when the practice dismisses it, 90 days after the
			practice received it if nobody acts on it, and when the practice is deleted. If the practice
			adds the sender as a client, only the message stays, in the client's record, until that record
			is erased.
		</li>
		<li>
			The IP address of a request is kept for up to a day, to limit how many requests one address
			can send.
		</li>
		<li>
			The database is backed up each day, and each backup is kept for 7 days. Something erased can
			stay in a backup for up to 7 days after it was erased, and is then gone.
		</li>
		<li>Mailgun deletes its logs of each email within 30 days.</li>
		<li>
			Feedback is deleted 24 months after it was sent, unless it is erased sooner as described above.
			GitHub's note of it names nobody, and stays.
		</li>
	</ul>
	<p>
		Some records stay after a practice or a login is deleted: the practice's own name and details,
		with the label of the link it was started from, the Credits it bought and spent, the record of
		what was done and by whom, with each client's details made unreadable, and the record of when an
		Owner agreed to the Terms of Service and to this policy. We keep them for our accounts and
		taxes, to count where practices come from, and because the record of an agreement is needed most
		after the person who agreed has gone.
	</p>
</PageSection>

<PageSection heading="How we protect data">
	<p>We keep a program of safeguards, as New York's SHIELD Act asks. Among them:</p>
	<ul class="prose-list">
		<li>every connection to {PRODUCT_NAME} and to this site is encrypted;</li>
		<li>Google Cloud encrypts the data it stores;</li>
		<li>the database itself keeps each practice's records apart from every other practice's;</li>
		<li>each person who owns or works at a practice can add a second sign-in factor;</li>
		<li>
			the history of changes to a client's details is locked with a key of its own, which is destroyed
			when the record is erased.
		</li>
	</ul>
</PageSection>

<PageSection heading="If there is a breach">
	<p>
		If someone gets access to data they should not have, we tell each practice whose data is affected,
		without unreasonable delay, so that it can tell its clients. We also tell the people and the
		authorities that the law says we must.
	</p>
</PageSection>

<PageSection heading="Children">
	<p>
		{PRODUCT_NAME} is for adults, and a child cannot have an account. A practice's record can name a
		baby. That information comes from the baby's parent or from the practice, and the parent can ask
		the practice about it as the section for clients describes.
	</p>
</PageSection>

<PageSection heading="Where this policy applies">
	<p>
		{PRODUCT_NAME} is offered in the United States, and its data is stored there. This policy is
		written for the laws of the United States.
	</p>
</PageSection>

<PageSection heading="When this policy changes">
	<p>
		We decide for each new version whether the change is material, as the <a href="/terms"
			>Terms of Service</a
		> describe. A change to what happens to anyone's data is material. For a material change, we email
		each Owner at least 30 days before the new version takes effect.
	</p>
	<p>
		A material change to how we use data we already hold applies to that data only after an Owner of
		the practice has agreed to it. Until then, that data keeps the promises this policy made when it
		was collected.
	</p>
	<p>Every version is posted on this page, and the history below says what changed.</p>
</PageSection>

<PageSection heading="Contact us">
	<p>
		Email <a href="mailto:hello@doula.cloud">hello@doula.cloud</a>. That address reaches a person.
	</p>
</PageSection>
