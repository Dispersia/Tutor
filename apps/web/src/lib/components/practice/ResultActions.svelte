<script lang="ts">
  import Icon from '#lib/components/Icon.svelte'
  import Spinner from '#lib/components/Spinner.svelte'
  import DiscussCard from '#lib/components/practice/DiscussCard.svelte'

  interface Props {
    canRetry: boolean
    lessonCompleted: boolean
    nextLessonId: string | undefined
    nextLessonTitle: string
    advancing: boolean
    cardId?: string
    onRetry: () => void
    onNext: () => void
  }

  let {
    canRetry,
    lessonCompleted,
    nextLessonId,
    nextLessonTitle,
    advancing,
    cardId,
    onRetry,
    onNext,
  }: Props = $props()
</script>

{#if canRetry}
  <div class="mt-4 flex flex-col gap-2">
    <button onclick={onRetry} class="btn btn-primary w-full py-3">
      <Icon name="mic" size={15} /> Try again
    </button>
    <button onclick={onNext} disabled={advancing} class="btn btn-ghost w-full py-3">
      {#if advancing}<Spinner size={15} label="Loading the next step" />
      {:else if lessonCompleted && nextLessonId}Next lesson →
        {nextLessonTitle ? ` ${nextLessonTitle}` : ''}
      {:else}Next →{/if}
    </button>
  </div>
{:else if lessonCompleted && nextLessonId}
  <button onclick={onNext} disabled={advancing} class="btn btn-primary mt-4 w-full py-3">
    {#if advancing}<Spinner size={15} label="Loading the next lesson" />{:else}Next lesson →
      {nextLessonTitle ? ` ${nextLessonTitle}` : ''}{/if}
  </button>
{:else if !lessonCompleted}
  <button onclick={onNext} disabled={advancing} class="btn btn-primary mt-4 w-full py-3">
    {#if advancing}<Spinner size={15} label="Loading the next card" />{:else}Next →{/if}
  </button>
{/if}
{#if cardId}
  <DiscussCard {cardId} />
{/if}
