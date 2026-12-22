<script lang="ts">
  let { value, size = 84, dots = 40, label }: { value: number; size?: number; dots?: number; label?: string } = $props();

  const radius = $derived(size / 2);
  const orbit = $derived(size / 2 - Math.max(4, size * 0.08));
  const dotRadius = $derived(Math.min(size * 0.068, Math.max(1.35, (orbit * 2 * Math.PI) / dots) * 0.27));
  const clamped = $derived(Math.min(1, Math.max(0, value)));
  const lit = $derived(clamped <= 0 ? 0 : Math.ceil(clamped * dots));
  const points = $derived(
    Array.from({ length: dots }, (_, index) => {
      const angle = -Math.PI / 2 + (index / dots) * Math.PI * 2;

      return {
        x: radius + Math.cos(angle) * orbit,
        y: radius + Math.sin(angle) * orbit,
        on: index < lit,
      };
    }),
  );
</script>

<svg role="img" aria-label={label} width={size} height={size} viewBox="0 0 {size} {size}">
  {#each points as point, index (index)}
    <circle class="dot" class:on={point.on} cx={point.x} cy={point.y} r={dotRadius} />
  {/each}
</svg>

<style>
  svg {
    display: block;
    flex: none;
    overflow: visible;
  }

  .dot {
    fill: var(--unlit);
    transition: fill 0.25s var(--ease);
  }

  .dot.on {
    fill: var(--fg);
  }
</style>
