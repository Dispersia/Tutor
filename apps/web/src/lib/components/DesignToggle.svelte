<script lang="ts">
  interface Props {
    checked: boolean
    label: string
    onToggle: (checked: boolean) => void
    disabled?: boolean
  }

  let { checked, label, onToggle, disabled = false }: Props = $props()
</script>

<button
  type="button"
  role="switch"
  aria-checked={checked}
  {disabled}
  class="design-toggle"
  onclick={() => onToggle(!checked)}
>
  <span class="design-toggle__box" aria-hidden="true">{checked ? '✓' : ''}</span>
  <span>{label}</span>
</button>
