import { api } from './api'
import { toast } from './toast.svelte'

class DrawingState {
  enabled = $state(false)
  active = $state(false)
  private loading: Promise<void> | null = null
  private reported = false

  async ensure(): Promise<void> {
    if (!this.loading) this.loading = this.load()
    return this.loading
  }

  private async load(): Promise<void> {
    try {
      const reply = await api<{ drawing?: boolean }>('/api/settings')
      this.enabled = reply.drawing === true
      this.reported = false
    } catch {
      this.loading = null
      if (!this.reported) {
        this.reported = true
        toast('Could not load your drawing setting', 'error')
      }
    }
  }

  setEnabled(value: boolean): void {
    this.enabled = value
    if (!value) this.active = false
  }

  toggleActive(): void {
    if (!this.enabled) return
    this.active = !this.active
  }
}

export const drawing = new DrawingState()
