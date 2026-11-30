const baseProps = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true
};
export function SproutIcon({
  className
}) {
  return <svg {...baseProps} className={className}>
 <path d="M12 21v-8" />
 <path d="M12 13c0-3.3 2.7-6 6-6h1c0 3.3-2.7 6-6 6h-1Z" />
 <path d="M12 15c0-2.8-2.2-5-5-5H6c0 2.8 2.2 5 5 5h1Z" />
 <path d="M8 21h8" />
 </svg>;
}
export function PlusIcon({
  className
}) {
  return <svg {...baseProps} className={className}>
 <path d="M12 5v14M5 12h14" />
 </svg>;
}
export function ListIcon({
  className
}) {
  return <svg {...baseProps} className={className}>
 <path d="M9 6h11M9 12h11M9 18h11" />
 <path d="M4 6h.01M4 12h.01M4 18h.01" />
 </svg>;
}
export function SearchIcon({
  className
}) {
  return <svg {...baseProps} className={className}>
 <circle cx="11" cy="11" r="7" />
 <path d="m16.5 16.5 4.5 4.5" />
 </svg>;
}
export function LockIcon({
  className
}) {
  return <svg {...baseProps} className={className} viewBox="0 0 20 20">
 <rect x="3.5" y="8" width="13" height="9" rx="2" />
 <path d="M6 8V6a4 4 0 0 1 8 0v2M10 11.5v2" />
 </svg>;
}
export function UserIcon({
  className
}) {
  return <svg {...baseProps} className={className} viewBox="0 0 20 20">
 <circle cx="10" cy="6.5" r="3" />
 <path d="M4.5 17v-1a5.5 5.5 0 0 1 11 0v1" />
 </svg>;
}
export function EyeIcon({
  className,
  isVisible = false
}) {
  return <svg {...baseProps} className={className} viewBox="0 0 20 20">
 <path d="M2 10s2.8-5 8-5 8 5 8 5-2.8 5-8 5-8-5-8-5Z" />
 <circle cx="10" cy="10" r="2" />
 {isVisible && <path d="m3 3 14 14" />}
 </svg>;
}
export function ArrowLeftIcon({
  className
}) {
  return <svg {...baseProps} className={className}>
 <path d="M19 12H5" />
 <path d="m11 18-6-6 6-6" />
 </svg>;
}
export function ChevronDownIcon({
  className
}) {
  return <svg {...baseProps} className={className}>
 <path d="m6 9 6 6 6-6" />
 </svg>;
}
export function CloseIcon({
  className
}) {
  return <svg {...baseProps} className={className}>
 <path d="M18 6 6 18M6 6l12 12" />
 </svg>;
}
export function SeedlingIcon({
  className
}) {
  return <svg {...baseProps} className={className}>
 <path d="M12 21v-6" />
 <path d="M12 15c0-3.9 3.1-7 7-7h1c0 3.9-3.1 7-7 7h-1Z" />
 <path d="M12 17c0-2.8-2.2-5-5-5H6c0 2.8 2.2 5 5 5h1Z" />
 <path d="M9 21h6" />
 </svg>;
}
export function PlantIcon({
  className
}) {
  return <svg {...baseProps} className={className}>
 <path d="M12 13V9" />
 <path d="M12 9c0-2.2 1.8-4 4-4h1c0 2.2-1.8 4-4 4h-1Z" />
 <path d="M12 10c0-1.9-1.5-3.5-3.5-3.5H8c0 1.9 1.5 3.5 3.5 3.5H12Z" />
 <path d="M7 13h10l-1 7a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1l-1-7Z" />
 </svg>;
}
export function WrenchIcon({
  className
}) {
  return <svg {...baseProps} className={className}>
 <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76Z" />
 </svg>;
}
export function DropIcon({
  className
}) {
  return <svg {...baseProps} className={className}>
 <path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7Z" />
 </svg>;
}
export function SprayIcon({
  className
}) {
  return <svg {...baseProps} className={className}>
 <path d="M9 9h6l1 11a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1L9 9Z" />
 <path d="M9 9V6h6v3" />
 <path d="M15 6h3" />
 <path d="M18 4v4" />
 <path d="m18 5.5 2-.8M18 8.5l2 .8" />
 </svg>;
}
export function LeafIcon({
  className
}) {
  return <svg {...baseProps} className={className}>
 <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" />
 <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" />
 </svg>;
}
export const categoryIcons = {
  seedling: SeedlingIcon,
  plant: PlantIcon,
  tools: WrenchIcon,
  drop: DropIcon,
  spray: SprayIcon,
  leaf: LeafIcon
};
