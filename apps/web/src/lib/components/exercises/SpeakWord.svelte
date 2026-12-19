<script lang="ts">
  import { onDestroy } from 'svelte'
  import type { Instance } from '#lib/exercises'
  import type { PitchContour } from '#lib/types'
  import { useCardAudioPrefetch } from '#lib/cardAudio.svelte'
  import { typingAttrs } from '#lib/lang'
  import { Recorder, micSupported, MIN_CLIP_MS } from '#lib/recorder'
  import { speak, speakCard, stopAudio, transcribe } from '#lib/speech'
  import { speechOpts } from '#lib/voices'
  import { MIC_NO_SPEECH, MIC_TOO_QUICK, micUnavailable } from '#lib/components/micCopy'
  import { ACCENT } from '#lib/theme'
  import CharCell from '../CharCell.svelte'
  import Icon from '../Icon.svelte'
  import Spinner from '../Spinner.svelte'

  let {
    instance,
    busy = false,
    onsubmit,
    onspeak,
  }: {
    instance: Instance
    busy?: boolean
    onsubmit: (answer: string) => void
    onspeak?: (audio: Blob) => void
  } = $props()

  const recorder = new Recorder()
  onDestroy(() => recorder.dispose())
  const cardId = $derived(instance.cardId)
  useCardAudioPrefetch(() => cardId)
  const target = $derived((instance.data.target as string) ?? '')
  const reading = $derived((instance.data.reading as string) ?? '')
  const lang = $derived((instance.data.readingLang as string) ?? '')
  const furigana = $derived(instance.data.furigana as { base: string; ruby?: string }[] | undefined)
  const pitch = $derived(instance.data.pitch as PitchContour | undefined)
  const language = $derived((instance.data.language as string) ?? undefined)
  const canMic = micSupported()

  let recording = $state(false)
  let working = $state(false)
  let err = $state('')

  async function hear() {
    err = ''
    try {
      if (cardId) {
        try {
          await speakCard(cardId)
          return
        } catch {}
      }
      await speak(target, speechOpts(language))
    } catch (e) {
      err = (e as Error).message
    }
  }

  async function record() {
    err = ''
    if (recording) {
      recording = false
      await finishRecording()
      return
    }
    await startRecording()
  }

  async function startRecording() {
    stopAudio()
    try {
      await recorder.start()
      recording = true
    } catch (e) {
      err = micUnavailable(e)
    }
  }

  async function finishRecording() {
    const take = await recorder.stop()
    if (take.durationMs < MIN_CLIP_MS) {
      err = MIC_TOO_QUICK
      return
    }
    if (!take.blob) {
      err = MIC_NO_SPEECH
      return
    }
    if (onspeak) {
      onspeak(take.blob)
      return
    }
    await gradeBlob(take.blob)
  }

  async function gradeBlob(blob: Blob) {
    working = true
    try {
      const text = await transcribe(blob, language)
      if (text.trim()) onsubmit(text.trim())
      else err = MIC_NO_SPEECH
    } catch (e) {
      err = (e as Error).message
    } finally {
      working = false
    }
  }
</script>

<div class="space-y-4">
  <p class="text-lg leading-snug">{instance.prompt}</p>
  <div class="flex justify-center py-2">
    <CharCell
      word={target}
      {reading}
      {lang}
      {furigana}
      {pitch}
      size="lg"
      wordish={target.length > 1}
      accent={ACCENT.azure}
    />
  </div>

  <div class="flex gap-2">
    <button type="button" onclick={hear} class="btn btn-ghost flex-1 gap-1.5 py-3"
      ><Icon name="sound" size={15} /> Hear it</button
    >
    {#if canMic}
      <button
        type="button"
        onclick={record}
        disabled={busy || working}
        aria-pressed={recording}
        class="btn flex-1 gap-1.5 py-3 {recording
          ? 'recording border-ember-500 bg-ember-500 text-ink-950'
          : 'btn-primary'}"
      >
        {#if working}<Spinner size={15} label="Transcribing your voice" cls="my-0.5" /> Transcribing…
        {:else if busy}<Spinner size={15} label="Checking your answer" cls="my-0.5" /> Checking…
        {:else if recording}■ Stop &amp; check{:else}<Icon name="mic" size={15} /> Say it{/if}
      </button>
    {/if}
  </div>
  {#if err}<p class="text-xs text-ember-300">{err}</p>{/if}
  {#if !canMic}
    <form
      onsubmit={(e) => {
        e.preventDefault()
        const v = (e.currentTarget as HTMLFormElement).querySelector('input')?.value ?? ''
        if (v.trim()) onsubmit(v.trim())
      }}
      class="flex gap-2"
    >
      <input
        placeholder="No mic here — type it instead"
        {...typingAttrs(language)}
        class="field flex-1"
      />
      <button class="btn btn-primary px-3 py-2 text-xs" disabled={busy} data-enter-action>
        {#if busy}<Spinner size={14} label="Checking your answer" /> Checking…{:else}Check{/if}
      </button>
    </form>
  {/if}
</div>
