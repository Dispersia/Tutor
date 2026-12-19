<script lang="ts">
  import { onMount } from 'svelte'
  import type { Stats } from '#lib/exercises'
  import { useSkills } from '#lib/skills/store.svelte'
  import { stopRig, type StopRigResponse } from '#lib/skills'
  import { session } from '#lib/session.svelte'
  import { activeDeckOf, loadActiveDeck } from '#lib/activeDeck.svelte'
  import { ACCENT, accentStyle } from '#lib/theme'
  import { langName } from '#lib/voices'
  import { htmlLang } from '#lib/lang'
  import { cachedResource } from '#lib/resource.svelte'
  import { bankSummary, levelLabelFor, rigRows, xpToGoal, type RigRow } from '#lib/homeview'
  import {
    buyWorkshopUpgrade,
    claimCommission,
    claimHaul,
    getCommission,
    getHaul,
    getWorkshop,
    type CommissionView,
    type HaulData,
    type WorkshopView,
  } from '#lib/engagement'
  import { toast } from '#lib/toast.svelte'
  import ActivityPanel from '#lib/components/home/ActivityPanel.svelte'
  import ProgressList from '#lib/components/home/ProgressList.svelte'
  import RigList from '#lib/components/home/RigList.svelte'
  import BankStrip from '#lib/components/home/BankStrip.svelte'
  import HaulPanel from '#lib/components/home/HaulPanel.svelte'
  import CommissionCard from '#lib/components/home/CommissionCard.svelte'
  import WorkshopPanel from '#lib/components/home/WorkshopPanel.svelte'
  import ConfirmDialog from '#lib/components/ConfirmDialog.svelte'
  import Spinner from '#lib/components/Spinner.svelte'

  const progress = cachedResource<Stats>('/api/stats', {
    auto: false,
    fallback: 'Could not load your progress.',
  })
  const stats = $derived(progress.data ?? null)
  const board = useSkills()
  const skills = $derived(board.data ?? null)

  let busy = $state(false)
  let rigError = $state('')
  let pendingRig = $state<RigRow | null>(null)
  let haul = $state<HaulData | null>(null)
  let commission = $state<CommissionView | null>(null)
  let workshop = $state<WorkshopView | null>(null)
  let engagementBusy = $state(false)
  let workshopError = $state('')
  const actionNames = $derived(
    new Map((skills?.skills ?? []).flatMap((s) => s.actions.map((a) => [a.id, a.name] as const))),
  )

  async function claimHaulAction() {
    if (engagementBusy) return
    engagementBusy = true
    try {
      await claimHaul()
      haul = null
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      engagementBusy = false
    }
  }

  async function claimCommissionAction() {
    if (engagementBusy || !commission) return
    engagementBusy = true
    try {
      const res = await claimCommission()
      commission = res.commission
      toast(`Commission claimed: +${res.commission.reward.count} coins`)
      await board.refresh()
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      engagementBusy = false
    }
  }

  async function buyWorkshop(id: string) {
    if (engagementBusy) return
    engagementBusy = true
    workshopError = ''
    try {
      const res = await buyWorkshopUpgrade(id)
      workshop = res.workshop
      toast('Workshop expanded')
      await board.refresh()
    } catch (e) {
      workshopError = (e as Error).message
    } finally {
      engagementBusy = false
    }
  }

  function cancelRig(r: RigRow) {
    pendingRig = r
  }

  async function confirmStopRig() {
    const r = pendingRig
    if (!r) return
    pendingRig = null
    busy = true
    rigError = ''
    try {
      applyRig(await stopRig(r.actionId))
    } catch (e) {
      rigError = (e as Error).message
    } finally {
      busy = false
    }
  }

  function applyRig(res: StopRigResponse) {
    board.patch({ skills: res.skills, rigs: res.rigs, items: res.items, inventory: res.inventory })
  }

  const active = $derived(activeDeckOf())
  const lang = $derived(active?.targetLang ?? 'zh')
  const levelLabel = $derived(levelLabelFor(lang, session.user?.level))
  const toGoal = $derived(xpToGoal(stats))
  const days = $derived(stats?.activity?.days ?? [])
  const rigs = $derived(rigRows(skills, board.now))
  const bank = $derived(bankSummary(skills))

  onMount(() => {
    void load()
    void loadActiveDeck()
  })

  async function load() {
    progress.error = ''
    await progress.refresh()
    await board.refresh()
    await loadEngagement()
  }

  async function loadEngagement() {
    try {
      const [h, c, w] = await Promise.all([getHaul(), getCommission(), getWorkshop()])
      haul = h
      commission = c
      workshop = w
    } catch {}
  }
</script>

<header class="border-b border-ink-700 pt-2 pb-2">
  <div class="flex items-start justify-between gap-2.5">
    <div class="min-w-0">
      <h1 class="display min-w-0 truncate text-2xl text-ink-100">{session.user?.handle}</h1>
      <p class="sub mt-2">
        {#if active}
          {langName(lang)} · {levelLabel} · studying
          <span lang={htmlLang(lang)}>{active.name}</span>
        {:else}
          All paths · {levelLabel}
        {/if}
      </p>
    </div>
    <div class="shrink-0 text-center">
      <div class="seal h-14 w-14" role="img" aria-label="Account level {stats?.level ?? 1}">
        <span class="display text-xl leading-none font-bold">{stats?.level ?? 1}</span>
      </div>
      <p class="seal__label" aria-hidden="true">Account</p>
    </div>
  </div>
</header>

{#if haul}
  <HaulPanel
    {haul}
    itemMap={board.itemMap}
    {actionNames}
    busy={engagementBusy}
    onClaim={claimHaulAction}
  />
{/if}

{#if progress.error}
  <div class="banner mt-2" style={accentStyle(ACCENT.brass)} role="alert">
    <p class="banner__text flex-1">Couldn’t load your progress — {progress.error}</p>
    <button type="button" class="btn btn-ghost px-3 py-2 text-xs" onclick={load}>Retry</button>
  </div>
{:else if !stats}
  <p class="banner mt-2 flex items-center gap-2" style={accentStyle(ACCENT.azure)}>
    <Spinner size={16} label="Loading your progress" /> Loading…
  </p>
{:else}
  <div class="lg:grid lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:gap-3">
    <div class="min-w-0">
      {#if rigError}
        <p class="banner mt-2" style={accentStyle(ACCENT.ember)} role="alert">{rigError}</p>
      {/if}

      {#if commission}
        <CommissionCard {commission} busy={engagementBusy} onClaim={claimCommissionAction} />
      {/if}

      <RigList {rigs} {busy} onCancel={cancelRig} />

      <ActivityPanel {days} today={stats?.activity?.today} goal={stats?.dailyGoal} />
    </div>

    <div class="min-w-0">
      <ProgressList {stats} {toGoal} />

      {#if workshop}
        <WorkshopPanel {workshop} busy={engagementBusy} error={workshopError} onBuy={buyWorkshop} />
      {/if}

      <BankStrip coins={bank.coins} kinds={bank.kinds} worn={bank.worn} />
    </div>
  </div>
{/if}

<ConfirmDialog
  open={pendingRig !== null}
  title="Stop rig"
  message={`Stop the ${pendingRig?.actionName ?? 'this'} rig? Its run ends now and frees a slot.`}
  confirmLabel="Stop rig"
  {busy}
  onConfirm={confirmStopRig}
  onCancel={() => (pendingRig = null)}
/>
