<script lang="ts">
  import { onMount, untrack } from 'svelte'
  import { typingAttrs } from '#lib/lang'
  import { haptics } from '#lib/haptics.svelte'
  import { tapGuard } from '#lib/tapGuard.svelte'
  import { BACKSPACE, ENTER, SPACE, display, emptyState, imeFor, type ImeState } from '#lib/ime'
  import ImeKeyboard from './ImeKeyboard.svelte'

  let {
    value = $bindable(''),
    lang,
    variant,
    placeholder = 'Type your answer…',
    rows = 0,
    enter = 'go',
    disabled = false,
    onkeydown,
  }: {
    value?: string
    lang?: string
    variant?: string
    placeholder?: string
    rows?: number
    enter?: 'go' | 'done' | 'next'
    disabled?: boolean
    onkeydown?: (event: KeyboardEvent) => void
  } = $props()

  const engine = $derived(imeFor(lang, { variant }))
  const attrs = $derived(typingAttrs(lang, { enter }))
  let store = $state<{ id: string; ime: ImeState } | null>(null)
  let touch = $state(false)
  let enabled = $state(true)
  let showKeys = $state(false)
  let height = $state(0)
  let peak = $state(0)
  let timer: ReturnType<typeof setTimeout> | undefined
  let wasOpen = false
  let field = $state<HTMLInputElement | null>(null)
  const composition = $derived(
    engine && store?.id === engine.id ? store.ime : (engine?.initial() ?? emptyState()),
  )
  const on = $derived(Boolean(engine) && enabled)
  const driven = $derived(Boolean(engine && enabled && (showKeys || Boolean(engine.physical))))
  const gap = 24

  onMount(() => {
    touch = window.matchMedia('(pointer: coarse)').matches
    showKeys = touch
    void haptics.ensure()
  })

  $effect(() => {
    if (driven) value = display(composition)
  })

  $effect(() => {
    if (!showKeys) {
      untrack(() => (peak = 0))
      return
    }
    if (height === 0) return
    const want = height + gap
    untrack(() => {
      if (want > peak) peak = want
    })
  })

  $effect(() => {
    if (typeof document === 'undefined') return
    const spacer = document.createElement('div')
    spacer.setAttribute('aria-hidden', 'true')
    spacer.style.height = showKeys ? `${peak}px` : '0px'
    document.body.appendChild(spacer)
    return () => spacer.remove()
  })

  $effect(() => {
    if (showKeys) {
      wasOpen = true
      return
    }
    if (wasOpen) {
      wasOpen = false
      window.scrollTo({ top: document.documentElement.scrollHeight })
    }
  })

  $effect(() => {
    if (!showKeys || !field || height === 0) return
    const frame = requestAnimationFrame(() => reveal(height))
    return () => cancelAnimationFrame(frame)
  })

  $effect(() => {
    const busy = disabled
    untrack(() => {
      if (busy) close()
    })
  })

  $effect(() => {
    const state = composition
    if (!driven || !field || !state.tail) return
    const at = caretIndex(state)
    if (field.selectionStart !== at || field.selectionEnd !== at) field.setSelectionRange(at, at)
  })

  function close() {
    if (!showKeys) return
    showKeys = false
    tapGuard.arm()
  }

  function open() {
    if (!engine || disabled || showKeys) return
    showKeys = true
  }

  function reveal(covered: number) {
    if (!field) return
    const limit = window.innerHeight - covered - gap
    const rect = field.getBoundingClientRect()
    if (rect.bottom <= limit) return
    window.scrollBy({ top: rect.bottom - limit, behavior: 'smooth' })
  }

  function press(key: string) {
    const current = engine
    if (!current || disabled) return
    haptics.pulse()
    store = { id: current.id, ime: current.press(composition, key) }
    schedule(current)
  }

  function pick(candidate: string) {
    const current = engine
    if (!current) return
    haptics.pulse()
    const ime = {
      value: composition.value + candidate,
      preedit: '',
      buffer: '',
      tail: composition.tail,
      candidates: [],
    }
    store = { id: current.id, ime }
  }

  function caretIndex(state: ImeState): number {
    return state.value.length + state.preedit.length + state.buffer.length
  }

  function splitAt(state: ImeState, at: number): ImeState {
    const text = display(state)
    const pos = Math.max(0, Math.min(at, text.length))
    return {
      ...state,
      value: text.slice(0, pos),
      preedit: '',
      buffer: '',
      tail: text.slice(pos),
      candidates: [],
    }
  }

  function syncCaret() {
    const current = engine
    if (!current || disabled || !field) return
    const pos = field.selectionStart
    if (pos === null || pos === caretIndex(composition)) return
    const state = composition
    const base = state.preedit || state.buffer ? current.press(state, ENTER) : state
    store = { id: current.id, ime: splitAt(base, pos) }
  }

  function hide() {
    close()
    if (touch) enabled = false
  }

  function onPhysical(e: KeyboardEvent) {
    if (!driven || !engine || e.metaKey || e.ctrlKey || e.altKey) return
    if (e.isComposing || e.keyCode === 229) return
    if (e.key === 'Backspace') return consume(e, BACKSPACE)
    if (e.key === 'Enter') return enterAction(e)
    if (e.key === ' ') return consume(e, SPACE)
    if (e.key.length !== 1) return
    let symbol = engine.physical?.[e.key.toLowerCase()]
    if (symbol && e.shiftKey && engine.shift?.[symbol]) symbol = engine.shift[symbol]
    if (symbol) return consume(e, symbol)
    if (engine.symbols?.flat().includes(e.key)) consume(e, e.key)
  }

  function enterAction(e?: Event) {
    if (composition.preedit || composition.candidates.length) {
      e?.preventDefault()
      return press(ENTER)
    }
    const form =
      e?.currentTarget instanceof HTMLElement
        ? e.currentTarget.closest('form')
        : (field?.closest('form') ?? null)
    if (!form) return
    e?.preventDefault()
    haptics.pulse()
    close()
    form.requestSubmit()
  }

  function consume(e: KeyboardEvent, key: string) {
    e.preventDefault()
    press(key)
  }

  function schedule(current: NonNullable<typeof engine>) {
    if (timer) clearTimeout(timer)
    if (!current.lookup || !composition.preedit.trim()) return
    const snapshot = { ...composition }
    timer = setTimeout(async () => {
      const list = await current.lookup!(snapshot)
      if (composition.preedit !== snapshot.preedit) return
      store = { id: current.id, ime: { ...composition, candidates: list } }
    }, 120)
  }
</script>

{#if driven}
  <input
    readonly
    inputmode="none"
    value={display(composition)}
    bind:this={field}
    onkeydown={onPhysical}
    onpointerdown={open}
    onpointerup={syncCaret}
    onfocus={open}
    onclick={syncCaret}
    class="field touch-manipulation text-lg"
    aria-label={placeholder}
    {placeholder}
  />
{:else if rows}
  <textarea
    bind:value
    {...attrs}
    {placeholder}
    {rows}
    {disabled}
    {onkeydown}
    aria-label={placeholder}
    class="field"
  ></textarea>
{:else}
  <input
    bind:value
    {...attrs}
    {placeholder}
    {disabled}
    {onkeydown}
    aria-label={placeholder}
    class="field text-lg"
  />
{/if}

{#if engine && on && showKeys}
  <div
    class="fixed inset-x-0 bottom-0 z-50 pb-[env(safe-area-inset-bottom)]"
    bind:clientHeight={height}
  >
    <ImeKeyboard
      {engine}
      candidates={composition.candidates}
      {disabled}
      onkey={press}
      onpick={pick}
      onenter={enterAction}
      onhide={hide}
    />
  </div>
{/if}

{#if engine && (!on || !showKeys)}
  <div class="flex gap-3">
    <button
      type="button"
      class="link link-btn text-xs"
      onclick={() => {
        enabled = true
        showKeys = true
      }}
    >
      {engine.label} keyboard
    </button>
    {#if on}
      <button type="button" class="link link-btn text-xs" onclick={() => (enabled = false)}>
        system keyboard
      </button>
    {/if}
  </div>
{/if}
