import type { IdeaRequest } from '@/types/idea'
import type { ObjetivoRequest } from '@/types/objetivo'
import type { ProyectoRequest } from '@/types/proyecto'
import type { TareaRequest } from '@/types/tarea'

// Lo anotado en este dispositivo que todavía no llegó al servidor. Tipo discriminado por `tipo`: S3 y S4 suman casos
// (proyectos, ediciones…) sin tocar los que ya existen.

export interface Intento<C> {
  /** Lo que se mandó en el último POST que no tuvo respuesta clara. */
  cuerpo: C
  /** Cuándo (ISO con desfase, reloj del dispositivo). */
  en: string
}

export interface Rechazo {
  status: number
  mensaje: string
}

interface Base<T extends string, C> {
  v: 1
  id: string
  tipo: T
  cuerpo: C
  /** Cuándo se anotó (ISO con desfase). */
  creadoEn: string
  /** Anotado ANTES de cada POST: si la respuesta se pierde, la próxima ronda concilia en vez de repetir a ciegas. */
  intento: Intento<C> | null
  /** El servidor lo rechazó (un 4xx definitivo): no se reintenta solo. */
  rechazo: Rechazo | null
}

export type PendienteTarea = Base<'tarea', TareaRequest>
export type PendienteIdea = Base<'idea', IdeaRequest>
export type PendienteProyecto = Base<'proyecto', ProyectoRequest>
export type PendienteObjetivo = Base<'objetivo', ObjetivoRequest>
export type Pendiente = PendienteTarea | PendienteIdea | PendienteProyecto | PendienteObjetivo
export type TipoPendiente = Pendiente['tipo']

/** Lo que se encola: el tipo y su cuerpo. */
export type NuevoPendiente =
  | { tipo: 'tarea'; cuerpo: TareaRequest }
  | { tipo: 'idea'; cuerpo: IdeaRequest }
  | { tipo: 'proyecto'; cuerpo: ProyectoRequest }
  | { tipo: 'objetivo'; cuerpo: ObjetivoRequest }

/** Resultado de enviar un elemento, para quien lo espera (el diálogo que lo creó). */
export type Resultado =
  | { tipo: 'enviado' }
  /** Un 4xx definitivo mientras alguien esperaba: se quitó de la cola y vuelve a quien lo escribió. */
  | { tipo: 'devuelto'; status: number; mensaje: string }
  /** Sigue en la cola (sin red, 5xx, sin sesión confirmada, se acabó la ronda…). */
  | { tipo: 'pendiente' }
