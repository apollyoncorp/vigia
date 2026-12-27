import { useRef, useState } from "react"

import { Footer, Header, NavButton } from "@/components/frame"
import { EmailPage, type EmailState } from "@/vazou/email-page"
import { PasswordPage } from "@/vazou/password-page"
import { search as lookUp } from "@/vazou/search"

const TABS = [
  ["email", "E-mail"],
  ["password", "Senha"],
] as const

export function App() {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("email")
  // Kept in memory only: never in the address, the storage or the console.
  const [state, setState] = useState<EmailState>({
    email: "",
    loading: false,
  })

  const request = useRef(0)

  function go(next: typeof tab) {
    setTab(next)
    window.scrollTo(0, 0)
  }

  async function search(email: string, retry = false) {
    const previous = retry ? state.result?.asked : undefined
    const id = ++request.current
    setState((s) => ({ ...s, loading: true, result: undefined }))
    const result = await lookUp(email, fetch, previous)
    // The field changed meanwhile: this answer is about another address.
    if (id === request.current)
      setState((s) => ({ ...s, loading: false, result }))
  }

  return (
    <>
      <Header name="Vazou">
        {TABS.map(([value, label]) => (
          <NavButton
            key={value}
            aria-current={tab === value ? "page" : undefined}
            onClick={() => go(value)}
          >
            {label}
          </NavButton>
        ))}
      </Header>
      <main className="mx-auto grid w-full max-w-3xl grid-cols-1 gap-7 px-5 pt-10 pb-14">
        {tab === "email" ? (
          <EmailPage
            state={state}
            onChange={(email) => {
              request.current++
              setState({ email, loading: false })
            }}
            onSearch={search}
            onPasswords={() => go("password")}
          />
        ) : (
          <PasswordPage />
        )}
      </main>
      <Footer
        lines={[
          <>
            E-mails:{" "}
            <Credit href="https://xposedornot.com/">XposedOrNot</Credit>
          </>,
          <Credit href="https://leakcheck.io/">Powered by LeakCheck</Credit>,
          <>
            Senhas e lista de vazamentos:{" "}
            <Credit href="https://haveibeenpwned.com/">
              Have I Been Pwned
            </Credit>{" "}
            (
            <Credit href="https://creativecommons.org/licenses/by/4.0/">
              CC BY 4.0
            </Credit>
            )
          </>,
          "Ferramenta aberta da Apollyon",
        ]}
      />
    </>
  )
}

function Credit({ href, children }: { href: string; children: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="underline underline-offset-4"
    >
      {children}
    </a>
  )
}
