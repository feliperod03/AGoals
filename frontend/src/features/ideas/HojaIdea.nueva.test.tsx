import { QueryClient } from '@tanstack/react-query'
import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/api/client'
import { objetivo, proyecto } from '@/features/jerarquia/fabrica'
import type { Idea } from '@/types/idea'
import { olvidarAutoguardados } from './autoguardado'
import { leerPendientes } from '@/features/pendientes/almacen'
import { claveDeNueva, borradoresNuevos, escribirBorrador } from './borrador'
import { idea } from './fabrica'
import { renderizarHoja } from './renderHoja'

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
import { actualizarIdea, crearIdea, getIdea, getIdeas } from '@/api/ideas'
import { getObjetivos } from '@/api/objetivos'
import { getProyectos } from '@/api/proyectos'

const VACIOS = { titulo: '', descripcion: '', conclusion: '', proyectoId: null, objetivoId: null }
const ESPERA = { timeout: 5000 }

let servidor: Idea[]

beforeEach(() => {
  localStorage.clear()
  olvidarAutoguardados()
  servidor = []
  vi.mocked(getIdeas).mockImplementation(async () => servidor.map((i) => ({ ...i })))
  vi.mocked(getIdea).mockImplementation(async (id) => ({ ...servidor.find((i) => i.id === id)! }))
  vi.mocked(crearIdea).mockImplementation(async (r) => {
    const nueva = idea({ ...r, id: 77, descripcion: r.descripcion ?? '' })
    servidor.push(nueva)
    return { ...nueva }
  })
  vi.mocked(actualizarIdea).mockImplementation(async (id, r) => {
    servidor = servidor.map((i) => (i.id === id ? { ...i, ...r, descripcion: r.descripcion ?? '' } : i))
    return { ...servidor.find((i) => i.id === id)! }
  })
  vi.mocked(getProyectos).mockResolvedValue([proyecto({ id: 5, nombre: 'Casa' })])
  vi.mocked(getObjetivos).mockResolvedValue([objetivo({ id: 8, nombre: 'Salud' })])
})
afterEach(() => vi.resetAllMocks())

const titulo = () => screen.getByLabelText('Título') as HTMLTextAreaElement
const descripcion = () => screen.getByLabelText('Descripción') as HTMLTextAreaElement
const url = () => screen.getByTestId('url-actual').textContent
const diferido = <T,>() => {
  let resolver!: (v: T) => void
  let rechazar!: (e: unknown) => void
  const promesa = new Promise<T>((res, rej) => {
    resolver = res
    rechazar = rej
  })
  return { promesa, resolver, rechazar }
}

async function abrirNueva(opciones: Parameters<typeof renderizarHoja>[0] = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const r = renderizarHoja({ ruta: '/ideas/nueva', ...opciones, queryClient: qc })
  await screen.findByLabelText('Título')
  return { ...r, qc, user: userEvent.setup() }
}

describe('Hoja nueva (B1)', () => {
  it('abre vacía, con el foco en el título, sin menú «⋯» y sin pedir nada al servidor', async () => {
    await abrirNueva()
    expect(titulo()).toHaveValue('')
    expect(titulo()).toHaveFocus()
    expect(screen.queryByRole('button', { name: 'Acciones de la idea' })).not.toBeInTheDocument()
    expect(getIdea).not.toHaveBeenCalled()
    expect(crearIdea).not.toHaveBeenCalled()
  })

  it('escribir de corrido: un solo POST, la URL pasa a /ideas/77 SIN desmontar la hoja (mismo nodo, foco y cursor)', async () => {
    const { user } = await abrirNueva({ historial: ['/ideas'] })
    const nodo = titulo()
    await user.type(nodo, 'Hola mundo')
    nodo.setSelectionRange(4, 4) // el cursor en el medio
    await waitFor(() => expect(url()).toBe('/ideas/77'), ESPERA)
    expect(crearIdea).toHaveBeenCalledTimes(1)
    expect(titulo()).toBe(nodo) // el mismo nodo del DOM: no se desmontó
    expect(nodo).toHaveFocus()
    expect(nodo.selectionStart).toBe(4)
    expect(nodo.selectionEnd).toBe(4)
    expect(nodo).toHaveValue('Hola mundo')
    expect(screen.getByRole('button', { name: 'Acciones de la idea' })).toBeInTheDocument()
    // Lo que se sigue escribiendo sale por PUT, nunca por otro POST.
    await user.type(descripcion(), 'notas')
    await waitFor(() => expect(actualizarIdea).toHaveBeenCalledWith(77, expect.objectContaining({ descripcion: 'notas' })), ESPERA)
    expect(crearIdea).toHaveBeenCalledTimes(1)
  })

  it('conserva el estado de la navegación: «← Ideas» vuelve a la lista con Atrás', async () => {
    const { user } = await abrirNueva({ ruta: { pathname: '/ideas/nueva', state: { desdeLista: true } }, historial: ['/ideas?estado=todas'] })
    await user.type(titulo(), 'Algo')
    await waitFor(() => expect(url()).toBe('/ideas/77'), ESPERA)
    await user.click(screen.getByRole('link', { name: /Ideas/ }))
    await waitFor(() => expect(url()).toBe('/ideas?estado=todas'))
  })

  it('con descripción y sin título, al salir se crea con el título derivado y no te mueve de página', async () => {
    const { user } = await abrirNueva()
    await user.click(descripcion())
    await user.type(descripcion(), 'Primera línea{Enter}segunda')
    expect(await screen.findByText('Ponle un título para guardarla')).toBeInTheDocument()
    expect(crearIdea).not.toHaveBeenCalled()
    await user.click(screen.getByRole('link', { name: /Ideas/ }))
    await waitFor(() => expect(crearIdea).toHaveBeenCalledTimes(1))
    // S1b: el segundo argumento son las opciones (tiempo máximo).
    expect(crearIdea).toHaveBeenCalledWith(expect.objectContaining({ titulo: 'Primera línea', descripcion: 'Primera línea\nsegunda' }), expect.anything())
    await new Promise((r) => setTimeout(r, 50))
    expect(url()).toBe('/ideas')
  })

  it('salir con la hoja vacía no crea nada ni deja borrador', async () => {
    const { user } = await abrirNueva()
    await user.click(screen.getByRole('link', { name: /Ideas/ }))
    await waitFor(() => expect(url()).toBe('/ideas'))
    await new Promise((r) => setTimeout(r, 50))
    expect(crearIdea).not.toHaveBeenCalled()
    expect(borradoresNuevos(1)).toHaveLength(0)
  })

  it('A1: con el POST retenido, salir y volver a «Nueva idea» no ofrece ese borrador, y al terminar no te mueve', async () => {
    const post = diferido<Idea>()
    vi.mocked(crearIdea).mockImplementationOnce(() => post.promesa)
    const { user } = await abrirNueva({ listaReal: true, historial: ['/ideas'] })
    await user.type(titulo(), 'Retenida')
    await waitFor(() => expect(crearIdea).toHaveBeenCalledTimes(1), ESPERA)
    await user.click(screen.getByRole('link', { name: /Ideas/ }))
    // `url()` ya empieza por /ideas en la hoja: se espera a que la lista esté a la vista antes de mirar qué dice.
    const nuevaIdea = await screen.findByRole('link', { name: 'Nueva idea' })
    // La lista no dice «sin guardar» y «Nueva idea» abre una hoja en blanco (ni panel ni segundo POST).
    expect(screen.queryByText(/Tienes una idea nueva sin guardar/)).not.toBeInTheDocument()
    await user.click(nuevaIdea)
    expect(await screen.findByLabelText('Título')).toHaveValue('')
    expect(screen.queryByText(/Tienes una idea nueva sin guardar/)).not.toBeInTheDocument()
    // El POST termina DESPUÉS de abrir la hoja otra vez: nada cambia de página ni se mezcla en la hoja en blanco.
    await act(async () => post.resolver(idea({ id: 77, titulo: 'Retenida' })))
    await new Promise((r) => setTimeout(r, 100))
    expect(url()).toBe('/ideas/nueva')
    expect(titulo()).toHaveValue('')
    expect(crearIdea).toHaveBeenCalledTimes(1)
    expect(borradoresNuevos(1)).toHaveLength(0)
  })

  it('S1b: si el POST falla tras salir, la idea pasa a la cola (sin borrador) y la lista no ofrece nada', async () => {
    vi.mocked(crearIdea).mockRejectedValueOnce(new ApiError(0, 'sin red'))
    const { user } = await abrirNueva({ listaReal: true, historial: ['/ideas'] })
    await user.type(titulo(), 'Se perdió la red')
    await user.click(screen.getByRole('link', { name: /Ideas/ }))
    await waitFor(() => expect(leerPendientes(1)).toHaveLength(1), ESPERA)
    expect(leerPendientes(1)[0]).toMatchObject({ tipo: 'idea', cuerpo: { titulo: 'Se perdió la red' }, rechazo: null })
    expect(leerPendientes(1)[0]!.intento?.cuerpo).toMatchObject({ titulo: 'Se perdió la red' })
    expect(borradoresNuevos(1)).toHaveLength(0)
    const nuevaIdea = await screen.findByRole('link', { name: 'Nueva idea' })
    expect(screen.queryByText(/Tienes una idea nueva sin guardar/)).not.toBeInTheDocument()
    await user.click(nuevaIdea)
    expect(await screen.findByLabelText('Título')).toHaveValue('')
    expect(crearIdea).toHaveBeenCalledTimes(1)
  })

  it('«Descartarla» borra el borrador y deja una hoja en blanco', async () => {
    escribirBorrador(1, claveDeNueva('viejo'), VACIOS, { ...VACIOS, titulo: 'Vieja' })
    const { user } = await abrirNueva({ ruta: '/ideas/nueva' }).catch(async () => {
      // Con un borrador pendiente no hay «Título» hasta decidir.
      return { user: userEvent.setup() }
    })
    expect(await screen.findByRole('heading', { name: 'Tienes una idea nueva sin guardar' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Descartarla' }))
    expect(await screen.findByLabelText('Título')).toHaveValue('')
    expect(borradoresNuevos(1)).toHaveLength(0)
  })

  it('A5 (StrictMode): un borrador recuperado no crea nada solo; sin él, un solo POST', async () => {
    escribirBorrador(1, claveDeNueva('viejo'), VACIOS, { ...VACIOS, titulo: 'Recuperada' })
    renderizarHoja({ ruta: '/ideas/nueva', estricto: true })
    expect(await screen.findByRole('heading', { name: 'Tienes una idea nueva sin guardar' })).toBeInTheDocument()
    await new Promise((r) => setTimeout(r, 1500))
    expect(crearIdea).not.toHaveBeenCalled()
  })

  it('A5 (StrictMode): escribir en una hoja en blanco crea una sola idea', async () => {
    const user = userEvent.setup()
    renderizarHoja({ ruta: '/ideas/nueva', estricto: true })
    await user.type(await screen.findByLabelText('Título'), 'Una')
    await waitFor(() => expect(url()).toBe('/ideas/77'), ESPERA)
    await new Promise((r) => setTimeout(r, 1200))
    expect(crearIdea).toHaveBeenCalledTimes(1)
  })

  it('S1b: un POST fallido en la hoja abierta dice «Guardada en este dispositivo · se enviará sola», sin alerta, y reintenta al volver la red', async () => {
    vi.mocked(crearIdea).mockRejectedValueOnce(new ApiError(0, 'sin red'))
    const { user } = await abrirNueva()
    await user.type(titulo(), 'Sin red')
    expect(await screen.findByText('Guardada en este dispositivo · se enviará sola', { selector: '[data-estado-guardado]' }, ESPERA)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Reintentar' })).not.toBeInTheDocument()
    // El lector de pantalla recibe lo mismo por una región de estado, no por la alerta.
    expect(screen.getAllByRole('status').some((r) => r.textContent === 'Guardada en este dispositivo · se enviará sola')).toBe(true)
    expect(screen.getByRole('alert')).toHaveTextContent('')
    expect(titulo()).toHaveValue('Sin red')
    expect(url()).toBe('/ideas/nueva')
    await act(async () => window.dispatchEvent(new Event('online')))
    await waitFor(() => expect(url()).toBe('/ideas/77'), ESPERA)
    expect(crearIdea).toHaveBeenCalledTimes(2)
  })
})
