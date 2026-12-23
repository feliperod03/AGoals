import { QueryClientProvider, type QueryClient } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { crearQueryClient } from '@/app/queryClient'
import { useAgendaDelDia } from '@/features/agenda/useAgendaDelDia'
import { useEvento } from '@/features/agenda/useEventos'
import { useTareaMadre } from '@/features/agenda/useTareaMadre'
import { useEventosEnRango } from '@/features/calendario/useEventosEnRango'
import { rangoDeFechas } from '@/lib/fechas'
import { USUARIO_PRUEBA } from '@/test/sesion'
import type { Evento } from '@/types/evento'

const EVENTOS: Evento[] = [
  { id: 1, titulo: 'En diciembre', descripcion: null, fechaHoraInicio: '2026-12-10T10:00:00-03:00', fechaHoraFin: '2026-12-10T11:00:00-03:00', prioridad: null, serieId: null },
  { id: 2, titulo: 'En enero', descripcion: null, fechaHoraInicio: '2027-01-10T10:00:00-03:00', fechaHoraFin: '2027-01-10T11:00:00-03:00', prioridad: null, serieId: null },
]

let fetchFalso: ReturnType<typeof vi.fn>
beforeEach(() => {
  // El servidor no contesta nunca: se ve solo lo que sale de la lista.
  fetchFalso = vi.fn(() => new Promise(() => undefined))
  vi.stubGlobal('fetch', fetchFalso)
})
afterEach(() => vi.unstubAllGlobals())

function cliente(): QueryClient {
  const qc = crearQueryClient()
  qc.setQueryData(['sesion'], USUARIO_PRUEBA)
  return qc
}

const envoltorio = (qc: QueryClient) =>
  function Envoltorio({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  }

describe('consultas derivadas de las listas (initialData)', () => {
  it('keepPreviousData del calendario no gana a initialData: cada rango sale de la lista, no del anterior', () => {
    const qc = cliente()
    qc.setQueryData(['eventos', 'todos'], EVENTOS, { updatedAt: 1000 })
    const { result, rerender } = renderHook(({ rango }) => useEventosEnRango(rango), {
      wrapper: envoltorio(qc),
      initialProps: { rango: rangoDeFechas('2026-12-01', '2026-12-31') },
    })
    expect(result.current.data?.map((e) => e.id)).toEqual([1])
    expect(result.current.isPlaceholderData).toBe(false)
    expect(result.current.dataUpdatedAt).toBe(1000)
    rerender({ rango: rangoDeFechas('2027-01-01', '2027-01-31') })
    expect(result.current.data?.map((e) => e.id)).toEqual([2])
    expect(result.current.isPlaceholderData).toBe(false)
  })

  it('sin la lista, el calendario sigue con keepPreviousData como siempre', async () => {
    const qc = cliente()
    qc.setQueryData(['eventos', 'rango', ...Object.values(rangoDeFechas('2026-12-01', '2026-12-31'))], [EVENTOS[0]])
    const { result, rerender } = renderHook(({ rango }) => useEventosEnRango(rango), {
      wrapper: envoltorio(qc),
      initialProps: { rango: rangoDeFechas('2026-12-01', '2026-12-31') },
    })
    rerender({ rango: rangoDeFechas('2027-01-01', '2027-01-31') })
    await waitFor(() => expect(result.current.isPlaceholderData).toBe(true))
    expect(result.current.data?.map((e) => e.id)).toEqual([1])
  })

  it('con red, una lista invalidada (tras crear o editar) no se usa: el día nuevo espera al servidor', () => {
    const qc = cliente()
    qc.setQueryData(['tareas', 'todas'], [{ id: 1, titulo: 'Vieja', fecha: '2026-12-30', horaInicio: null, prioridad: null }])
    void qc.invalidateQueries({ queryKey: ['tareas'], refetchType: 'none' })
    const { result } = renderHook(() => useAgendaDelDia('2026-12-30'), { wrapper: envoltorio(qc) })
    expect(result.current.data).toBeUndefined()
    expect(result.current.isPending).toBe(true)
  })

  it('la madre y el evento por id salen de su lista; si no está, se espera al servidor', () => {
    const qc = cliente()
    qc.setQueryData(['tareas', 'todas'], [{ id: 7, titulo: 'Madre', fecha: null, horaInicio: null, prioridad: null }])
    qc.setQueryData(['eventos', 'todos'], EVENTOS)
    const madre = renderHook(() => useTareaMadre(7), { wrapper: envoltorio(qc) })
    expect(madre.result.current).toBe('Madre')
    const evento = renderHook(() => useEvento(2), { wrapper: envoltorio(qc) })
    expect(evento.result.current.data?.titulo).toBe('En enero')
    const ninguno = renderHook(() => useEvento(99), { wrapper: envoltorio(qc) })
    expect(ninguno.result.current.data).toBeUndefined()
  })

  it('una lista con dataUpdatedAt 0 (copia de fecha futura) da derivadas con 0: viejas, se piden igual', () => {
    const qc = cliente()
    qc.setQueryData(['tareas', 'todas'], [{ id: 1, titulo: 'x', fecha: '2026-12-30', horaInicio: null, prioridad: null }], { updatedAt: 0 })
    const { result } = renderHook(() => useAgendaDelDia('2026-12-30'), { wrapper: envoltorio(qc) })
    expect(result.current.data?.sinHora.map((t) => t.id)).toEqual([1])
    expect(result.current.dataUpdatedAt).toBe(0)
    expect(result.current.isStale).toBe(true)
    expect(fetchFalso.mock.calls.map(([u]) => String(u))).toContain('/api/tareas/agenda?fecha=2026-12-30')
  })

  it('aunque haya datos de la lista, al montar se pide igual al servidor', () => {
    const qc = cliente()
    qc.setQueryData(['tareas', 'todas'], [], { updatedAt: 1000 })
    renderHook(() => useAgendaDelDia('2026-12-30'), { wrapper: envoltorio(qc) })
    expect(fetchFalso.mock.calls.map(([u]) => String(u))).toContain('/api/tareas/agenda?fecha=2026-12-30')
  })
})

describe('gcTime de las seis listas', () => {
  // El reloj de recolección de TanStack no se puede adelantar con temporizadores falsos: se comprueba el valor que usa.
  it('las seis no se borran por estar sin pantalla (otras consultas, a los 5 min)', () => {
    const qc = cliente()
    for (const clave of [['tareas', 'todas'], ['eventos', 'todos'], ['recordatorios'], ['proyectos'], ['objetivos'], ['ideas']]) {
      qc.setQueryData(clave, [])
      expect(qc.getQueryCache().find({ queryKey: clave, exact: true })?.gcTime).toBe(Infinity)
    }
    qc.setQueryData(['tareas', 1], { id: 1, titulo: 'x' })
    expect(qc.getQueryCache().find({ queryKey: ['tareas', 1], exact: true })?.gcTime).toBe(5 * 60_000)
  })
})
