<script lang="ts">
  import { href } from '#lib/paths'
  import { goto } from '$app/navigation'
  import { ACCENT, accentStyle, tierAccent } from '#lib/theme'
  import { itemIcon, itemName } from './itemName'
  import type { CombatContractDTO, CombatResponse, MonsterDTO } from '#lib/combat'
  import type { ItemDTO } from '#lib/skills'

  interface Props {
    data: CombatResponse
    itemMap: Map<string, ItemDTO>
    contract: string
    onContract: (id: string) => void
    onFight: (m: MonsterDTO) => void
  }

  let { data, itemMap, contract, onContract, onFight }: Props = $props()
  const contracts = $derived<CombatContractDTO[]>(data.contracts ?? [])
  const selected = $derived(contracts.find((c) => c.id === contract) ?? contracts[0] ?? null)
  const name = (id: string) => itemName(itemMap, id)
  const icon = (id: string) => itemIcon(itemMap, id)
  const STYLE: Record<string, string> = { melee: 'Melee', ranged: 'Ranged', magic: 'Magic' }
</script>

{#if data.reviewCount === 0}
  <div class="panel mb-2 p-3 text-sm text-ink-300">
    Combat is review only — practice a few cards first, then come back to fight.
  </div>
{/if}

{#if contracts.length}
  <div class="panel mb-2 p-3">
    <div class="flex flex-wrap items-center gap-1.5">
      <span class="eyebrow text-ink-400">Contract</span>
      {#each contracts as c (c.id)}
        <button
          type="button"
          onclick={() => onContract(c.id)}
          class="chip"
          style={accentStyle(c.id === contract ? ACCENT.gold : ACCENT.ink)}
          aria-pressed={c.id === contract}
        >
          {c.name}
        </button>
      {/each}
    </div>
    {#if selected}
      <p class="mt-1.5 text-xs text-ink-400">{selected.description}</p>
    {/if}
  </div>
{/if}
<div class="space-y-2 lg:grid lg:grid-cols-2 lg:gap-3 lg:space-y-0">
  {#each data.monsters as m (m.id)}
    <div class="panel panel-accent p-3" style={accentStyle(ACCENT.ember)}>
      <div class="flex items-center gap-2.5">
        <span class="text-2xl">{m.icon}</span>
        <div class="flex-1">
          <div class="flex items-baseline justify-between">
            <span class="display text-sm text-ink-200">{m.name}</span>
            <span class="text-xs text-ink-400">Lv {m.level} · {m.hp} HP · {m.damage} dmg</span>
          </div>
          <div class="text-xs text-ink-400">
            {m.description}
          </div>
          <div class="mt-1 flex flex-wrap gap-1">
            {#if m.weakTo}
              <span class="chip" style={accentStyle(ACCENT.azure)}>
                Weak to {STYLE[m.weakTo] ?? m.weakTo} +25%
              </span>
            {/if}
            {#if m.frenzyAt}
              <span class="chip" style={accentStyle(ACCENT.ember)}>
                Frenzies under {Math.round(m.frenzyAt * 100)}% HP
              </span>
            {/if}
            {#each m.drops as d (d.item)}
              <span class="chip" style={accentStyle(tierAccent(itemMap.get(d.item)?.tier))}>
                {icon(d.item)}
                {name(d.item)}
                {Math.round(d.chance * 100)}%
              </span>
            {/each}
          </div>
        </div>
        <button
          onclick={() => onFight(m)}
          disabled={data.reviewCount === 0}
          class="btn btn-primary min-h-11 shrink-0 px-3 py-2 text-xs"
          style={accentStyle(ACCENT.ember)}
        >
          Fight
        </button>
      </div>
    </div>
  {/each}
</div>
<div class="mt-2 grid grid-cols-2 gap-2">
  <button onclick={() => goto(href('/skills'))} class="btn btn-ghost py-2 text-xs">
    Gather & craft →
  </button>
  <button onclick={() => goto(href('/inventory'))} class="btn btn-ghost py-2 text-xs">
    Inventory →
  </button>
</div>
