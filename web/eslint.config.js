import js from "@eslint/js"
import { plugin as shadcn } from "@shadcn/lint"
import reactHooks from "eslint-plugin-react-hooks"
import reactRefresh from "eslint-plugin-react-refresh"
import { defineConfig, globalIgnores } from "eslint/config"
import globals from "globals"
import tseslint from "typescript-eslint"

/**
 * What docs/design.md asks that the shadcn components do not ship: 44 px
 * buttons (36 compact) and 48 px fields, the chosen option filled with ink, a
 * switched off filter dashed and struck, lines at the stronger border color.
 */
const restyle = {
  allow: ["layout"],
  contracts: [
    {
      pattern: "^Button$",
      allow: [
        "layout",
        "px-3",
        "px-4",
        "text-base",
        "font-normal",
        "text-muted-foreground",
        "aria-[current=page]:font-semibold",
        "aria-[current=page]:text-foreground",
        "aria-[current=page]:underline",
        "aria-[current=page]:decoration-2",
        "aria-[current=page]:underline-offset-6",
        "bg-background",
        "dark:bg-background",
      ],
    },
    { pattern: "^Input$", allow: ["layout", "px-3.5"] },
    {
      pattern: "^ToggleGroupItem$",
      allow: [
        "layout",
        "px-3.5",
        "data-[state=on]:bg-primary",
        "data-[state=on]:text-primary-foreground",
      ],
    },
    {
      pattern: "^Toggle$",
      allow: [
        "layout",
        "gap-1.5",
        "px-1.5",
        "aria-pressed:bg-transparent",
        "data-[state=off]:border-dashed",
        "data-[state=off]:text-muted-foreground",
        "data-[state=off]:line-through",
      ],
    },
    // Rows of the result list: the whole text shows, flush with the column.
    { pattern: "^Item$", allow: ["layout", "px-0"] },
    { pattern: "^ItemGroup$", allow: ["layout", "gap-0"] },
    {
      pattern: "^(ItemTitle|ItemDescription)$",
      allow: ["layout", "line-clamp-none"],
    },
    { pattern: "^ItemActions$", allow: ["layout", "tabular-nums"] },
    { pattern: "^Alert$", allow: ["layout", "p-3.5", "border-line-strong"] },
    { pattern: "^AlertDescription$", allow: ["layout", "text-foreground"] },
  ],
}

export default defineConfig([
  globalIgnores(["dist", "public/map"]),
  {
    files: ["**/*.{ts,tsx}"],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: { globals: globals.browser },
  },
  {
    // Colour only through tokens, spacing only from the Tailwind scale. Files
    // under components/ui are what `shadcn add` wrote, so they are exempt.
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/components/ui/**"],
    plugins: { shadcn },
    rules: {
      "shadcn/no-raw-colors": "error",
      "shadcn/no-arbitrary-values": "error",
      "shadcn/no-inline-styles": "error",
      "shadcn/no-unknown-classes": "error",
      "shadcn/require-static-classes": "error",
      "shadcn/no-restyle": ["error", restyle],
    },
  },
  {
    files: ["src/components/ui/**"],
    rules: {
      "react-refresh/only-export-components": "off",
      "react-hooks/set-state-in-effect": "off",
    },
  },
])
