<script lang="ts">
  import type { LessonDTO, SrsStats } from '#lib/curriculum'
  import type { ActionDTO, SkillsResponse } from '#lib/skills'
  import type { Stats } from '#lib/exercises'
  import { lessonLabel } from '#lib/practiceview'
  import { EFFECT_LABEL, pct } from '#lib/skillview'
  import { ACCENT, categoryAccent } from '#lib/theme'

  interface Props {
    actionId?: string
    skillName: string
    lesson: LessonDTO | null
    actionName: string | null
    action: ActionDTO | null
    skillMap: Map<string, SkillsResponse['skills'][number]>
    quietActive: boolean
    quietLeft: string
    stats: Stats | null
    srsStats: SrsStats | null
    onQuiet: (enabled: boolean) => void
  }

  let {
    actionId,
    skillName,
    lesson,
    actionName,
    action,
    skillMap,
    quietActive,
    quietLeft,
    stats,
    srsStats,
    onQuiet,
  }: Props = $props()

  const sk = $derived(action ? (skillMap.get(action.skillId) ?? null) : null)
  const accent = $derived(sk ? categoryAccent(sk.category) : ACCENT.violet)
  const title = $derived(
    actionId ? (actionName ?? action?.name ?? skillName) : lesson ? lesson.title : 'Free practice',
  )
  const sub = $derived(
    action
      ? `${sk ? `${sk.icon} ${sk.name} · ` : ''}Tier ${action.tier} · +${action.xp} XP a drill${
          action.effect.value > 0
            ? ` · +${pct(action.effect.value)} ${EFFECT_LABEL[action.effect.kind]}`
            : ''
        }`
      : lesson
        ? `${lessonLabel(lesson)} · ${lesson.learned}/${lesson.cards} learned`
        : 'Spaced repetition picks what’s due',
  )
  const maxed = $derived(action ? action.level >= 100 : false)
</script>

<div class="mb-2 border-b border-ink-700 pt-2 pb-2">
  <div class="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
    <div class="min-w-0">
      <h1 class="display text-2xl text-ink-100">{title}</h1>
      <p class="sub mt-1.5">{sub}</p>
    </div>
    <div class="flex flex-wrap items-center gap-2 text-xs">
      <span
        class="chip"
        style="--accent: {ACCENT.gold}"
        title="Study XP from graded cards and won fights — fills your daily goal"
      >
        {stats?.xp ?? 0} XP
      </span>
      {#if srsStats}
        <span
          class="chip"
          style="--accent: {srsStats.due > 0 ? ACCENT.azure : ACCENT.jade}"
          title="Cards due for review across your decks"
        >
          {srsStats.due} due
        </span>
        {#if srsStats.budget && !srsStats.budget.newUnlimited}
          <span
            class="chip"
            style="--accent: {srsStats.budget.newRemaining > 0 ? ACCENT.violet : ACCENT.jade}"
            title="New cards left in today's budget"
          >
            {srsStats.budget.newRemaining} new
          </span>
        {/if}
      {/if}
    </div>
  </div>

  {#if action}
    <div class="mt-2 flex items-center gap-2.5" style="--accent: {accent}">
      <span class="display shrink-0 text-lg leading-none font-bold" style="color: {accent}"
        >Lv {action.level}</span
      >
      {#if maxed}
        <span class="text-xs text-ink-400">Max level</span>
      {:else}
        <span
          class="bar h-2 flex-1"
          role="progressbar"
          aria-label="Action level progress"
          aria-valuenow={Math.round(action.progress * 100)}
          aria-valuemin="0"
          aria-valuemax="100"
        >
          <i style="width: {action.progress * 100}%"></i>
        </span>
        <span class="shrink-0 text-xs tabular-nums text-ink-400"
          >{action.intoLevel.toLocaleString()}/{action.forNext.toLocaleString()} XP to Lv {action.level +
            1}</span
        >
      {/if}
    </div>
  {/if}
</div>

{#if quietActive}
  <div class="panel panel-accent mb-2 p-3 text-xs" style="--accent: {ACCENT.brass}">
    <span class="text-brass-300">Text-only mode</span>
    — listen &amp; speak cards are hidden for
    <span class="gold">{quietLeft}</span>.
    <button type="button" onclick={() => onQuiet(false)} class="cursor-pointer underline"
      >Turn off</button
    >
  </div>
{/if}
