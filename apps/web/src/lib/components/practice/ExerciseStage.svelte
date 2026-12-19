<script lang="ts">
  import { componentFor } from '#lib/components/exercises'
  import Icon from '#lib/components/Icon.svelte'
  import Spinner from '#lib/components/Spinner.svelte'
  import type { Instance } from '#lib/exercises'
  import { ACCENT } from '#lib/theme'

  interface Props {
    instance: Instance
    busy: boolean
    needsSpeech: boolean
    speechWarm: 'idle' | 'warming' | 'ready' | 'error'
    onsubmit: (answer: unknown) => void
    onspeak: (blob: Blob) => void
    onQuiet: (enabled: boolean) => void
  }

  let { instance, busy, needsSpeech, speechWarm, onsubmit, onspeak, onQuiet }: Props = $props()

  const Comp = $derived(componentFor(instance.exerciseId))
  const warmTone = $derived(speechWarm === 'error' ? 'text-ember-300' : 'text-ink-400')
</script>

<div class="panel relative p-3">
  {#if needsSpeech}
    <div
      class="pointer-events-none absolute inset-x-5 top-1 z-20 flex h-4 items-center gap-2 overflow-hidden text-xs {warmTone}"
      aria-live="polite"
    >
      {#if speechWarm === 'error'}
        <span class="min-w-0 truncate">Speech model didn’t start — audio may be unavailable.</span>
      {:else if speechWarm !== 'ready'}
        <Spinner size={12} label="Starting the speech model" />
        <span class="min-w-0 truncate">Starting the speech model…</span>
      {/if}
    </div>
  {/if}
  <Comp {instance} {busy} {onsubmit} {onspeak} />
  {#if instance.modality === 'voice'}
    <button
      type="button"
      onclick={() => onQuiet(true)}
      class="btn btn-ghost mt-2 w-full py-2 text-xs"
      title="Hide listen/speak cards for 15 minutes"
    >
      <Icon name="mute" size={13} /> I can’t speak or listen right now — hide these for 15 min
    </button>
  {/if}
  {#if busy}
    <div
      class="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2.5 bg-ink-850"
      style="--accent: {ACCENT.azure}"
      aria-busy="true"
    >
      <Spinner size={32} label="Checking your answer" />
      <p class="text-sm text-ink-400">Checking your answer…</p>
    </div>
  {/if}
</div>
