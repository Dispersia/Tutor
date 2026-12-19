<script lang="ts">
  import { fmtClock } from '#lib/idle'
  import { href } from '#lib/paths'
  import { ACCENT, accentStyle } from '#lib/theme'
  import type { RigRow } from '#lib/homeview'

  interface Props {
    rigs: RigRow[]
    busy: boolean
    onCancel: (r: RigRow) => void
  }

  let { rigs, busy, onCancel }: Props = $props()

  const drillHref = (r: RigRow) => {
    const choice = r.choice ? `&choice=${encodeURIComponent(r.choice)}` : ''
    return href(`/practice?action=${encodeURIComponent(r.actionId)}${choice}`)
  }
</script>

<section
  class="panel panel-accent mt-2 p-3"
  style={accentStyle(ACCENT.jade)}
  aria-label="Running rigs"
>
  <div class="flex items-baseline justify-between gap-2.5">
    <h2 class="eyebrow" style="color: var(--accent)">Rigs</h2>
    <span class="text-xs text-ink-400">
      {#if rigs.length}
        {rigs.length} running
      {:else}
        idle
      {/if}
    </span>
  </div>

  {#if rigs.length}
    <ul class="mt-1">
      {#each rigs as r (r.actionId)}
        <li class="flex items-start gap-2.5 border-b border-ink-700 py-2 last:border-0">
          <span
            class="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-ink-700 bg-ink-900 text-lg"
            title={r.itemName || r.skillName}
            aria-hidden="true">{r.leadIcon}</span
          >
          <div class="min-w-0 flex-1">
            <div class="flex items-baseline justify-between gap-2">
              <span class="min-w-0 truncate text-sm text-ink-200">
                <span class="text-ink-500">{r.skillName}</span>
                <span class="text-ink-600"> · </span>{r.actionName}
              </span>
              <span class="flex shrink-0 items-baseline gap-2">
                <span
                  class="display text-xs font-bold text-gold-200 tabular-nums"
                  title="Action XP this rig earns per item">+{r.xpPerCraft} xp</span
                >
                <span
                  class="display text-sm font-bold tabular-nums"
                  style="color: {r.category.accent}">{r.rate}</span
                >
              </span>
            </div>

            <div class="mt-1 flex flex-wrap items-center gap-1">
              {#if r.inputs.length}
                {#each r.inputs as inp (inp.itemId)}
                  <span
                    class="chip chip--tight"
                    style={accentStyle(inp.have < inp.cost ? ACCENT.ember : ACCENT.ink)}
                    title="Uses {inp.cost} {inp.name} per craft · you have {inp.have}"
                  >
                    <span aria-hidden="true">{inp.icon}</span>
                    −{inp.cost}
                    {inp.name}
                    <span class="chip__have"
                      ><span class="hidden sm:inline">have </span>{inp.have}</span
                    >
                  </span>
                {/each}
              {:else}
                <span class="chip chip--tight" style={accentStyle(ACCENT.jade)} title="Gathers">
                  <span aria-hidden="true">{r.icon}</span>
                  {r.yields || '—'}
                </span>
              {/if}
            </div>

            <div class="mt-1 flex items-baseline justify-between gap-2 text-[11px] text-ink-400">
              <span class="tabular-nums">{fmtClock(r.left)} left</span>
              <span
                class="display font-bold text-gold-200 tabular-nums"
                title="Gathered since this rig started">+{r.total} gathered</span
              >
            </div>

            <div
              class="bar mt-1.5 h-1"
              role="progressbar"
              aria-label="Rig run remaining"
              aria-valuenow={Math.round(r.runPct * 100)}
              aria-valuemin="0"
              aria-valuemax="100"
            >
              <i style="width: {r.runPct * 100}%; background: {r.category.accent}"></i>
            </div>
          </div>
          <div class="flex shrink-0 flex-col items-end gap-1">
            <a
              href={drillHref(r)}
              class="btn btn-primary min-h-6 px-2 py-0 text-[11px]"
              title="Drill this action to top up the rig"
            >
              Extend
            </a>
            <button
              type="button"
              class="btn btn-ghost min-h-6 px-2 py-0 text-[11px] text-ink-400 hover:text-ember-300"
              disabled={busy}
              onclick={() => onCancel(r)}
              title="Stop this rig now and free its slot"
            >
              Stop
            </button>
          </div>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="mt-2 text-xs text-ink-400">
      No rigs running — complete a drill in <a href={href('/skills')} class="link">Skills</a> to power
      one, then leave it be.
    </p>
  {/if}
</section>
