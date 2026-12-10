// Original line icons, 20px grid, 1.6 stroke. Decorative unless given a label.
import type { SVGProps } from "react";

type P = SVGProps<SVGSVGElement> & { size?: number };
const base = (size = 18): SVGProps<SVGSVGElement> => ({
  width: size,
  height: size,
  viewBox: "0 0 20 20",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.6,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
  focusable: false,
});

export const LogoMark = ({ size = 30 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="dp-logo" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#ff6b5b" />
        <stop offset="1" stopColor="#e0254a" />
      </linearGradient>
    </defs>
    <rect width="32" height="32" rx="8" fill="url(#dp-logo)" />
    <path d="M11 9.5h7l4 4V21" stroke="#fff" strokeOpacity=".55" strokeWidth="1.8" fill="none" strokeLinejoin="round" />
    <path d="M8.5 12.5h7.5l3.5 3.5v8.5h-11z" fill="#fff" />
    <path d="m11 19.6 1.9 1.9 3.6-3.8" stroke="#e0254a" strokeWidth="1.9" fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const IconRefresh = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}><path d="M16 10a6 6 0 1 1-1.8-4.3" /><path d="M16 3.5v3.2h-3.2" /></svg>
);
export const IconPower = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}><path d="M10 3v6.5" /><path d="M6.2 5.6a6 6 0 1 0 7.6 0" /></svg>
);
export const IconBroom = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}><path d="M13.5 3 9.2 9.6" /><path d="M6.4 9.2l5.3 3.3-1.6 4.5c-2.6-.4-5-2-6.5-4.2z" /><path d="M7.4 14.6l1.2-2.2" /></svg>
);
export const IconShield = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}><path d="M10 2.8 4.5 5v4.6c0 3.4 2.3 6.2 5.5 7.6 3.2-1.4 5.5-4.2 5.5-7.6V5z" /><path d="m7.6 10 1.7 1.7 3.2-3.3" /></svg>
);
export const IconLock = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}><rect x="4.5" y="9" width="11" height="8" rx="2" /><path d="M7 9V6.8a3 3 0 0 1 6 0V9" /></svg>
);
export const IconClock = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}><circle cx="10" cy="10" r="7" /><path d="M10 6.2V10l2.6 1.6" /></svg>
);
export const IconFolder = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}><path d="M2.8 6.2c0-1 .8-1.7 1.7-1.7h3.2l1.6 1.8h6.2c1 0 1.7.7 1.7 1.7v6.6c0 1-.8 1.7-1.7 1.7H4.5c-1 0-1.7-.8-1.7-1.7z" /></svg>
);
export const IconReveal = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}><path d="M11 4h5v5" /><path d="M16 4l-7 7" /><path d="M14 11.5V15a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 15V7.5A1.5 1.5 0 0 1 5 6h3.5" /></svg>
);
export const IconWarning = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}><path d="M10 3.2 2.8 16h14.4z" /><path d="M10 8v3.6" /><path d="M10 13.9v.1" /></svg>
);
export const IconCheck = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}><path d="m4.5 10.5 3.5 3.5 7.5-8" /></svg>
);
export const IconSearch = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}><circle cx="9" cy="9" r="5.2" /><path d="m13 13 3.5 3.5" /></svg>
);
export const IconSun = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}><circle cx="10" cy="10" r="3.2" /><path d="M10 2.5v1.6M10 15.9v1.6M2.5 10h1.6M15.9 10h1.6M4.7 4.7l1.1 1.1M14.2 14.2l1.1 1.1M4.7 15.3l1.1-1.1M14.2 5.8l1.1-1.1" /></svg>
);
export const IconMoon = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}><path d="M15.8 12.3A6.5 6.5 0 0 1 7.7 4.2a6.5 6.5 0 1 0 8.1 8.1z" /></svg>
);
export const IconAuto = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}><circle cx="10" cy="10" r="6.5" /><path d="M10 3.5v13" /><path d="M10 3.5a6.5 6.5 0 0 1 0 13z" fill="currentColor" stroke="none" /></svg>
);
export const IconChevron = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}><path d="m7.5 5 5 5-5 5" /></svg>
);
export const IconTrash = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}><path d="M4 5.5h12" /><path d="M8 5.5V4h4v1.5" /><path d="M5.5 5.5l.8 10.2c.1.8.7 1.3 1.5 1.3h4.4c.8 0 1.4-.5 1.5-1.3l.8-10.2" /><path d="M8.5 8.5v5.5M11.5 8.5v5.5" /></svg>
);
export const IconUndo = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}><path d="M7 5 3.5 8.5 7 12" /><path d="M3.5 8.5H12a4.5 4.5 0 0 1 0 9H9" /></svg>
);
export const IconCopies = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}><rect x="6.5" y="6.5" width="9.5" height="10.5" rx="2" /><path d="M13.5 6.5V5a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h.5" /></svg>
);
export const IconSort = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}><path d="M3 6.5h5.5l1.5 2H17v7.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 3 16z" /><path d="M10 3v6.5M7.8 7.3 10 9.5l2.2-2.2" /></svg>
);
export const IconDoc = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}><path d="M5.5 2.8h6l3.5 3.5v10a1.5 1.5 0 0 1-1.5 1.5h-8A1.5 1.5 0 0 1 4 16.3V4.3a1.5 1.5 0 0 1 1.5-1.5z" /><path d="M11.5 2.8v3.5H15M7 10.5h6M7 13.5h4" /></svg>
);
export const IconImage = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}><rect x="3" y="4" width="14" height="12" rx="2" /><circle cx="7.5" cy="8.3" r="1.4" /><path d="m3.5 14 4-3.8 3 2.8 2.3-2 3.7 3.3" /></svg>
);
export const IconInstaller = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}><rect x="3" y="11.5" width="14" height="5" rx="1.5" /><path d="M10 3v7.5M7 7.8l3 2.9 3-2.9" /><path d="M13.5 14h.01" /></svg>
);
export const IconArchive = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}><rect x="3" y="3.5" width="14" height="4" rx="1.2" /><path d="M4.5 7.5V15a1.5 1.5 0 0 0 1.5 1.5h8a1.5 1.5 0 0 0 1.5-1.5V7.5" /><path d="M8.5 10.5h3" /></svg>
);
export const IconMedia = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}><rect x="3" y="4" width="14" height="12" rx="2" /><path d="m8.5 7.5 4 2.5-4 2.5z" /></svg>
);
export const IconCode = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}><path d="M7 6 3 10l4 4M13 6l4 4-4 4M11 4.5 9 15.5" /></svg>
);
export const IconArrowRight = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}><path d="M4 10h12M11.5 5.5 16 10l-4.5 4.5" /></svg>
);
export const IconPlus = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}><path d="M10 4v12M4 10h12" /></svg>
);
export const IconRotateLeft = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}><path d="M4.5 9.5a6 6 0 1 1 1.9 5" /><path d="M4 5v4.5h4.5" /></svg>
);
export const IconRotateRight = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}><path d="M15.5 9.5a6 6 0 1 0-1.9 5" /><path d="M16 5v4.5h-4.5" /></svg>
);
export const IconRedo = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}><path d="M13 5l3.5 3.5L13 12" /><path d="M16.5 8.5H8a4.5 4.5 0 0 0 0 9h3" /></svg>
);
export const IconMerge = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}><rect x="3" y="3" width="6" height="8" rx="1.2" /><rect x="11" y="3" width="6" height="8" rx="1.2" /><path d="M6 11v2.5a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2V11M10 15.5V18" /></svg>
);
export const IconSplit = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}><rect x="6" y="2.5" width="8" height="7" rx="1.2" /><path d="M10 9.5V12M6 12h8M6 12v1.5M14 12v1.5" /><rect x="2.5" y="13.5" width="7" height="4" rx="1" /><rect x="10.5" y="13.5" width="7" height="4" rx="1" /></svg>
);
export const IconSignature = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}><path d="M3 14c2.5 0 3-8 5-8s0 8 2 8 1.5-3 3-3 1 2 4 2" /><path d="M3 17h14" /></svg>
);
export const IconForm = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}><rect x="3" y="3" width="14" height="14" rx="2" /><path d="M6 7h8M6 10.5h4M6 14h6" /><rect x="11.5" y="9" width="3" height="3" rx=".6" /></svg>
);
export const IconBlank = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}><path d="M5.5 2.8h6l3.5 3.5v10a1.5 1.5 0 0 1-1.5 1.5h-8A1.5 1.5 0 0 1 4 16.3V4.3a1.5 1.5 0 0 1 1.5-1.5z" strokeDasharray="2 2.2" /></svg>
);
export const IconX = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}><path d="M5 5l10 10M15 5 5 15" /></svg>
);
export const IconVerified = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}><path d="M10 2.5 12 4h2.5l.8 2.4 2 1.6-.8 2.4.8 2.4-2 1.6-.8 2.4H12L10 18l-2-1.2H5.5l-.8-2.4-2-1.6.8-2.4-.8-2.4 2-1.6.8-2.4H8z" /><path d="m7 10.2 2 2 4-4.2" /></svg>
);
