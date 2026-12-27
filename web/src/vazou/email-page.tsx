import { useState, type FormEvent } from "react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { monthYear, plural } from "@/lib/format"
import { categoryName, dataName } from "@/vazou/data-types"
import type { Search, Site } from "@/vazou/search"
import {
  ELSEWHERE,
  failureNote,
  isEmail,
  PASSWORD_TEXT,
  passwordSummary,
  TEXT,
  unnamedText,
} from "@/vazou/texts"

export interface EmailState {
  email: string
  result?: Search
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
  onSearch: (email: string, retry?: boolean) => void
  onPasswords: () => void
}) {
  const [invalid, setInvalid] = useState(false)
  const { email, result, loading } = state

  function send(retry = false) {
    const value = email.trim()
    setInvalid(!isEmail(value))
    if (isEmail(value)) onSearch(value, retry)
  }

  function tryAgain() {
    // The button leaves the screen while it searches: keep the focus nearby.
    document.getElementById("email")?.focus()
    send(true)
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    send()
  }

  const total = result ? result.sites.length + result.unnamed : 0
  const both = result?.failed.length === 2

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
        <p className="text-sm text-muted-foreground">{TEXT.privacy}</p>
      </form>

      <p role="status" className="sr-only">
        {total
          ? plural(total, "vazamento encontrado", "vazamentos encontrados")
          : ""}
      </p>
      <div aria-live={total ? "off" : "polite"} className="grid gap-7">
        {result && total > 0 && (
          <>
            {result.failed.length > 0 && (
              <div className="grid justify-items-start gap-2">
                <Alert>
                  <AlertTitle>{TEXT.incompleteTitle}</AlertTitle>
                  <AlertDescription>
                    {failureNote(result.failed, TEXT.incompleteMore)}
                  </AlertDescription>
                </Alert>
                <Retry onClick={tryAgain} />
              </div>
            )}
            <Found result={result} onPasswords={onPasswords} />
          </>
        )}
        {result && total === 0 && (
          <>
            <div className="grid justify-items-start gap-2">
              <h2 className="text-answer">
                {both
                  ? TEXT.failedTitle
                  : result.failed.length
                    ? TEXT.incompleteTitle
                    : TEXT.emailCleanTitle}
              </h2>
              {result.failed.length ? (
                <>
                  <p>
                    {failureNote(
                      result.failed,
                      both ? TEXT.failed : TEXT.incompleteEmpty
                    )}
                  </p>
                  <Retry onClick={tryAgain} />
                </>
              ) : (
                <p>{TEXT.emailClean}</p>
              )}
            </div>
            <div className="grid gap-2">
              <h2 className="text-2xl">{TEXT.elsewhereTitle}</h2>
              <p>{TEXT.elsewhere}</p>
              <ul className="grid justify-items-start">
                {ELSEWHERE.map(([href, label]) => (
                  <li key={href}>
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-block py-2 underline underline-offset-4"
                    >
                      {label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
            <PasswordsButton onClick={onPasswords} />
          </>
        )}
      </div>
    </>
  )
}

function Retry({ onClick }: { onClick: () => void }) {
  return (
    <Button
      type="button"
      variant="outline"
      className="h-11 px-4"
      onClick={onClick}
    >
      {TEXT.retry}
    </Button>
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

function names(list: Site[]) {
  const first = list.slice(0, 3).map((b) => b.name)
  const rest = list.length - first.length
  if (rest) return `${first.join(", ")} e mais ${rest}`
  return first.length > 1
    ? `${first.slice(0, -1).join(", ")} e ${first.at(-1)}`
    : first[0]
}

const WORST = ["plaintext", "easytocrack", "unknown", "hardtocrack"]

const stored = (site: Site) =>
  site.password === "no" || site.password === "maybe" ? null : site.password

function Found({
  result,
  onPasswords,
}: {
  result: Search
  onPasswords: () => void
}) {
  const { sites, unnamed, categories } = result
  const [shown, setShown] = useState(10)
  const leaked = sites
    .filter((s) => stored(s))
    .sort((a, b) => WORST.indexOf(stored(a)!) - WORST.indexOf(stored(b)!))
  const maybe = sites.filter((s) => s.password === "maybe")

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
  if (maybe.length) {
    steps.push([
      names(maybe),
      "Não se sabe se a senha saiu. Troque por garantia.",
    ])
  }
  steps.push(["Verificação em duas etapas", "Ligue no e-mail e no banco."])

  return (
    <>
      <div className="grid gap-3">
        <h2 className="text-answer">
          Este e-mail apareceu em{" "}
          {plural(sites.length + unnamed, "vazamento", "vazamentos")}
        </h2>
        {sites.length > 0 && (
          <p>
            {passwordSummary(
              leaked.length,
              maybe.length,
              sites.length,
              unnamed > 0 || categories.includes("password")
            )}
          </p>
        )}
        {categories.length > 0 && (
          <div className="grid gap-2">
            <p>{TEXT.categories}</p>
            <ul className="flex flex-wrap gap-1.5">
              {categories.map((key) => (
                <li key={key}>
                  <Badge variant="outline">{categoryName(key)}</Badge>
                </li>
              ))}
            </ul>
          </div>
        )}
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
          {sites.slice(0, shown).map((site) => (
            <SiteRow key={`${site.name} ${site.date}`} site={site} />
          ))}
          {unnamed > 0 && (
            <article className="grid gap-2 border-t border-line-strong py-5">
              <h3 className="text-xl">
                {plural(unnamed, "vazamento sem nome", "vazamentos sem nome")}
              </h3>
              <p>{unnamedText(unnamed)}</p>
            </article>
          )}
        </div>
        {sites.length > shown && (
          <div>
            <Button
              variant="outline"
              className="h-11 px-4"
              onClick={() => setShown(shown + 20)}
            >
              Mostrar mais {Math.min(20, sites.length - shown)}
            </Button>
          </div>
        )}
        <p className="text-sm text-muted-foreground">{TEXT.sensitive}</p>
      </div>
    </>
  )
}

function SiteRow({ site }: { site: Site }) {
  const how = stored(site)
  return (
    <article className="grid gap-x-6 gap-y-2 border-t border-line-strong py-5 sm:grid-cols-4">
      {site.date ? (
        <time className="sm:row-start-1" dateTime={site.date}>
          {site.date.length > 4 ? monthYear(site.date) : site.date}
        </time>
      ) : (
        <span className="sm:row-start-1">{TEXT.noDate}</span>
      )}
      <div className="grid gap-2 sm:col-span-3">
        <h3 className="text-xl break-words">{site.name}</h3>
        {how && (
          <p
            className={
              how === "hardtocrack"
                ? "border-l-3 border-line-strong pl-3 font-semibold"
                : "border-l-3 border-foreground pl-3 font-semibold"
            }
          >
            {PASSWORD_TEXT[how]}
          </p>
        )}
        <p>
          {how
            ? "Troque a senha se a conta ainda existir."
            : site.password === "no"
              ? TEXT.noPassword
              : TEXT.maybePassword}
        </p>
        {site.data.length ? (
          <ul aria-label="Dados que saíram" className="flex flex-wrap gap-1.5">
            {site.data.map((type) => (
              <li key={type}>
                <Badge variant="outline">{dataName(type)}</Badge>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">{TEXT.noDetail}</p>
        )}
      </div>
    </article>
  )
}
