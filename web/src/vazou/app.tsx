import { useRef, useState } from "react"

import { Footer, Header, NavButton } from "@/components/frame"
import { lookUpEmail } from "@/vazou/breaches"
import { EmailPage, type EmailState } from "@/vazou/email-page"
import { PasswordPage } from "@/vazou/password-page"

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

  async function search(email: string) {
    const id = ++request.current
    setState((s) => ({ ...s, loading: true, result: undefined }))
    const result = await lookUpEmail(email)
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
          "E-mails: XposedOrNot",
          "Senhas: Have I Been Pwned",
          "Ferramenta aberta da Apollyon",
        ]}
      />
    </>
  )
}
