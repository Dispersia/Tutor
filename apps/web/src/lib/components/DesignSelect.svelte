<script lang="ts">
  export interface SelectOption {
    value: string
    label: string
    disabled?: boolean
  }

  interface Props {
    value: string
    options: SelectOption[]
    onChange: (value: string) => void
    disabled?: boolean
    ariaLabel?: string
  }

  let { value, options, onChange, disabled = false, ariaLabel }: Props = $props()

  let open = $state(false)
  let root = $state<HTMLDivElement | null>(null)
  const selected = $derived(options.find((o) => o.value === value) ?? options[0])

  $effect(() => {
    if (!open) return
    const close = (e: PointerEvent) => {
      if (root && e.target instanceof Node && root.contains(e.target)) return
      open = false
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  })

  function choose(next: string) {
    onChange(next)
    open = false
  }
</script>

<div class="design-select" bind:this={root}>
  <button
    type="button"
    class="design-select__trigger"
    aria-haspopup="listbox"
    aria-expanded={open}
    aria-label={ariaLabel}
    {disabled}
    onclick={() => (open = !open)}
  >
    <span class="truncate">{selected?.label ?? value}</span>
    <span class="design-select__chevron" aria-hidden="true">▾</span>
  </button>
  {#if open}
    <div class="design-select__menu" role="listbox">
      {#each options as option (option.value)}
        <button
          type="button"
          role="option"
          aria-selected={option.value === value}
          class="design-select__option"
          disabled={option.disabled}
          onclick={() => choose(option.value)}
        >
          {option.label}
        </button>
      {/each}
    </div>
  {/if}
</div>
