<script lang="ts">
  import { onMount } from 'svelte'
  import { api } from '#lib/api'
  import { drawing } from '#lib/drawing.svelte'
  import { toast } from '#lib/toast.svelte'
  import { accentStyle, ACCENT } from '#lib/theme'

  let saving = $state(false)

  onMount(() => void drawing.ensure())

  async function toggle(value: boolean) {
    if (saving) return
    saving = true
    drawing.setEnabled(value)
    try {
      await api('/api/settings', { method: 'PUT', body: JSON.stringify({ drawing: value }) })
      toast(value ? 'Drawing enabled' : 'Drawing disabled')
    } catch (e) {
      drawing.setEnabled(!value)
      toast((e as Error).message, 'error')
    } finally {
      saving = false
    }
  }
</script>

<section class="mb-2 panel panel-accent p-3" style={accentStyle(ACCENT.violet)}>
  <h2 class="display text-sm text-ink-100">Drawing</h2>
  <p class="mt-1 text-xs text-ink-400">
    Adds a pencil button next to your profile. Tap it to open a blank canvas over the screen and
    draw with your finger or stylus. Closing the canvas clears it.
  </p>
  <label class="mt-2 flex min-h-11 items-center justify-between gap-2.5 py-1">
    <span class="text-sm">Enable drawing</span>
    <input
      type="checkbox"
      checked={drawing.enabled}
      disabled={saving}
      onchange={(e) => toggle(e.currentTarget.checked)}
      class="h-4 w-4 accent-seal-400"
    />
  </label>
</section>
