<script lang="ts">
  import SpinnerRaw from '#lib/components/Spinner.svelte'
  import DesignSelect from '#lib/components/DesignSelect.svelte'
  import { ACCENT, accentStyle } from '#lib/theme'
  import type { BossBoardDTO, BossDTO } from '#lib/guild'

  interface Props {
    board: BossBoardDTO
    selectedBoss: BossDTO | null
    selectedBossId: string
    contract: string
    party: string[]
    busy: boolean
    itemLabel: (id: string) => string
    onSelectBoss: (id: string) => void
    onToggleParty: (id: string) => void
    onContract: (id: string) => void
    onStart: () => void
  }

  let {
    board,
    selectedBoss,
    selectedBossId,
    contract,
    party,
    busy,
    itemLabel,
    onSelectBoss,
    onToggleParty,
    onContract,
    onStart,
  }: Props = $props()

  function statusLabel(status: string): string {
    if (status === 'quest') return 'on quest'
    if (status === 'recovering') return 'recovering'
    return 'ready'
  }

  function applyWeekly() {
    onSelectBoss(board.weekly.bossId)
    onContract(board.weekly.contractId)
  }
</script>

<div class="mt-3 rounded-xl border border-gold-500/40 bg-gold-950/20 p-2.5 text-xs">
  <div class="flex flex-wrap items-center justify-between gap-2">
    <span class="display text-ink-100">
      📅 Weekly contract · {board.weekly.bossIcon}
      {board.weekly.bossName} · {board.weekly.contractName}
    </span>
    <span class="text-[11px] text-ink-400">
      Title: {board.weekly.title}
      {#if board.weekly.bestTurns !== null}
        · best {board.weekly.bestTurns} turns
      {/if}
    </span>
  </div>
  {#if !board.weekly.unlocked}
    <p class="mt-1 text-[11px] text-ink-400">{board.weekly.lockReason}</p>
  {:else}
    <button type="button" class="btn btn-ghost mt-1.5 px-2 py-1 text-[11px]" onclick={applyWeekly}>
      Set up weekly fight
    </button>
  {/if}
</div>

<div class="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
  {#each board.bosses as boss (boss.id)}
    <button
      type="button"
      disabled={!boss.unlocked}
      onclick={() => onSelectBoss(boss.id)}
      class="rounded-xl border p-2.5 text-left text-xs transition-colors {selectedBossId === boss.id
        ? 'border-seal-400/60 bg-seal-400/10'
        : boss.unlocked
          ? 'border-ink-700 bg-ink-900/40 hover:border-ink-600'
          : 'border-ink-800 bg-ink-900/20 opacity-60'}"
    >
      <span class="display block text-sm text-ink-100">
        {boss.icon}
        {boss.name}
        <span class="text-[11px] text-ink-400">· Lv {boss.level}</span>
      </span>
      <span class="block text-[11px] text-ink-400">{boss.regionName} · {boss.kills} kills</span>
      <span class="block text-[11px] text-ink-500">
        {boss.unlocked
          ? board.scouted
            ? `Weak to ${boss.weakTo} · ${boss.hp} HP`
            : `Lv ${boss.level} · unscouted`
          : boss.lockReason}
      </span>
    </button>
  {/each}
</div>

{#if selectedBoss}
  <div class="mt-3 rounded-xl border border-ink-700 bg-ink-900/40 p-3 text-xs">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <span class="display text-sm text-ink-100">{selectedBoss.icon} {selectedBoss.name}</span>
      <span class="text-[11px] text-ink-400">
        {#if board.scouted}
          weak to {selectedBoss.weakTo} · {selectedBoss.hp} HP · {selectedBoss.xp} XP · drops
          {itemLabel(selectedBoss.reagent)} + {itemLabel(selectedBoss.firstKillItem)} first kill
        {:else}
          Lv {selectedBoss.level} · build the Map Room to scout weaknesses, phases and drops
        {/if}
      </span>
    </div>
    <p class="mt-1 text-[11px] text-ink-400">{selectedBoss.description}</p>
    {#if board.scouted}
      <div class="mt-1.5 flex flex-wrap gap-1 text-[10px] text-ink-400">
        {#each selectedBoss.phases as phase (phase.at)}
          <span class="chip" style={accentStyle(ACCENT.ember)}>
            {Math.round(phase.at * 100)}%: {phase.name}
          </span>
        {/each}
        {#each selectedBoss.moves as move (move.id)}
          <span class="chip" style={accentStyle(ACCENT.ink)}>{move.name}</span>
        {/each}
      </div>
    {/if}
  </div>

  <div class="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
    <div>
      <p class="eyebrow text-ink-400">Party · pick 1–3 ready active heroes</p>
      {#if !board.heroes.length}
        <p class="mt-1 text-xs text-ink-400">Recruit heroes at the Tavern first.</p>
      {/if}
      <div class="mt-1.5 flex flex-wrap gap-1.5">
        {#each board.heroes as hero (hero.id)}
          {@const ready = hero.active && hero.status === 'idle'}
          <button
            type="button"
            disabled={!ready}
            onclick={() => onToggleParty(hero.id)}
            class="btn min-h-9 px-2 py-1.5 text-[11px] {party.includes(hero.id)
              ? 'btn-primary'
              : 'btn-ghost'}"
          >
            Lv {hero.level}
            {hero.name}
            <span class="text-[10px] opacity-80">
              {ready ? '' : ` (${statusLabel(hero.status)})`}
            </span>
          </button>
        {/each}
      </div>
    </div>
    <div>
      <div class="text-[11px] text-ink-400">
        Contract
        <div class="mt-1">
          <DesignSelect
            value={contract}
            options={board.contracts.map((c) => ({
              value: c.id,
              label: `${c.name} — ${c.description}`,
            }))}
            onChange={onContract}
            ariaLabel="Boss contract"
          />
        </div>
      </div>
      <button
        type="button"
        class="btn btn-primary mt-2 w-full py-2 text-xs"
        disabled={busy || !selectedBoss.unlocked || !party.length || board.reviewCount === 0}
        onclick={onStart}
      >
        {#if busy}
          <SpinnerRaw size={14} label="Starting fight" /> Starting…
        {:else if board.reviewCount === 0}
          Practise cards before fighting
        {:else}
          Begin boss fight
        {/if}
      </button>
    </div>
  </div>
{/if}
