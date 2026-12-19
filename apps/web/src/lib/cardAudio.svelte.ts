import { prefetchCardAudio } from './speech'

export function useCardAudioPrefetch(cardId: () => string | undefined): void {
  $effect(() => {
    const id = cardId()
    if (!id) return
    const controller = new AbortController()
    void prefetchCardAudio(id, controller.signal)
    return () => controller.abort()
  })
}
