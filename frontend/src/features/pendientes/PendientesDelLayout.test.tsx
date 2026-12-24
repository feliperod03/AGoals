import { onlineManager, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/api/client'
import { Layout } from '@/app/Layout'
import { crearQueryClient } from '@/app/queryClient'
import { sesionSinConfirmar, type UsuarioSesion } from '@/features/sesion/useSesion'
import { formatearFechaHoraCorta } from '@/lib/fechas'
import { USUARIO_PRUEBA } from '@/test/sesion'
import type { Tarea, TareaRequest } from '@/types/tarea'
import type { Usuario } from '@/types/usuario'
import { escribirPendiente, leerPendientes } from './almacen'
import { INTERVALO_PENDIENTES_MS } from './textos'
import type { Pendiente } from './tipos'

vi.mock('@/api/auth', () => ({ login: vi.fn(), logout: vi.fn(), yo: vi.fn(), pedirCsrf: vi.fn() }))
// S2: `MantenerCopia` (en el Layout) trae las seis listas con sus propios GET; aquí se prueba la cola, sin ese ruido
// (se prueba aparte en `features/copia`).
vi.mock('@/features/copia/MantenerCopia', () => ({ MantenerCopia: () => null }))
vi.mock('@/api/recordatorios', () => ({ getRecordatoriosVencidos: vi.fn(), marcarRecordatorioEnviado: vi.fn() }))
vi.mock('@/api/tareas', () => ({ crearTarea: vi.fn(), getTareas: vi.fn() }))
vi.mock('@/api/ideas', () => ({ crearIdea: vi.fn(), getIdeas: vi.fn() }))
import { logout, yo } from '@/api/auth'
import { getRecordatoriosVencidos } from '@/api/recordatorios'
import { crearTarea, getTareas } from '@/api/tareas'

const OTRO: Usuario = { id: 2, nombreUsuario: 'ana', email: 'ana@agoals.local' }
const CUERPO: TareaRequest = { titulo: 'Pagar la luz', descripcion: 'Factura', prioridad: 'ALTA', fecha: '2026-12-23', horaInicio: '09:00', horaFin: '10:00' }

function tareaCreada(id: number): Tarea {
  return { id, ...CUERPO, estado: 'PENDIENTE', padreId: null, proyectoId: null, objetivoId: null, vecesPospuesta: 0, fechaCreacion: '2026-12-22T10:00:30-03:00' } as Tarea
}

function elemento(parcial: Partial<Pendiente> = {}): Pendiente {
  return { v: 1, id: 'e1', tipo: 'tarea', cuerpo: CUERPO, creadoEn: '2026-12-22T09:59:00-03:00', intento: null, rechazo: null, ...parcial } as Pendiente
}

function renderizar(sesion: UsuarioSesion = USUARIO_PRUEBA) {
  // El cliente de la app (`networkMode: 'always'`): con el de por defecto, el evento `offline` pausaría «Salir».
  const queryClient = crearQueryClient()
  queryClient.setQueryData(['sesion'], sesion)
  const vista = render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="login" element={<h1>Pantalla de login</h1>} />
          <Route element={<Layout />}>
            <Route index element={<h1>Página de hoy</h1>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return { queryClient, vista }
}

/** La píldora visible de la franja (S2: la región viva es aparte y no lleva la hora; ver `regionViva`). */
function franja() {
  return document.querySelector('[data-franja]') as HTMLElement
}

function regionViva() {
  return document.querySelector('[data-franja-viva]') as HTMLElement
}

function cortarRed() {
  act(() => void window.dispatchEvent(new Event('offline')))
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-22T10:00:00-03:00'))
  vi.resetAllMocks()
  vi.mocked(getRecordatoriosVencidos).mockResolvedValue([])
  vi.mocked(logout).mockResolvedValue(undefined)
  vi.mocked(getTareas).mockResolvedValue([])
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }))
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  onlineManager.setOnline(true) // el `offline` de un test no se arrastra al siguiente
})

describe('Franja', () => {
  it('con todo bien no dice nada (la región está, vacía)', () => {
    renderizar()
    expect(franja()).toBeEmptyDOMElement()
  })

  it('sin conexión y nada pendiente: «Sin conexión», sin botón', () => {
    renderizar()
    cortarRed()
    expect(franja()).toHaveTextContent('Sin conexión')
    expect(regionViva()).toHaveTextContent('Sin conexión')
    expect(within(franja()).queryByRole('button')).not.toBeInTheDocument()
  })

  it('sin conexión con pendientes: «Sin conexión · 2 por enviar», un botón que abre «Por enviar»', async () => {
    vi.mocked(crearTarea).mockRejectedValue(new ApiError(0, 'sin red'))
    escribirPendiente(1, elemento({ id: 'a' }))
    escribirPendiente(1, elemento({ id: 'b', cuerpo: { ...CUERPO, titulo: 'Llamar a Ana', fecha: null, horaInicio: null, horaFin: null, prioridad: null, descripcion: null } }))
    const user = userEvent.setup()
    renderizar()
    cortarRed()
    const boton = await within(franja()).findByRole('button', { name: 'Sin conexión · 2 por enviar' })
    await user.click(boton)
    const dialogo = await screen.findByRole('dialog', { name: 'Por enviar' })
    const filas = within(dialogo).getAllByRole('listitem')
    expect(filas).toHaveLength(2)
    expect(filas[0]).toHaveTextContent('Tarea')
    expect(filas[0]).toHaveTextContent('Pagar la luz')
    expect(filas[0]).toHaveTextContent('Para el 23 de diciembre · 09:00–10:00')
    expect(filas[0]).toHaveTextContent('Prioridad alta')
    expect(filas[0]).toHaveTextContent('Factura')
    expect(filas[0]).toHaveTextContent(`Anotada el ${formatearFechaHoraCorta('2026-12-22T09:59:00-03:00')}`)
    expect(filas[0]).toHaveTextContent('Esperando conexión')
    expect(filas[1]).toHaveTextContent('Sin fecha (al cofre)')
  })

  it('con red: «1 por enviar»; los rechazados: «1 no se pudo enviar», con el motivo y «Reintentar»', async () => {
    vi.mocked(crearTarea).mockRejectedValue(new ApiError(503, 'Error del servidor (503).'))
    escribirPendiente(1, elemento({ id: 'a' }))
    escribirPendiente(1, elemento({ id: 'b', rechazo: { status: 400, mensaje: 'La hora de fin debe ser posterior' } }))
    const user = userEvent.setup()
    renderizar()
    await waitFor(() => expect(crearTarea).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(franja()).toHaveTextContent('1 por enviar · 1 no se pudo enviar'))
    await user.click(within(franja()).getByRole('button'))
    const dialogo = await screen.findByRole('dialog', { name: 'Por enviar' })
    const rechazada = within(dialogo).getByText('No se pudo enviar: La hora de fin debe ser posterior').closest('li')!

    vi.mocked(crearTarea).mockResolvedValue(tareaCreada(70))
    await user.click(within(rechazada).getByRole('button', { name: 'Reintentar' }))
    await waitFor(() => expect(leerPendientes(1)).toEqual([]))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(franja()).toBeEmptyDOMElement()
  })

  it('«Descartar» pide confirmación y borra solo ese', async () => {
    vi.mocked(crearTarea).mockRejectedValue(new ApiError(0, 'sin red'))
    escribirPendiente(1, elemento({ id: 'a' }))
    escribirPendiente(1, elemento({ id: 'b', creadoEn: '2026-12-22T09:59:30-03:00', cuerpo: { ...CUERPO, titulo: 'Llamar a Ana' } }))
    const user = userEvent.setup()
    renderizar()
    cortarRed()
    await user.click(await within(franja()).findByRole('button'))
    const dialogo = await screen.findByRole('dialog', { name: 'Por enviar' })
    const fila = within(dialogo).getByText('Llamar a Ana').closest('li')!
    await user.click(within(fila).getByRole('button', { name: 'Descartar' }))
    expect(fila).toHaveTextContent('¿Descartar «Llamar a Ana»?')
    expect(leerPendientes(1)).toHaveLength(2)
    await user.click(within(fila).getByRole('button', { name: 'Sí, descartar' }))
    await waitFor(() => expect(leerPendientes(1).map((e) => e.id)).toEqual(['a']))
    // S2: la píldora dice además de cuándo son los datos a la vista (los vencidos, a las 10:00); la región viva, no.
    await waitFor(() => expect(franja()).toHaveTextContent('Sin conexión · datos de las 10:00 · 1 por enviar'))
    expect(regionViva()).toHaveTextContent(/^Sin conexión · 1 por enviar$/)
  })

  it('«Enviar ahora» lanza una ronda', async () => {
    vi.mocked(crearTarea).mockRejectedValue(new ApiError(0, 'sin red'))
    escribirPendiente(1, elemento())
    const user = userEvent.setup()
    renderizar()
    await waitFor(() => expect(crearTarea).toHaveBeenCalledTimes(1))
    await user.click(await within(franja()).findByRole('button'))
    vi.mocked(crearTarea).mockResolvedValue(tareaCreada(70))
    await user.click(within(await screen.findByRole('dialog', { name: 'Por enviar' })).getByRole('button', { name: 'Enviar ahora' }))
    await waitFor(() => expect(leerPendientes(1)).toEqual([]))
    expect(crearTarea).toHaveBeenCalledTimes(2)
  })

  it('«Por enviar» abierto y la cola se vacía: queda cerrado y no reaparece con el siguiente pendiente (S3b)', async () => {
    vi.mocked(crearTarea).mockRejectedValue(new ApiError(0, 'sin red'))
    escribirPendiente(1, elemento())
    const user = userEvent.setup()
    renderizar()
    await user.click(await within(franja()).findByRole('button'))
    const dialogo = await screen.findByRole('dialog', { name: 'Por enviar' })
    vi.mocked(crearTarea).mockResolvedValue(tareaCreada(70))
    await user.click(within(dialogo).getByRole('button', { name: 'Enviar ahora' }))
    await waitFor(() => expect(leerPendientes(1)).toEqual([]))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    act(() => void escribirPendiente(1, elemento({ id: 'e2' })))
    const boton = await within(franja()).findByRole('button')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await user.click(boton)
    expect(await screen.findByRole('dialog', { name: 'Por enviar' })).toBeInTheDocument()
  })
})

describe('Motor de la cola', () => {
  it('con la sesión confirmada envía lo pendiente al montar, con su tiempo máximo', async () => {
    vi.mocked(crearTarea).mockResolvedValue(tareaCreada(70))
    escribirPendiente(1, elemento())
    renderizar()
    await waitFor(() => expect(leerPendientes(1)).toEqual([]))
    expect(crearTarea).toHaveBeenCalledWith(CUERPO, { tiempoMaximoMs: 45_000 })
  })

  it('al volver la conexión (`online`) reintenta', async () => {
    vi.mocked(crearTarea).mockRejectedValue(new ApiError(0, 'sin red'))
    escribirPendiente(1, elemento())
    renderizar()
    await waitFor(() => expect(crearTarea).toHaveBeenCalledTimes(1))
    vi.mocked(crearTarea).mockResolvedValue(tareaCreada(70))
    act(() => void window.dispatchEvent(new Event('online')))
    await waitFor(() => expect(leerPendientes(1)).toEqual([]))
  })

  it('con la sesión sin confirmar no envía nada; `online` pide /yo (503), a los 30 s /yo 200 y se envía', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    vi.setSystemTime(new Date('2026-12-22T10:00:00-03:00'))
    vi.mocked(crearTarea).mockResolvedValue(tareaCreada(70))
    escribirPendiente(1, elemento())
    const { queryClient } = renderizar(sesionSinConfirmar(USUARIO_PRUEBA))
    expect(crearTarea).not.toHaveBeenCalled()

    vi.mocked(yo).mockRejectedValueOnce(new ApiError(503, 'Error del servidor (503).'))
    act(() => void window.dispatchEvent(new Event('online')))
    await waitFor(() => expect(yo).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(queryClient.getQueryState(['sesion'])?.fetchStatus).toBe('idle'))
    expect(crearTarea).not.toHaveBeenCalled()
    expect(queryClient.getQueryData(['sesion'])).toEqual(sesionSinConfirmar(USUARIO_PRUEBA))

    vi.mocked(yo).mockResolvedValue(USUARIO_PRUEBA)
    await act(async () => void vi.advanceTimersByTime(INTERVALO_PENDIENTES_MS))
    await waitFor(() => expect(yo).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(leerPendientes(1)).toEqual([]))
    expect(queryClient.getQueryData(['sesion'])).toEqual(USUARIO_PRUEBA)
    expect(crearTarea).toHaveBeenCalledTimes(1)
  })

  it('sin confirmar y SIN pendientes: volver a primer plano también pide /yo', async () => {
    vi.mocked(yo).mockResolvedValue(USUARIO_PRUEBA)
    const { queryClient } = renderizar(sesionSinConfirmar(USUARIO_PRUEBA))
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    await waitFor(() => expect(queryClient.getQueryData(['sesion'])).toEqual(USUARIO_PRUEBA))
  })

  it('cada 30 s solo si hay pendientes no rechazados', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    vi.setSystemTime(new Date('2026-12-22T10:00:00-03:00'))
    escribirPendiente(1, elemento({ rechazo: { status: 400, mensaje: 'no' } }))
    renderizar()
    await act(async () => void vi.advanceTimersByTime(INTERVALO_PENDIENTES_MS * 3))
    expect(crearTarea).not.toHaveBeenCalled()
  })

  it('otra cuenta no ve ni envía los elementos de la primera; al volver la misma, se envían', async () => {
    vi.mocked(crearTarea).mockResolvedValue(tareaCreada(70))
    escribirPendiente(1, elemento())
    const primera = renderizar({ ...OTRO })
    await act(async () => undefined)
    expect(franja()).toBeEmptyDOMElement()
    expect(crearTarea).not.toHaveBeenCalled()
    primera.vista.unmount()

    renderizar()
    await waitFor(() => expect(leerPendientes(1)).toEqual([]))
    expect(crearTarea).toHaveBeenCalledTimes(1)
  })

  it('si otra pestaña entra con otra cuenta, esta deja de dar por buena su sesión y la vuelve a pedir', async () => {
    vi.mocked(yo).mockResolvedValue(OTRO)
    const { queryClient } = renderizar()
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'agoals:ultimo-usuario', newValue: JSON.stringify(OTRO) }))
    })
    await waitFor(() => expect(yo).toHaveBeenCalled())
    await waitFor(() => expect(queryClient.getQueryData(['sesion'])).toEqual(OTRO))
  })
})

describe('«Salir» con pendientes', () => {
  it('sin red: sale sin preguntar y lo pendiente queda en el dispositivo', async () => {
    vi.mocked(crearTarea).mockRejectedValue(new ApiError(0, 'sin red'))
    vi.mocked(logout).mockRejectedValue(new ApiError(0, 'sin red'))
    escribirPendiente(1, elemento())
    const user = userEvent.setup()
    renderizar()
    cortarRed()
    await user.click(screen.getByRole('button', { name: 'Salir' }))
    expect(await screen.findByRole('heading', { name: 'Pantalla de login' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(leerPendientes(1)).toHaveLength(1)
  })

  it('con red: la cola intenta antes del logout; lo que no salió (503) queda', async () => {
    vi.mocked(crearTarea).mockRejectedValue(new ApiError(503, 'Error del servidor (503).'))
    escribirPendiente(1, elemento())
    const user = userEvent.setup()
    renderizar()
    await waitFor(() => expect(crearTarea).toHaveBeenCalledTimes(1))
    await user.click(screen.getByRole('button', { name: 'Salir' }))
    expect(await screen.findByRole('heading', { name: 'Pantalla de login' })).toBeInTheDocument()
    expect(crearTarea).toHaveBeenCalledTimes(2)
    expect(vi.mocked(crearTarea).mock.invocationCallOrder[1]).toBeLessThan(vi.mocked(logout).mock.invocationCallOrder[0]!)
    expect(leerPendientes(1)).toHaveLength(1)
  })

  it('con red: lo que puede salir sale antes de cerrar la sesión', async () => {
    vi.mocked(crearTarea).mockRejectedValueOnce(new ApiError(503, 'Error del servidor (503).')).mockResolvedValue(tareaCreada(70))
    escribirPendiente(1, elemento())
    const user = userEvent.setup()
    renderizar()
    await waitFor(() => expect(crearTarea).toHaveBeenCalledTimes(1))
    await user.click(screen.getByRole('button', { name: 'Salir' }))
    expect(await screen.findByRole('heading', { name: 'Pantalla de login' })).toBeInTheDocument()
    expect(leerPendientes(1)).toEqual([])
  })
})
