import type { ReactNode } from "react"

import { Button } from "@/components/ui/button"

export function Mark() {
  return (
    <svg
      viewBox="24 12 208 232"
      aria-hidden="true"
      className="size-6.5 fill-current"
    >
      <path d="M120.21 42.58A97.42 97.42 0 0 0 120.21 236.8Z" />
      <path d="M135.79 19.2A97.42 97.42 0 0 1 135.79 213.42Z" />
    </svg>
  )
}

export function Header({
  name,
  children,
}: {
  name: string
  children: ReactNode
}) {
  return (
    <header className="flex min-h-15 flex-wrap items-center gap-x-5 gap-y-1.5 border-b px-5 py-2 wide:px-6">
      <span className="flex min-h-11 items-center gap-2.5 text-lg font-semibold tracking-tight">
        <Mark />
        {name}
      </span>
      <nav aria-label={name} className="ml-auto flex gap-0.5">
        {children}
      </nav>
    </header>
  )
}

/** A header entry. The current one is underlined, not only colored. */
export function NavButton(props: React.ComponentProps<typeof Button>) {
  return (
    <Button
      variant="ghost"
      className="h-11 px-3 text-base font-normal text-muted-foreground aria-[current=page]:font-semibold aria-[current=page]:text-foreground aria-[current=page]:underline aria-[current=page]:decoration-2 aria-[current=page]:underline-offset-6"
      {...props}
    />
  )
}

export function Footer({ lines }: { lines: ReactNode[] }) {
  return (
    <footer className="flex flex-wrap gap-x-7 gap-y-2 border-t p-5 text-sm text-muted-foreground">
      {lines.map((line, index) => (
        // A fixed list: the position is its identity.
        <span key={index}>{line}</span>
      ))}
    </footer>
  )
}
