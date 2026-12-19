<script lang="ts">
  interface Props {
    value: number
    min: number
    max?: number
    step?: number
    onChange: (value: number) => void
    ariaLabel?: string
  }

  let {
    value,
    min,
    max = Number.POSITIVE_INFINITY,
    step = 10,
    onChange,
    ariaLabel,
  }: Props = $props()

  function change(next: number) {
    onChange(Math.max(min, Math.min(max, next)))
  }
</script>

<div class="design-stepper" role="group" aria-label={ariaLabel}>
  <button
    type="button"
    class="design-stepper__btn"
    aria-label="Decrease"
    disabled={value <= min}
    onclick={() => change(value - step)}>−</button
  >
  <span class="design-stepper__value">{value}</span>
  <button
    type="button"
    class="design-stepper__btn"
    aria-label="Increase"
    disabled={value + step > max}
    onclick={() => change(value + step)}>+</button
  >
</div>
