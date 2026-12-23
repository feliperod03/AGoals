/** Lo que dice el diálogo al cerrarse con el elemento todavía en la cola. */
export const AVISO_EN_DISPOSITIVO = 'Quedó en este dispositivo. Se enviará sola cuando haya conexión.'

/** Cuánto espera el diálogo la respuesta antes de cerrarse con el aviso (la cola sigue con ese mismo envío). */
export const ESPERA_DIALOGO_MS = 5000

/** Cada cuánto se reintenta con algo pendiente y la página visible. */
export const INTERVALO_PENDIENTES_MS = 30_000

export function textoFranja(conexion: boolean, porEnviar: number, rechazados: number): string {
  const partes: string[] = []
  if (!conexion) partes.push('Sin conexión')
  if (porEnviar > 0) partes.push(`${porEnviar} por enviar`)
  if (rechazados > 0) partes.push(rechazados === 1 ? '1 no se pudo enviar' : `${rechazados} no se pudieron enviar`)
  return partes.join(' · ')
}
