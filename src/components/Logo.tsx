// Banyan glyph — a wide canopy with descending aerial prop roots,
// the tree's signature feature. Single-color via currentColor.
export default function Logo({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <path
        d="M16 4C9.4 4 4.5 7.8 4.5 12.4c0 2.6 1.9 4.2 4.8 4.2h13.4c2.9 0 4.8-1.6 4.8-4.2C27.5 7.8 22.6 4 16 4Z"
        fill="currentColor"
        fillOpacity="0.92"
      />
      <path
        d="M9.2 16.6v8.8M12.8 16.6v11.2M16 16.6v11.8M19.2 16.6v11.2M22.8 16.6v8.8"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  );
}
