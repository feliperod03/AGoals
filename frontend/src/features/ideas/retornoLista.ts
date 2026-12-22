// Al volver de la hoja a la lista (Atrás), el foco va a la fila de esa idea. La hoja anota cuál abrió AL IRSE; la lista
// lo toma una sola vez, solo si llegó con «Atrás» (POP) y solo si la anotación es reciente: si la persona se fue a otra
// sección y mucho después vuelve con «Atrás» a la lista, el foco no salta a una fila vieja.

const VIGENCIA_MS = 10_000

let ultima: { id: number; en: number } | null = null

export function recordarIdeaAbierta(id: number): void {
  ultima = { id, en: Date.now() }
}

/** Devuelve la última idea abierta (si es reciente) y la olvida. */
export function tomarIdeaAbierta(): number | null {
  const u = ultima
  ultima = null
  return u !== null && Date.now() - u.en <= VIGENCIA_MS ? u.id : null
}
