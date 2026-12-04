/** Boş durumlar için küçük, temayı izleyen çizimler (dış dosya yok). */

const wrap = "mx-auto h-24 w-auto";

/** Güne henüz bir şey konmamış: gün doğumu ve takvim */
export function EmptyDay({ className = wrap }: { className?: string }) {
  return (
    <svg viewBox="0 0 160 110" className={className} role="img" aria-label="Boş gün çizimi">
      <defs>
        <linearGradient id="ed-g" x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stopColor="var(--g3)" />
          <stop offset="1" stopColor="var(--g4)" />
        </linearGradient>
      </defs>
      <circle cx="80" cy="62" r="34" fill="url(#ed-g)" opacity="0.22" />
      <circle cx="80" cy="62" r="22" fill="url(#ed-g)" opacity="0.9" />
      <g stroke="var(--g4)" strokeWidth="3" strokeLinecap="round" opacity="0.7">
        <path d="M80 14v10M38 30l7 7M122 30l-7 7M18 62h10M132 62h10" />
      </g>
      <rect x="10" y="78" width="140" height="22" rx="11" fill="var(--panel-2)" />
      <path d="M10 89h140" stroke="var(--border)" strokeWidth="2" />
      <rect x="52" y="70" width="56" height="30" rx="8" fill="var(--panel)" stroke="var(--brand-300)" strokeWidth="2" />
      <path d="M52 80h56" stroke="var(--brand-300)" strokeWidth="2" />
      <path d="M66 90l5 5 10-10" fill="none" stroke="var(--brand-500)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Gelen kutusu boş: açık kutu ve süzülen kâğıtlar */
export function EmptyInbox({ className = wrap }: { className?: string }) {
  return (
    <svg viewBox="0 0 160 110" className={className} role="img" aria-label="Boş gelen kutusu çizimi">
      <ellipse cx="80" cy="98" rx="52" ry="7" fill="var(--panel-2)" />
      <rect x="44" y="26" width="52" height="34" rx="6" fill="var(--brand-100)" stroke="var(--brand-300)" strokeWidth="2" transform="rotate(-8 70 43)" />
      <rect x="66" y="20" width="52" height="34" rx="6" fill="var(--panel)" stroke="var(--brand-400)" strokeWidth="2" transform="rotate(6 92 37)" />
      <path d="M76 34h28M76 42h18" stroke="var(--brand-400)" strokeWidth="3" strokeLinecap="round" transform="rotate(6 92 37)" />
      <path d="M30 62h26l6 12h36l6-12h26v26a8 8 0 0 1-8 8H38a8 8 0 0 1-8-8z" fill="var(--panel)" stroke="var(--brand-500)" strokeWidth="3" strokeLinejoin="round" />
      <circle cx="132" cy="30" r="3" fill="var(--g4)" />
      <circle cx="24" cy="44" r="2.5" fill="var(--g3)" />
      <path d="M140 52l3 6 6 3-6 3-3 6-3-6-6-3 6-3z" fill="var(--g2)" opacity="0.6" />
    </svg>
  );
}

/** Henüz veri yok: boş grafik ekseni ve büyüyen çubuklar */
export function EmptyChart({ className = wrap }: { className?: string }) {
  return (
    <svg viewBox="0 0 160 110" className={className} role="img" aria-label="Veri yok çizimi">
      <path d="M22 14v76h122" fill="none" stroke="var(--border)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M22 60h122M22 37h122" stroke="var(--border)" strokeWidth="1.5" strokeDasharray="4 5" />
      <rect x="40" y="66" width="16" height="24" rx="4" fill="var(--brand-200)" />
      <rect x="66" y="50" width="16" height="40" rx="4" fill="var(--brand-300)" />
      <rect x="92" y="34" width="16" height="56" rx="4" fill="var(--brand-400)" opacity="0.6" strokeDasharray="4 3" stroke="var(--brand-500)" strokeWidth="1.5" />
      <path d="M36 52c18-2 30-14 44-20s28-6 44-18" fill="none" stroke="var(--g3)" strokeWidth="3" strokeLinecap="round" strokeDasharray="2 7" />
      <circle cx="124" cy="14" r="5" fill="var(--g4)" />
    </svg>
  );
}
