import type { TipoPendiente } from './tipos'

/** Lo que dice el diálogo al cerrarse con el elemento todavía en la cola (tareas e ideas). */
export const AVISO_EN_DISPOSITIVO = 'Quedó en este dispositivo. Se enviará sola cuando haya conexión.'

/** Lo mismo para proyectos y objetivos. */
export const AVISO_EN_DISPOSITIVO_MASCULINO = 'Quedó en este dispositivo. Se enviará solo cuando haya conexión.'

/** El aviso según el género del tipo. */
export const AVISO_POR_TIPO: Record<TipoPendiente, string> = {
  tarea: AVISO_EN_DISPOSITIVO,
  idea: AVISO_EN_DISPOSITIVO,
  proyecto: AVISO_EN_DISPOSITIVO_MASCULINO,
  objetivo: AVISO_EN_DISPOSITIVO_MASCULINO,
}

/** Cuánto espera el diálogo la respuesta antes de cerrarse con el aviso (la cola sigue con ese mismo envío). */
export const ESPERA_DIALOGO_MS = 5000

/** Cada cuánto se reintenta con algo pendiente y la página visible. */
export const INTERVALO_PENDIENTES_MS = 30_000

/** S2: lo que la franja dice de la copia. `datos` = de cuándo son (`datos de las 10:32`); sin él, no se dice. */
export interface CopiaEnFranja {
  /** Con conexión, pero lo que se ve sigue siendo de antes (sin confirmar, GET colgado o 5xx). */
  actualizando?: boolean
  datos?: string | null
}

export function textoFranja(conexion: boolean, porEnviar: number, rechazados: number, copia: CopiaEnFranja = {}): string {
  const partes: string[] = []
  if (!conexion) partes.push('Sin conexión')
  else if (copia.actualizando) partes.push('Actualizando')
  if (copia.datos && (!conexion || copia.actualizando)) partes.push(copia.datos)
  if (porEnviar > 0) partes.push(`${porEnviar} por enviar`)
  if (rechazados > 0) partes.push(rechazados === 1 ? '1 no se pudo enviar' : `${rechazados} no se pudieron enviar`)
  return partes.join(' · ')
}
