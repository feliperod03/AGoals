import { onlineManager, QueryClientProvider, type QueryClient } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StrictMode } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/api/client'
import { Layout } from '@/app/Layout'
import { crearQueryClient } from '@/app/queryClient'
import { objetivo, proyecto } from '@/features/jerarquia/fabrica'
import { atribuir, escribirPendiente, leerPendiente, leerPendientes } from '@/features/pendientes/almacen'
import type { PendienteIdea } from '@/features/pendientes/tipos'
import { sesionSinConfirmar, type UsuarioSesion } from '@/features/sesion/useSesion'
import { aIsoConDesfase } from '@/lib/fechas'
import { simularLocks } from '@/test/locks'
import { USUARIO_PRUEBA } from '@/test/sesion'
import type { Idea, IdeaRequest } from '@/types/idea'
import type { Usuario } from '@/types/usuario'
import { olvidarAutoguardados } from './autoguardado'
import { borradoresNuevos, claveDeNueva, escribirBorrador, leerBorrador } from './borrador'
import type { CamposIdea } from './campos'
import { adoptarHuerfanas } from './huerfanas'
import { candadoDeNueva } from './reservas'
import { HojaIdeaPage } from './HojaIdeaPage'
import { IdeasPage } from './IdeasPage'
import { UrlActual } from './UbicacionDePrueba'

// S1b, de punta a punta con el Layout real: la hoja, la cola, el adoptador de huérfanos y «Seguir escribiendo». Las
// respuestas lentas se retienen con promesas; nada de ventanas de tiempo cortas.

vi.mock('@/api/auth', () => ({ login: vi.fn(), logout: vi.fn(), yo: vi.fn(), pedirCsrf: vi.fn() }))
// S2: `MantenerCopia` (en el Layout) trae las seis listas con sus propios GET; aquí se prueba la cola, sin ese ruido
// (se prueba aparte en `features/copia`).
vi.mock('@/features/copia/MantenerCopia', () => ({ MantenerCopia: () => null }))
vi.mock('@/api/recordatorios', () => ({ getRecordatoriosVencidos: vi.fn(), marcarRecordatorioEnviado: vi.fn() }))
vi.mock('@/api/tareas', () => ({ crearTarea: vi.fn(), getTareas: vi.fn() }))
vi.mock('@/api/ideas', () => ({
  getIdeas: vi.fn(),
  getIdea: vi.fn(),
  crearIdea: vi.fn(),
  actualizarIdea: vi.fn(),
  concluirIdea: vi.fn(),
  reabrirIdea: vi.fn(),
  borrarIdea: vi.fn(),
}))
vi.mock('@/api/proyectos', () => ({ getProyectos: vi.fn(), crearProyecto: vi.fn(), actualizarProyecto: vi.fn(), borrarProyecto: vi.fn(), getImpactoBorradoProyecto: vi.fn() }))
vi.mock('@/api/objetivos', () => ({ getObjetivos: vi.fn(), crearObjetivo: vi.fn(), actualizarObjetivo: vi.fn(), borrarObjetivo: vi.fn(), getImpactoBorradoObjetivo: vi.fn() }))
import { logout, yo } from '@/api/auth'
import { actualizarIdea, crearIdea, getIdea, getIdeas } from '@/api/ideas'
import { getObjetivos } from '@/api/objetivos'
import { getProyectos } from '@/api/proyectos'
import { getRecordatoriosVencidos } from '@/api/recordatorios'

const ESPERA = { timeout: 5000 }
const VACIOS: CamposIdea = { titulo: '', descripcion: '', conclusion: '', proyectoId: null, objetivoId: null }
const OTRO: Usuario = { id: 2, nombreUsuario: 'ana', email: 'ana@agoals.local' }
const CUERPO = (titulo: string, descripcion: string | null = null): IdeaRequest => ({ titulo, descripcion, proyectoId: null, objetivoId: null, conclusion: null })

/** El «servidor» de ideas y si hay red. */
let servidor: Idea[]
let hayRed: boolean
let siguienteId: number

const sinRed = () => new ApiError(0, 'No hay conexión con el servidor.')

beforeEach(() => {
  vi.resetAllMocks()
  localStorage.clear()
  olvidarAutoguardados()
  servidor = []
  hayRed = true
  siguienteId = 77
  vi.mocked(getRecordatoriosVencidos).mockResolvedValue([])
  vi.mocked(logout).mockResolvedValue(undefined)
  vi.mocked(getProyectos).mockResolvedValue([proyecto({ id: 5, nombre: 'Casa' })])
  vi.mocked(getObjetivos).mockResolvedValue([objetivo({ id: 8, nombre: 'Salud' })])
  vi.mocked(getIdeas).mockImplementation(async () => {
    if (!hayRed) throw sinRed()
    return servidor.map((i) => ({ ...i }))
  })
  vi.mocked(getIdea).mockImplementation(async (id) => {
    if (!hayRed) throw sinRed()
    return { ...servidor.find((i) => i.id === id)! }
  })
  vi.mocked(crearIdea).mockImplementation(async (r) => {
    if (!hayRed) throw sinRed()
    const nueva: Idea = { id: siguienteId++, ...r, descripcion: r.descripcion ?? '', estado: 'PLANTEADA', fechaCreacion: aIsoConDesfase(new Date()), fechaCierre: null }
    servidor.push(nueva)
    return { ...nueva }
  })
  vi.mocked(actualizarIdea).mockImplementation(async (id, r) => {
    if (!hayRed) throw sinRed()
    servidor = servidor.map((i) => (i.id === id ? { ...i, ...r, descripcion: r.descripcion ?? '' } : i))
    return { ...servidor.find((i) => i.id === id)! }
  })
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }))
})
afterEach(() => {
  vi.unstubAllGlobals()
  onlineManager.setOnline(true)
})

function renderizarApp({
  ruta = '/ideas/nueva',
  sesion = USUARIO_PRUEBA,
  historial = ['/ideas'],
  estricto = false,
}: { ruta?: string | { pathname: string; state?: unknown }; sesion?: UsuarioSesion; historial?: string[]; estricto?: boolean } = {}) {
  const queryClient: QueryClient = crearQueryClient()
  queryClient.setQueryData(['sesion'], sesion)
  const arbol = (
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[...historial, ruta]} initialIndex={historial.length}>
        <Routes>
          <Route path="login" element={<h1>Pantalla de login</h1>} />
          <Route element={<Layout />}>
            <Route path="ideas" element={<IdeasPage />} />
            <Route path="ideas/:id" element={<HojaIdeaPage />} />
          </Route>
        </Routes>
        <UrlActual />
      </MemoryRouter>
    </QueryClientProvider>
  )
  const vista = render(estricto ? <StrictMode>{arbol}</StrictMode> : arbol)
  return { queryClient, vista, user: userEvent.setup() }
}

const titulo = () => screen.getByLabelText('Título') as HTMLTextAreaElement
const descripcion = () => screen.getByLabelText('Descripción') as HTMLTextAreaElement
const url = () => screen.getByTestId('url-actual').textContent
/** La píldora visible de la franja (S2: la región viva va aparte). */
const franja = () => document.querySelector('[data-franja]') as HTMLElement
const ideasEnCola = () => leerPendientes(1).filter((p): p is PendienteIdea => p.tipo === 'idea')
const volverLaRed = async () => {
  hayRed = true
  await act(async () => void window.dispatchEvent(new Event('online')))
}

/** Sale de la hoja con «← Ideas» y espera la lista. */
async function salirDeLaHoja(user: ReturnType<typeof userEvent.setup>) {
  const barra = document.querySelector('[data-hoja-idea]') as HTMLElement
  await user.click(within(barra).getByRole('link', { name: /^Ideas$/ }))
  await screen.findByRole('heading', { name: 'Ideas', level: 1 })
}

function borradorDeNueva(token: string, local: Partial<CamposIdea>, intento: IdeaRequest | null = null, en = aIsoConDesfase(new Date())) {
  escribirBorrador(1, claveDeNueva(token), VACIOS, { ...VACIOS, ...local }, null, new Date(), intento ? { cuerpo: intento, en } : null)
}

function elementoIdea(id: string, cuerpo: IdeaRequest, intento: IdeaRequest | null = null): PendienteIdea {
  return { v: 1, id, tipo: 'idea', cuerpo, creadoEn: aIsoConDesfase(new Date()), intento: intento ? { cuerpo: intento, en: aIsoConDesfase(new Date()) } : null, rechazo: null }
}

describe('Idea nueva sin red: traspaso a la cola', () => {
  it('escribir sin red y salir: queda en la cola (franja «1 por enviar»), sin borrador; al volver la red, UNA idea', async () => {
    hayRed = false
    const { user } = renderizarApp()
    await user.type(await screen.findByLabelText('Título'), 'Regar')
    await screen.findByText('Guardada en este dispositivo · se enviará sola', { selector: '[data-estado-guardado]' }, ESPERA)
    await salirDeLaHoja(user)
    await waitFor(() => expect(ideasEnCola()).toHaveLength(1), ESPERA)
    expect(borradoresNuevos(1)).toHaveLength(0)
    expect(within(franja()).getByRole('button', { name: /1 por enviar/ })).toBeInTheDocument()
    await volverLaRed()
    await waitFor(() => expect(ideasEnCola()).toHaveLength(0), ESPERA)
    expect(servidor.map((i) => i.titulo)).toEqual(['Regar'])
  })

  it('StrictMode: una sola idea en la cola y una sola en el servidor', async () => {
    hayRed = false
    const { user } = renderizarApp({ estricto: true })
    await user.type(await screen.findByLabelText('Título'), 'Una')
    await screen.findByText('Guardada en este dispositivo · se enviará sola', { selector: '[data-estado-guardado]' }, ESPERA)
    await salirDeLaHoja(user)
    await waitFor(() => expect(ideasEnCola()).toHaveLength(1), ESPERA)
    await volverLaRed()
    await waitFor(() => expect(ideasEnCola()).toHaveLength(0), ESPERA)
    expect(servidor).toHaveLength(1)
  })

  it('con la sesión sin confirmar no sale ningún POST; al salir pasa a la cola y no se envía mientras siga sin confirmar', async () => {
    const { user } = renderizarApp({ sesion: sesionSinConfirmar(USUARIO_PRUEBA) })
    await user.type(await screen.findByLabelText('Título'), 'Anotada')
    await screen.findByText('Guardada en este dispositivo · se enviará sola', { selector: '[data-estado-guardado]' }, ESPERA)
    expect(crearIdea).not.toHaveBeenCalled()
    await salirDeLaHoja(user)
    await waitFor(() => expect(ideasEnCola()).toHaveLength(1), ESPERA)
    expect(crearIdea).not.toHaveBeenCalled()
  })

  it('sesión vencida (401) con la hoja abierta → /login → al volver a entrar, una sola idea', async () => {
    vi.mocked(crearIdea).mockRejectedValueOnce(new ApiError(401, 'Sesión vencida'))
    const { user, queryClient } = renderizarApp()
    await user.type(await screen.findByLabelText('Título'), 'Antes del 401')
    await screen.findByText('Sesión cerrada', undefined, ESPERA)
    // El flujo de sesión de siempre: sin usuario, la hoja se desmonta (y RequiereSesion lleva a /login).
    act(() => queryClient.setQueryData(['sesion'], null))
    await waitFor(() => expect(ideasEnCola()).toHaveLength(1), ESPERA)
    expect(ideasEnCola()[0]!.rechazo).toBeNull()
    act(() => queryClient.setQueryData(['sesion'], USUARIO_PRUEBA))
    await waitFor(() => expect(ideasEnCola()).toHaveLength(0), ESPERA)
    expect(servidor.map((i) => i.titulo)).toEqual(['Antes del 401'])
  })

  it('con localStorage lleno y sin red: «No se guardó» (sin «en el dispositivo»); con red se crea igual', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('lleno', 'QuotaExceededError')
    })
    hayRed = false
    const { user } = renderizarApp()
    await user.type(await screen.findByLabelText('Título'), 'Sin copia')
    expect(await screen.findByRole('button', { name: 'Reintentar' }, ESPERA)).toBeInTheDocument()
    expect(screen.queryByText('Guardada en este dispositivo · se enviará sola')).not.toBeInTheDocument()
    hayRed = true
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    await waitFor(() => expect(servidor).toHaveLength(1), ESPERA)
    setItem.mockRestore()
  })

  it('salir y entrar con otra cuenta: la otra no la ve ni la envía; al volver la primera, se envía', async () => {
    hayRed = false
    const { user, queryClient } = renderizarApp()
    await user.type(await screen.findByLabelText('Título'), 'De Felipe')
    await screen.findByText('Guardada en este dispositivo · se enviará sola', { selector: '[data-estado-guardado]' }, ESPERA)
    await salirDeLaHoja(user)
    await waitFor(() => expect(ideasEnCola()).toHaveLength(1), ESPERA)
    hayRed = true
    vi.mocked(crearIdea).mockClear() // solo cuentan los envíos desde aquí (los de antes fallaron sin red)
    act(() => queryClient.setQueryData(['sesion'], OTRO))
    await act(async () => void window.dispatchEvent(new Event('online')))
    await waitFor(() => expect(franja()).toBeEmptyDOMElement())
    expect(crearIdea).not.toHaveBeenCalled()
    act(() => queryClient.setQueryData(['sesion'], USUARIO_PRUEBA))
    await waitFor(() => expect(ideasEnCola()).toHaveLength(0), ESPERA)
    expect(servidor.map((i) => i.titulo)).toEqual(['De Felipe'])
  })
})

describe('App muerta en cada paso del traspaso (con Web Locks)', () => {
  beforeEach(() => void simularLocks())

  it('antes de escribir la cola (solo el borrador): se adopta y se envía UNA idea', async () => {
    borradorDeNueva('t1', { titulo: 'Huérfana' })
    renderizarApp({ ruta: '/ideas', historial: [] })
    await waitFor(() => expect(servidor.map((i) => i.titulo)).toEqual(['Huérfana']), ESPERA)
    expect(borradoresNuevos(1)).toHaveLength(0)
    expect(ideasEnCola()).toHaveLength(0)
  })

  it('con la cola escrita y el borrador sin borrar (mismo token): manda la cola, se borra el borrador y hay 1 POST', async () => {
    escribirPendiente(1, elementoIdea('t1', CUERPO('Doble')))
    borradorDeNueva('t1', { titulo: 'Doble' })
    renderizarApp({ ruta: '/ideas', historial: [] })
    await waitFor(() => expect(ideasEnCola()).toHaveLength(0), ESPERA)
    expect(borradoresNuevos(1)).toHaveLength(0)
    expect(crearIdea).toHaveBeenCalledTimes(1)
    expect(servidor).toHaveLength(1)
  })

  it('con el borrador ya borrado (solo la cola): la ronda la envía', async () => {
    escribirPendiente(1, elementoIdea('t1', CUERPO('Solo cola')))
    renderizarApp({ ruta: '/ideas', historial: [] })
    await waitFor(() => expect(servidor.map((i) => i.titulo)).toEqual(['Solo cola']), ESPERA)
  })

  it('a mitad del POST, y la idea SÍ se creó: se adopta con su intento, se concilia y hay 0 POST', async () => {
    servidor.push({ id: 40, ...CUERPO('A medias'), descripcion: '', estado: 'PLANTEADA', fechaCreacion: aIsoConDesfase(new Date()), fechaCierre: null })
    borradorDeNueva('t1', { titulo: 'A medias' }, CUERPO('A medias'))
    renderizarApp({ ruta: '/ideas', historial: [] })
    await waitFor(() => expect(borradoresNuevos(1)).toHaveLength(0), ESPERA)
    await waitFor(() => expect(ideasEnCola()).toHaveLength(0), ESPERA)
    expect(crearIdea).not.toHaveBeenCalled()
    expect(servidor).toHaveLength(1)
  })

  it('a mitad del POST, y la idea NO llegó: 1 POST', async () => {
    borradorDeNueva('t1', { titulo: 'A medias' }, CUERPO('A medias'))
    renderizarApp({ ruta: '/ideas', historial: [] })
    await waitFor(() => expect(servidor.map((i) => i.titulo)).toEqual(['A medias']), ESPERA)
    expect(crearIdea).toHaveBeenCalledTimes(1)
  })
})

describe('Huérfanos', () => {
  it('NO se adopta si otra pestaña tiene la hoja abierta (sostiene su candado); al soltarlo y volver a primer plano, sí', async () => {
    const locks = simularLocks()
    borradorDeNueva('t1', { titulo: 'En otra pestaña' })
    const soltar = locks.sostenerDesdeOtraPestana(candadoDeNueva(1, 't1'))
    renderizarApp({ ruta: '/ideas', historial: [] })
    await screen.findByRole('heading', { name: 'Ideas', level: 1 })
    await waitFor(() => expect(locks.pedidos).toContain(candadoDeNueva(1, 't1')))
    expect(leerBorrador(1, claveDeNueva('t1'))).not.toBeNull()
    expect(ideasEnCola()).toHaveLength(0)
    expect(crearIdea).not.toHaveBeenCalled()
    soltar()
    // La otra pestaña cierra la hoja: el candado se libera unas microtareas después.
    await waitFor(() => expect(locks.tomado(candadoDeNueva(1, 't1'))).toBe(false))
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    await act(async () => void document.dispatchEvent(new Event('visibilitychange')))
    await waitFor(() => expect(leerBorrador(1, claveDeNueva('t1'))).toBeNull(), ESPERA)
    await waitFor(() => expect(servidor.map((i) => i.titulo)).toEqual(['En otra pestaña']), ESPERA)
  })

  it('sin Web Locks no se adopta nada y la lista lo ofrece como antes', async () => {
    borradorDeNueva('t1', { titulo: 'Sin candados' })
    renderizarApp({ ruta: '/ideas', historial: [] })
    expect(await screen.findByText(/Tienes una idea nueva sin guardar: «Sin candados»/)).toBeInTheDocument()
    expect(leerBorrador(1, claveDeNueva('t1'))).not.toBeNull()
    expect(ideasEnCola()).toHaveLength(0)
  })

  it('con Web Locks, «Nueva idea» abre siempre en blanco y la lista no ofrece borradores', async () => {
    const locks = simularLocks()
    borradorDeNueva('t1', { titulo: 'Retenida' })
    const soltar = locks.sostenerDesdeOtraPestana(candadoDeNueva(1, 't1'))
    const { user } = renderizarApp({ ruta: '/ideas', historial: [] })
    await user.click(await screen.findByRole('link', { name: 'Nueva idea' }))
    expect(await screen.findByLabelText('Título')).toHaveValue('')
    expect(screen.queryByText(/Tienes una idea nueva sin guardar/)).not.toBeInTheDocument()
    soltar()
  })
})

describe('«Seguir escribiendo»', () => {
  it('ida y vuelta: de la cola a su hoja (con el texto y el intento) y, al salir sin red, de vuelta a la cola con lo nuevo', async () => {
    hayRed = false
    escribirPendiente(1, elementoIdea('t1', CUERPO('Huerta', 'tomates'), CUERPO('Huerta', 'tomates')))
    const { user } = renderizarApp({ ruta: '/ideas', historial: [] })
    await user.click(await within(franja()).findByRole('button', { name: /1 por enviar/ }))
    const dialogo = await screen.findByRole('dialog', { name: 'Por enviar' })
    await user.click(within(dialogo).getByRole('button', { name: 'Seguir escribiendo' }))
    expect(await screen.findByLabelText('Título')).toHaveValue('Huerta')
    expect(descripcion()).toHaveValue('tomates')
    // Primero el borrador (con su intento), después fuera de la cola.
    expect(leerBorrador(1, claveDeNueva('t1'))?.intento?.cuerpo).toEqual(CUERPO('Huerta', 'tomates'))
    expect(leerPendiente(1, 't1')).toBeNull()
    await user.type(descripcion(), ' y albahaca')
    await screen.findByText('Guardada en este dispositivo · se enviará sola', { selector: '[data-estado-guardado]' }, ESPERA)
    await salirDeLaHoja(user)
    await waitFor(() => expect(ideasEnCola()).toHaveLength(1), ESPERA)
    const vuelta = ideasEnCola()[0]!
    expect(vuelta.id).toBe('t1')
    expect(vuelta.cuerpo.descripcion).toBe('tomates y albahaca')
    expect(vuelta.intento?.cuerpo).toEqual(CUERPO('Huerta', 'tomates')) // el intento viaja
    expect(borradoresNuevos(1)).toHaveLength(0)
  })

  it('respuesta perdida y seguir escribiendo: con la idea creada, al volver la red hay 1 PUT y 0 POST', async () => {
    hayRed = false
    // El POST del intento llegó al servidor, pero la respuesta se perdió.
    servidor.push({ id: 40, ...CUERPO('Huerta', 'tomates'), estado: 'PLANTEADA', fechaCreacion: aIsoConDesfase(new Date()), fechaCierre: null } as Idea)
    escribirPendiente(1, elementoIdea('t1', CUERPO('Huerta', 'tomates'), CUERPO('Huerta', 'tomates')))
    const { user } = renderizarApp({ ruta: '/ideas', historial: [] })
    await user.click(await within(franja()).findByRole('button', { name: /1 por enviar/ }))
    await user.click(within(await screen.findByRole('dialog', { name: 'Por enviar' })).getByRole('button', { name: 'Seguir escribiendo' }))
    await user.type(await screen.findByLabelText('Descripción'), ' y albahaca')
    await screen.findByText('Guardada en este dispositivo · se enviará sola', { selector: '[data-estado-guardado]' }, ESPERA)
    await volverLaRed()
    await waitFor(() => expect(url()).toBe('/ideas/40'), ESPERA)
    await waitFor(() => expect(actualizarIdea).toHaveBeenCalledWith(40, expect.objectContaining({ descripcion: 'tomates y albahaca' })), ESPERA)
    expect(crearIdea).not.toHaveBeenCalled()
    expect(servidor).toHaveLength(1)
  })

  it('solo las ideas lo tienen (una tarea por enviar, no)', async () => {
    hayRed = false
    escribirPendiente(1, elementoIdea('t1', CUERPO('Una idea')))
    escribirPendiente(1, { v: 1, id: 'tarea', tipo: 'tarea', cuerpo: { titulo: 'Una tarea', descripcion: null, prioridad: null, fecha: null, horaInicio: null, horaFin: null }, creadoEn: aIsoConDesfase(new Date()), intento: null, rechazo: null })
    const { user } = renderizarApp({ ruta: '/ideas', historial: [] })
    await user.click(await within(franja()).findByRole('button', { name: /2 por enviar/ }))
    const dialogo = await screen.findByRole('dialog', { name: 'Por enviar' })
    const filas = within(dialogo).getAllByRole('listitem')
    const fila = (texto: string) => filas.find((f) => f.textContent?.includes(texto))!
    expect(within(fila('Una idea')).getByRole('button', { name: 'Seguir escribiendo' })).toBeInTheDocument()
    expect(within(fila('Una tarea')).queryByRole('button', { name: 'Seguir escribiendo' })).not.toBeInTheDocument()
  })

  it('no está disponible mientras se envía', async () => {
    let soltarPost: () => void = () => {}
    vi.mocked(crearIdea).mockImplementationOnce(
      (r) =>
        new Promise((res) => {
          soltarPost = () => res({ id: 90, ...r, descripcion: r.descripcion ?? '', estado: 'PLANTEADA', fechaCreacion: aIsoConDesfase(new Date()), fechaCierre: null })
        }),
    )
    escribirPendiente(1, elementoIdea('t1', CUERPO('Enviándose')))
    const { user } = renderizarApp({ ruta: '/ideas', historial: [] })
    await waitFor(() => expect(crearIdea).toHaveBeenCalledTimes(1), ESPERA)
    await user.click(await within(franja()).findByRole('button', { name: /1 por enviar/ }))
    const dialogo = await screen.findByRole('dialog', { name: 'Por enviar' })
    expect(within(dialogo).getByRole('button', { name: 'Seguir escribiendo' })).toBeDisabled()
    await act(async () => soltarPost())
  })
})

describe('Token reutilizado (Adelante o recargar con `state.token`)', () => {
  it('con la primera todavía en la cola: la hoja abre en blanco con OTRO token; quedan dos ideas y ninguna pisada', async () => {
    hayRed = false
    escribirPendiente(1, elementoIdea('t1', CUERPO('Primera')))
    const { user } = renderizarApp({ ruta: { pathname: '/ideas/nueva', state: { token: 't1' } } })
    expect(await screen.findByLabelText('Título')).toHaveValue('')
    await user.type(titulo(), 'Segunda')
    await screen.findByText('Guardada en este dispositivo · se enviará sola', { selector: '[data-estado-guardado]' }, ESPERA)
    await salirDeLaHoja(user)
    await waitFor(() => expect(ideasEnCola()).toHaveLength(2), ESPERA)
    expect(leerPendiente(1, 't1')?.cuerpo).toEqual(CUERPO('Primera'))
    await volverLaRed()
    await waitFor(() => expect(ideasEnCola()).toHaveLength(0), ESPERA)
    expect(servidor.map((i) => i.titulo).sort()).toEqual(['Primera', 'Segunda'])
  })

  it('con la primera ya enviada (token atribuido): la segunda sale como idea NUEVA, sin PUT sobre la primera', async () => {
    servidor.push({ id: 40, ...CUERPO('Primera'), descripcion: '', estado: 'PLANTEADA', fechaCreacion: aIsoConDesfase(new Date()), fechaCierre: null })
    const ahora = new Date()
    atribuir(1, { tipo: 'idea', idServidor: 40, idElemento: 't1', en: aIsoConDesfase(ahora) }, ahora)
    const { user } = renderizarApp({ ruta: { pathname: '/ideas/nueva', state: { token: 't1' } } })
    expect(await screen.findByLabelText('Título')).toHaveValue('')
    await user.type(titulo(), 'Segunda')
    await waitFor(() => expect(servidor).toHaveLength(2), ESPERA)
    expect(actualizarIdea).not.toHaveBeenCalledWith(40, expect.anything())
    expect(servidor.find((i) => i.id === 40)?.titulo).toBe('Primera')
  })

  it('traspaso con un token que ya está en la cola con OTRO contenido: se encola con id nuevo y la primera queda intacta', async () => {
    hayRed = false
    // La hoja abrió con su borrador (token t1) y, mientras tanto, t1 apareció en la cola con otro texto.
    borradorDeNueva('t1', { titulo: 'Escrita en la hoja' })
    const { user } = renderizarApp({ ruta: { pathname: '/ideas/nueva', state: { token: 't1' } } })
    expect(await screen.findByLabelText('Título')).toHaveValue('Escrita en la hoja')
    escribirPendiente(1, elementoIdea('t1', CUERPO('Ya en la cola')))
    await salirDeLaHoja(user)
    await waitFor(() => expect(ideasEnCola()).toHaveLength(2), ESPERA)
    expect(leerPendiente(1, 't1')?.cuerpo).toEqual(CUERPO('Ya en la cola'))
    expect(ideasEnCola().map((p) => p.cuerpo.titulo).sort()).toEqual(['Escrita en la hoja', 'Ya en la cola'])
    expect(borradoresNuevos(1)).toHaveLength(0)
  })
})

describe('«Se enviará sola» con la hoja abierta (cada 30 s)', () => {
  beforeEach(() => {
    // Solo el intervalo es falso: el autoguardado y las esperas de Testing Library siguen con el reloj real.
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
  })
  afterEach(() => vi.useRealTimers())

  it('tras un 5xx con conexión y sin escribir nada: a los 30 s concilia (GET) y reintenta el POST', async () => {
    vi.mocked(crearIdea).mockRejectedValueOnce(new ApiError(503, 'El servidor no está disponible.'))
    const { user } = renderizarApp()
    await user.type(await screen.findByLabelText('Título'), 'Hola')
    await screen.findByText('Guardada en este dispositivo · se enviará sola', { selector: '[data-estado-guardado]' }, ESPERA)
    expect(crearIdea).toHaveBeenCalledTimes(1)
    act(() => void vi.advanceTimersByTime(29_999))
    expect(crearIdea).toHaveBeenCalledTimes(1)
    expect(getIdeas).not.toHaveBeenCalled()
    act(() => void vi.advanceTimersByTime(1))
    await waitFor(() => expect(url()).toBe('/ideas/77'), ESPERA)
    expect(getIdeas).toHaveBeenCalledTimes(1) // conciliar antes de repetir
    expect(vi.mocked(getIdeas).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(crearIdea).mock.invocationCallOrder[1]!)
    expect(crearIdea).toHaveBeenCalledTimes(2)
    expect(servidor).toHaveLength(1)
  })

  it('con la sesión sin confirmar, el tic de los 30 s pide /yo y, al confirmarse, sale el POST', async () => {
    vi.mocked(yo).mockResolvedValue(USUARIO_PRUEBA)
    const { user } = renderizarApp({ sesion: sesionSinConfirmar(USUARIO_PRUEBA) })
    await user.type(await screen.findByLabelText('Título'), 'Hola')
    await screen.findByText('Guardada en este dispositivo · se enviará sola', { selector: '[data-estado-guardado]' }, ESPERA)
    vi.mocked(yo).mockClear()
    act(() => void vi.advanceTimersByTime(30_000))
    await waitFor(() => expect(yo).toHaveBeenCalled(), ESPERA)
    await waitFor(() => expect(url()).toBe('/ideas/77'), ESPERA)
    expect(crearIdea).toHaveBeenCalledTimes(1)
  })
})

describe('Hoja nueva: el POST y el candado', () => {
  it('el POST de la hoja lleva tiempo máximo de 45 s', async () => {
    const { user } = renderizarApp()
    await user.type(await screen.findByLabelText('Título'), 'Con tiempo')
    await waitFor(() => expect(crearIdea).toHaveBeenCalledWith(expect.objectContaining({ titulo: 'Con tiempo' }), { tiempoMaximoMs: 45_000 }), ESPERA)
  })

  it('POST colgado y salir: no se mueve nada hasta que vence; al vencer (status 0), pasa a la cola', async () => {
    let vencer: () => void = () => {}
    vi.mocked(crearIdea).mockImplementationOnce(() => new Promise((_res, rej) => (vencer = () => rej(new ApiError(0, 'El servidor no respondió a tiempo.')))))
    const { user } = renderizarApp()
    await user.type(await screen.findByLabelText('Título'), 'Colgada')
    await waitFor(() => expect(crearIdea).toHaveBeenCalledTimes(1), ESPERA)
    await salirDeLaHoja(user)
    expect(ideasEnCola()).toHaveLength(0)
    expect(borradoresNuevos(1)).toHaveLength(1)
    await act(async () => vencer())
    await waitFor(() => expect(ideasEnCola()).toHaveLength(1), ESPERA)
    expect(borradoresNuevos(1)).toHaveLength(0)
  })

  it('con la hoja viva en esta pestaña (Web Locks), volver a primer plano no la adopta', async () => {
    simularLocks()
    hayRed = false
    const { user } = renderizarApp()
    await user.type(await screen.findByLabelText('Título'), 'Viva')
    await screen.findByText('Guardada en este dispositivo · se enviará sola', { selector: '[data-estado-guardado]' }, ESPERA)
    // Lo mismo que hace el Layout al volver a primer plano, esperando su resultado (sin ventanas de tiempo).
    expect(await act(() => adoptarHuerfanas(1))).toBe(0)
    expect(ideasEnCola()).toHaveLength(0)
    expect(borradoresNuevos(1)).toHaveLength(1)
    expect(titulo()).toHaveValue('Viva')
  })

  it('con la sesión sin confirmar, un huérfano se adopta (movimiento local) pero no se envía', async () => {
    simularLocks()
    borradorDeNueva('t1', { titulo: 'Sin confirmar' })
    renderizarApp({ ruta: '/ideas', historial: [], sesion: sesionSinConfirmar(USUARIO_PRUEBA) })
    await waitFor(() => expect(ideasEnCola()).toHaveLength(1), ESPERA)
    expect(ideasEnCola()[0]!.id).toBe('t1')
    expect(crearIdea).not.toHaveBeenCalled()
  })
})
