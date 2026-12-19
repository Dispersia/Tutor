<script lang="ts">
  import { ACCENT, accentStyle, qualityAccent } from '#lib/theme'
  import type { BossEncounterDTO, BossFightStateDTO, BossRewardDTO } from '#lib/guild'

  interface Props {
    fightState: BossFightStateDTO
    outcome: 'won' | 'lost'
    reward: BossRewardDTO | null
    history: BossEncounterDTO['history']
    itemLabel: (id: string) => string
    onReturn: () => void
  }

  let { fightState, outcome, reward, history, itemLabel, onReturn }: Props = $props()
</script>

<div
  class="mt-2 rounded-xl border p-2.5 {outcome === 'won'
    ? 'border-jade-500/50 bg-jade-950/20'
    : 'border-ember-500/50 bg-ember-950/20'}"
>
  <p class="display text-lg text-ink-100">
    {outcome === 'won'
      ? `🏆 ${fightState.boss.name} defeated!`
      : `💀 The party fell to ${fightState.boss.name}`}
  </p>
  {#if outcome === 'lost'}
    <p class="mt-1 text-xs text-ink-300">
      No permanent loss — the heroes recover at the tavern. The boss resets for the next try.
    </p>
  {:else if reward}
    <div class="mt-2 flex flex-wrap gap-1.5 text-xs">
      {#each reward.drops as d (d.item)}
        <span class="chip" style={accentStyle(ACCENT.gold)}>{d.icon} {d.name} ×{d.count}</span>
      {/each}
      {#each reward.gear as g (g.instanceId)}
        <span class="chip" style={accentStyle(qualityAccent(g.quality))}>
          {itemLabel(g.itemId)} · {g.quality} · score {g.gearScore}
        </span>
      {/each}
      <span class="chip" style={accentStyle(ACCENT.violet)}>+{reward.xp} XP</span>
      {#each reward.heroXp as h (h.heroId)}
        <span class="chip" style={accentStyle(ACCENT.jade)}>
          {h.name} +{h.xp} XP{h.levelUp ? ` → Lv ${h.level}` : ''}
        </span>
      {/each}
    </div>
    {#if reward.firstKill}
      <p class="mt-1 text-xs text-gold-300">First kill bonus: a unique drop joined the stash.</p>
    {/if}
    {#if reward.weekly}
      <p class="mt-1 text-xs text-gold-300">
        Weekly contract: {reward.weekly.title} · best {reward.weekly.bestTurns} turns
        {reward.weekly.newBest ? '· new best!' : ''}
      </p>
    {/if}
    {#each reward.story as line, i (i)}
      <p class="mt-1 text-xs text-ink-300">{line}</p>
    {/each}
  {/if}
  <p class="eyebrow mt-3 text-ink-400">Fight review ({history.length} cards)</p>
  <div class="mt-1 flex flex-wrap gap-1">
    {#each history as h, i (i)}
      <span class="chip" style={accentStyle(h.correct ? ACCENT.jade : ACCENT.ember)}>
        {h.correct ? '✓' : '✗'}
        {h.prompt.slice(0, 28)}
      </span>
    {/each}
  </div>
  <button type="button" class="btn btn-primary mt-3 px-3 py-1.5 text-xs" onclick={onReturn}>
    Back to the ladder
  </button>
</div>
