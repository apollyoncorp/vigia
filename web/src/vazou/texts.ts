import type { PasswordRisk } from "@/vazou/breaches"

export const PASSWORD_TEXT: Record<PasswordRisk, string> = {
  plaintext: "A senha saiu como texto puro, dá para ler direto. Troque agora.",
  easytocrack:
    "A senha saiu embaralhada, mas é fácil de quebrar. Troque agora.",
  hardtocrack:
    "A senha saiu embaralhada e é difícil de quebrar. Troque por precaução.",
  unknown: "A senha saiu. Não se sabe como estava guardada. Troque agora.",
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
  sensitive:
    "Vazamentos de sites sensíveis não aparecem aqui, mesmo que o seu e-mail esteja neles.",
  emailLimitedTitle: "Limite de consultas atingido",
  emailLimited:
    "O XposedOrNot limita as consultas por conexão: 25 por hora e 100 por dia. Tente de novo mais tarde.",
  emailErrorTitle: "Não deu para consultar agora",
  emailError:
    "O XposedOrNot não respondeu. O e-mail não foi consultado. Tente de novo.",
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

export function passwordSummary(leaked: number, total: number): string {
  if (!leaked)
    return total === 1
      ? "A lista deste vazamento não inclui senha. Veja abaixo o que vazou."
      : "Nenhum deles lista senha entre os dados vazados. Veja abaixo onde foi e o que vazou."
  if (total === 1)
    return "Nele a senha também vazou. Veja abaixo como ela estava guardada."
  const many = leaked === 1 ? "um" : leaked === 2 ? "dois" : leaked
  return `Em ${many} deles a senha também saiu. Veja abaixo onde, e como ela estava guardada.`
}
