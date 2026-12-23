import { encolar, retirar, type ResultadoRetirar } from '@/features/pendientes/cola'
import type { PendienteIdea } from '@/features/pendientes/tipos'
import { conCandado, hayWebLocks } from '@/lib/candados'
import { nuevaEnMarcha } from './autoguardado'
import { borradoresNuevos, borrarBorrador, claveDeNueva, escribirBorrador, leerBorrador } from './borrador'
import type { CamposIdea } from './campos'
import { cuerpoDeIdeaNueva, hayContenidoNuevo } from './fusion'
import { candadoDeNueva, estaReservada, reservar, soltarReserva } from './reservas'

// S1b: una idea nueva tiene UN solo dueño, su hoja (el controlador) o la cola de pendientes. Aquí, los dos pasos que
// la mueven sin la hoja abierta: adoptar huérfanos (la app murió con la hoja abierta) y «Seguir escribiendo».

const VACIOS: CamposIdea = { titulo: '', descripcion: '', conclusion: '', proyectoId: null, objetivoId: null }

/**
 * Los borradores de ideas nuevas sin hoja viva pasan a la cola. Solo con Web Locks (sin ellos no se sabe si otra pestaña
 * tiene la hoja abierta: se ofrecen como antes). Cada uno, con el candado de su token (`ifAvailable`): si una hoja viva
 * lo sostiene, en esta pestaña o en otra, no se toca. Orden: escribir la cola y DESPUÉS borrar el borrador. Es un
 * movimiento local: vale también con la sesión sin confirmar, siempre con el usuario del borrador. Devuelve cuántos movió.
 */
export async function adoptarHuerfanas(usuarioId: number): Promise<number> {
  if (!hayWebLocks()) return 0
  let movidas = 0
  for (const { token } of borradoresNuevos(usuarioId)) {
    if (nuevaEnMarcha(usuarioId, token) || estaReservada(usuarioId, token)) continue
    await conCandado(candadoDeNueva(usuarioId, token), () => {
      if (nuevaEnMarcha(usuarioId, token) || estaReservada(usuarioId, token)) return
      const borrador = leerBorrador(usuarioId, claveDeNueva(token))
      if (!borrador) return
      if (!hayContenidoNuevo(borrador.local)) {
        borrarBorrador(usuarioId, claveDeNueva(token))
        return
      }
      const cuerpo = cuerpoDeIdeaNueva(borrador.local, true)
      if (!cuerpo) return
      // Si el token ya está en la cola con lo mismo, es la misma idea (manda la cola); con otro contenido, `encolar` usa
      // un id nuevo. En los dos casos, el borrador se borra solo después de haberlo escrito.
      if (encolar(usuarioId, { tipo: 'idea', cuerpo }, { id: token, intento: borrador.intento ?? null }) === null) return
      borrarBorrador(usuarioId, claveDeNueva(token))
      movidas++
    })
  }
  return movidas
}

export const MENSAJE_SEGUIR_ENVIANDO = 'Se está enviando ahora. Prueba en un momento.'
export const MENSAJE_SEGUIR_SIN_COPIA = 'No se pudo abrir: este dispositivo no deja guardar la copia. Sigue en «Por enviar».'

/**
 * «Seguir escribiendo»: la idea vuelve a borrador (con su intento) y deja la cola. Orden: escribir el borrador y DESPUÉS
 * quitarla de la cola; si no se pudo quitar, se deshace el borrador (manda la cola). El token queda reservado hasta que
 * su hoja toma el candado. Devuelve el token a abrir, o el motivo por el que no se pudo.
 */
export async function pasarABorrador(usuarioId: number, elemento: PendienteIdea): Promise<{ token: string } | { motivo: string }> {
  const token = elemento.id
  reservar(usuarioId, token)
  let resultado: ResultadoRetirar
  try {
    resultado = await retirar(usuarioId, elemento.id, (actual) => {
      if (actual.tipo !== 'idea') return false
      const local: CamposIdea = { ...VACIOS, titulo: actual.cuerpo.titulo, descripcion: actual.cuerpo.descripcion ?? '' }
      return escribirBorrador(usuarioId, claveDeNueva(token), VACIOS, local, null, new Date(), actual.intento)
    })
  } catch {
    resultado = 'enviando'
  }
  if (resultado === 'retirado') return { token }
  if (resultado === 'no-se-quito') borrarBorrador(usuarioId, claveDeNueva(token))
  soltarReserva(usuarioId, token)
  if (resultado === 'no-esta') return { motivo: 'Ya no está por enviar: se envió o se descartó.' }
  if (resultado === 'enviando') return { motivo: MENSAJE_SEGUIR_ENVIANDO }
  return { motivo: MENSAJE_SEGUIR_SIN_COPIA }
}
