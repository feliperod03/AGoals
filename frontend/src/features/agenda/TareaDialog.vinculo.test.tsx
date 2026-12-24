import { QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/api/client'
import { crearQueryClient } from '@/app/queryClient'
import { marcarFrescura } from '@/features/copia/estado'
import { objetivo, proyecto } from '@/features/jerarquia/fabrica'
import { leerPendientes } from '@/features/pendientes/almacen'
import { PendientesDelLayout } from '@/features/pendientes/PendientesDelLayout'
import { AVISO_EN_DISPOSITIVO } from '@/features/pendientes/textos'
import { CLAVE_OBJETIVOS, CLAVE_PROYECTOS } from '@/lib/clavesListas'
import { conSesion, USUARIO_PRUEBA } from '@/test/sesion'
import type { Tarea } from '@/types/tarea'
import { HoyPage } from './HoyPage'

// S3b: una tarea nueva se crea ya ligada a un proyecto y/o a un objetivo, en un solo POST, con y sin conexión.

vi.mock('@/api/tareas', () => ({ getAgenda: vi.fn(), getTarea: vi.fn(), getTareas: vi.fn(), crearTarea: vi.fn(), actualizarTarea: vi.fn() }))
vi.mock('@/api/eventos', () => ({ getEventos: vi.fn(), getEvento: vi.fn() }))
vi.mock('@/api/recordatorios', () => ({ getRecordatorios: vi.fn() }))
vi.mock('@/api/proyectos', () => ({ getProyectos: vi.fn() }))
vi.mock('@/api/objetivos', () => ({ getObjetivos: vi.fn() }))
import { getEventos } from '@/api/eventos'
import { getObjetivos } from '@/api/objetivos'
import { getProyectos } from '@/api/proyectos'
import { getRecordatorios } from '@/api/recordatorios'
import { actualizarTarea, crearTarea, getAgenda, getTareas } from '@/api/tareas'

const AHORA = new Date('2026-11-10T12:00:00-03:00')
const HOY = '2026-11-10'
const SIN_RED = new ApiError(0, 'No se pudo conectar con el servidor.')
const COLGADO = () => new Promise<never>(() => undefined)

const PROYECTOS = [
  proyecto({ id: 8, nombre: 'Mudanza' }),
  proyecto({ id: 9, nombre: 'Álbum', estado: 'EN_PAUSA' }),
  proyecto({ id: 10, nombre: 'Viejo', estado: 'HECHO' }),
]
const OBJETIVOS = [objetivo({ id: 6, nombre: 'Salud' }), objetivo({ id: 7, nombre: 'Ahorro' }), objetivo({ id: 5, nombre: 'Dejado', estado: 'CANCELADO' })]
const CUERPO = { titulo: 'Pintar', descripcion: null, prioridad: null, fecha: null, horaInicio: null, horaFin: null }
const MADRE = tarea({ id: 3, titulo: 'Embalar', fecha: HOY, proyectoId: 8, objetivoId: 6 })

function tarea(parcial: Partial<Tarea>): Tarea {
  return {
    id: 99, titulo: 'Pintar', descripcion: null, estado: 'PENDIENTE', prioridad: null, fecha: null, horaInicio: null, horaFin: null,
    padreId: null, proyectoId: null, objetivoId: null, vecesPospuesta: 0, fechaCreacion: '2026-11-10T12:00:00-03:00', ...parcial,
  }
}

/** Hoy con el cliente de la app. `enCache`: las dos listas ya cargadas hace un minuto, como al leer la copia. */
function renderizar({ enCache = false, conFranja = false, sinHora = [] as Tarea[] } = {}) {
  vi.mocked(getAgenda).mockResolvedValue({ fecha: HOY, conHora: [], sinHora })
  const queryClient = crearQueryClient()
  conSesion(queryClient)
  if (enCache) {
    const hace1min = { updatedAt: AHORA.getTime() - 60_000 }
    queryClient.setQueryData(CLAVE_PROYECTOS, PROYECTOS, hace1min)
    queryClient.setQueryData(CLAVE_OBJETIVOS, OBJETIVOS, hace1min)
    marcarFrescura(queryClient, AHORA.getTime())
  }
  render(
    <QueryClientProvider client={queryClient}>
      {conFranja && <PendientesDelLayout />}
      <HoyPage />
    </QueryClientProvider>,
  )
  return queryClient
}

type Usuario = ReturnType<typeof userEvent.setup>

async function abrirNueva(user: Usuario) {
  await user.click(screen.getByRole('button', { name: 'Nueva tarea' }))
  const dialogo = await screen.findByRole('dialog')
  await user.type(within(dialogo).getByLabelText('Título'), 'Pintar')
  return dialogo
}

const selProyecto = () => screen.getByLabelText('Proyecto')
const selObjetivo = () => screen.getByLabelText('Objetivo')
const textos = (select: HTMLElement) => within(select).getAllByRole('option').map((o) => o.textContent)
const guardar = (user: Usuario) => user.click(screen.getByRole('button', { name: 'Guardar' }))
const cuerpoEnviado = (n = 0) => vi.mocked(crearTarea).mock.calls[n]![0]
const pendientes = () => leerPendientes(USUARIO_PRUEBA.id)
const cerrado = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(AHORA)
  vi.resetAllMocks()
  vi.mocked(getEventos).mockResolvedValue([])
  vi.mocked(getRecordatorios).mockResolvedValue([])
  vi.mocked(getTareas).mockResolvedValue([])
  vi.mocked(getProyectos).mockResolvedValue(PROYECTOS)
  vi.mocked(getObjetivos).mockResolvedValue(OBJETIVOS)
  vi.mocked(crearTarea).mockResolvedValue(tarea({}))
  vi.mocked(actualizarTarea).mockResolvedValue(MADRE)
})

describe('Nueva tarea ligada: con red', () => {
  it('ofrece solo los abiertos, por nombre, con «Sin proyecto» y «Sin objetivo» elegidos', async () => {
    const user = userEvent.setup()
    renderizar()
    await abrirNueva(user)
    await waitFor(() => expect(selProyecto()).toBeEnabled())
    await waitFor(() => expect(selObjetivo()).toBeEnabled())
    expect(textos(selProyecto())).toEqual(['Sin proyecto', 'Álbum', 'Mudanza'])
    expect(textos(selObjetivo())).toEqual(['Sin objetivo', 'Ahorro', 'Salud'])
    expect(selProyecto()).toHaveValue('')
    expect(selObjetivo()).toHaveValue('')
  })

  it.each([
    ['proyecto', '8', '', { proyectoId: 8 }],
    ['objetivo', '', '6', { objetivoId: 6 }],
    ['ambos', '8', '6', { proyectoId: 8, objetivoId: 6 }],
    ['ninguno', '', '', {}],
  ])('%s: el cuerpo lleva solo lo elegido', async (_caso, p, o, extra) => {
    const user = userEvent.setup()
    renderizar()
    await abrirNueva(user)
    await waitFor(() => expect(selProyecto()).toBeEnabled())
    await waitFor(() => expect(selObjetivo()).toBeEnabled())
    if (p) await user.selectOptions(selProyecto(), p)
    if (o) await user.selectOptions(selObjetivo(), o)
    await guardar(user)
    await cerrado()
    expect(crearTarea).toHaveBeenCalledTimes(1)
    // `toStrictEqual`: una clave `undefined` o `null` de más también falla.
    expect(cuerpoEnviado()).toStrictEqual({ ...CUERPO, ...extra })
    expect(pendientes()).toEqual([])
  })

  it('elegir y volver a «Sin proyecto» no manda el id', async () => {
    const user = userEvent.setup()
    renderizar()
    await abrirNueva(user)
    await waitFor(() => expect(selProyecto()).toBeEnabled())
    await user.selectOptions(selProyecto(), '8')
    await user.selectOptions(selProyecto(), '')
    await guardar(user)
    await cerrado()
    expect(cuerpoEnviado()).toStrictEqual(CUERPO)
  })

  it('subtarea: no hereda los de su madre, y puede ligarse además de llevar padreId', async () => {
    const user = userEvent.setup()
    renderizar({ sinHora: [MADRE] })
    await user.click(await screen.findByRole('button', { name: 'Acciones de «Embalar»' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Agregar subtarea' }))
    await user.click(await screen.findByRole('button', { name: 'Crear una nueva' }))
    await user.type(await screen.findByLabelText('Título'), 'Pintar')
    await waitFor(() => expect(selProyecto()).toBeEnabled())
    expect(selProyecto()).toHaveValue('')
    expect(selObjetivo()).toHaveValue('')
    await user.selectOptions(selProyecto(), '9')
    await guardar(user)
    await cerrado()
    expect(cuerpoEnviado()).toStrictEqual({ ...CUERPO, padreId: 3, proyectoId: 9 })
  })

  it('400 por proyecto inexistente: error en el diálogo; lo cambio y guardo: un POST nuevo y la cola vacía', async () => {
    vi.mocked(crearTarea).mockRejectedValueOnce(new ApiError(400, 'El proyecto no existe: 8'))
    const user = userEvent.setup()
    renderizar()
    const dialogo = await abrirNueva(user)
    await waitFor(() => expect(selProyecto()).toBeEnabled())
    await user.selectOptions(selProyecto(), '8')
    await guardar(user)
    expect(await within(dialogo).findByRole('alert')).toHaveTextContent('El proyecto no existe: 8')
    expect(screen.getByLabelText('Título')).toHaveValue('Pintar')
    expect(selProyecto()).toHaveValue('8')
    expect(pendientes()).toEqual([])

    await user.selectOptions(selProyecto(), '9')
    await guardar(user)
    await cerrado()
    expect(crearTarea).toHaveBeenCalledTimes(2)
    expect(cuerpoEnviado(1)).toStrictEqual({ ...CUERPO, proyectoId: 9 })
    expect(pendientes()).toEqual([])
  })

  it('si el elegido desaparece de la lista, sigue a la vista y es el que se manda', async () => {
    const user = userEvent.setup()
    const queryClient = renderizar()
    await abrirNueva(user)
    await waitFor(() => expect(selProyecto()).toBeEnabled())
    await user.selectOptions(selProyecto(), '8')
    act(() => void queryClient.setQueryData(CLAVE_PROYECTOS, [PROYECTOS[1]]))
    await waitFor(() => expect(textos(selProyecto())).toEqual(['Sin proyecto', 'Proyecto n.º 8', 'Álbum']))
    expect(selProyecto()).toHaveValue('8')
    await guardar(user)
    await cerrado()
    expect(cuerpoEnviado()).toMatchObject({ proyectoId: 8 })
  })
})

describe('Nueva tarea ligada: listas sin datos', () => {
  it('cargando: deshabilitados con su nota, y se puede guardar sin vínculo', async () => {
    vi.mocked(getProyectos).mockImplementation(COLGADO)
    vi.mocked(getObjetivos).mockImplementation(COLGADO)
    const user = userEvent.setup()
    renderizar()
    await abrirNueva(user)
    expect(selProyecto()).toBeDisabled()
    expect(selProyecto()).toHaveAccessibleDescription('Cargando proyectos…')
    expect(selObjetivo()).toBeDisabled()
    expect(selObjetivo()).toHaveAccessibleDescription('Cargando objetivos…')
    await guardar(user)
    await cerrado()
    expect(cuerpoEnviado()).toStrictEqual(CUERPO)
  })

  it('fallida: solo ese campo queda deshabilitado con su nota, y se puede guardar', async () => {
    vi.mocked(getProyectos).mockRejectedValue(new ApiError(500, 'Error del servidor'))
    const user = userEvent.setup()
    renderizar()
    await abrirNueva(user)
    await waitFor(() => expect(selProyecto()).toHaveAccessibleDescription('No se pudo cargar la lista de proyectos; puedes guardar sin proyecto.'))
    expect(selProyecto()).toBeDisabled()
    expect(selObjetivo()).toBeEnabled()
    await user.selectOptions(selObjetivo(), '6')
    await guardar(user)
    await cerrado()
    expect(cuerpoEnviado()).toStrictEqual({ ...CUERPO, objetivoId: 6 })
  })
})

describe('Nueva tarea ligada: sin red y sobre la copia', () => {
  it('sin red al guardar: queda en el dispositivo con los dos ids, también en el intento', async () => {
    vi.mocked(crearTarea).mockRejectedValue(SIN_RED)
    const user = userEvent.setup()
    renderizar()
    await abrirNueva(user)
    await waitFor(() => expect(selProyecto()).toBeEnabled())
    await user.selectOptions(selProyecto(), '8')
    await user.selectOptions(selObjetivo(), '6')
    await guardar(user)
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(AVISO_EN_DISPOSITIVO))
    const cuerpo = { ...CUERPO, proyectoId: 8, objetivoId: 6 }
    expect(pendientes()).toEqual([expect.objectContaining({ tipo: 'tarea', cuerpo, intento: expect.objectContaining({ cuerpo }) as unknown })])
  })

  it('sobre la copia, con el refresco de las listas FALLIDO: se elige igual, sin nota', async () => {
    vi.mocked(getProyectos).mockRejectedValue(SIN_RED)
    vi.mocked(getObjetivos).mockRejectedValue(SIN_RED)
    vi.mocked(crearTarea).mockRejectedValue(SIN_RED)
    const user = userEvent.setup()
    const queryClient = renderizar({ enCache: true })
    act(() => void window.dispatchEvent(new Event('offline')))
    await abrirNueva(user)
    await waitFor(() => expect(queryClient.getQueryState(CLAVE_PROYECTOS)?.status).toBe('error'))
    await waitFor(() => expect(queryClient.getQueryState(CLAVE_OBJETIVOS)?.status).toBe('error'))
    expect(selProyecto()).toBeEnabled()
    expect(selProyecto()).not.toHaveAccessibleDescription()
    await user.selectOptions(selProyecto(), '8')
    await user.selectOptions(selObjetivo(), '6')
    await guardar(user)
    await cerrado()
    expect(pendientes()).toEqual([expect.objectContaining({ cuerpo: { ...CUERPO, proyectoId: 8, objetivoId: 6 } })])
  })

  it('copia vieja CON conexión y refresco colgado («Actualizando»): se elige y sale por la cola con los ids', async () => {
    vi.mocked(getProyectos).mockImplementation(COLGADO)
    vi.mocked(getObjetivos).mockImplementation(COLGADO)
    const user = userEvent.setup()
    renderizar({ enCache: true, conFranja: true })
    await abrirNueva(user)
    await waitFor(() => expect(document.querySelector('[data-franja]')).toHaveTextContent(/^Actualizando/), { timeout: 4000 })
    expect(selProyecto()).toBeEnabled()
    await user.selectOptions(selProyecto(), '8')
    await user.selectOptions(selObjetivo(), '6')
    await guardar(user)
    await cerrado()
    // Con tiempo máximo = salió por la cola y no por la mutación directa (que el guard de la copia frenaría).
    expect(crearTarea).toHaveBeenCalledTimes(1)
    expect(crearTarea).toHaveBeenCalledWith({ ...CUERPO, proyectoId: 8, objetivoId: 6 }, { tiempoMaximoMs: 45_000 })
    expect(pendientes()).toEqual([])
  })
})

describe('Editar', () => {
  it('no muestra los campos, no pide las listas y el PUT no lleva los ids', async () => {
    const user = userEvent.setup()
    renderizar({ sinHora: [MADRE] })
    await user.click(await screen.findByRole('button', { name: /^Embalar/ }))
    expect(await screen.findByRole('heading', { name: 'Editar tarea' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Proyecto')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Objetivo')).not.toBeInTheDocument()
    expect(getProyectos).not.toHaveBeenCalled()
    expect(getObjetivos).not.toHaveBeenCalled()
    await guardar(user)
    await waitFor(() => expect(actualizarTarea).toHaveBeenCalledTimes(1))
    const cuerpo = vi.mocked(actualizarTarea).mock.calls[0]![1]
    expect(cuerpo).not.toHaveProperty('proyectoId')
    expect(cuerpo).not.toHaveProperty('objetivoId')
  })
})
