import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/api/client'
import { leerPendientes } from '@/features/pendientes/almacen'
import { AVISO_EN_DISPOSITIVO } from '@/features/pendientes/textos'
import { sesionSinConfirmar } from '@/features/sesion/useSesion'
import { conSesion, USUARIO_PRUEBA } from '@/test/sesion'
import type { Agenda, Tarea } from '@/types/tarea'
import { HoyPage } from './HoyPage'

vi.mock('@/api/tareas', () => ({ getAgenda: vi.fn(), getTarea: vi.fn(), getTareas: vi.fn(), crearTarea: vi.fn(), actualizarTarea: vi.fn() }))
vi.mock('@/api/eventos', () => ({ getEventos: vi.fn().mockResolvedValue([]), getEvento: vi.fn() }))
vi.mock('@/api/recordatorios', () => ({ getRecordatorios: vi.fn().mockResolvedValue([]) }))
import { actualizarTarea, crearTarea, getAgenda } from '@/api/tareas'
import { getEventos } from '@/api/eventos'
import { getRecordatorios } from '@/api/recordatorios'

const CREADA: Tarea = {
  id: 99,
  titulo: 'Pagar la luz',
  descripcion: null,
  estado: 'PENDIENTE',
  prioridad: null,
  fecha: null,
  horaInicio: null,
  horaFin: null,
  padreId: null,
  proyectoId: null,
  objetivoId: null,
  vecesPospuesta: 0,
  fechaCreacion: '2026-11-10T12:00:00-03:00',
}

function renderizar({ sinConfirmar = false, agenda = { fecha: '2026-11-10', conHora: [], sinHora: [] } as Agenda } = {}) {
  vi.mocked(getAgenda).mockResolvedValue(agenda)
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  conSesion(queryClient, sinConfirmar ? sesionSinConfirmar(USUARIO_PRUEBA) : USUARIO_PRUEBA)
  const invalidar = vi.spyOn(queryClient, 'invalidateQueries')
  render(
    <QueryClientProvider client={queryClient}>
      <HoyPage />
    </QueryClientProvider>,
  )
  return { invalidar }
}

async function escribirYGuardar(user: ReturnType<typeof userEvent.setup>, { dobleClic = false } = {}) {
  await user.click(screen.getByRole('button', { name: 'Nueva tarea' }))
  const dialogo = await screen.findByRole('dialog')
  await user.type(within(dialogo).getByLabelText('Título'), 'Pagar la luz')
  const guardar = within(dialogo).getByRole('button', { name: 'Guardar' })
  if (dobleClic) await user.dblClick(guardar)
  else await user.click(guardar)
  return dialogo
}

/** La región del aviso de la página está siempre en el DOM: se espera su texto, no su aparición. */
async function esperarAviso(texto: string) {
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(texto))
}

const pendientes = () => leerPendientes(USUARIO_PRUEBA.id)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-10T12:00:00-03:00'))
  vi.resetAllMocks()
  vi.mocked(getEventos).mockResolvedValue([])
  vi.mocked(getRecordatorios).mockResolvedValue([])
})

describe('Nueva tarea por la cola', () => {
  it('con respuesta: envía con tiempo máximo, confirma como siempre, invalida y no deja nada en el dispositivo', async () => {
    vi.mocked(crearTarea).mockResolvedValue(CREADA)
    const user = userEvent.setup()
    const { invalidar } = renderizar()
    await escribirYGuardar(user)
    await esperarAviso('Guardada en el cofre')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(crearTarea).toHaveBeenCalledTimes(1)
    expect(crearTarea).toHaveBeenCalledWith(expect.objectContaining({ titulo: 'Pagar la luz', fecha: null }), { tiempoMaximoMs: 45_000 })
    expect(invalidar).toHaveBeenCalledWith({ queryKey: ['agenda'] })
    expect(invalidar).toHaveBeenCalledWith({ queryKey: ['tareas'] })
    expect(pendientes()).toEqual([])
  })

  it('sin red: el diálogo se cierra con el aviso y la tarea queda en el dispositivo (con su intento)', async () => {
    vi.mocked(crearTarea).mockRejectedValue(new ApiError(0, 'No se pudo conectar con el servidor: no hay conexión.'))
    const user = userEvent.setup()
    renderizar()
    await escribirYGuardar(user)
    await esperarAviso(AVISO_EN_DISPOSITIVO)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(pendientes()).toEqual([expect.objectContaining({ tipo: 'tarea', cuerpo: expect.objectContaining({ titulo: 'Pagar la luz' }), rechazo: null })])
    expect(pendientes()[0]?.intento).not.toBeNull()
  })

  it('con un 5xx igual que sin red', async () => {
    vi.mocked(crearTarea).mockRejectedValue(new ApiError(503, 'Error del servidor (503).'))
    const user = userEvent.setup()
    renderizar()
    await escribirYGuardar(user)
    await esperarAviso(AVISO_EN_DISPOSITIVO)
    expect(pendientes()).toHaveLength(1)
  })

  it('lenta: a los 5 s se cierra con el aviso y la cola sigue con ESE envío (sin lanzar otro)', async () => {
    let responder: (t: Tarea) => void = () => undefined
    vi.mocked(crearTarea).mockReturnValue(new Promise((r) => (responder = r)))
    const user = userEvent.setup()
    renderizar()
    const dialogo = await escribirYGuardar(user)
    expect(within(dialogo).getByRole('button', { name: 'Guardando…' })).toBeDisabled()
    // La región del aviso está siempre en el DOM: se espera su texto.
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(AVISO_EN_DISPOSITIVO), { timeout: 8000 })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(pendientes()).toHaveLength(1)

    responder(CREADA)
    await waitFor(() => expect(pendientes()).toEqual([]))
    expect(crearTarea).toHaveBeenCalledTimes(1)
  }, 20_000)

  it('400: se quita de la cola y el error sale en el diálogo, con lo escrito', async () => {
    vi.mocked(crearTarea).mockRejectedValue(new ApiError(400, 'La solicitud no es válida.'))
    const user = userEvent.setup()
    renderizar()
    const dialogo = await escribirYGuardar(user)
    expect(await within(dialogo).findByRole('alert')).toHaveTextContent('La solicitud no es válida.')
    expect(within(dialogo).getByLabelText('Título')).toHaveValue('Pagar la luz')
    expect(within(dialogo).getByRole('button', { name: 'Guardar' })).toBeEnabled()
    expect(pendientes()).toEqual([])
  })

  it('doble clic en «Guardar» = un solo elemento y un solo POST', async () => {
    vi.mocked(crearTarea).mockRejectedValue(new ApiError(0, 'sin red'))
    const user = userEvent.setup()
    renderizar()
    await escribirYGuardar(user, { dobleClic: true })
    await esperarAviso(AVISO_EN_DISPOSITIVO)
    expect(pendientes()).toHaveLength(1)
    expect(crearTarea).toHaveBeenCalledTimes(1)
  })

  it('con la sesión sin confirmar: queda en el dispositivo sin intentar enviarla', async () => {
    const user = userEvent.setup()
    renderizar({ sinConfirmar: true })
    await escribirYGuardar(user)
    await esperarAviso(AVISO_EN_DISPOSITIVO)
    expect(crearTarea).not.toHaveBeenCalled()
    expect(pendientes()).toEqual([expect.objectContaining({ intento: null })])
  })

  it('«Cancelar» durante «Guardando…» no cancela el envío: cierra con el aviso y un 4xx posterior queda como rechazo', async () => {
    let rechazar: (e: unknown) => void = () => undefined
    vi.mocked(crearTarea).mockReturnValue(new Promise((_, r) => (rechazar = r)))
    const user = userEvent.setup()
    renderizar()
    const dialogo = await escribirYGuardar(user)
    await user.click(within(dialogo).getByRole('button', { name: 'Cancelar' }))
    await esperarAviso(AVISO_EN_DISPOSITIVO)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(pendientes()).toHaveLength(1)

    rechazar(new ApiError(400, 'La solicitud no es válida.'))
    await waitFor(() => expect(pendientes()[0]?.rechazo).toEqual({ status: 400, mensaje: 'La solicitud no es válida.' }))
  })

  it('cerrar con Escape durante «Guardando…» también deja el aviso y el envío sigue', async () => {
    let responder: (t: Tarea) => void = () => undefined
    vi.mocked(crearTarea).mockReturnValue(new Promise((r) => (responder = r)))
    const user = userEvent.setup()
    renderizar()
    await escribirYGuardar(user)
    await user.keyboard('{Escape}')
    await esperarAviso(AVISO_EN_DISPOSITIVO)
    responder(CREADA)
    await waitFor(() => expect(pendientes()).toEqual([]))
  })

  it('editar no pasa por la cola (sigue el PUT de siempre)', async () => {
    vi.mocked(actualizarTarea).mockResolvedValue({ ...CREADA, id: 5, titulo: 'Comprar pan y leche' })
    const user = userEvent.setup()
    renderizar({ agenda: { fecha: '2026-11-10', conHora: [], sinHora: [{ ...CREADA, id: 5, titulo: 'Comprar pan', fecha: '2026-11-10' }] } })
    await user.click(await screen.findByRole('button', { name: /^Comprar pan/ }))
    const dialogo = await screen.findByRole('dialog')
    await user.type(within(dialogo).getByLabelText('Título'), ' y leche')
    await user.click(within(dialogo).getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(actualizarTarea).toHaveBeenCalledTimes(1))
    expect(crearTarea).not.toHaveBeenCalled()
    expect(pendientes()).toEqual([])
  })
})

describe('El aviso no tapa el siguiente «Guardar»', () => {
  it('al abrir «Nueva tarea» se cierra el aviso temporal que haya', async () => {
    vi.mocked(crearTarea).mockRejectedValue(new ApiError(0, 'sin red'))
    const user = userEvent.setup()
    renderizar()
    await escribirYGuardar(user)
    await esperarAviso(AVISO_EN_DISPOSITIVO)
    await user.click(screen.getByRole('button', { name: 'Nueva tarea' }))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByText(AVISO_EN_DISPOSITIVO)).not.toBeInTheDocument())
  })
})

