import { sostenerCandado } from '@/lib/candados'
import { avisarBorradores } from './avisoBorradores'

// «Seguir escribiendo» saca una idea de la cola y la vuelve a borrador para abrir su hoja. Entre que escribe el
// borrador y que la hoja toma su candado, el token queda RESERVADO: en esta pestaña (lo mira el adoptador de huérfanos)
// y con el candado del token (lo miran las otras pestañas). Sin la reserva, otra pestaña podría devolverlo a la cola
// antes de que la hoja se monte y la hoja abriría en blanco.

/** El nombre del candado de la hoja de una idea nueva (la hoja viva lo sostiene mientras su controlador vive). */
export const candadoDeNueva = (usuarioId: number, token: string) => `agoals:idea-nueva:${usuarioId}:${token}`

const reservas = new Map<string, () => void>()
const clave = (usuarioId: number, token: string) => `${usuarioId}:${token}`

export function reservar(usuarioId: number, token: string): void {
  const k = clave(usuarioId, token)
  if (reservas.has(k)) return
  reservas.set(k, sostenerCandado(candadoDeNueva(usuarioId, token)))
  avisarBorradores()
}

export function estaReservada(usuarioId: number, token: string): boolean {
  return reservas.has(clave(usuarioId, token))
}

/**
 * La hoja ya pidió su propio candado: se suelta la reserva. Los Web Locks atienden en orden, así que la hoja lo recibe
 * antes que cualquier intento (`ifAvailable`) de otra pestaña.
 */
export function soltarReserva(usuarioId: number, token: string): void {
  const k = clave(usuarioId, token)
  const soltar = reservas.get(k)
  if (!soltar) return
  reservas.delete(k)
  soltar()
  avisarBorradores()
}

/** Suelta todas (el Layout se desmonta: ninguna hoja va a llegar a montarse). También para los tests. */
export function soltarReservas(): void {
  for (const soltar of reservas.values()) soltar()
  reservas.clear()
}
