import { useEffect, useRef, useState, type FormEvent } from "react"
import { EyeIcon, EyeOffIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { number } from "@/lib/format"
import { lookUpPassword, sha1, type PasswordResult } from "@/vazou/passwords"
import { TEXT, WHERE_SAVED } from "@/vazou/texts"

export function PasswordPage() {
  const [password, setPassword] = useState("")
  const [visible, setVisible] = useState(false)
  const [result, setResult] = useState<PasswordResult | "empty" | "loading">()
  const [hash, setHash] = useState<{ of: string; value: string }>()
  const latest = useRef("")

  // Hashing is local: nothing is sent until the button.
  useEffect(() => {
    latest.current = password
    if (!password) return
    let live = true
    void sha1(password).then((value) => {
      if (live) setHash({ of: password, value })
    })
    return () => {
      live = false
    }
  }, [password])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!password) return setResult("empty")
    setResult("loading")
    const sent = password
    const answer = await lookUpPassword(sent)
    // The field changed meanwhile: this answer is about another password.
    if (latest.current === sent) setResult(answer)
  }

  const prefix = password && hash?.of === password ? hash.value.slice(0, 5) : ""

  return (
    <>
      <h1 className="page-title">Esta senha já vazou?</h1>
      <p className="max-w-prose text-lg">
        Se você não lembra qual senha usava num site que vazou, teste aqui as
        que você costuma usar. Se aparecer, troque em todo lugar que usa ela.
      </p>

      <form
        noValidate
        onSubmit={submit}
        className="grid items-end gap-3 sm:flex"
      >
        <div className="grid flex-1 gap-1.5">
          <Label htmlFor="password">Senha</Label>
          <Input
            id="password"
            type={visible ? "text" : "password"}
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            className="h-12 px-3.5"
            value={password}
            onChange={(event) => {
              setPassword(event.target.value)
              setResult(undefined)
            }}
          />
        </div>
        <div className="flex gap-2.5">
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-12"
            aria-label="Mostrar a senha"
            aria-pressed={visible}
            onClick={() => setVisible(!visible)}
          >
            {visible ? <EyeOffIcon /> : <EyeIcon />}
          </Button>
          <Button className="h-12 flex-1 px-4" disabled={result === "loading"}>
            {result === "loading" ? "Testando" : "Testar senha"}
          </Button>
        </div>
      </form>

      <div aria-live="polite">
        {result === "empty" && (
          <p>
            <b>Digite uma senha para testar.</b>
          </p>
        )}
        {typeof result === "object" && <Answer result={result} />}
      </div>

      <div className="grid gap-3">
        <h2 className="text-2xl">Ver a senha que você usava</h2>
        <p>
          Se você salvou a senha no navegador ou no celular, ela pode continuar
          na sua conta, mesmo sem o aparelho antigo. Depois de entrar, só você
          vê.
        </p>
        <dl className="border-t">
          {WHERE_SAVED.map(({ name, text, link }) => (
            <div
              key={name}
              className="grid gap-x-3 border-b py-2.5 sm:grid-cols-4"
            >
              <dt className="text-muted-foreground">{name}</dt>
              <dd className="sm:col-span-3">
                {link ? (
                  <>
                    <a
                      href={link.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline underline-offset-3"
                    >
                      {link.label}
                    </a>
                    {text}
                  </>
                ) : (
                  text
                )}
              </dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="grid gap-3.5">
        <h2 className="text-2xl">O que sai do seu navegador</h2>
        <p>
          Sua senha vira um código de 40 letras e números. Só as 5 primeiras
          saem daqui. O resto fica coberto e nunca é enviado.
        </p>
        <HashBoxes prefix={prefix} />
      </div>
    </>
  )
}

/** 40 boxes: the first 5 are what leaves, the rest stay covered. */
function HashBoxes({ prefix }: { prefix: string }) {
  return (
    <div aria-hidden="true" data-hash="" className="grid grid-cols-20 gap-1">
      {Array.from({ length: 40 }, (_, i) => (
        <span
          key={i}
          className={
            i < 5
              ? "grid h-6.5 place-items-center rounded-sm font-mono text-sm font-semibold ring-1 ring-line-strong ring-inset"
              : "h-6.5 rounded-sm bg-foreground"
          }
        >
          {i < 5 ? prefix[i] : null}
        </span>
      ))}
    </div>
  )
}

function Answer({ result }: { result: PasswordResult }) {
  if (result.kind === "found") {
    return (
      <>
        <p className="page-title font-semibold tracking-tight tabular-nums">
          {number(result.times)} {result.times === 1 ? "vez" : "vezes"}
        </p>
        <p className="mt-2.5">{TEXT.passwordFound}</p>
      </>
    )
  }
  const [title, text] = {
    clean: [TEXT.passwordCleanTitle, TEXT.passwordClean],
    limited: [TEXT.passwordLimitedTitle, TEXT.passwordLimited],
    error: [TEXT.passwordErrorTitle, TEXT.passwordError],
  }[result.kind]
  return (
    <div className="grid gap-2">
      <p className="text-2xl font-semibold">{title}</p>
      <p>{text}</p>
    </div>
  )
}
