<script lang="ts">
  import DesignSelect from '#lib/components/DesignSelect.svelte'
  import { ACCENT, accentStyle, qualityAccent } from '#lib/theme'
  import {
    equipGuildHero,
    recruitHero,
    restGuildHeroes,
    setGuildHeroActive,
    setGuildHeroTalents,
    unequipGuildHero,
    type GuildView,
    type HeroDTO,
    type HeroGearInventoryDTO,
  } from '#lib/guild'

  interface Props {
    data: GuildView
    onRefresh: () => Promise<void>
  }

  let { data, onRefresh }: Props = $props()

  let busy = $state(false)
  let error = $state('')
  let openHeroId = $state<string | null>(null)
  let editActives = $state<string[]>([])
  let editPassive = $state('')

  const tavern = $derived(data.tavern)

  async function act(fn: () => Promise<unknown>) {
    if (busy) return
    busy = true
    error = ''
    try {
      await fn()
      await onRefresh()
    } catch (e) {
      error = (e as Error).message
    } finally {
      busy = false
    }
  }

  function openHero(hero: HeroDTO) {
    if (openHeroId === hero.id) {
      openHeroId = null
      return
    }
    openHeroId = hero.id
    editActives = [...hero.build.actives]
    editPassive = hero.build.passive
  }

  function toggleActive(skillId: string) {
    if (editActives.includes(skillId)) {
      editActives = editActives.filter((id) => id !== skillId)
      return
    }
    if (editActives.length >= 3) return
    editActives = [...editActives, skillId]
  }

  function saveBuild(hero: HeroDTO) {
    if (editActives.length !== 3 || !editPassive) return
    void act(() => setGuildHeroTalents(hero.id, editActives, editPassive))
  }

  function gearFor(hero: HeroDTO, slot: string): HeroGearInventoryDTO[] {
    return data.gear.filter(
      (g) => g.heroSlot === slot && (g.wornBy === null || g.wornBy === hero.id),
    )
  }

  function slotPiece(hero: HeroDTO, slot: string) {
    return hero.gear.find((g) => g.slot === slot)
  }

  function currentInstance(hero: HeroDTO, slot: string): string {
    const piece = slotPiece(hero, slot)
    return piece && !piece.missing ? (piece.instanceId ?? '') : ''
  }

  function changeGear(hero: HeroDTO, slot: string, instanceId: string) {
    if (!instanceId) void act(() => unequipGuildHero(hero.id, slot))
    else void act(() => equipGuildHero(hero.id, slot, instanceId))
  }

  function statusLabel(hero: HeroDTO): string {
    if (hero.status === 'quest') return 'On quest'
    if (hero.status === 'recovering')
      return `Resting ${Math.max(0, Math.ceil((hero.recoveryEndsAt - data.now) / 60000))}m`
    return 'Ready'
  }

  function statPct(v: number): string {
    return `${Math.round(v * 100)}%`
  }
</script>

<section class="panel mt-2 p-2.5" style={accentStyle(ACCENT.violet)} aria-label="Tavern and heroes">
  <div class="flex flex-wrap items-baseline justify-between gap-2">
    <h2 class="eyebrow" style="color: var(--accent)">Tavern & heroes</h2>
    <span class="text-xs text-ink-400">
      🪙 {tavern.coins} · active {tavern.activeCount}/{tavern.rosterCap} · roster {tavern.rosterCount}
    </span>
  </div>

  {#if error}
    <p class="mt-2 text-xs text-ember-300" role="alert">{error}</p>
  {/if}

  <div class="mt-2">
    <p class="eyebrow text-ink-400">Today’s recruits · {tavern.day}</p>
    <div class="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
      {#each tavern.offers as offer (offer.id)}
        <div class="rounded-xl border border-ink-700 bg-ink-900/40 p-2.5">
          <div class="flex items-center gap-2">
            <span class="text-xl" aria-hidden="true">{offer.icon}</span>
            <div class="min-w-0">
              <p class="display truncate text-sm text-ink-100">{offer.name}</p>
              <p class="text-[11px] text-ink-400">{offer.className} · {offer.role}</p>
            </div>
          </div>
          <p class="mt-1 text-[11px] text-ink-400">
            {offer.personality} · {offer.tags.join(' / ')}
          </p>
          <button
            type="button"
            class="btn btn-primary mt-2 w-full py-1.5 text-xs"
            disabled={busy || offer.recruited || !offer.canAfford}
            onclick={() => act(() => recruitHero(offer.id))}
          >
            {#if offer.recruited}
              Recruited
            {:else if offer.free}
              Recruit free
            {:else if !offer.canAfford}
              Need {offer.cost} coins
            {:else}
              Recruit for {offer.cost} coins
            {/if}
          </button>
        </div>
      {/each}
    </div>
  </div>

  <div class="mt-2 flex items-center justify-between">
    <p class="eyebrow text-ink-400">Heroes</p>
    <button
      type="button"
      class="btn btn-ghost px-2 py-1 text-[11px]"
      disabled={busy || !tavern.heroes.length}
      onclick={() => act(() => restGuildHeroes())}
    >
      Rest everyone at the tavern
    </button>
  </div>

  {#if !tavern.heroes.length}
    <p class="mt-2 text-xs text-ink-400">
      Recruit a hero from today’s offers to start adventuring.
    </p>
  {/if}

  <div class="mt-2 space-y-2">
    {#each tavern.heroes as hero (hero.id)}
      <div
        class="rounded-xl border p-3 {hero.active
          ? 'border-seal-400/40 bg-ink-900/50'
          : 'border-ink-700 bg-ink-900/30'}"
      >
        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            class="min-w-0 flex-1 text-left"
            aria-expanded={openHeroId === hero.id}
            onclick={() => openHero(hero)}
          >
            <span class="display text-sm text-ink-100">
              {hero.classIcon}
              {hero.name}
              <span class="text-xs text-ink-400"
                >· {hero.className} Lv {hero.level}/{hero.levelCap}</span
              >
            </span>
            <span class="mt-0.5 block text-[11px] text-ink-400">
              {hero.personality} · {statusLabel(hero)} · HP {hero.hp ?? hero.maxHp}/{hero.maxHp} · MP
              {hero.mp}/{hero.maxMp}
            </span>
          </button>
          <button
            type="button"
            class="btn btn-ghost shrink-0 px-2 py-1 text-[11px]"
            disabled={busy}
            onclick={() => act(() => setGuildHeroActive(hero.id, !hero.active))}
          >
            {hero.active ? 'Bench' : 'Field'}
          </button>
        </div>
        <div class="mt-1.5 flex flex-wrap items-center gap-1 text-[10px] text-ink-400">
          {#each hero.tags as tag (tag)}
            <span class="chip" style={accentStyle(ACCENT.violet)}>{tag}</span>
          {/each}
          <span>⚔ {hero.stats.attack} · ✨ {hero.stats.spell} · 🛡 {hero.stats.defence}</span>
          <span>⚡ {hero.stats.speed} · 🎯 {statPct(hero.stats.crit)} crit</span>
        </div>

        {#if openHeroId === hero.id}
          <div class="mt-3 border-t border-ink-700 pt-3">
            <p class="eyebrow text-ink-400">Talents · pick 3 actives + 1 passive</p>
            <div class="mt-1.5 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {#each hero.actives as skill (skill.id)}
                {@const on = editActives.includes(skill.id)}
                <button
                  type="button"
                  class="rounded-lg border p-2 text-left text-[11px] {on
                    ? 'border-seal-400/60 bg-seal-400/10 text-ink-100'
                    : 'border-ink-700 bg-ink-900/40 text-ink-400'}"
                  disabled={busy}
                  onclick={() => toggleActive(skill.id)}
                >
                  <span class="display block">{on ? '✓ ' : ''}{skill.name}</span>
                  <span class="block text-ink-500">{skill.description}</span>
                  <span class="block text-ink-500"
                    >MP {skill.mpCost} · cooldown {skill.cooldown}</span
                  >
                </button>
              {/each}
            </div>
            <div class="mt-1.5 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {#each hero.passives as passive (passive.id)}
                <button
                  type="button"
                  class="rounded-lg border p-2 text-left text-[11px] {editPassive === passive.id
                    ? 'border-gold-400/60 bg-gold-400/10 text-ink-100'
                    : 'border-ink-700 bg-ink-900/40 text-ink-400'}"
                  disabled={busy}
                  onclick={() => (editPassive = passive.id)}
                >
                  <span class="display block"
                    >{editPassive === passive.id ? '● ' : '○ '}{passive.name}</span
                  >
                  <span class="block text-ink-500">{passive.description}</span>
                </button>
              {/each}
            </div>
            <button
              type="button"
              class="btn btn-primary mt-2 px-3 py-1.5 text-xs"
              disabled={busy || editActives.length !== 3 || !editPassive}
              onclick={() => saveBuild(hero)}
            >
              Save build
            </button>

            <p class="eyebrow mt-3 text-ink-400">Gear · 8 hero slots</p>
            <div class="mt-1.5 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {#each hero.gear as piece (piece.slot)}
                {@const options = gearFor(hero, piece.slot)}
                <div
                  class="block rounded-lg border p-1.5 text-[11px] {piece.missing
                    ? 'border-ink-700 bg-ink-900/40 text-ink-400'
                    : 'border-ink-700 bg-ink-900/60 text-ink-100'}"
                  style={piece.missing ? '' : `border-color: ${qualityAccent(piece.quality)}`}
                >
                  <span class="block text-[10px] text-ink-400">{piece.slotLabel}</span>
                  <span class="flex items-center gap-1">
                    <span aria-hidden="true">{piece.icon}</span>
                    <span class="truncate">{piece.name}</span>
                  </span>
                  <div class="mt-1">
                    <DesignSelect
                      value={currentInstance(hero, piece.slot)}
                      options={[
                        { value: '', label: 'Empty' },
                        ...options.map((g) => ({
                          value: g.id,
                          label: `${g.name} (${g.quality}, ${g.gearScore})`,
                        })),
                      ]}
                      onChange={(value) => changeGear(hero, piece.slot, value)}
                      disabled={busy}
                      ariaLabel={`${piece.slotLabel} gear`}
                    />
                  </div>
                </div>
              {/each}
            </div>
          </div>
        {/if}
      </div>
    {/each}
  </div>
</section>
