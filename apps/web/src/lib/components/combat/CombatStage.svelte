<script lang="ts">
  import { componentFor } from '#lib/components/exercises'
  import { ACCENT } from '#lib/theme'
  import { COMBAT_SENTENCE_TIME_LIMIT_MS, COMBAT_TIME_LIMIT_MS } from '#lib/combat'
  import type { Instance } from '#lib/exercises'

  interface Props {
    instance: Instance
    busy: boolean
    reveal: { correct: boolean; expected: string | null; question: string } | null
    timerStarted: boolean
    timeLeftSec: number
    timePct: number
    onStart: () => void
    onSubmit: (answer: unknown, timedOut?: boolean) => void
  }

  let { instance, busy, reveal, timerStarted, timeLeftSec, timePct, onStart, onSubmit }: Props =
    $props()
</script>

{#if !timerStarted && !reveal}
  <div class="panel p-5 text-center lg:mx-auto lg:max-w-xl">
    <p class="display text-lg text-ink-200">Ready?</p>
    <p class="mt-1 text-xs text-ink-400">
      {COMBAT_TIME_LIMIT_MS / 1000}s per drill, {COMBAT_SENTENCE_TIME_LIMIT_MS / 1000}s for sentence
      cards. It hits you every exchange — bring food.
    </p>
    <button onclick={onStart} class="btn btn-primary mt-3 px-5 py-2" data-enter-action>Start</button
    >
  </div>
{:else}
  {#if timerStarted}
    <div class="mb-2 flex items-center justify-between text-xs">
      <span class="text-ink-400">Time attack</span>
      <span class={timeLeftSec <= 5 ? 'text-ember-300' : 'text-ink-400'}>{timeLeftSec}s</span>
    </div>
    <div class="bar mb-2" style="--accent: {timeLeftSec <= 5 ? ACCENT.ember : ACCENT.jade}">
      <i style="width: {timePct}%"></i>
    </div>
  {/if}
  <div class="relative lg:mx-auto lg:max-w-xl">
    {#key instance}
      {@const Comp = componentFor(instance.exerciseId)}
      <div class="panel p-5">
        <Comp {instance} busy={busy || reveal !== null} onsubmit={onSubmit} />
      </div>
    {/key}
    {#if reveal}
      <div
        class="absolute inset-0 flex flex-col items-center justify-center gap-1 rounded-[12px] bg-ink-950/85 px-4 text-center"
      >
        <span class="display text-2xl {reveal.correct ? 'text-jade-300' : 'text-ember-300'}">
          {reveal.correct ? '✓ Correct' : '✗ Not quite'}
        </span>
        {#if reveal.question}
          <span class="text-xs text-ink-300">{reveal.question}</span>
        {/if}
        {#if reveal.expected}
          <span class="display text-lg text-ink-100">{reveal.expected}</span>
        {/if}
      </div>
    {/if}
  </div>
{/if}
