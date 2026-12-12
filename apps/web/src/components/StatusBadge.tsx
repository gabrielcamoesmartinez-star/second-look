const STYLES: Record<string, string> = {
  complete: 'bg-pass/[.12] text-pass',
  done: 'bg-pass/[.12] text-pass',
  pass: 'bg-pass/[.12] text-pass',
  partial: 'bg-warn/[.12] text-warn',
  retrying: 'bg-warn/[.12] text-warn',
  unsure: 'bg-warn/[.12] text-warn',
  running: 'bg-link/[.12] text-link',
  queued: 'bg-white/[.07] text-[#a3a3a3]',
  skipped: 'bg-white/[.07] text-[#a3a3a3]',
  failed: 'bg-fail/[.12] text-fail',
  fail: 'bg-fail/[.12] text-fail',
  cancelled: 'bg-white/[.07] text-[#a3a3a3]',
};

/** Colour is never the only signal: the label is always shown. */
export function StatusBadge({ status }: { status: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${STYLES[status] ?? 'bg-white/[.07] text-muted'}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
      {status.charAt(0).toUpperCase() + status.slice(1)}
    </span>
  );
}
