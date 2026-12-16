// The Wahh! Zaika mark: a steaming bowl that smiles and licks its lips. Original artwork.
// The same drawing is in scripts/make-app-icons.py (favicon and phone app icons).

export function BowlMark({ className = '', size = 32 }: { className?: string; size?: number }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <path
        d="M22 9c-5 5 5 7 0 13M32 6c-5 5 5 8 0 15M42 9c-5 5 5 7 0 13"
        fill="none"
        stroke="#d62828"
        strokeWidth="3.4"
        strokeLinecap="round"
      />
      <path d="M8 29h48c0 14-10.7 25-24 25S8 43 8 29z" fill="#f59e0b" />
      <path d="M12 33h40c-1 3-2 5-3.5 7H15.5C14 38 13 36 12 33z" fill="#fbbf24" opacity="0.55" />
      <rect x="5" y="25" width="54" height="7" rx="3.5" fill="#d62828" />
      <path d="M20 39.5q3-3.2 6 0M38 39.5q3-3.2 6 0" fill="none" stroke="var(--logo-face)" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M23 44.5q9 7 18 0" fill="none" stroke="var(--logo-face)" strokeWidth="2.8" strokeLinecap="round" />
      <path
        d="M36.5 46.6c1.6 3.6 6.2 3.4 6.6-.6.1-1.4-.6-2.6-1.6-3.2"
        fill="#e23b3b"
        stroke="var(--logo-face)"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** The logo with the name. The first word ("Wahh!") is in the brand red. */
export function Brand({ name, tagline }: { name: string; tagline?: string }) {
  const [first, ...rest] = name.trim().split(/\s+/);
  return (
    <span className="brand">
      <BowlMark size={34} />
      <span className="brand-text">
        <span className="brand-name">
          <span className="brand-first">{first}</span>
          {rest.length > 0 && ` ${rest.join(' ')}`}
        </span>
        {tagline && <span className="brand-tagline">{tagline}</span>}
      </span>
    </span>
  );
}
