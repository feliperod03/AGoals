import { describe, expect, it } from 'vitest'

import type { Evento } from '@/types/evento'
import type { Tarea } from '@/types/tarea'
import { agendaDesde, buscarPorId, eventosEnRango } from './derivar'

function tarea(id: number, cambios: Partial<Tarea> = {}): Tarea {
  return {
    id,
    titulo: `T${id}`,
    descripcion: null,
    estado: 'PENDIENTE',
    prioridad: null,
    fecha: '2026-12-24',
    horaInicio: null,
    horaFin: null,
    padreId: null,
    proyectoId: null,
    objetivoId: null,
    vecesPospuesta: 0,
    fechaCreacion: '2026-12-01T10:00:00-03:00',
    ...cambios,
  }
}

function evento(id: number, inicio: string, fin: string): Evento {
  return { id, titulo: `E${id}`, descripcion: null, fechaHoraInicio: inicio, fechaHoraFin: fin, prioridad: null, serieId: null }
}

describe('agendaDesde (mismo orden que TareaService.agendaDelDia)', () => {
  it('con hora: por horaInicio y, empatadas, por id', () => {
    const tareas = [
      tarea(5, { horaInicio: '10:00:00' }),
      tarea(2, { horaInicio: '10:00:00', horaFin: '11:00:00' }),
      tarea(9, { horaInicio: '08:30:00' }),
      tarea(1, { horaInicio: '23:59:00' }),
    ]
    expect(agendaDesde(tareas, '2026-12-24').conHora.map((t) => t.id)).toEqual([9, 2, 5, 1])
  })

  it('sin hora: ALTA, MEDIA, BAJA, sin prioridad al final; empatadas por id', () => {
    const tareas = [
      tarea(7, { prioridad: null }),
      tarea(3, { prioridad: 'BAJA' }),
      tarea(8, { prioridad: 'ALTA' }),
      tarea(4, { prioridad: 'MEDIA' }),
      tarea(2, { prioridad: 'ALTA' }),
      tarea(1, { prioridad: null }),
    ]
    expect(agendaDesde(tareas, '2026-12-24').sinHora.map((t) => t.id)).toEqual([2, 8, 4, 3, 1, 7])
  })

  it('solo las de ese día, en cualquier estado (también hechas y canceladas); sin fecha no entran', () => {
    const tareas = [
      tarea(1, { estado: 'HECHO' }),
      tarea(2, { estado: 'CANCELADO', horaInicio: '09:00:00' }),
      tarea(3, { fecha: '2026-12-25' }),
      tarea(4, { fecha: null }),
    ]
    const agenda = agendaDesde(tareas, '2026-12-24')
    expect(agenda).toEqual({ fecha: '2026-12-24', conHora: [tareas[1]], sinHora: [tareas[0]] })
  })
})

describe('eventosEnRango (como EventoService.listar)', () => {
  const desde = '2026-12-24T00:00:00-03:00'
  const hasta = '2026-12-25T00:00:00-03:00'

  it('inicio < hasta y fin > desde: los bordes exactos no entran', () => {
    const eventos = [
      evento(1, '2026-12-23T22:00:00-03:00', desde), // termina justo al empezar: fuera
      evento(2, hasta, '2026-12-25T01:00:00-03:00'), // empieza justo al terminar: fuera
      evento(3, '2026-12-23T23:00:00-03:00', '2026-12-24T00:30:00-03:00'), // cruza la medianoche: dentro
      evento(4, '2026-12-24T10:00:00-03:00', '2026-12-24T11:00:00-03:00'),
    ]
    expect(eventosEnRango(eventos, { desde, hasta }).map((e) => e.id)).toEqual([3, 4])
  })

  it('compara instantes, no texto: un desfase distinto cuenta lo mismo', () => {
    // 02:30Z del 25 = 23:30 del 24 en Buenos Aires: dentro. 03:00Z del 25 = 00:00 del 25: fuera (borde).
    const eventos = [evento(1, '2026-12-25T02:30:00Z', '2026-12-25T02:45:00Z'), evento(2, '2026-12-25T03:00:00Z', '2026-12-25T04:00:00Z')]
    expect(eventosEnRango(eventos, { desde, hasta }).map((e) => e.id)).toEqual([1])
  })

  it('por inicio (instante) y luego id; un extremo ausente no acota', () => {
    const eventos = [
      evento(5, '2026-12-24T12:00:00-03:00', '2026-12-24T13:00:00-03:00'),
      evento(2, '2026-12-24T15:00:00Z', '2026-12-24T16:00:00Z'), // 12:00 local, mismo instante que el 5
      evento(9, '2026-12-24T08:00:00-03:00', '2026-12-24T09:00:00-03:00'),
    ]
    expect(eventosEnRango(eventos, {}).map((e) => e.id)).toEqual([9, 2, 5])
    expect(eventosEnRango(eventos, { desde: '2026-12-24T10:00:00-03:00' }).map((e) => e.id)).toEqual([2, 5])
  })
})

describe('buscarPorId', () => {
  it('encuentra o da undefined', () => {
    expect(buscarPorId([tarea(1), tarea(2)], 2)?.titulo).toBe('T2')
    expect(buscarPorId([tarea(1)], 3)).toBeUndefined()
  })
})
