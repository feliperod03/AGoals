import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/api/client'
import { crearQueryClient } from '@/app/queryClient'
import { NOTA_DIALOGO_COPIA } from '@/features/copia/estado'
import { objetivo, proyecto } from '@/features/jerarquia/fabrica'
import { ObjetivoPage } from '@/features/objetivos/ObjetivoPage'
import { ObjetivosPage } from '@/features/objetivos/ObjetivosPage'
import { leerPendientes } from '@/features/pendientes/almacen'
import { AVISO_EN_DISPOSITIVO_MASCULINO } from '@/features/pendientes/textos'
import { ProyectosPage } from '@/features/proyectos/ProyectosPage'
import { sesionSinConfirmar } from '@/features/sesion/useSesion'
import { conSesion, USUARIO_PRUEBA } from '@/test/sesion'
import type { Objetivo } from '@/types/objetivo'
import type { Proyecto } from '@/types/proyecto'

// S3a: crear un proyecto o un objetivo pasa por la cola, como una tarea (S1a). Mismos casos que
// TareaDialog.sinConexion.test.tsx, para los dos tipos. Editar sigue con el PUT de siempre.

vi.mock('@/api/proyectos', () => ({ getProyectos: vi.fn(), crearProyecto: vi.fn(), actualizarProyecto: vi.fn(), borrarProyecto: vi.fn(), getImpactoBorradoProyecto: vi.fn() }))
vi.mock('@/api/objetivos', () => ({ getObjetivos: vi.fn(), crearObjetivo: vi.fn(), actualizarObjetivo: vi.fn(), borrarObjetivo: vi.fn(), getImpactoBorradoObjetivo: vi.fn() }))
vi.mock('@/api/tareas', () => ({ getTareas: vi.fn() }))
vi.mock('@/api/ideas', () => ({ getIdeas: vi.fn() }))
import { getIdeas } from '@/api/ideas'
import { actualizarObjetivo, crearObjetivo, getObjetivos } from '@/api/objetivos'
import { actualizarProyecto, crearProyecto, getProyectos } from '@/api/proyectos'
import { getTareas } from '@/api/tareas'

const PROYECTOS: Proyecto[] = [proyecto({ id: 4, nombre: 'Casa' })]
const OBJETIVOS: Objetivo[] = [objetivo({ id: 6, nombre: 'Salud' })]

function montar(hijo: ReactNode, { sinConfirmar = false, queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } }) } = {}) {
  conSesion(queryClient, sinConfirmar ? sesionSinConfirmar(USUARIO_PRUEBA) : USUARIO_PRUEBA)
  const invalidar = vi.spyOn(queryClient, 'invalidateQueries')
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/x']}>
        <Routes>
          <Route path="/x" element={hijo} />
          <Route path="/objetivos/:id" element={<ObjetivoPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return { invalidar }
}

const pendientes = () => leerPendientes(USUARIO_PRUEBA.id)

async function esperarAviso(texto: string) {
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(texto))
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-10T12:00:00-03:00'))
  vi.resetAllMocks()
  vi.mocked(getProyectos).mockResolvedValue(PROYECTOS)
  vi.mocked(getObjetivos).mockResolvedValue(OBJETIVOS)
  vi.mocked(getTareas).mockResolvedValue([])
  vi.mocked(getIdeas).mockResolvedValue([])
})

const CASOS = [
  {
    tipo: 'proyecto' as const,
    pagina: () => <ProyectosPage />,
    boton: 'Nuevo proyecto',
    existente: 'Casa',
    crear: () => vi.mocked(crearProyecto),
    actualizar: () => vi.mocked(actualizarProyecto),
    creado: (nombre: string) => proyecto({ id: 99, nombre }),
    cuerpo: { nombre: 'Pintar', descripcion: null, estado: 'PENDIENTE', prioridad: null, padreId: null, objetivoId: null },
    aviso: 'Proyecto «Pintar» creado',
  },
  {
    tipo: 'objetivo' as const,
    pagina: () => <ObjetivosPage />,
    boton: 'Nuevo objetivo',
    existente: 'Salud',
    crear: () => vi.mocked(crearObjetivo),
    actualizar: () => vi.mocked(actualizarObjetivo),
    creado: (nombre: string) => objetivo({ id: 99, nombre }),
    cuerpo: { nombre: 'Pintar', descripcion: null, estado: 'PENDIENTE', prioridad: null, padreId: null },
    aviso: 'Objetivo «Pintar» creado',
  },
]

describe.each(CASOS)('Nuevo $tipo por la cola', (caso) => {
  // Los mocks de crear son de tipos distintos; aquí basta con su forma común.
  const crear = () => caso.crear() as unknown as ReturnType<typeof vi.fn>

  async function escribirYGuardar(user: ReturnType<typeof userEvent.setup>, { dobleClic = false, nombre = 'Pintar' } = {}) {
    await screen.findByText(caso.existente)
    await user.click(screen.getByRole('button', { name: caso.boton }))
    const dialogo = await screen.findByRole('dialog')
    await user.type(within(dialogo).getByLabelText('Nombre'), nombre)
    const guardar = within(dialogo).getByRole('button', { name: 'Guardar' })
    if (dobleClic) await user.dblClick(guardar)
    else await user.click(guardar)
    return dialogo
  }

  it('con respuesta: envía con tiempo máximo, confirma como siempre, invalida las dos listas y no deja nada', async () => {
    crear().mockResolvedValue(caso.creado('Pintar'))
    const user = userEvent.setup()
    const { invalidar } = montar(caso.pagina())
    await escribirYGuardar(user)
    await esperarAviso(caso.aviso)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(crear()).toHaveBeenCalledTimes(1)
    expect(crear()).toHaveBeenCalledWith(caso.cuerpo, { tiempoMaximoMs: 45_000 })
    expect(invalidar).toHaveBeenCalledWith({ queryKey: ['proyectos'] })
    expect(invalidar).toHaveBeenCalledWith({ queryKey: ['objetivos'] })
    expect(pendientes()).toEqual([])
  })

  it('sin red: se cierra con el aviso en masculino y queda en el dispositivo (con su intento)', async () => {
    crear().mockRejectedValue(new ApiError(0, 'No se pudo conectar con el servidor: no hay conexión.'))
    const user = userEvent.setup()
    montar(caso.pagina())
    await escribirYGuardar(user)
    await esperarAviso(AVISO_EN_DISPOSITIVO_MASCULINO)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(pendientes()).toEqual([expect.objectContaining({ tipo: caso.tipo, cuerpo: caso.cuerpo, rechazo: null })])
    expect(pendientes()[0]?.intento).not.toBeNull()
  })

  it('con un 5xx igual que sin red', async () => {
    crear().mockRejectedValue(new ApiError(503, 'Error del servidor (503).'))
    const user = userEvent.setup()
    montar(caso.pagina())
    await escribirYGuardar(user)
    await esperarAviso(AVISO_EN_DISPOSITIVO_MASCULINO)
    expect(pendientes()).toHaveLength(1)
  })

  it('lenta: a los 5 s se cierra con el aviso y la cola sigue con ESE envío (sin lanzar otro)', async () => {
    let responder: (r: unknown) => void = () => undefined
    crear().mockReturnValue(new Promise((r) => (responder = r)))
    const user = userEvent.setup()
    montar(caso.pagina())
    const dialogo = await escribirYGuardar(user)
    expect(within(dialogo).getByRole('button', { name: 'Guardando…' })).toBeDisabled()
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(AVISO_EN_DISPOSITIVO_MASCULINO), { timeout: 8000 })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(pendientes()).toHaveLength(1)

    responder(caso.creado('Pintar'))
    await waitFor(() => expect(pendientes()).toEqual([]))
    expect(crear()).toHaveBeenCalledTimes(1)
  }, 20_000)

  it('400: se quita de la cola y el error sale en el diálogo, con lo escrito', async () => {
    crear().mockRejectedValue(new ApiError(400, 'El proyecto padre no existe: 4'))
    const user = userEvent.setup()
    montar(caso.pagina())
    const dialogo = await escribirYGuardar(user)
    expect(await within(dialogo).findByRole('alert')).toHaveTextContent('El proyecto padre no existe: 4')
    expect(within(dialogo).getByLabelText('Nombre')).toHaveValue('Pintar')
    expect(within(dialogo).getByRole('button', { name: 'Guardar' })).toBeEnabled()
    expect(pendientes()).toEqual([])
  })

  it('400 → corrijo → «Guardar» otra vez: el error se limpia, UN solo POST nuevo con lo corregido y nada en la cola', async () => {
    crear()
      .mockRejectedValueOnce(new ApiError(400, 'La solicitud no es válida.'))
      .mockResolvedValueOnce(caso.creado('Pintar la casa'))
    const user = userEvent.setup()
    montar(caso.pagina())
    const dialogo = await escribirYGuardar(user)
    expect(await within(dialogo).findByRole('alert')).toHaveTextContent('La solicitud no es válida.')

    await user.type(within(dialogo).getByLabelText('Nombre'), ' la casa')
    await user.click(within(dialogo).getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(within(dialogo).queryByRole('alert')).not.toBeInTheDocument())
    await esperarAviso(caso.aviso.replace('Pintar', 'Pintar la casa'))
    expect(crear()).toHaveBeenCalledTimes(2)
    expect(crear().mock.calls[1]![0]).toEqual({ ...caso.cuerpo, nombre: 'Pintar la casa' })
    expect(pendientes()).toEqual([])
  })

  it('doble clic en «Guardar» = un solo elemento y un solo POST', async () => {
    crear().mockRejectedValue(new ApiError(0, 'sin red'))
    const user = userEvent.setup()
    montar(caso.pagina())
    await escribirYGuardar(user, { dobleClic: true })
    await esperarAviso(AVISO_EN_DISPOSITIVO_MASCULINO)
    expect(pendientes()).toHaveLength(1)
    expect(crear()).toHaveBeenCalledTimes(1)
  })

  it('con la sesión sin confirmar: queda en el dispositivo sin intentar enviarlo', async () => {
    const user = userEvent.setup()
    montar(caso.pagina(), { sinConfirmar: true })
    await escribirYGuardar(user)
    await esperarAviso(AVISO_EN_DISPOSITIVO_MASCULINO)
    expect(crear()).not.toHaveBeenCalled()
    expect(pendientes()).toEqual([expect.objectContaining({ tipo: caso.tipo, intento: null })])
  })

  it('«Cancelar» durante «Guardando…» no cancela el envío: cierra con el aviso y un 4xx posterior queda como rechazo', async () => {
    let rechazar: (e: unknown) => void = () => undefined
    crear().mockReturnValue(new Promise((_, r) => (rechazar = r)))
    const user = userEvent.setup()
    montar(caso.pagina())
    const dialogo = await escribirYGuardar(user)
    await user.click(within(dialogo).getByRole('button', { name: 'Cancelar' }))
    await esperarAviso(AVISO_EN_DISPOSITIVO_MASCULINO)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(pendientes()).toHaveLength(1)

    rechazar(new ApiError(400, 'La solicitud no es válida.'))
    await waitFor(() => expect(pendientes()[0]?.rechazo).toEqual({ status: 400, mensaje: 'La solicitud no es válida.' }))
  })

  it('cerrar con Escape durante «Guardando…» también deja el aviso y el envío sigue', async () => {
    let responder: (r: unknown) => void = () => undefined
    crear().mockReturnValue(new Promise((r) => (responder = r)))
    const user = userEvent.setup()
    montar(caso.pagina())
    await escribirYGuardar(user)
    await user.keyboard('{Escape}')
    await esperarAviso(AVISO_EN_DISPOSITIVO_MASCULINO)
    responder(caso.creado('Pintar'))
    await waitFor(() => expect(pendientes()).toEqual([]))
  })

  it('editar no pasa por la cola (sigue el PUT de siempre)', async () => {
    const actualizar = caso.actualizar() as unknown as ReturnType<typeof vi.fn>
    actualizar.mockImplementation(async (id: number, r: object) => ({ ...caso.creado('x'), ...r, id }))
    const user = userEvent.setup()
    montar(caso.pagina())
    await user.click(await screen.findByRole('button', { name: `Acciones de «${caso.existente}»` }))
    await user.click(await screen.findByRole('menuitem', { name: 'Editar' }))
    const dialogo = await screen.findByRole('dialog')
    await user.type(within(dialogo).getByLabelText('Nombre'), ' 2')
    await user.click(within(dialogo).getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(actualizar).toHaveBeenCalledTimes(1))
    expect(crear()).not.toHaveBeenCalled()
    expect(pendientes()).toEqual([])
  })

  it('sobre la copia: crear funciona (queda en la cola) y editar sigue congelado', async () => {
    const user = userEvent.setup()
    // El queryClient de la app: su MutationCache frena las mutaciones sobre la copia.
    montar(caso.pagina(), { sinConfirmar: true, queryClient: crearQueryClient() })
    await escribirYGuardar(user)
    await esperarAviso(AVISO_EN_DISPOSITIVO_MASCULINO)
    expect(pendientes()).toEqual([expect.objectContaining({ tipo: caso.tipo, cuerpo: caso.cuerpo })])

    await user.click(screen.getByRole('button', { name: `Acciones de «${caso.existente}»` }))
    await user.click(await screen.findByRole('menuitem', { name: 'Editar' }))
    const dialogo = await screen.findByRole('dialog')
    expect(within(dialogo).getByText(NOTA_DIALOGO_COPIA)).toBeInTheDocument()
    expect(within(dialogo).getByRole('button', { name: 'Guardar' })).toBeDisabled()
    expect(caso.actualizar()).not.toHaveBeenCalled()
  })
})

describe('Nuevo proyecto por la cola: padre, objetivo y detalle del objetivo', () => {
  it('el padre y el objetivo elegidos viajan en el cuerpo encolado y en el POST', async () => {
    vi.mocked(crearProyecto).mockRejectedValue(new ApiError(0, 'sin red'))
    const user = userEvent.setup()
    montar(<ProyectosPage />)
    await screen.findByText('Casa')
    await user.click(screen.getByRole('button', { name: 'Nuevo proyecto' }))
    const dialogo = await screen.findByRole('dialog')
    await user.type(within(dialogo).getByLabelText('Nombre'), 'Pintar')
    await user.selectOptions(within(dialogo).getByLabelText('Objetivo'), '6')
    await user.click(within(dialogo).getByRole('button', { name: 'Cambiar' }))
    await user.click(within(dialogo).getByRole('button', { name: /Casa/ }))
    await user.click(within(dialogo).getByRole('button', { name: 'Guardar' }))
    await esperarAviso(AVISO_EN_DISPOSITIVO_MASCULINO)
    const esperado = { nombre: 'Pintar', descripcion: null, estado: 'PENDIENTE', prioridad: null, padreId: 4, objetivoId: 6 }
    expect(crearProyecto).toHaveBeenCalledWith(esperado, { tiempoMaximoMs: 45_000 })
    expect(pendientes()).toEqual([expect.objectContaining({ tipo: 'proyecto', cuerpo: esperado })])
  })

  it('desde el detalle de un objetivo («Agregar proyecto» → «Crear uno nuevo»): sale con el objetivo prefijado', async () => {
    vi.mocked(crearProyecto).mockRejectedValue(new ApiError(0, 'sin red'))
    const user = userEvent.setup()
    // Montado en la ruta del detalle.
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    conSesion(queryClient)
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/objetivos/6']}>
          <Routes>
            <Route path="/objetivos/:id" element={<ObjetivoPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    await screen.findByRole('heading', { name: 'Salud', level: 1 })
    await user.click(await screen.findByRole('button', { name: 'Agregar proyecto' }))
    const eleccion = await screen.findByRole('dialog')
    await user.click(within(eleccion).getByRole('button', { name: 'Crear uno nuevo' }))
    const dialogo = await screen.findByRole('dialog', { name: 'Nuevo proyecto' })
    expect(within(dialogo).getByRole('combobox', { name: 'Objetivo' })).toHaveValue('6')
    await user.type(within(dialogo).getByLabelText('Nombre'), 'Correr')
    await user.click(within(dialogo).getByRole('button', { name: 'Guardar' }))
    await esperarAviso(AVISO_EN_DISPOSITIVO_MASCULINO)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(pendientes()).toEqual([
      expect.objectContaining({
        tipo: 'proyecto',
        cuerpo: { nombre: 'Correr', descripcion: null, estado: 'PENDIENTE', prioridad: null, padreId: null, objetivoId: 6 },
      }),
    ])
  })
})
