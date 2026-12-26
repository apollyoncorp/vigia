import { useState, type FormEvent } from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { monthYear, plural } from "@/lib/format"
import type { Breach, EmailResult } from "@/vazou/breaches"
import { dataName } from "@/vazou/data-types"
import { isEmail, PASSWORD_TEXT, passwordSummary, TEXT } from "@/vazou/texts"

export interface EmailState {
  email: string
  result?: EmailResult
  loading: boolean
}

export function EmailPage({
  state,
  onChange,
  onSearch,
  onPasswords,
}: {
  state: EmailState
  onChange: (email: string) => void
  onSearch: (email: string) => void
  onPasswords: () => void
}) {
  const [invalid, setInvalid] = useState(false)
  const { email, result, loading } = state

  function submit(event: FormEvent) {
    event.preventDefault()
    const value = email.trim()
    setInvalid(!isEmail(value))
    if (isEmail(value)) onSearch(value)
  }

  return (
    <>
      <h1 className="page-title">Seu e-mail vazou?</h1>
      <p className="max-w-prose text-lg">
        Veja em quais sites ele apareceu, o que saiu e o que trocar primeiro.
      </p>

      <form noValidate onSubmit={submit} className="grid gap-3">
        <div className="grid items-end gap-3 sm:grid-cols-4">
          <div className="grid gap-1.5 sm:col-span-3">
            <Label htmlFor="email">Seu e-mail</Label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              placeholder="nome@exemplo.com"
              className="h-12 px-3.5"
              value={email}
              aria-invalid={invalid || undefined}
              aria-describedby={invalid ? "email-error" : undefined}
              onChange={(event) => onChange(event.target.value)}
            />
          </div>
          <Button className="h-12 px-4" disabled={loading}>
            {loading ? "Procurando" : "Procurar vazamentos"}
          </Button>
        </div>
        {invalid && (
          <p id="email-error" role="alert">
            <b>Falta o e-mail completo.</b> Exemplo: nome@exemplo.com
          </p>
        )}
        <p className="text-sm text-muted-foreground">
          O e-mail vai do seu navegador direto ao XposedOrNot. Nós não recebemos
          nem guardamos.
        </p>
      </form>

      <p role="status" className="sr-only">
        {result?.kind === "found"
          ? `${plural(result.breaches.length, "vazamento encontrado", "vazamentos encontrados")}`
          : ""}
      </p>
      <div
        aria-live={result?.kind === "found" ? "off" : "polite"}
        className="grid gap-7"
      >
        {result?.kind === "found" && (
          <Found breaches={result.breaches} onPasswords={onPasswords} />
        )}
        {result?.kind === "clean" && (
          <>
            <div className="grid gap-2">
              <h2 className="text-answer">{TEXT.emailCleanTitle}</h2>
              <p>{TEXT.emailClean}</p>
            </div>
            <PasswordsButton onClick={onPasswords} />
          </>
        )}
        {(result?.kind === "limited" || result?.kind === "error") && (
          <div className="grid gap-2">
            <h2 className="text-answer">
              {result.kind === "limited"
                ? TEXT.emailLimitedTitle
                : TEXT.emailErrorTitle}
            </h2>
            <p>
              {result.kind === "limited" ? TEXT.emailLimited : TEXT.emailError}
            </p>
          </div>
        )}
      </div>
    </>
  )
}

function PasswordsButton({ onClick }: { onClick: () => void }) {
  return (
    <div>
      <Button variant="outline" className="h-11 px-4" onClick={onClick}>
        Testar uma senha
      </Button>
    </div>
  )
}

function names(list: Breach[]) {
  const first = list.slice(0, 3).map((b) => b.name)
  const rest = list.length - first.length
  if (rest) return `${first.join(", ")} e mais ${rest}`
  return first.length > 1
    ? `${first.slice(0, -1).join(", ")} e ${first.at(-1)}`
    : first[0]
}

const WORST = ["plaintext", "easytocrack", "unknown", "hardtocrack"]

function Found({
  breaches,
  onPasswords,
}: {
  breaches: Breach[]
  onPasswords: () => void
}) {
  const [shown, setShown] = useState(10)
  const leaked = breaches
    .filter((b) => b.password)
    .sort((a, b) => WORST.indexOf(a.password!) - WORST.indexOf(b.password!))

  const steps: [string, string][] = [
    [
      "Senha do seu e-mail principal",
      "Quem entra no e-mail redefine todas as outras.",
    ],
  ]
  if (leaked.length) {
    steps.push(
      [
        names(leaked),
        leaked.length === 1
          ? "A senha vazou nos dados deste site."
          : "A senha vazou nos dados destes sites.",
      ],
      [
        "Todo site em que você repetiu essas senhas",
        "Use uma senha diferente em cada um.",
      ]
    )
  }
  steps.push(["Verificação em duas etapas", "Ligue no e-mail e no banco."])

  return (
    <>
      <div className="grid gap-2">
        <h2 className="text-answer">
          Este e-mail apareceu em{" "}
          {plural(breaches.length, "vazamento", "vazamentos")}
        </h2>
        <p>{passwordSummary(leaked.length, breaches.length)}</p>
      </div>

      <div className="grid gap-3">
        <h2 className="text-2xl">Troque primeiro</h2>
        <ol className="border-t border-line-strong">
          {steps.map(([what, why], index) => (
            <li key={what} className="flex gap-3 border-b py-3.5">
              <span
                aria-hidden="true"
                className="w-8 shrink-0 font-semibold tabular-nums"
              >
                {index + 1}
              </span>
              <span className="break-words">
                <b>{what}</b>
                <br />
                {why}
              </span>
            </li>
          ))}
        </ol>
        <PasswordsButton onClick={onPasswords} />
      </div>

      <div className="grid gap-3">
        <h2 className="text-2xl">Onde vazou</h2>
        <div>
          {breaches.slice(0, shown).map((breach) => (
            <article
              key={breach.name}
              className="grid gap-x-6 gap-y-2 border-t border-line-strong py-5 sm:grid-cols-4"
            >
              <time className="sm:row-start-1" dateTime={breach.date}>
                {breach.date.length > 4 ? monthYear(breach.date) : breach.date}
              </time>
              <div className="grid gap-2 sm:col-span-3">
                <h3 className="text-xl break-words">{breach.name}</h3>
                {breach.password && (
                  <p
                    className={
                      breach.password === "hardtocrack"
                        ? "border-l-3 border-line-strong pl-3 font-semibold"
                        : "border-l-3 border-foreground pl-3 font-semibold"
                    }
                  >
                    {PASSWORD_TEXT[breach.password]}
                  </p>
                )}
                <p>
                  {breach.password
                    ? "Troque a senha se a conta ainda existir."
                    : "A senha não saiu. Atenção a golpe por e-mail."}
                </p>
                <ul
                  aria-label="Dados que saíram"
                  className="flex flex-wrap gap-1.5"
                >
                  {breach.data.map((type) => (
                    <li key={type}>
                      <Badge variant="outline">{dataName(type)}</Badge>
                    </li>
                  ))}
                </ul>
              </div>
            </article>
          ))}
        </div>
        {breaches.length > shown && (
          <div>
            <Button
              variant="outline"
              className="h-11 px-4"
              onClick={() => setShown(shown + 20)}
            >
              Mostrar mais {Math.min(20, breaches.length - shown)}
            </Button>
          </div>
        )}
        <p className="text-sm text-muted-foreground">{TEXT.sensitive}</p>
      </div>
    </>
  )
}
