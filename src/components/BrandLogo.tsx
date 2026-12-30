export function PrimeIcon({ className = 'w-8 h-8' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M8 10H41L56 24L45 41H25L18 54H6L16 35H38L42 27H20L8 10Z"
        fill="#FF1E32"
      />
      <path
        d="M20 17H39L47 24.5L43.5 30H26L20 17Z"
        fill="#050505"
      />
      <path
        d="M11 45L17 34H25L17 50L11 45Z"
        fill="#B80020"
      />
    </svg>
  );
}

export function PrimeWordmark({
  compact = false,
  className = '',
}: {
  compact?: boolean;
  className?: string;
}) {
  return (
    <span className={`inline-flex items-center gap-2.5 select-none whitespace-nowrap shrink-0 ${className}`}>
      <PrimeIcon className={compact ? 'w-7 h-7' : 'w-8 h-8'} />
      <span
        className="font-bold tracking-wide text-white uppercase leading-none"
        style={{ fontFamily: 'var(--font-display)', fontSize: compact ? '1.25rem' : '1.45rem' }}
      >
        PRIME <span className="text-[#FF1E32]">ESPORT</span>
      </span>
    </span>
  );
}
