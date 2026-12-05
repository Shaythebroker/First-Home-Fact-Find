/** Compact three-dot pulse for next-step / busy buttons. */
export function DotsLoader({ label = "Loading" }: { label?: string }) {
  return (
    <span className="dots-loader" role="status" aria-label={label}>
      <span />
      <span />
      <span />
    </span>
  );
}
