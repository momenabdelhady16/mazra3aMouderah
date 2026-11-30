const variants = {
  "brand-mark": "grid h-10 w-10 shrink-0 place-items-center border border-greenDeep bg-greenDeep text-sm font-extrabold text-surface3 sm:h-11 sm:w-11",
  "welcome-mark": "mb-5 grid h-11 w-11 place-items-center border border-greenDeep bg-surface3 text-sm font-extrabold text-greenDeep"
};

/**
 * Renders the grid-based brand mark used in the header and login panel.
 * Inputs are the CSS variant class and accessible label provided by AuthHeader or LoginPanel.
 * Output is decorative, CSS-drawn brand geometry returned to the requesting parent.
 */
export default function BrandMark({
  variant = "brand-mark",
  label
}) {
  return <span className={variants[variant] ?? variants["brand-mark"]} aria-label={label}>
 <span aria-hidden="true" className="grid grid-cols-2 gap-1">
 <span className="h-1.5 w-1.5 bg-current" />
 <span className="h-1.5 w-1.5 bg-current opacity-55" />
 <span className="h-1.5 w-1.5 bg-current opacity-75" />
 <span className="h-1.5 w-1.5 bg-current" />
 </span>
 </span>;
}
