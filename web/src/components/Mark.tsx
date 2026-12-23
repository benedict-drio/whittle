/** The logo: a block with three cuts, each showing the layer underneath, that together leave a W. */
export function Mark({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <rect x="1" y="1" width="30" height="30" rx="3" fill="#1f3fe0" />
      <path fill="#c93c06" d="M6.500 1h4.250v21z" />
      <path fill="#ff5a1c" d="M10.750 1H15l-4.250 21z" />
      <path fill="#c93c06" d="M17 1h4.250v21z" />
      <path fill="#ff5a1c" d="M21.250 1h4.250l-4.250 21z" />
      <path fill="#f0a9c0" d="M16 11v20h-4.250z" />
      <path fill="#ffd9e6" d="M16 11v20h4.250z" />
    </svg>
  );
}
