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

  const KEY =
    'flex h-11 touch-none select-none items-center justify-center rounded-[6px] border border-white/20 bg-ink-850 text-lg text-ink-100 active:bg-ink-700 disabled:opacity-40'
  const SPECIAL =
    'flex h-11 touch-none select-none items-center justify-center rounded-[6px] border border-white/20 text-sm text-ink-300 active:bg-ink-700 disabled:opacity-40'
  const HIDE =
    'flex h-9 w-9 shrink-0 touch-none select-none items-center justify-center rounded-[6px] border border-white/20 text-sm text-ink-300 active:bg-ink-700'

  let shift = $state(false)
  let page = $state<'letters' | 'symbols'>('letters')

  const units = $derived(engine.columns * 2)
  const grid = $derived(`display:grid;grid-template-columns:repeat(${units},minmax(0,1fr));gap:4px`)
  const plain = $derived(page === 'symbols')
  const rows = $derived(
    plain
      ? (engine.symbols ?? [])
      : engine.rows.map((row) =>
          row.map((key) => (shift && engine.shift ? (engine.shift[key] ?? key) : key)),
        ),
  )
  const space = $derived(units - (plain || !engine.shift ? 9 : 6))

  function padOf(row: string[], last: boolean): number {
    const specials = !plain && last && engine.shift ? 6 : 0
    return Math.max(0, (units - row.length * 2 - specials) / 2)
  }

  function toggleShift(): void {
    haptics.pulse()
    shift = !shift
  }

  function togglePage(): void {
    haptics.pulse()
    page = plain ? 'letters' : 'symbols'
  }

  function hideKeys(): void {
    haptics.pulse()
    onhide()
  }
</script>

<div class="touch-manipulation border-t border-ink-700 bg-ink-900 pt-1.5 pb-4 select-none">
  <div class="flex items-center gap-1.5 px-1.5 pb-1.5">
    <div class="flex flex-1 items-center gap-1.5 overflow-x-auto">
      {#each candidates as candidate (candidate)}
        <button
          type="button"
          onclick={() => onpick(candidate)}
          class="shrink-0 touch-manipulation rounded-[8px] bg-ink-850 px-3 py-1.5 text-base text-ink-50 select-none active:bg-ink-700"
          {disabled}
        >
          {candidate}
        </button>
      {/each}
    </div>
    <button type="button" class={HIDE} aria-label="Hide keyboard" onpointerdown={hideKeys}>
      ⌄
    </button>
  </div>

  <div class="space-y-1 px-1.5">
    {#each rows as row, i (i)}
      {@const last = i === rows.length - 1}
      {@const pad = padOf(row, last)}
      <div style={grid}>
        {#if pad > 0}<span style="grid-column: span {pad}"></span>{/if}
        {#if !plain && last && engine.shift}
          <button
            type="button"
            class="{SPECIAL} {shift ? 'bg-ink-700' : 'bg-ink-800'}"
            style="grid-column: span 3"
            aria-pressed={shift}
            {disabled}
            onpointerdown={toggleShift}
          >
            ⇧
          </button>
        {/if}
        {#each row as key (key)}
          <button
            type="button"
            class={KEY}
            style="grid-column: span 2"
            {disabled}
            onpointerdown={() => onkey(key)}
          >
            {key}
          </button>
        {/each}
        {#if !plain && last && engine.shift}
          <button
            type="button"
            class="{SPECIAL} bg-ink-800"
            style="grid-column: span 3"
            aria-label="Backspace"
            {disabled}
            onpointerdown={() => onkey(BACKSPACE)}
          >
            ⌫
          </button>
        {/if}
        {#if pad > 0}<span style="grid-column: span {pad}"></span>{/if}
      </div>
    {/each}

    <div style={grid}>
      <button
        type="button"
        class="{SPECIAL} bg-ink-800"
        style="grid-column: span 3"
        {disabled}
        onpointerdown={togglePage}
      >
        {plain ? (engine.letters ?? 'ABC') : '?123'}
      </button>
      <button
        type="button"
        class={KEY}
        style="grid-column: span {space}"
        {disabled}
        onpointerdown={() => onkey(SPACE)}
      >
        space
      </button>
      {#if plain || !engine.shift}
        <button
          type="button"
          class="{SPECIAL} bg-ink-800"
          style="grid-column: span 3"
          aria-label="Backspace"
          {disabled}
          onpointerdown={() => onkey(BACKSPACE)}
        >
          ⌫
        </button>
      {/if}
      <button
        type="button"
        class="{SPECIAL} bg-ink-800"
        style="grid-column: span 3"
        aria-label="Enter"
        {disabled}
        onpointerdown={onenter}
      >
        ↵
      </button>
    </div>
  </div>
</div>
