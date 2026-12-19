<script lang="ts">
  import { fmtClock } from '#lib/idle'
  import { ACCENT, accentStyle } from '#lib/theme'
  import type { HaulData } from '#lib/engagement'
  import type { ItemDTO } from '#lib/skills'

  interface Props {
    haul: HaulData
    itemMap: Map<string, ItemDTO>
    actionNames: Map<string, string>
    busy: boolean
    onClaim: () => void
  }

  let { haul, itemMap, actionNames, busy, onClaim }: Props = $props()

  const itemName = (id: string) => itemMap.get(id)?.name ?? id
  const itemIcon = (id: string) => itemMap.get(id)?.icon ?? '◆'
  const actionName = (id: string) => actionNames.get(id) ?? id
  const gainedRows = $derived(
    Object.entries(haul.gained)
      .filter(([, n]) => n > 0)
      .sort((a, b) => b[1] - a[1]),
  )
  const xpRows = $derived(Object.entries(haul.xp).filter(([, n]) => n > 0))
  const away = $derived(fmtClock(haul.awayMs / 1000))
</script>

<section
  class="panel panel-accent mt-4 p-4"
  style={accentStyle(ACCENT.gold)}
  aria-label="Welcome back haul"
>
  <div class="flex items-baseline justify-between gap-3">
    <h2 class="eyebrow" style="color: var(--accent)">While you were away</h2>
    <span class="text-xs text-ink-400">{away}</span>
  </div>

  {#if haul.events.length}
    <ul class="mt-2 space-y-1">
      {#each haul.events as event, i (i)}
        <li class="text-xs text-gold-200">
          ✨ Lucky strike on {actionName(event.actionId)}: +{event.count}
          {itemIcon(event.item)}
          {itemName(event.item)}
        </li>
      {/each}
    </ul>
  {/if}

  {#if gainedRows.length}
    <div class="mt-2 flex flex-wrap gap-1.5">
      {#each gainedRows as [id, count] (id)}
        <span class="chip" style={accentStyle(ACCENT.jade)}>
          +{count}
          {itemIcon(id)}
          {itemName(id)}
        </span>
      {/each}
    </div>
  {/if}

  {#if xpRows.length}
    <div class="mt-2 flex flex-wrap gap-1.5">
      {#each xpRows as [actionId, xp] (actionId)}
        <span class="chip" style={accentStyle(ACCENT.azure)}>
          {actionName(actionId)} +{xp} xp
        </span>
      {/each}
    </div>
  {/if}

  {#if haul.levelUps.length}
    <p class="mt-2 text-xs text-jade-300">
      Level up: {haul.levelUps.map((l) => `${actionName(l.actionId)} → Lv ${l.level}`).join(' · ')}
    </p>
  {/if}

  <button
    type="button"
    onclick={onClaim}
    disabled={busy}
    class="btn btn-primary mt-3 w-full py-2.5"
  >
    {busy ? 'Claiming…' : 'Claim haul'}
  </button>
</section>
