<script lang="ts">
  import { href } from '#lib/paths'
  import { page } from '$app/state'
  import { goto } from '$app/navigation'
  import { ACCENT } from '#lib/theme'
  import type { Message } from '#lib/types'
  import Spinner from '#lib/components/Spinner.svelte'
  import { cachedResource } from '#lib/resource.svelte'

  const id = $derived(page.params.id)
  const conversation = cachedResource<{ messages: Message[] }>(() =>
    id ? `/api/sessions/${id}` : undefined,
  )
  const messages = $derived((conversation.data?.messages ?? []).filter((m) => m.role !== 'system'))
</script>

<div class="flex items-center gap-2.5 border-b border-ink-700 pt-2 pb-2 lg:mx-auto lg:max-w-3xl">
  <button onclick={() => goto(href('/history'))} class="link link-btn shrink-0 text-sm"
    >← Back</button
  >
  <h1 class="display truncate text-lg text-ink-100">Conversation</h1>
</div>

{#if conversation.loading}
  <p
    class="banner mt-2 flex items-center gap-2 lg:mx-auto lg:max-w-3xl"
    style="--accent: {ACCENT.azure}"
  >
    <Spinner size={14} label="Loading the conversation" /> Loading…
  </p>
{:else if conversation.error}
  <p class="banner mt-2 lg:mx-auto lg:max-w-3xl" style="--accent: {ACCENT.ember}" role="alert">
    {conversation.error}
  </p>
{:else if messages.length === 0}
  <p class="empty mt-2 lg:mx-auto lg:max-w-3xl">This conversation has no messages yet.</p>
{:else}
  <div class="space-y-2 pb-3 lg:mx-auto lg:max-w-3xl">
    {#each messages as m (m.id)}
      <div class={m.role === 'user' ? 'flex justify-end' : 'flex justify-start'}>
        <div
          class="max-w-[85%] break-words rounded-[12px] px-3 py-2 text-base whitespace-pre-wrap {m.role ===
          'user'
            ? 'bg-seal-400 text-ink-950'
            : 'border border-ink-700 bg-ink-900 text-ink-100'}"
        >
          {m.text}
        </div>
      </div>
    {/each}
  </div>
{/if}
