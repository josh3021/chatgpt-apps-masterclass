import tailwindcss from "@tailwindcss/vite";

// Ladle runs on its own bundled Vite 6, so it must NOT pick up the app's
// vite.config.ts — that one loads @vitejs/plugin-react v6, whose Rolldown
// builtin plugins are incompatible with Vite 6 and fail with
// "Missing field `moduleType`". Ladle injects its own React/refresh plugin.
//
// Tailwind, however, still has to be wired up here: without it index.css's
// `@import "tailwindcss"` / `@openai/apps-sdk-ui/css` never get compiled and
// stories render unstyled. @tailwindcss/vite supports Vite 6, so it's safe.
export default {
  plugins: [tailwindcss()],
};
