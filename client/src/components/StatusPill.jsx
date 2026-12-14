export function StatusPill({ status }) {
  return (
    <span className={`pill pill-${status}`}>
      <span className={`dot dot-${status}`} aria-hidden="true" />
      {status}
    </span>
  );
}
