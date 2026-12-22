import type { EstadoHoja } from './autoguardado'

/** El mensaje que se anuncia al lector de pantalla: solo los fallos, nunca «Guardando…» ni «Guardado». */
export function alertaDeGuardado(estado: EstadoHoja): string {
  switch (estado.fase) {
    case 'error':
      return `No se guardó. ${estado.mensajeError ?? ''} Lo que escribiste sigue aquí.`.trim()
    case 'noExiste':
      return 'Esta idea ya no existe. Lo que escribiste sigue aquí.'
    case 'sesionPerdida':
      return 'Se cerró tu sesión. Lo que escribiste queda en este dispositivo y se recupera al volver a entrar.'
    case 'conflicto':
      return 'Esta idea cambió en otro dispositivo. Elige qué versión conservar.'
    case 'errorCarga':
      return estado.mensajeError ?? 'No se pudo cargar la idea.'
    default:
      return ''
  }
}
