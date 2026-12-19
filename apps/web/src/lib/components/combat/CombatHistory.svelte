<script lang="ts">
  import type { CombatDrillLog } from '#lib/combat'

  interface Props {
    history: CombatDrillLog[]
  }

  let { history }: Props = $props()

  const right = $derived(history.filter((h) => h.correct).length)
</script>

<div>
  <div class="flex items-baseline justify-between">
    <span class="display text-sm text-ink-200">This fight</span>
    <span class="text-xs text-ink-400">{right}/{history.length} correct</span>
  </div>
  <ul class="mt-2 max-h-80 space-y-1.5 overflow-y-auto">
    {#each history as h, i (i)}
      <li class="flex items-start gap-2 text-xs">
        <span class="shrink-0 {h.correct ? 'text-jade-300' : 'text-ember-300'}">
          {h.correct ? '✓' : '✗'}
        </span>
        <span class="min-w-0 flex-1">
          <span class="text-ink-200">{h.prompt}</span>
          <span class="mt-0.5 block text-ink-400">
            {#if h.answer}You answered “{h.answer}”.{/if}
            {#if h.expected && h.expected !== h.answer}Answer: <span class="text-ink-200"
                >{h.expected}</span
              >{/if}
          </span>
          {#if h.feedback}
            <span class="mt-0.5 block text-ink-400">{h.feedback}</span>
          {/if}
        </span>
      </li>
    {/each}
  </ul>
</div>
