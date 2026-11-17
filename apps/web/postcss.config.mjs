import { fileURLToPath } from "node:url";

// Compact layout on Windows laptops with display scaling (src/lib/ui-zoom.ts).
// Next.js loads PostCSS plugins by name, so the local plugin is given by its full path.
const uiZoom = fileURLToPath(new URL("./postcss-ui-zoom.cjs", import.meta.url));

const config = {
  plugins: {
    "@tailwindcss/postcss": {},
    [uiZoom]: {},
  },
};

export default config;
