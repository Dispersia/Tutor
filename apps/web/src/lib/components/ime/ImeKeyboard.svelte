<script lang="ts">
  import { BACKSPACE, SPACE, type ImeEngine } from '#lib/ime'
  import { haptics } from '#lib/haptics.svelte'

  let {
    engine,
    candidates = [],
    disabled = false,
    onkey,
    onpick,
    onenter,
    onhide,
  }: {
    engine: ImeEngine
    candidates?: string[]
    disabled?: boolean
    onkey: (key: string) => void
    onpick: (candidate: string) => void
    onenter: () => void
    onhide: () => void
  } = $props()

  const ROUND = 'rounded-[0.45rem]'
  const TALL = 'h-[clamp(2.4rem,10.6vw,2.8rem)]'
  const BASE = `flex ${TALL} ${ROUND} touch-none select-none items-center justify-center leading-none disabled:opacity-40`
  const KEY = `${BASE} bg-ink-700 text-[clamp(0.95rem,4.6vw,1.1rem)] text-ink-100 active:bg-ink-500`
  const SPECIAL = `${BASE} bg-ink-600 text-[clamp(0.8rem,3.6vw,0.95rem)] text-ink-100 active:bg-ink-500`
  const SPECIAL_ON = `${BASE} bg-ink-500 text-[clamp(0.8rem,3.6vw,0.95rem)] text-ink-100`
  const ACCENT = `${BASE} bg-azure-400 text-[clamp(0.8rem,3.6vw,0.95rem)] text-ink-950 active:bg-azure-300`
  const HIDE = `flex h-8 w-8 shrink-0 ${ROUND} touch-none select-none items-center justify-center text-ink-300 active:bg-ink-700`
  const ICON = 'h-[1.4rem] w-[1.4rem]'
  const POPUP =
    'pointer-events-none absolute z-10 flex h-11 min-w-11 -translate-x-1/2 -translate-y-full items-center justify-center rounded-[0.5rem] bg-ink-500 px-1 text-[1.35rem] text-ink-100 shadow-lg shadow-black/50'

  let shift = $state(false)
  let page = $state<'letters' | 'symbols'>('letters')
  let box = $state<HTMLElement | null>(null)
  let popup = $state<{ label: string; left: number; top: number } | null>(null)
  let timer: ReturnType<typeof setTimeout> | undefined

  const units = $derived(engine.columns * 2)
  const grid = $derived(`display:grid;grid-template-columns:repeat(${units},minmax(0,1fr));gap:6px`)
  const plain = $derived(page === 'symbols')
  const punctuation = $derived(engine.punctuation ?? null)
  const labels = $derived(engine.punctuationLabels ?? engine.punctuation ?? null)
  const rows = $derived(
    plain
      ? (engine.symbols ?? [])
      : engine.rows.map((row) =>
          row.map((key) => (shift && engine.shift ? (engine.shift[key] ?? key) : key)),
        ),
  )
  const tail = $derived(3 + (punctuation ? 4 : 0) + (plain || !engine.shift ? 3 : 0) + 3)
  const space = $derived(units - tail)

  function padOf(row: string[], last: boolean): number {
    const specials = !plain && last && engine.shift ? 6 : 0
    return Math.max(0, (units - row.length * 2 - specials) / 2)
  }

  function show(target: EventTarget | null, label: string): void {
    if (!(target instanceof HTMLElement) || !box) return
    const key = target.getBoundingClientRect()
    const base = box.getBoundingClientRect()
    popup = {
      label,
      left: key.left - base.left + key.width / 2,
      top: key.top - base.top + 4,
    }
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => (popup = null), 100)
  }

  function tap(event: Event, value: string): void {
    event.preventDefault()
    onkey(value)
  }

  function type(event: Event, value: string): void {
    event.preventDefault()
    show(event.currentTarget, value)
    onkey(value)
  }

  function toggleShift(event: Event): void {
    event.preventDefault()
    haptics.pulse()
    shift = !shift
  }

  function togglePage(event: Event): void {
    event.preventDefault()
    haptics.pulse()
    page = plain ? 'letters' : 'symbols'
  }

  function hideKeys(event: Event): void {
    event.preventDefault()
    haptics.pulse()
    onhide()
  }

  $effect(() => () => {
    if (timer) clearTimeout(timer)
  })
</script>

<div
  bind:this={box}
  class="relative touch-none border-t border-ink-800 bg-ink-900 pt-1 pb-[max(0.5rem,env(safe-area-inset-bottom))] select-none"
>
  <div class="flex items-center gap-1 px-1.5 pb-1">
    <div class="flex flex-1 touch-pan-x items-center gap-1 overflow-x-auto">
      {#each candidates as candidate (candidate)}
        <button
          type="button"
          onclick={() => onpick(candidate)}
          class="shrink-0 touch-manipulation rounded-[0.45rem] bg-ink-700 px-2.5 py-1 text-[0.95rem] text-ink-100 select-none active:bg-ink-500"
          {disabled}
        >
          {candidate}
        </button>
      {/each}
    </div>
    <button type="button" class={HIDE} aria-label="Hide keyboard" onpointerdown={hideKeys}>
      <svg
        class="h-5 w-5"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="m6 9 6 6 6-6" />
      </svg>
    </button>
  </div>

  <div class="space-y-2 px-1.5">
    {#each rows as row, i (i)}
      {@const last = i === rows.length - 1}
      {@const pad = padOf(row, last)}
      <div style={grid}>
        {#if pad > 0}<span style="grid-column: span {pad}"></span>{/if}
        {#if !plain && last && engine.shift}
          <button
            type="button"
            class={shift ? SPECIAL_ON : SPECIAL}
            style="grid-column: span 3"
            aria-label="Shift"
            aria-pressed={shift}
            {disabled}
            onpointerdown={toggleShift}
          >
            <svg
              class={ICON}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="M12 4.5 4.5 12H9v7.5h6V12h4.5z" />
            </svg>
          </button>
        {/if}
        {#each row as key (key)}
          <button
            type="button"
            class={KEY}
            style="grid-column: span 2"
            {disabled}
            onpointerdown={(event) => type(event, key)}
          >
            {key}
          </button>
        {/each}
        {#if !plain && last && engine.shift}
          <button
            type="button"
            class={SPECIAL}
            style="grid-column: span 3"
            aria-label="Backspace"
            {disabled}
            onpointerdown={(event) => tap(event, BACKSPACE)}
          >
            <svg
              class={ICON}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="M20.5 5.5H9.4L3 12l6.4 6.5h11.1z" />
              <path d="m12.6 9.7 4.8 4.6M17.4 9.7l-4.8 4.6" />
            </svg>
          </button>
        {/if}
        {#if pad > 0}<span style="grid-column: span {pad}"></span>{/if}
      </div>
    {/each}

    <div style={grid}>
      <button
        type="button"
        class={SPECIAL}
        style="grid-column: span 3"
        {disabled}
        onpointerdown={togglePage}
      >
        {plain ? (engine.letters ?? 'ABC') : '?123'}
      </button>
      {#if punctuation}
        <button
          type="button"
          class={SPECIAL}
          style="grid-column: span 2"
          {disabled}
          onpointerdown={(event) => type(event, punctuation[0])}
        >
          {labels?.[0]}
        </button>
      {/if}
      <button
        type="button"
        class={KEY}
        style="grid-column: span {space}"
        aria-label="Space"
        {disabled}
        onpointerdown={(event) => tap(event, SPACE)}
      >
        {engine.label}
      </button>
      {#if punctuation}
        <button
          type="button"
          class={SPECIAL}
          style="grid-column: span 2"
          {disabled}
          onpointerdown={(event) => type(event, punctuation[1])}
        >
          {labels?.[1]}
        </button>
      {/if}
      {#if plain || !engine.shift}
        <button
          type="button"
          class={SPECIAL}
          style="grid-column: span 3"
          aria-label="Backspace"
          {disabled}
          onpointerdown={(event) => tap(event, BACKSPACE)}
        >
          <svg
            class={ICON}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M20.5 5.5H9.4L3 12l6.4 6.5h11.1z" />
            <path d="m12.6 9.7 4.8 4.6M17.4 9.7l-4.8 4.6" />
          </svg>
        </button>
      {/if}
      <button
        type="button"
        class={ACCENT}
        style="grid-column: span 3"
        aria-label="Enter"
        {disabled}
        onpointerdown={onenter}
      >
        <svg
          class={ICON}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M19 5v7H6" />
          <path d="m10 8-4 4 4 4" />
        </svg>
      </button>
    </div>
  </div>

  {#if popup}
    <div class={POPUP} style="left:{popup.left}px; top:{popup.top}px">
      {popup.label}
    </div>
  {/if}
</div>
