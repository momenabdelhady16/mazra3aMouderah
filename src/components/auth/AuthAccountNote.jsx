/** Compact informational note shown above the form actions. */
export default function AuthAccountNote({ children = "Authorized farm staff accounts only." }) {
  return (
    <div className="mt-4 flex items-center gap-2 text-[12px] text-[#d6e2d6]">
      <span
        className="grid h-4 w-4 shrink-0 place-items-center rounded-full border border-current font-sans text-[10px]"
        aria-hidden="true"
      >
        i
      </span>
      <span>{children}</span>
    </div>
  );
}
