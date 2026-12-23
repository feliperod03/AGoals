import type { Evento } from '@/types/evento'
import type { Agenda, Prioridad, Tarea } from '@/types/tarea'

// Lo que se deriva de las listas completas (S2): funciones puras, usadas como `initialData` de las consultas que el
// servidor arma por su cuenta. Deben dar lo MISMO que el servidor (regla y orden).

const RANGO_PRIORIDAD: Record<Prioridad, number> = { ALTA: 0, MEDIA: 1, BAJA: 2 }
const rangoPrioridad = (p: Prioridad | null) => (p === null ? 3 : RANGO_PRIORIDAD[p])

const porId = (a: { id: number }, b: { id: number }) => a.id - b.id

/**
 * Agenda de un día, igual que `TareaService.agendaDelDia`: las tareas con esa `fecha`, en cualquier estado.
 * - Con hora: `findByUsuarioIdAndFechaOrderByHoraInicioAscIdAsc` → por `horaInicio` y luego id (`HH:mm:ss` ordena
 *   como texto).
 * - Sin hora: `ORDEN_SUELTAS` → ALTA, MEDIA, BAJA, sin prioridad al final; luego id.
 * Si cambia esa regla en Java, cambiar también aquí.
 */
export function agendaDesde(tareas: readonly Tarea[], fecha: string): Agenda {
  const delDia = tareas.filter((t) => t.fecha === fecha)
  const conHora = delDia
    .filter((t) => t.horaInicio !== null)
    .sort((a, b) => ((a.horaInicio as string) < (b.horaInicio as string) ? -1 : (a.horaInicio as string) > (b.horaInicio as string) ? 1 : porId(a, b)))
  const sinHora = delDia.filter((t) => t.horaInicio === null).sort((a, b) => rangoPrioridad(a.prioridad) - rangoPrioridad(b.prioridad) || porId(a, b))
  return { fecha, conHora, sinHora }
}

/**
 * Eventos que se solapan con [desde, hasta], igual que `EventoService.listar`: inicio < hasta y fin > desde (los bordes
 * exactos no entran), comparando INSTANTES (no el texto: el desfase puede ser distinto). Un extremo ausente no acota.
 * Orden: inicio y luego id.
 */
export function eventosEnRango(eventos: readonly Evento[], rango: { desde?: string; hasta?: string }): Evento[] {
  const desde = rango.desde === undefined ? null : Date.parse(rango.desde)
  const hasta = rango.hasta === undefined ? null : Date.parse(rango.hasta)
  return eventos
    .filter((e) => (hasta === null || Date.parse(e.fechaHoraInicio) < hasta) && (desde === null || Date.parse(e.fechaHoraFin) > desde))
    .sort((a, b) => Date.parse(a.fechaHoraInicio) - Date.parse(b.fechaHoraInicio) || porId(a, b))
}

/** El elemento con ese id, o `undefined`. */
export function buscarPorId<T extends { id: number }>(lista: readonly T[], id: number): T | undefined {
  return lista.find((e) => e.id === id)
}
