<script lang="ts">
  import { onMount } from 'svelte'
  import { api } from '#lib/api'
  import { toast } from '#lib/toast.svelte'
  import { accentStyle, ACCENT } from '#lib/theme'

  let enabled = $state(false)
  let saving = $state(false)

  onMount(async () => {
    try {
      const reply = await api<{ strictTone?: boolean }>('/api/settings')
      enabled = reply.strictTone === true
    } catch {
      toast('Could not load your tone setting', 'error')
    }
  })

  async function toggle(value: boolean) {
    if (saving) return
    saving = true
    enabled = value
    try {
      await api('/api/settings', { method: 'PUT', body: JSON.stringify({ strictTone: value }) })
      toast(value ? 'Tones required' : 'Tones optional')
    } catch (e) {
      enabled = !value
      toast((e as Error).message, 'error')
    } finally {
      saving = false
    }
  }
</script>

<section class="mb-2 panel panel-accent p-3" style={accentStyle(ACCENT.azure)}>
  <h2 class="display text-sm text-ink-100">Mandarin tones</h2>
  <p class="mt-1 text-xs text-ink-400">
    When on, the zhuyin keyboard converts a reading to characters only after you type its tone. A
    bare syllable stays zhuyin until the tone is added, so you have to recall the tone. When off,
    toneless readings convert as well.
  </p>
  <label class="mt-2 flex min-h-11 items-center justify-between gap-2.5 py-1">
    <span class="text-sm">Require tones</span>
    <input
      type="checkbox"
      checked={enabled}
      disabled={saving}
      onchange={(e) => toggle(e.currentTarget.checked)}
      class="h-4 w-4 accent-seal-400"
    />
  </label>
</section>
