import { cn } from "@/lib/utils"

export type Kind = "fire" | "quake" | "weather"

/** Each kind of data has its own shape, not only its own color. */
export function Mark({ kind, className }: { kind: Kind; className?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      aria-hidden="true"
      className={cn("size-4 shrink-0", className)}
    >
      {kind === "fire" && <path d="M3 3h10v10H3z" className="fill-fire" />}
      {kind === "quake" && (
        <>
          <circle
            cx="8"
            cy="8"
            r="6.6"
            fill="none"
            strokeWidth="1.6"
            className="stroke-quake"
          />
          <circle cx="8" cy="8" r="2.4" className="fill-quake" />
        </>
      )}
      {kind === "weather" && (
        <g fill="none" className="stroke-weather">
          <path d="M1.5 1.5h13v13h-13z" strokeWidth="1.4" />
          <path d="M2 8 8 2M2 14 14 2M8 14l6-6" strokeWidth="1.6" />
        </g>
      )}
    </svg>
  )
}
