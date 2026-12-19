<script lang="ts">
  import { ACCENT, accentStyle } from '#lib/theme'
  import type { CommissionView } from '#lib/engagement'

  interface Props {
    commission: CommissionView
    busy: boolean
    onClaim: () => void
  }

  let { commission: c, busy, onClaim }: Props = $props()

  const pct = $derived(Math.min(1, c.progress / Math.max(1, c.target)))
</script>

<section
  class="panel panel-accent mt-2 p-3"
  style={accentStyle(ACCENT.brass)}
  aria-label="Daily commission"
>
  <div class="flex items-baseline justify-between gap-2.5">
    <h2 class="eyebrow" style="color: var(--accent)">Daily commission</h2>
    <span class="text-xs text-ink-400">+{c.reward.count} 🪙</span>
  </div>
  <p class="display mt-1 text-sm text-ink-100">{c.title}</p>
  <p class="text-xs text-ink-400">{c.description}</p>
  <div class="mt-2 flex items-center gap-2.5">
    <div class="bar h-1.5 flex-1" style="--accent: {c.claimed ? ACCENT.jade : ACCENT.brass}">
      <i style="width: {pct * 100}%"></i>
    </div>
    <span class="text-xs text-ink-300 tabular-nums">{c.progress}/{c.target}</span>
  </div>
  {#if c.claimed}
    <p class="mt-2 text-xs text-jade-300">Claimed — a new commission tomorrow.</p>
  {:else if c.done}
    <button
      type="button"
      onclick={onClaim}
      disabled={busy}
      class="btn btn-primary mt-2 w-full py-2"
    >
      {busy ? 'Claiming…' : `Claim +${c.reward.count} coins`}
    </button>
  {:else}
    <p class="mt-2 text-xs text-ink-400">Progress updates as you practise today.</p>
  {/if}
</section>
