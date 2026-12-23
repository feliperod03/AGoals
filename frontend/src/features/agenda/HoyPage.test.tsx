import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/api/client'
import type { Evento } from '@/types/evento'
import type { Recordatorio } from '@/types/recordatorio'
import type { Agenda, Tarea } from '@/types/tarea'
import { HoyPage } from './HoyPage'

vi.mock('@/api/tareas', () => ({
  getAgenda: vi.fn(),
  getTarea: vi.fn(),
  getTareas: vi.fn(),
  getRecomendacion: vi.fn(),
  agendarTarea: vi.fn(),
  actualizarTarea: vi.fn(),
}))
vi.mock('@/api/proyectos', () => ({ getProyectos: vi.fn() }))
vi.mock('@/api/objetivos', () => ({ getObjetivos: vi.fn() }))
vi.mock('@/api/eventos', () => ({ getEventos: vi.fn(), getEvento: vi.fn() }))
vi.mock('@/api/recordatorios', () => ({ getRecordatorios: vi.fn() }))
import { getEventos } from '@/api/eventos'
import { getRecordatorios } from '@/api/recordatorios'
import { getObjetivos } from '@/api/objetivos'
import { getProyectos } from '@/api/proyectos'
import { actualizarTarea, agendarTarea, getAgenda, getRecomendacion, getTarea, getTareas } from '@/api/tareas'
import { MENSAJE_NO_ESTA } from '@/features/copia/estado'

function tarea(parcial: Partial<Tarea>): Tarea {
  return {
    id: 1,
    titulo: 'Tarea',
    descripcion: '',
    estado: 'PENDIENTE',
    prioridad: null,
    fecha: '2026-11-10',
    horaInicio: null,
    horaFin: null,
    padreId: null,
    proyectoId: null,
    objetivoId: null,
    vecesPospuesta: 0,
    fechaCreacion: '2026-11-01T10:00:00-03:00',
    ...parcial,
  }
}

function evento(parcial: Partial<Evento>): Evento {
  return {
    id: 1,
    titulo: 'Evento',
    descripcion: '',
    fechaHoraInicio: '2026-11-10T15:00:00-03:00',
    fechaHoraFin: '2026-11-10T16:00:00-03:00',
    prioridad: null,
    serieId: null,
    ...parcial,
  }
}

function recordatorio(parcial: Partial<Recordatorio>): Recordatorio {
  return { id: 1, tareaId: null, eventoId: null, fechaHora: '2026-11-11T09:00:00-03:00', canal: 'APP', enviado: false, descripcion: 'Aviso', ...parcial }
}

const AGENDA_VACIA: Agenda = { fecha: '2026-11-10', conHora: [], sinHora: [] }

/** Devuelve `delDia` si la consulta trae `hasta` (eventos del día) y `proximos` si no. */
function eventosSegunConsulta(delDia: Evento[], proximos: Evento[]) {
  vi.mocked(getEventos).mockImplementation(async (rango) => (rango?.hasta ? delDia : proximos))
}

function configurar({ agenda = AGENDA_VACIA, delDia = [] as Evento[], proximos = [] as Evento[], recordatorios = [] as Recordatorio[] } = {}) {
  vi.mocked(getAgenda).mockResolvedValue(agenda)
  eventosSegunConsulta(delDia, proximos)
  vi.mocked(getRecordatorios).mockResolvedValue(recordatorios)
}

function renderizar() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={queryClient}>
      <HoyPage />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  // Solo se falsea `Date` (no los timers): TanStack Query sigue funcionando normal.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-10T12:00:00-03:00'))
})
afterEach(() => {
  vi.useRealTimers()
  vi.resetAllMocks()
})

describe('HoyPage: datos', () => {
  it('muestra encabezado, resumen, lista del día y planificación por horas', async () => {
    configurar({
      agenda: {
        fecha: '2026-11-10',
        conHora: [tarea({ id: 1, titulo: 'Reunión con el equipo', horaInicio: '09:30:00', horaFin: '10:30:00', prioridad: 'ALTA' })],
        sinHora: [
          tarea({ id: 2, titulo: 'Comprar pan', prioridad: 'BAJA' }),
          tarea({ id: 3, titulo: 'Llamar al banco', estado: 'HECHO' }),
          tarea({ id: 4, titulo: 'Preparar informe', estado: 'EN_PROGRESO', prioridad: 'MEDIA' }),
        ],
      },
      delDia: [evento({ id: 9, titulo: 'Dentista' })],
    })

    renderizar()

    expect(await screen.findByText('Comprar pan')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Hoy', level: 1 })).toBeInTheDocument()
    expect(screen.getByText('martes, 10 de noviembre de 2026')).toBeInTheDocument()
    // Abiertas: la reunión, "Comprar pan" y "Preparar informe" (la hecha no cuenta).
    expect(await screen.findByText('3 tareas abiertas, 1 evento')).toBeInTheDocument()

    const lista = screen.getByRole('heading', { name: 'Lista del día' }).closest('section')!
    expect(within(lista).getByText('Baja')).toBeInTheDocument()
    expect(within(lista).getByText('Media')).toBeInTheDocument()
    expect(within(lista).getByText('Llamar al banco')).toHaveClass('line-through', 'text-mut')
    expect(within(lista).getByText('Comprar pan')).not.toHaveClass('line-through')
    expect(within(lista).getByText('Hecha')).toHaveClass('sr-only')
    expect(within(lista).getByText('En progreso')).toBeInTheDocument()
    expect(within(lista).queryByRole('checkbox')).not.toBeInTheDocument()
    // Cada tarea de la lista son tres botones hermanos: estado, título (abre la edición) y menú de acciones.
    expect(within(lista).getAllByRole('button')).toHaveLength(9)

    const plan = screen.getByRole('heading', { name: 'Planificación por horas' }).closest('section')!
    // V1: a las 12:00 la reunión de 09:30 queda plegada; desplegada se ve todo el día, desde las 08.
    await userEvent.click(within(plan).getByRole('button', { name: 'Ver horas anteriores (1)' }))
    expect(within(plan).getByText('TAREA · 09:30–10:30')).toBeInTheDocument()
    expect(within(plan).getByText('Reunión con el equipo')).toBeInTheDocument()
    expect(within(plan).getByText('EVENTO · 15:00–16:00')).toBeInTheDocument()
    expect(within(plan).getByText('Dentista')).toBeInTheDocument()
    expect(within(plan).getByText('08:00')).toBeInTheDocument()
    expect(within(plan).getByText('21:00')).toBeInTheDocument()
  })

  it('pide la agenda y los eventos del día de hoy', async () => {
    configurar()
    renderizar()
    await screen.findByText('Aún no tienes eventos.')
    expect(getAgenda).toHaveBeenCalledWith('2026-11-10')
    expect(getEventos).toHaveBeenCalledWith({ desde: '2026-11-10T00:00:00-03:00', hasta: '2026-11-11T00:00:00-03:00' })
    expect(getEventos).toHaveBeenCalledWith({ desde: '2026-11-10T12:00:00-03:00' })
  })

  it('recorta al día un evento que cruza la medianoche y amplía el rango', async () => {
    configurar({ delDia: [evento({ titulo: 'Guardia', fechaHoraInicio: '2026-11-09T22:00:00-03:00', fechaHoraFin: '2026-11-10T01:30:00-03:00' })] })
    renderizar()
    await userEvent.click(await screen.findByRole('button', { name: 'Ver horas anteriores (1)' }))
    expect(await screen.findByText('EVENTO · 00:00–01:30')).toBeInTheDocument()
    expect(screen.getByText('00:00')).toBeInTheDocument()
  })

  it('una tarea con hora sin fin es puntual: marca a las 11:00, sin rango de 30 minutos', async () => {
    configurar({ agenda: { fecha: '2026-11-10', conHora: [tarea({ titulo: 'Llamada', horaInicio: '11:00:00' })], sinHora: [] } })
    renderizar()
    expect(await screen.findByRole('button', { name: 'Tarea, a las 11:00, Pendiente, Llamada' })).toBeInTheDocument()
    expect(screen.queryByText(/11:00–11:30/)).not.toBeInTheDocument()
  })

  it('coloca los bloques solapados lado a lado', async () => {
    configurar({
      agenda: {
        fecha: '2026-11-10',
        // Por la tarde: a las 12:00 lo anterior a las 11 queda plegado (V1).
        conHora: [tarea({ id: 1, titulo: 'Uno', horaInicio: '13:00:00', horaFin: '14:30:00' })],
        sinHora: [],
      },
      delDia: [evento({ titulo: 'Dos', fechaHoraInicio: '2026-11-10T13:30:00-03:00', fechaHoraFin: '2026-11-10T14:00:00-03:00' })],
    })
    renderizar()
    const uno = (await screen.findByText('Uno')).parentElement!
    const dos = screen.getByText('Dos').parentElement!
    expect(uno.style.width).toBe('calc(50% - 4px)')
    expect(dos.style.width).toBe('calc(50% - 4px)')
    expect(uno.style.left).toBe('0%')
    expect(dos.style.left).toBe('50%')
  })
})

describe('HoyPage: horas anteriores plegadas (V1)', () => {
  /** `useAhora` se recalcula al volver a enfocar la ventana: así se simula el paso del tiempo con la página abierta. */
  function pasarA(hora: string) {
    vi.setSystemTime(new Date(`2026-11-10T${hora}:00-03:00`))
    act(() => {
      fireEvent.focus(window)
    })
  }

  it('plegada, al pasar la hora lo que terminó se esconde y el número sube', async () => {
    configurar({ agenda: { fecha: '2026-11-10', conHora: [tarea({ id: 1, titulo: 'Once', horaInicio: '11:00:00', horaFin: '12:00:00' })], sinHora: [] } })
    vi.setSystemTime(new Date('2026-11-10T12:59:00-03:00'))
    renderizar()
    expect(await screen.findByTitle('TAREA · 11:00–12:00 — Once')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ver horas anteriores' })).toBeInTheDocument()
    pasarA('13:00')
    expect(screen.queryByTitle('TAREA · 11:00–12:00 — Once')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ver horas anteriores (1)' })).toBeInTheDocument()
  })

  it('desplegada, sigue desplegada al pasar la hora', async () => {
    configurar({ agenda: { fecha: '2026-11-10', conHora: [tarea({ id: 1, titulo: 'Temprano', horaInicio: '09:00:00', horaFin: '10:00:00' })], sinHora: [] } })
    renderizar()
    await userEvent.click(await screen.findByRole('button', { name: 'Ver horas anteriores (1)' }))
    pasarA('15:00')
    expect(screen.getByRole('button', { name: 'Ocultar horas anteriores' })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByTitle('TAREA · 09:00–10:00 — Temprano')).toBeInTheDocument()
  })
})

describe('HoyPage: línea de "ahora"', () => {
  it('aparece cuando la hora actual está dentro del rango', async () => {
    configurar()
    renderizar()
    expect(await screen.findByTestId('linea-ahora')).toHaveAccessibleName('Ahora, 12:00')
  })

  // V1: de noche el rango llega a dos horas después de la actual, así que la línea se ve sin nada planificado.
  it('a las 22:30 sin nada aparece igual: el rango se extiende hasta las 24', async () => {
    vi.setSystemTime(new Date('2026-11-10T22:30:00-03:00'))
    configurar()
    renderizar()
    await screen.findByText('Aún no tienes eventos.')
    expect(screen.getByTestId('linea-ahora')).toHaveAccessibleName('Ahora, 22:30')
    expect(screen.getByText('21:00')).toBeInTheDocument()
    expect(screen.queryByText('20:00')).not.toBeInTheDocument()
  })

  it('no aparece de madrugada, fuera de 08-21 (no hay nada que plegar)', async () => {
    vi.setSystemTime(new Date('2026-11-10T02:00:00-03:00'))
    configurar()
    renderizar()
    await screen.findByText('Aún no tienes eventos.')
    expect(screen.queryByTestId('linea-ahora')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /horas anteriores/ })).not.toBeInTheDocument()
  })

  it('aparece fuera de 08-21 si el rango se amplió', async () => {
    vi.setSystemTime(new Date('2026-11-10T22:30:00-03:00'))
    configurar({ agenda: { fecha: '2026-11-10', conHora: [tarea({ horaInicio: '22:00:00', horaFin: '23:00:00' })], sinHora: [] } })
    renderizar()
    expect(await screen.findByTestId('linea-ahora')).toBeInTheDocument()
  })
})

describe('HoyPage: columna lateral', () => {
  it('muestra solo los 3 primeros eventos y recordatorios próximos', async () => {
    configurar({
      proximos: [1, 2, 3, 4, 5].map((n) => evento({ id: n, titulo: 'Evento ' + n, fechaHoraInicio: '2026-11-1' + n + 'T10:00:00-03:00', fechaHoraFin: '2026-11-1' + n + 'T11:00:00-03:00' })),
      recordatorios: [5, 4, 3, 2, 1].map((n) => recordatorio({ id: n, descripcion: 'Aviso ' + n, fechaHora: '2026-11-1' + n + 'T09:00:00-03:00' })),
    })
    renderizar()
    const eventos = (await screen.findByRole('heading', { name: 'Próximos eventos' })).closest('section')!
    expect(await within(eventos).findByText('Evento 3')).toBeInTheDocument()
    expect(within(eventos).queryByText('Evento 4')).not.toBeInTheDocument()
    expect(within(eventos).getByText('mié 11 nov · 10:00')).toBeInTheDocument()

    const recs = screen.getByRole('heading', { name: 'Próximos recordatorios' }).closest('section')!
    expect(await within(recs).findByText('Aviso 1')).toBeInTheDocument()
    expect(within(recs).getByText('Aviso 3')).toBeInTheDocument()
    expect(within(recs).queryByText('Aviso 4')).not.toBeInTheDocument()
  })

  it('deja fuera los recordatorios enviados o ya pasados', async () => {
    configurar({
      recordatorios: [
        recordatorio({ id: 1, descripcion: 'Ya enviado', enviado: true }),
        recordatorio({ id: 2, descripcion: 'Ya pasó', fechaHora: '2026-11-10T08:00:00-03:00' }),
        recordatorio({ id: 3, descripcion: 'Vigente' }),
      ],
    })
    renderizar()
    expect(await screen.findByText('Vigente')).toBeInTheDocument()
    expect(screen.queryByText('Ya enviado')).not.toBeInTheDocument()
    expect(screen.queryByText('Ya pasó')).not.toBeInTheDocument()
  })

  it('sin descripción, muestra el título de la tarea vinculada', async () => {
    vi.mocked(getTarea).mockResolvedValue(tarea({ id: 7, titulo: 'Pagar la luz' }))
    configurar({ recordatorios: [recordatorio({ descripcion: '', tareaId: 7 })] })
    renderizar()
    expect(await screen.findByText('Pagar la luz')).toBeInTheDocument()
    expect(getTarea).toHaveBeenCalledWith(7)
  })

  it('si no se puede consultar la tarea vinculada, usa un texto genérico', async () => {
    vi.mocked(getTarea).mockRejectedValue(new ApiError(404, 'No se encontró lo que buscabas.'))
    configurar({ recordatorios: [recordatorio({ descripcion: '', tareaId: 7 })] })
    renderizar()
    expect(await screen.findByText('Recordatorio de una tarea')).toBeInTheDocument()
  })

  it('muestra los estados vacíos', async () => {
    configurar()
    renderizar()
    expect(await screen.findByText('Aún no tienes recordatorios.')).toBeInTheDocument()
    expect(await screen.findByText('Aún no tienes eventos.')).toBeInTheDocument()
  })
})

describe('HoyPage: estados de la página', () => {
  it('muestra "cargando" mientras espera', () => {
    vi.mocked(getAgenda).mockReturnValue(new Promise(() => {}))
    vi.mocked(getEventos).mockReturnValue(new Promise(() => {}))
    vi.mocked(getRecordatorios).mockReturnValue(new Promise(() => {}))
    renderizar()
    expect(screen.getAllByText('Cargando tu agenda…')).toHaveLength(2)
    expect(screen.getAllByText('Cargando…')).toHaveLength(2)
  })

  it('muestra los estados vacíos de las dos tarjetas', async () => {
    configurar()
    renderizar()
    expect(await screen.findByText('No tienes tareas sin hora para hoy.')).toBeInTheDocument()
    expect(screen.getByText('No hay nada planificado por horas para hoy.')).toBeInTheDocument()
    expect(await screen.findByText('0 tareas abiertas, 0 eventos')).toBeInTheDocument()
  })

  it('muestra el mensaje del error de la API sin tumbar el resto', async () => {
    configurar({ recordatorios: [recordatorio({ descripcion: 'Sigue funcionando' })] })
    vi.mocked(getAgenda).mockRejectedValue(new ApiError(503, 'Error del servidor (503).'))
    renderizar()
    const alertas = await screen.findAllByRole('alert')
    expect(alertas.length).toBeGreaterThan(0)
    for (const a of alertas) expect(a).toHaveTextContent('Error del servidor (503).')
    expect(await screen.findByText('Sigue funcionando')).toBeInTheDocument()
  })

  it('S2: sin red y sin nada en este dispositivo, «Esto todavía no está…» (no el error de red)', async () => {
    configurar({ recordatorios: [recordatorio({ descripcion: 'Sigue funcionando' })] })
    vi.mocked(getAgenda).mockRejectedValue(new ApiError(0, 'No se pudo conectar con el servidor.'))
    renderizar()
    const alertas = await screen.findAllByRole('alert')
    for (const a of alertas) expect(a).toHaveTextContent(MENSAJE_NO_ESTA)
    expect(screen.queryByText('No se pudo conectar con el servidor.')).not.toBeInTheDocument()
    expect(await screen.findByText('Sigue funcionando')).toBeInTheDocument()
  })

  it('un error en los recordatorios no afecta a la agenda', async () => {
    configurar({ agenda: { fecha: '2026-11-10', conHora: [], sinHora: [tarea({ titulo: 'Comprar pan' })] } })
    vi.mocked(getRecordatorios).mockRejectedValue(new ApiError(500, 'Error del servidor (500).'))
    renderizar()
    expect(await screen.findByText('Comprar pan')).toBeInTheDocument()
    expect(await screen.findByRole('alert')).toHaveTextContent('Error del servidor (500).')
  })

  it('ofrece crear y, por cada tarea, estado, edición y menú de acciones', async () => {
    configurar({ agenda: { fecha: '2026-11-10', conHora: [], sinHora: [tarea({ titulo: 'Comprar pan' })] } })
    renderizar()
    await screen.findByText('Comprar pan')
    expect(screen.getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent)).toEqual([
      'Recomendación',
      'Nueva tarea',
      'Marcar «Comprar pan» como hecha',
      'Comprar pan',
      'Acciones de «Comprar pan»',
      'Ver horas anteriores',
      'Nuevo recordatorio',
    ])
  })
})

describe('HoyPage: cambiar la madre', () => {
  it('desde Hoy se puede pasar una subtarea a otra madre', async () => {
    const madre = tarea({ id: 3, titulo: 'Mudanza' })
    const otra = tarea({ id: 4, titulo: 'Viaje' })
    const hija = tarea({ id: 8, titulo: 'Embalar', padreId: 3 })
    configurar({ agenda: { fecha: '2026-11-10', conHora: [], sinHora: [hija] } })
    vi.mocked(getTarea).mockResolvedValue(madre)
    vi.mocked(getTareas).mockResolvedValue([madre, otra, hija])
    vi.mocked(actualizarTarea).mockResolvedValue({ ...hija, padreId: 4 })
    const user = userEvent.setup()
    renderizar()
    await user.click(await screen.findByRole('button', { name: /^Embalar/ }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Cambiar' })).toBeEnabled())
    await user.click(screen.getByRole('button', { name: 'Cambiar' }))
    await user.click(screen.getByRole('button', { name: /^Viaje/ }))
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(actualizarTarea).toHaveBeenCalledWith(8, expect.objectContaining({ padreId: 4 })))
    expect(await screen.findByRole('status')).toHaveTextContent('«Embalar» ahora es subtarea de «Viaje»')
  })
})

describe('HoyPage: recomendación', () => {
  it('el botón abre el diálogo y agendar actualiza la agenda', async () => {
    const user = userEvent.setup()
    configurar()
    const pendiente = tarea({ id: 7, titulo: 'Ordenar el cofre', fecha: null })
    vi.mocked(getProyectos).mockResolvedValue([])
    vi.mocked(getObjetivos).mockResolvedValue([])
    vi.mocked(getRecomendacion).mockResolvedValue([{ tarea: pendiente, subtareas: [] }])
    vi.mocked(agendarTarea).mockImplementation(async () => {
      // Desde ahora la agenda del día trae la tarea agendada.
      vi.mocked(getAgenda).mockResolvedValue({ fecha: '2026-11-10', conHora: [], sinHora: [{ ...pendiente, fecha: '2026-11-10' }] })
      return [{ ...pendiente, fecha: '2026-11-10' }]
    })
    renderizar()
    await screen.findByText('No tienes tareas sin hora para hoy.')

    await user.click(screen.getByRole('button', { name: 'Recomendación' }))
    const dialogo = await screen.findByRole('dialog', { name: 'Recomendación' })
    expect(getRecomendacion).toHaveBeenCalledWith(expect.objectContaining({ fecha: '2026-11-10' }))

    await user.click(await within(dialogo).findByRole('button', { name: 'Agendar «Ordenar el cofre» para hoy' }))

    expect(agendarTarea).toHaveBeenCalledWith(7, { fecha: '2026-11-10', hoy: '2026-11-10', incluirSubtareas: false })
    // El aviso aparece en la región viva del diálogo y la agenda de atrás ya muestra la tarea.
    expect(await within(dialogo).findByRole('status')).toHaveTextContent('«Ordenar el cofre» agendada para hoy')
    await waitFor(() => expect(getAgenda).toHaveBeenCalledTimes(2))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    await user.click(within(dialogo).getByRole('button', { name: 'Cerrar' }))
    expect(await screen.findByText('Ordenar el cofre')).toBeInTheDocument()
  })
})

describe('HoyPage: tarea puntual', () => {
  it('una tarea con inicio y sin fin se dibuja como marca puntual, no como bloque de 30 min', async () => {
    configurar({
      agenda: { fecha: '2026-11-10', conHora: [tarea({ id: 1, titulo: 'Escribirle a X', horaInicio: '17:00:00', prioridad: 'ALTA' })], sinHora: [] },
    })
    renderizar()
    const marca = await screen.findByRole('button', { name: 'Tarea, a las 17:00, Pendiente, prioridad alta, Escribirle a X' })
    expect(marca).toBeInTheDocument()
    expect(screen.queryByText(/17:00–17:30/)).not.toBeInTheDocument()
    expect(screen.queryByText(/TAREA · 17:00–/)).not.toBeInTheDocument()
  })

  it('tocar la marca abre la edición de esa tarea', async () => {
    const user = userEvent.setup()
    configurar({
      agenda: { fecha: '2026-11-10', conHora: [tarea({ id: 1, titulo: 'Escribirle a X', horaInicio: '17:00:00' })], sinHora: [] },
    })
    renderizar()
    await user.click(await screen.findByRole('button', { name: /^Tarea, a las 17:00/ }))
    const dialogo = await screen.findByRole('dialog')
    expect(within(dialogo).getByLabelText('Título')).toHaveValue('Escribirle a X')
    expect(within(dialogo).getByText('Sin hora de fin: queda como un momento puntual.')).toBeInTheDocument()
  })

  it('una tarea con inicio y fin sigue siendo un bloque con su rango', async () => {
    configurar({
      agenda: { fecha: '2026-11-10', conHora: [tarea({ id: 1, titulo: 'Informe', horaInicio: '17:00:00', horaFin: '18:00:00' })], sinHora: [] },
    })
    renderizar()
    expect(await screen.findByText('TAREA · 17:00–18:00')).toBeInTheDocument()
    expect(screen.queryByTestId('marca-puntual')).not.toBeInTheDocument()
  })
})
