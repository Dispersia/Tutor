const LINGER_MS = 1000
const GUARD_PX = 112

class TapGuard {
  active = $state(false)
  private timer: ReturnType<typeof setTimeout> | undefined
  private stop: (() => void) | undefined

  arm(ms = LINGER_MS): void {
    if (this.timer) clearTimeout(this.timer)
    if (!this.stop) this.watch()
    this.active = true
    this.timer = setTimeout(() => this.disarm(), ms)
  }

  private watch(): void {
    const block = (e: MouseEvent) => {
      if (!this.active || e.clientY <= window.innerHeight - GUARD_PX) return
      e.preventDefault()
      e.stopPropagation()
    }
    window.addEventListener('click', block, true)
    this.stop = () => window.removeEventListener('click', block, true)
  }

  private disarm(): void {
    this.active = false
    if (this.timer) clearTimeout(this.timer)
    this.timer = undefined
    this.stop?.()
    this.stop = undefined
  }
}

export const tapGuard = new TapGuard()
