import { PrimeIcon } from './BrandLogo';

/**
 * Lightweight, zero-external-dependency architectural visuals engineered
 * in exact obsidian (#050505) & neon-red (#FF1E32 / #B80020) cyber-tech geometry.
 */
export function HeroArchitecturalBackdrop() {
  return (
    <div
      className="pointer-events-none absolute inset-0 overflow-hidden select-none"
      aria-hidden="true"
    >
      {/* Ambient controlled crimson horizon glow */}
      <div
        className="absolute -top-24 right-[-10%] h-[520px] w-[620px] rounded-full opacity-25 blur-[120px]"
        style={{ background: 'radial-gradient(circle, #FF1E32 0%, #B80020 38%, transparent 72%)' }}
      />
      <div
        className="absolute bottom-[-120px] left-[20%] h-[280px] w-[500px] opacity-15 blur-[100px]"
        style={{ background: 'radial-gradient(circle, #B80020 0%, transparent 70%)' }}
      />

      {/* Subtle architectural perspective grid */}
      <div className="absolute inset-0 hairline-grid opacity-50" />

      {/* Geometric cyber-tech corporate headquarters silhouette (right side on desktop) */}
      <svg
        viewBox="0 0 900 560"
        className="absolute right-0 bottom-0 h-full w-full lg:w-[68%] opacity-85 object-cover"
        preserveAspectRatio="xMaxYMax slice"
        fill="none"
      >
        <defs>
          <linearGradient id="towerGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#17171C" />
            <stop offset="55%" stopColor="#0D0D10" />
            <stop offset="100%" stopColor="#050505" />
          </linearGradient>
          <linearGradient id="edgeRed" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#FF1E32" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#B80020" stopOpacity="0.1" />
          </linearGradient>
          <linearGradient id="glassRed" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FF1E32" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#050505" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* Distant monolith wing */}
        <polygon points="310,200 440,145 440,560 310,560" fill="#0B0B0D" stroke="#222228" strokeWidth="1" />
        <line x1="310" y1="200" x2="440" y2="145" stroke="#B80020" strokeWidth="1.5" strokeOpacity="0.65" />

        {/* Main headquarters angular block */}
        <polygon points="440,130 780,45 880,105 880,560 440,560" fill="url(#towerGrad)" stroke="#27272D" strokeWidth="1" />
        {/* Sharp lit roofline */}
        <polyline points="440,130 780,45 880,105" stroke="url(#edgeRed)" strokeWidth="2.5" />
        <line x1="440" y1="130" x2="440" y2="560" stroke="#FF1E32" strokeWidth="1.5" strokeOpacity="0.65" />

        {/* Architectural vertical louver ribs */}
        <g stroke="#1E1E24" strokeWidth="1">
          <line x1="485" y1="118" x2="485" y2="560" />
          <line x1="530" y1="107" x2="530" y2="560" />
          <line x1="575" y1="96" x2="575" y2="560" />
          <line x1="620" y1="85" x2="620" y2="560" />
          <line x1="665" y1="74" x2="665" y2="560" />
          <line x1="710" y1="63" x2="710" y2="560" />
          <line x1="755" y1="51" x2="755" y2="560" />
        </g>

        {/* Illuminated crimson architectural canopy band */}
        <polygon points="470,340 845,280 845,390 470,415" fill="url(#glassRed)" />
        <polyline points="455,340 855,278" stroke="#FF1E32" strokeWidth="2.5" />
        <polyline points="455,344 855,282" stroke="#B80020" strokeWidth="1" strokeOpacity="0.6" />

        {/* Diagonal architectural light beam */}
        <line x1="360" y1="560" x2="620" y2="95" stroke="#FF1E32" strokeWidth="1" strokeOpacity="0.22" />
        <line x1="50" y1="120" x2="260" y2="330" stroke="#FF1E32" strokeWidth="1" strokeOpacity="0.18" />

        {/* Ground plaza reflection lines */}
        <line x1="200" y1="510" x2="900" y2="495" stroke="#FF1E32" strokeWidth="1" strokeOpacity="0.28" />
        <rect x="495" y="420" width="60" height="80" fill="#0B0B0D" stroke="#26262C" />
        <rect x="570" y="415" width="75" height="85" fill="#0E0E12" stroke="#FF1E32" strokeOpacity="0.3" />
        <rect x="660" y="408" width="80" height="92" fill="#0B0B0D" stroke="#26262C" />
        <rect x="755" y="400" width="68" height="100" fill="#0E0E12" stroke="#26262C" />

        {/* Facade geometric P emblem */}
        <g transform="translate(545, 148) scale(1.65)" opacity="0.92">
          <path
            d="M8 10H41L56 24L45 41H25L18 54H6L16 35H38L42 27H20L8 10Z"
            fill="#FF1E32"
          />
          <path d="M20 17H39L47 24.5L43.5 30H26L20 17Z" fill="#0B0B0D" />
        </g>
      </svg>

      {/* Measured contrast scrim on left side so hero headline always exceeds 7:1 contrast */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(90deg, #050505 0%, rgba(5,5,5,0.92) 38%, rgba(5,5,5,0.52) 72%, rgba(5,5,5,0.28) 100%)',
        }}
      />
      <div
        className="absolute inset-x-0 bottom-0 h-32"
        style={{ background: 'linear-gradient(to top, #050505, transparent)' }}
      />
    </div>
  );
}

export function CardVisualChip() {
  return (
    <div className="relative h-28 w-28 shrink-0 overflow-hidden bg-[#0B0B0D] border border-white/10 flex items-center justify-center chamfer-sm">
      <div
        className="absolute inset-0 opacity-35"
        style={{ background: 'radial-gradient(circle at center, #FF1E32 0%, transparent 68%)' }}
      />
      <svg viewBox="0 0 96 96" className="relative w-20 h-20" fill="none" aria-hidden="true">
        <g stroke="#B80020" strokeWidth="1.5" strokeOpacity="0.65">
          <line x1="28" y1="10" x2="28" y2="24" />
          <line x1="48" y1="10" x2="48" y2="24" />
          <line x1="68" y1="10" x2="68" y2="24" />
          <line x1="28" y1="72" x2="28" y2="86" />
          <line x1="48" y1="72" x2="48" y2="86" />
          <line x1="68" y1="72" x2="68" y2="86" />
          <line x1="10" y1="28" x2="24" y2="28" />
          <line x1="10" y1="48" x2="24" y2="48" />
          <line x1="10" y1="68" x2="24" y2="68" />
          <line x1="72" y1="28" x2="86" y2="28" />
          <line x1="72" y1="48" x2="86" y2="48" />
          <line x1="72" y1="68" x2="86" y2="68" />
        </g>
        <rect x="24" y="24" width="48" height="48" rx="4" fill="#111114" stroke="#FF1E32" strokeWidth="1.5" />
        <rect x="31" y="31" width="34" height="34" rx="2" fill="#050505" stroke="#27272D" />
      </svg>
      <PrimeIcon className="absolute w-7 h-7" />
    </div>
  );
}

export function CardVisualProjects() {
  return (
    <div className="relative h-28 w-28 shrink-0 overflow-hidden bg-[#0B0B0D] border border-white/10 flex items-center justify-center chamfer-sm">
      <div
        className="absolute inset-0 opacity-30"
        style={{ background: 'radial-gradient(circle at 60% 40%, #FF1E32 0%, transparent 70%)' }}
      />
      <svg viewBox="0 0 96 96" className="relative w-20 h-20" fill="none" aria-hidden="true">
        <rect x="14" y="20" width="68" height="46" rx="3" fill="#111114" stroke="#FF1E32" strokeOpacity="0.8" strokeWidth="1.5" />
        <rect x="20" y="26" width="56" height="34" fill="#050505" />
        <polyline points="40,36 33,43 40,50" stroke="#FF1E32" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        <polyline points="56,36 63,43 56,50" stroke="#FF1E32" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        <line x1="50" y1="34" x2="46" y2="52" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
        <path d="M10 68H86L80 76H16L10 68Z" fill="#17171C" stroke="#2A2A32" />
      </svg>
    </div>
  );
}

export function CardVisualEsports() {
  return (
    <div className="relative h-28 w-28 shrink-0 overflow-hidden bg-[#0B0B0D] border border-white/10 flex items-center justify-center chamfer-sm">
      <div
        className="absolute inset-0 opacity-35"
        style={{ background: 'radial-gradient(circle at center, #FF1E32 0%, transparent 70%)' }}
      />
      <svg viewBox="0 0 96 96" className="relative w-20 h-20" fill="none" aria-hidden="true">
        <path d="M30 20H66V40C66 52 57.9 60 48 60C38.1 60 30 52 30 40V20Z" fill="#17171C" stroke="#FFFFFF" strokeOpacity="0.85" strokeWidth="1.5" />
        <path d="M30 26H19V34C19 42 24 46 31 46" stroke="#FF1E32" strokeWidth="2" strokeLinecap="round" />
        <path d="M66 26H77V34C77 42 72 46 65 46" stroke="#FF1E32" strokeWidth="2" strokeLinecap="round" />
        <rect x="44" y="60" width="8" height="12" fill="#A1A1AA" />
        <path d="M32 72H64L68 78H28L32 72Z" fill="#FF1E32" />
      </svg>
    </div>
  );
}
