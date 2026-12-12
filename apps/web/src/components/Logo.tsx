/** Two overlapping circles (AI and a person), the shared middle filled, plus the wordmark. */
export function LogoMark({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="9" cy="12" r="7" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="15" cy="12" r="7" stroke="currentColor" strokeWidth="1.6" />
      <path d="M12 5.68A7 7 0 0 1 12 18.32A7 7 0 0 1 12 5.68Z" fill="currentColor" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="flex items-center gap-2.5 whitespace-nowrap text-base font-medium tracking-[-.04em] text-white">
      <LogoMark />
      <span>
        Second <span className="serif-i text-[1.12em] text-muted">look</span>
      </span>
    </span>
  );
}
