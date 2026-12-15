/** Small line icons used by the form controls. All decorative (aria-hidden). */
import type { ReactNode } from "react";

const S = ({ children, fill }: { children: ReactNode; fill?: boolean }) => (
  <svg viewBox="0 0 20 20" fill={fill ? "currentColor" : "none"} stroke={fill ? undefined : "currentColor"} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    {children}
  </svg>
);

export const Icons = {
  chevronDown: <S><path d="m5.5 8 4.5 4.5L14.5 8" /></S>,
  chevronsUpDown: <S><path d="m6.5 7.5 3.5-3.5 3.5 3.5M6.5 12.5l3.5 3.5 3.5-3.5" /></S>,
  chevronLeft: <S><path d="M12 5 7 10l5 5" /></S>,
  chevronRight: <S><path d="m8 5 5 5-5 5" /></S>,
  check: <S><path d="m4.5 10.5 3.5 3.5 7.5-8" /></S>,
  x: <S><path d="m6 6 8 8M14 6l-8 8" /></S>,
  clear: (
    <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      <circle cx="10" cy="10" r="8" fill="currentColor" />
      <path d="m7.2 7.2 5.6 5.6m0-5.6-5.6 5.6" stroke="var(--lk-surface)" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  ),
  eye: <S><path d="M1.8 10S4.8 4.5 10 4.5 18.2 10 18.2 10 15.2 15.5 10 15.5 1.8 10 1.8 10z" /><circle cx="10" cy="10" r="2.6" /></S>,
  eyeOff: <S><path d="M3 3l14 14M8.2 4.8A8.6 8.6 0 0 1 10 4.5c5.2 0 8.2 5.5 8.2 5.5a14 14 0 0 1-2.4 3M5.4 6.3A13.6 13.6 0 0 0 1.8 10s3 5.5 8.2 5.5a7.8 7.8 0 0 0 3.5-.8M8.2 8.2a2.6 2.6 0 0 0 3.6 3.6" /></S>,
  search: <S><circle cx="8.8" cy="8.8" r="5.3" /><path d="m12.8 12.8 4 4" /></S>,
  calendar: <S><rect x="3" y="4.2" width="14" height="13" rx="2.6" /><path d="M3 8.2h14M7 2.6v3M13 2.6v3" /></S>,
  clock: <S><circle cx="10" cy="10" r="7.3" /><path d="M10 6v4.3l2.8 1.8" /></S>,
  upload: <S><path d="M10 13V3.5M6 7.3 10 3.3l4 4M3.5 12.5v2.2a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2v-2.2" /></S>,
  file: <S><path d="M5 2.8h6.5L15.5 7v10.2H5z" /><path d="M11.3 2.8V7h4.2" /></S>,
  alert: <S><circle cx="10" cy="10" r="7.3" /><path d="M10 6.2v4.6M10 13.6v.1" /></S>,
  retry: <S><path d="M15.8 9.8a5.8 5.8 0 1 1-1.9-4.3M16 3.6v3.6h-3.6" /></S>,
  copy: <S><rect x="7" y="7" width="9.5" height="9.5" rx="2" /><path d="M13 7V5.5a2 2 0 0 0-2-2H5.5a2 2 0 0 0-2 2V11a2 2 0 0 0 2 2H7" /></S>,
  plus: <S><path d="M10 4.5v11M4.5 10h11" /></S>,
  dot: <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><circle cx="10" cy="10" r="3" fill="currentColor" /></svg>,
};

/** Activity spinner (iOS style: 8 fading spokes). Stills under Reduce Motion via CSS. */
export function Spinner({ className }: { className?: string }) {
  return (
    <svg className={["lk-spinner", className].filter(Boolean).join(" ")} viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      {Array.from({ length: 8 }, (_, i) => (
        <rect key={i} x="9.1" y="2" width="1.8" height="4.6" rx="0.9" fill="currentColor" opacity={0.25 + (i / 8) * 0.75} transform={`rotate(${i * 45} 10 10)`} />
      ))}
    </svg>
  );
}
