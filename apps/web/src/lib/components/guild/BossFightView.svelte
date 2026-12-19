<script lang="ts">
  import type { Grade, Instance } from '#lib/exercises'
  import { ACCENT, accentStyle } from '#lib/theme'
  import type { BossEncounterDTO, BossFightStateDTO, BossPreviewTurnDTO } from '#lib/guild'
  import CombatStage from '#lib/components/combat/CombatStage.svelte'

  interface Props {
    fightState: BossFightStateDTO
    preview: BossPreviewTurnDTO[]
    action: BossEncounterDTO['action']
    reveal: { correct: boolean; expected: string | null; question: string } | null
    instance: Instance | null
    busy: boolean
    timerStarted: boolean
    timeLeftSec: number
    timePct: number
    result: Grade | null
    onStart: () => void
    onSubmit: (answer: unknown, timedOut?: boolean) => void
    onLeave: () => void
  }

  let {
    fightState,
    preview,
    action,
    reveal,
    instance,
    busy,
    timerStarted,
    timeLeftSec,
    timePct,
    result,
    onStart,
    onSubmit,
    onLeave,
  }: Props = $props()

  function logLine(entry: BossFightStateDTO['log'][number]): string {
    return entry.turnName ? `[${entry.turnName}] ${entry.text}` : entry.text
  }
</script>

<div class="mt-2">
  <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
    <span class="display text-sm text-ink-100">
      {fightState.boss.icon}
      {fightState.boss.name} · phase {fightState.boss.phase} · turn
      {fightState.turnCount}
    </span>
    <span class="flex flex-wrap items-center gap-1">
      {#if fightState.boss.frenzied}
        <span class="chip" style={accentStyle(ACCENT.ember)}>Frenzied</span>
      {/if}
      {#if fightState.boss.enrage > 0}
        <span class="chip" style={accentStyle(ACCENT.ember)}>
          Enraged ×{fightState.boss.enrage}
        </span>
      {/if}
      <span class="text-ink-400">{fightState.boss.hp}/{fightState.boss.maxHp}</span>
    </span>
  </div>
  <div class="bar mt-1" style="--accent: {ACCENT.ember}">
    <i style="width: {(fightState.boss.hp / fightState.boss.maxHp) * 100}%"></i>
  </div>

  <div class="mt-2 flex items-center gap-1 text-[11px]">
    <span class="text-ink-400">Next</span>
    {#each preview.slice(0, 6) as t (t.actorId + t.at)}
      <span
        class="chip"
        style={accentStyle(t.kind === 'boss' ? ACCENT.ember : ACCENT.jade)}
        title={t.name}>{t.icon} {t.kind === 'boss' ? 'Boss' : t.name}</span
      >
    {/each}
  </div>

  <div class="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-3">
    {#each fightState.heroes as hero (hero.heroId)}
      <div
        class="rounded-xl border p-2 text-[11px] {hero.hp > 0
          ? 'border-ink-700 bg-ink-900/40'
          : 'border-ember-500/40 bg-ember-950/20 opacity-70'}"
      >
        <div class="flex items-center justify-between gap-1">
          <span class="display truncate text-ink-100">{hero.name} · Lv {hero.level}</span>
          <span class="text-ink-400">{hero.hp}/{hero.maxHp}</span>
        </div>
        <div
          class="bar mt-1"
          style="--accent: {hero.hp > hero.maxHp * 0.3 ? ACCENT.jade : ACCENT.ember}"
        >
          <i style="width: {(hero.hp / hero.maxHp) * 100}%"></i>
        </div>
        <div class="mt-1 flex items-center justify-between text-ink-400">
          <span>MP {hero.mp}/{hero.maxMp}</span>
          <span>
            {#if hero.status.shield > 0}🛡 {hero.status.shield}{/if}
            {#if hero.status.evade > 0}
              💨{/if}
            {#if hero.status.taunt > 0}
              🎯{/if}
            {#if hero.status.stun > 0}
              💫{/if}
          </span>
        </div>
        {#if hero.hp <= 0}
          <span class="mt-1 block text-ember-300">Fallen</span>
        {/if}
      </div>
    {/each}
  </div>

  <div class="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-ink-300">
    <span class="chip" style={accentStyle(ACCENT.violet)}>{fightState.synergy.name}</span>
    {#each fightState.synergy.labels as label (label)}
      <span class="text-ink-400">{label}</span>
    {/each}
    <span class="ml-auto flex items-center gap-1">
      Combo
      {#each [0, 1, 2] as i (i)}
        <span
          class="inline-block h-2.5 w-5 rounded-sm"
          style="background: {fightState.combo > i ? ACCENT.violet : 'var(--color-ink-700)'};"
        ></span>
      {/each}
      {#if fightState.synergy.comboName}
        <span class="text-ink-400">· {fightState.synergy.comboName}</span>
      {/if}
    </span>
  </div>

  {#if action}
    <p class="mt-2 rounded-lg border border-seal-400/40 bg-seal-400/10 p-2 text-xs text-ink-100">
      <span class="display">{action.name}</span>
      <span class="text-ink-400"> → {action.targetName} · MP {action.mpCost}</span>
      <span class="block text-[11px] text-ink-400">{action.description}</span>
    </p>
  {/if}

  {#if fightState.log.length}
    <div
      class="mt-2 max-h-32 space-y-0.5 overflow-y-auto rounded-lg border border-ink-700 bg-ink-900/40 p-2 text-[11px]"
    >
      {#each fightState.log.slice(-10) as entry, i (i)}
        <p
          class={entry.actorKind === 'boss'
            ? 'text-ember-300'
            : entry.actorKind === 'system'
              ? 'text-ink-400'
              : 'text-ink-200'}
        >
          {logLine(entry)}
        </p>
      {/each}
    </div>
  {/if}

  {#if result}
    <p class="mt-2 text-xs {result.correct ? 'text-jade-300' : 'text-ember-300'}">
      {result.correct ? '✓ The action lands.' : '✗ Fumbled — the boss gains an enrage stack.'}
      {#if result.expected}
        · answer: {result.expected}{/if}
    </p>
  {/if}

  {#if instance}
    <div class="mt-2">
      {#if timerStarted}
        <div class="mb-1 flex items-center justify-between text-xs">
          <span class="text-ink-400">Time attack</span>
          <span class={timeLeftSec <= 5 ? 'text-ember-300' : 'text-ink-400'}>{timeLeftSec}s</span>
        </div>
        <div class="bar mb-2" style="--accent: {timeLeftSec <= 5 ? ACCENT.ember : ACCENT.jade}">
          <i style="width: {timePct}%"></i>
        </div>
      {/if}
      <CombatStage
        {instance}
        {busy}
        {reveal}
        {timerStarted}
        {timeLeftSec}
        {timePct}
        {onStart}
        {onSubmit}
      />
    </div>
  {:else if fightState.outcome === 'ongoing'}
    <p class="mt-2 text-xs text-ink-400">
      No review card is ready — practise some cards first to keep fighting.
    </p>
  {/if}

  <div class="mt-2 flex justify-end">
    <button
      type="button"
      class="btn btn-ghost px-3 py-1.5 text-xs"
      disabled={busy}
      onclick={onLeave}
    >
      Leave fight
    </button>
  </div>
</div>
