import { toast } from "sonner"

export function copy(text: string) {
  const fail = () => toast("Não deu para copiar aqui. Selecione o texto.")
  if (!navigator.clipboard) return fail()
  navigator.clipboard.writeText(text).then(() => toast("Copiado"), fail)
}
