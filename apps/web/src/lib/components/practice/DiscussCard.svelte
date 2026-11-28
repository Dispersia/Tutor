<script lang="ts">
  import { onDestroy } from 'svelte'
  import { streamChat } from '#lib/chat'
  import { activeDeckOf } from '#lib/activeDeck.svelte'
  import { ACCENT, accentStyle } from '#lib/theme'
  import { typingAttrs } from '#lib/lang'
  import Icon from '#lib/components/Icon.svelte'
  import Spinner from '#lib/components/Spinner.svelte'

  interface Props {
    cardId: string
  }

  interface Turn {
    id: string
    role: 'user' | 'assistant'
    text: string
  }

  let { cardId }: Props = $props()

  const lang = $derived(activeDeckOf()?.targetLang)

  let open = $state(false)
  let input = $state('')
  let busy = $state(false)
  let error = $state('')
  let sessionId = $state<string | null>(null)
  let turns = $state<Turn[]>([])
  let list: HTMLDivElement | null = $state(null)
  let stream: AbortController | null = null

  onDestroy(() => stream?.abort())

  function toggle() {
    open = !open
    if (open) queueMicrotask(() => list?.focus())
  }

  function scrollDown() {
    queueMicrotask(() => list?.scrollTo({ top: list.scrollHeight, behavior: 'smooth' }))
  }

  function appendTurn(role: Turn['role'], text: string): Turn {
    const turn: Turn = { id: crypto.randomUUID(), role, text }
    turns = [...turns, turn]
    scrollDown()
    return turn
  }

  function patchText(id: string, delta: string) {
    turns = turns.map((t) => (t.id === id ? { ...t, text: t.text + delta } : t))
    scrollDown()
  }

  async function runStream(text: string, replyId: string) {
    const ctl = (stream = new AbortController())
    const onSession = (id: string) => (sessionId = id)
    const onDelta = (delta: string) => patchText(replyId, delta)
    try {
      const body = { sessionId: sessionId ?? undefined, cardId, text, role: 'conversation' }
      await streamChat(body, { onSession, onDelta }, ctl.signal)
    } catch (e) {
      if (!ctl.signal.aborted) error = (e as Error).message
    } finally {
      busy = false
    }
  }

  async function send() {
    const text = input.trim()
    if (!text || busy) return
    input = ''
    error = ''
    busy = true
    appendTurn('user', text)
    const reply = appendTurn('assistant', '')
    await runStream(text, reply.id)
  }

  function onKey(e: KeyboardEvent) {
    if (e.key !== 'Enter' || e.shiftKey || e.repeat || e.isComposing) return
    e.preventDefault()
    void send()
  }
</script>

<div class="mt-4">
  <button
    type="button"
    onclick={toggle}
    aria-expanded={open}
    class="btn btn-ghost w-full py-2.5 text-sm"
  >
    <Icon name="chat" size={15} />
    {open ? 'Hide' : 'Ask about this card'}
  </button>

  {#if open}
    <div class="panel mt-2 flex flex-col gap-2 p-3" style={accentStyle(ACCENT.azure)}>
      {#if turns.length === 0}
        <p class="px-1 text-xs text-ink-400">
          The tutor knows this card. Ask anything to go deeper on the point.
        </p>
      {/if}
      <div
        bind:this={list}
        tabindex="-1"
        class="flex max-h-80 flex-col gap-2 overflow-y-auto outline-none"
      >
        {#each turns as turn (turn.id)}
          <div class={turn.role === 'user' ? 'flex justify-end' : 'flex justify-start'}>
            <p
              class="max-w-[85%] rounded-[10px] px-3 py-2 text-sm leading-relaxed break-words whitespace-pre-wrap {turn.role ===
              'user'
                ? 'bg-seal-400 text-ink-950'
                : 'border border-ink-700 bg-ink-900 text-ink-100'}"
            >
              {#if turn.role === 'assistant' && !turn.text && busy}
                <Spinner size={13} label="Thinking" />
              {:else}{turn.text}{/if}
            </p>
          </div>
        {/each}
      </div>
      {#if error}
        <p class="text-xs text-ember-300">{error}</p>
      {/if}
      <div class="flex items-end gap-2">
        <textarea
          bind:value={input}
          onkeydown={onKey}
          {...typingAttrs(lang)}
          rows="1"
          placeholder="Ask about this card…"
          class="field max-h-32 flex-1 resize-none"
        ></textarea>
        <button
          type="button"
          onclick={send}
          disabled={busy || !input.trim()}
          class="btn btn-primary px-4 py-2.5"
        >
          {#if busy}<Spinner size={14} label="Thinking" />{:else}Send{/if}
        </button>
      </div>
    </div>
  {/if}
</div>
