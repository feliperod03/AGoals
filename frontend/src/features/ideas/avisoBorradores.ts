// Aviso mínimo de «cambió algo en los borradores o en los controladores de ideas nuevas»: la lista de Ideas lo usa para
// mostrar (o quitar) la línea «Tienes una idea nueva sin guardar» sin esperar a que se vuelva a montar.

const oyentes = new Set<() => void>()
let version = 0

export function avisarBorradores(): void {
  version++
  for (const o of [...oyentes]) o()
}

export function suscribirBorradores(oyente: () => void): () => void {
  oyentes.add(oyente)
  return () => {
    oyentes.delete(oyente)
  }
}

export const versionBorradores = (): number => version
