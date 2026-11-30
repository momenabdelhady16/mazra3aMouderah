# Project instructions

- Use Tailwind CSS for all interface styling. Prefer Tailwind utility classes and configured theme tokens in `className`.
- Do not introduce plain component CSS, CSS modules, inline style objects, styled-components, or another styling system.
- Keep `src/index.css` limited to the Tailwind import, `@theme` tokens, required font-face declarations, and global rules composed from Tailwind utilities. Use Tailwind directives such as `@apply` only where a global or shared rule needs them; do not add raw component style declarations.
- Preserve responsive, RTL/LTR, keyboard focus, reduced-motion, and reduced-transparency behavior when changing styles.
