<script lang="ts">
  import { accentStyle } from '#lib/theme'
  import { ACCENT } from '#lib/theme'
  import Spinner from '#lib/components/Spinner.svelte'
  import type { ModelInfo } from '#lib/types'

  interface Props {
    keyStatus: 'user' | 'server' | false
    keyInput: string
    model: string
    modelDefault: string
    genModel: string
    genDefault: string
    models: ModelInfo[]
    modelsLoading: boolean
    onSave: () => void
  }

  let {
    keyStatus,
    keyInput = $bindable(),
    model = $bindable(),
    modelDefault,
    genModel = $bindable(),
    genDefault,
    models,
    modelsLoading,
    onSave,
  }: Props = $props()
</script>

<section class="mb-2 panel panel-accent p-3" style={accentStyle(ACCENT.azure)}>
  <h2 class="display text-sm text-ink-100">OpenRouter</h2>
  <p class="mt-1 text-xs text-ink-400">
    Status:
    {#if keyStatus === 'user'}<span class="text-jade-400">using your own key</span>
    {:else if keyStatus === 'server'}<span class="text-brass-400">using the server's key</span>
    {:else}<span class="text-ember-400">not set — chat is disabled</span>{/if}
  </p>
  <div class="mt-2 flex gap-2">
    <label class="sr-only" for="openrouter-key">OpenRouter API key</label>
    <input
      id="openrouter-key"
      type="password"
      bind:value={keyInput}
      placeholder={keyStatus === 'user' ? 'Replace key…' : 'sk-or-…'}
      class="field flex-1"
    />
  </div>
  <label class="mt-2 block">
    <span class="mb-1 block text-xs text-ink-400">Model</span>
    <input list="models" bind:value={model} placeholder="model id" class="field" />
  </label>
  <label class="mt-2 block">
    <span class="mb-1 block text-xs text-ink-400">Model for card generation — optional</span>
    <input list="models" bind:value={genModel} placeholder={genDefault} class="field" />
  </label>
  <p class="mt-1 text-xs text-ink-400">
    Writes the cards and checks them before they are stored. Empty uses the model above.
  </p>
  {#if modelsLoading}
    <p class="mt-2 flex items-center gap-2 text-xs text-ink-400">
      <Spinner size={12} label="Loading the model catalog" /> Loading the model catalog…
    </p>
  {/if}
  <datalist id="models">
    {#each models as m (m.id)}<option value={m.id}>{m.name}</option>{/each}
  </datalist>
  <div class="mt-2 flex items-center justify-between">
    <button onclick={onSave} class="btn btn-ghost px-3 py-2 text-xs">Save</button>
    <button onclick={() => (model = modelDefault)} class="link link-btn text-xs"
      >reset to default</button
    >
  </div>
</section>
