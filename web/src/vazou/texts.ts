import type { PasswordRisk } from "@/vazou/breaches"
import type { Failure } from "@/vazou/search"

export const PASSWORD_TEXT: Record<PasswordRisk, string> = {
  plaintext: "A senha saiu como texto puro, dá para ler direto. Troque agora.",
  easytocrack:
    "A senha saiu embaralhada, mas é fácil de quebrar. Troque agora.",
  hardtocrack:
    "A senha saiu embaralhada e é difícil de quebrar. Troque por precaução.",
  unknown: "A senha saiu. Não se sabe como estava guardada. Troque agora.",
}

export const ELSEWHERE = [
  ["https://haveibeenpwned.com/", "Abrir o Have I Been Pwned"],
  [
    "https://passwords.google.com/checkup/start",
    "Abrir a verificação de senhas do Google",
  ],
] as const

export const unnamedText = (count: number) =>
  count === 1
    ? "O LeakCheck achou o seu e-mail nele, mas não conseguimos confirmar o nome numa lista pública. Por isso não mostramos qual é."
    : "O LeakCheck achou o seu e-mail neles, mas não conseguimos confirmar os nomes numa lista pública. Por isso não mostramos quais são."

/** Why one source is missing from the answer. */
function cause({ source, reason }: Failure): string {
  if (reason === "error") return `Não deu para consultar o ${source}.`
  return source === "XposedOrNot"
    ? "A sua conexão chegou ao limite do XposedOrNot: 25 consultas por hora e 100 por dia."
    : "Muitas consultas seguidas deixaram o LeakCheck de fora."
}

const WAIT = {
  XposedOrNot: "Tente de novo mais tarde.",
  LeakCheck: "Espere um minuto.",
}

/** What happened, what follows from it and, after a limit, when to come back. */
export function failureNote(failed: Failure[], after: string): string {
  const wait = failed.find((f) => f.reason === "limited")
  return [...failed.map(cause), after, wait && WAIT[wait.source]]
    .filter(Boolean)
    .join(" ")
}

export const WHERE_SAVED: {
  name: string
  link?: { href: string; label: string }
  text: string
}[] = [
  {
    name: "Google",
    link: {
      href: "https://passwords.google.com",
      label: "passwords.google.com",
    },
    text: ", em qualquer navegador",
  },
  {
    name: "Apple",
    text: "App Senhas no iPhone e no Mac, ou iCloud para Windows",
  },
  {
    name: "Firefox",
    text: "Entre na sua conta pelo Firefox e abra Senhas no menu",
  },
]

/** The sentences the mockup did not have. */
export const TEXT = {
  // One text for "not found" and "only in sensitive breaches": it has to be
  // true in both and must not tell which one it is.
  emailCleanTitle: "Nenhum vazamento para mostrar",
  emailClean:
    "Não achamos este e-mail nos vazamentos que esta página pode mostrar. Sites sensíveis ficam de fora, e vazamento novo pode levar meses para aparecer.",
  privacy:
    "O e-mail vai do seu navegador direto ao XposedOrNot. O nosso servidor recebe só um código feito a partir dele, repassa ao LeakCheck e não guarda.",
  incompleteTitle: "A busca ficou incompleta",
  incompleteMore: "Pode haver vazamentos que não aparecem aqui.",
  incompleteEmpty:
    "A fonte que respondeu não achou nada para mostrar. O e-mail ainda pode ter vazado.",
  failedTitle: "Não deu para consultar agora",
  failed:
    "A consulta falhou nas duas fontes, então não sabemos se o e-mail vazou.",
  retry: "Tentar de novo",
  elsewhereTitle: "Recebeu um aviso de outro lugar?",
  elsewhere:
    "O Have I Been Pwned procura e-mails numa base própria. O Google confere se as senhas salvas na sua conta vazaram. Os links não levam o seu e-mail.",
  categories: "Dados que o LeakCheck informa, sem separar por site:",
  noPassword: "A senha não saiu. Atenção a golpe por e-mail.",
  maybePassword:
    "Não se sabe se a senha saiu. Por garantia, troque a senha deste site.",
  noDetail: "A fonte não diz o que mais saiu deste site.",
  noDate: "Data não informada",
  sensitive:
    "Vazamentos de sites sensíveis não aparecem aqui, mesmo que o seu e-mail esteja neles.",
  passwordFound:
    "Esta senha apareceu em vazamentos. Não use mais e troque onde ela ainda estiver.",
  passwordCleanTitle: "Não encontrada nos vazamentos conhecidos",
  passwordClean:
    "Isso não quer dizer que ela é segura. Uma senha curta ou comum ainda pode ser adivinhada.",
  passwordLimitedTitle: "Muitas consultas seguidas",
  passwordLimited: "Espere um minuto e tente de novo.",
  passwordErrorTitle: "Não deu para testar agora",
  passwordError:
    "O Have I Been Pwned não respondeu. A senha não foi testada. Tente de novo.",
}

export const isEmail = (value: string) => /^\S+@\S+\.\S+$/.test(value)

export function passwordSummary(
  leaked: number,
  unknown: number,
  total: number,
  /** A password may have leaked outside the sites listed here. */
  elsewhere = false
): string {
  if (!leaked && unknown) {
    if (total === 1) return "Não se sabe se a senha saiu nele."
    return unknown === 1
      ? "Não se sabe se a senha saiu em um deles. Veja abaixo qual."
      : `Não se sabe se a senha saiu em ${unknown} deles. Veja abaixo quais.`
  }
  if (!leaked && elsewhere)
    return total === 1
      ? "No site listado abaixo a senha não aparece entre os dados, mas ela pode ter saído em outro lugar."
      : "Nos sites listados abaixo a senha não aparece entre os dados, mas ela pode ter saído em outro lugar."
  if (!leaked)
    return total === 1
      ? "A lista deste vazamento não inclui senha. Veja abaixo o que vazou."
      : "Nenhum deles lista senha entre os dados vazados. Veja abaixo onde foi e o que vazou."
  if (total === 1)
    return "Nele a senha também vazou. Veja abaixo como ela estava guardada."
  const many = leaked === 1 ? "um" : leaked === 2 ? "dois" : leaked
  return `Em ${many} deles a senha também saiu. Veja abaixo onde, e como ela estava guardada.`
}
