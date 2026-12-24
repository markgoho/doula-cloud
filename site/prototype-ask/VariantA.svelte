<!--
PROTOTYPE (#4427), A: one question at a time. The box is a page and the
answer is the next page: the question becomes the heading, and the box is
gone until "Ask another question".
-->
<script lang="ts">
	import Button from '$ui/atoms/Button.svelte';
	import ReadingPage from '../src/lib/components/ReadingPage.svelte';
	import About from './About.svelte';
	import QuestionForm from './QuestionForm.svelte';
	import ReplyBody from './ReplyBody.svelte';
	import { ask } from './ask.svelte.js';
</script>

{#if ask.latest}
	{#key ask.latest.id}
		<ReadingPage title={ask.latest.question}>
			<div class="answer"><ReplyBody exchange={ask.latest} /></div>
			{#if ask.latest.isDone && !ask.isClosed}
				<div><Button label="Ask another question" variant="secondary" size="lg" onClick={() => ask.reset()} /></div>
				<p><a href="/#waitlist">Join the waitlist</a></p>
			{/if}
		</ReadingPage>
	{/key}
{:else}
	<ReadingPage title="Ask a question">
		<QuestionForm
			label="What do you want to know about DoulaCloud?"
			hint="You could ask what it does, what it costs or how it compares."
			rows={4}
		/>
		<About />
	</ReadingPage>
{/if}

<style>
	.answer {
		font-size: var(--text-subheading-size);
		line-height: var(--text-subheading-leading);
	}
</style>
