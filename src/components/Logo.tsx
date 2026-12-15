// The stacked tiffin box ("dabba") that names the brand. Original artwork.
export function TiffinMark({ className = '', size = 32 }: { className?: string; size?: number }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <path d="M15 13v-2.5C15 6.4 19 4 24 4s9 2.4 9 6.5V13" fill="none" style={{ stroke: 'var(--logo-handle)' }} strokeWidth="3" strokeLinecap="round" />
      <rect x="11" y="13" width="26" height="5" rx="2.5" fill="#f2a007" />
      <rect x="13" y="19.5" width="22" height="7" rx="2.5" fill="#0e7c66" />
      <rect x="13" y="28" width="22" height="7" rx="2.5" fill="#0e7c66" />
      <rect x="13" y="36.5" width="22" height="8" rx="3" fill="#0a5e4d" />
      <rect x="8.5" y="15" width="3" height="27" rx="1.5" style={{ fill: 'var(--logo-detail)' }} opacity="0.75" />
      <rect x="36.5" y="15" width="3" height="27" rx="1.5" style={{ fill: 'var(--logo-detail)' }} opacity="0.75" />
    </svg>
  );
}

export function Brand({ name }: { name: string }) {
  return (
    <span className="brand">
      <TiffinMark size={30} />
      <span className="brand-name">{name}</span>
    </span>
  );
}
