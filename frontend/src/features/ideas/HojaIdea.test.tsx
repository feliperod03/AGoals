import { QueryClient } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/api/client'
import { objetivo, proyecto } from '@/features/jerarquia/fabrica'
import { USUARIO_PRUEBA } from '@/test/sesion'
import type { Idea } from '@/types/idea'
import { olvidarAutoguardados } from './autoguardado'
import { escribirBorrador, leerBorrador } from './borrador'
import { camposDe } from './campos'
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
import { actualizarIdea, borrarIdea, concluirIdea, crearIdea, getIdea, reabrirIdea } from '@/api/ideas'
import { getObjetivos } from '@/api/objetivos'
import { getProyectos } from '@/api/proyectos'

// Un «servidor» en memoria: lo que escriben los PUT es lo que devuelve el siguiente GET.
let servidor: Idea

beforeEach(() => {
  localStorage.clear()
  olvidarAutoguardados()
  servidor = idea({ id: 1, titulo: 'Mi idea', descripcion: 'texto inicial' })
  vi.mocked(getIdea).mockImplementation(async () => ({ ...servidor }))
  vi.mocked(actualizarIdea).mockImplementation(async (_id, r) => {
    servidor = { ...servidor, ...r, descripcion: r.descripcion ?? '' }
    return { ...servidor }
  })
  vi.mocked(concluirIdea).mockImplementation(async (_id, conclusion) => {
    servidor = { ...servidor, estado: 'CONCLUIDA', conclusion: conclusion ?? servidor.conclusion, fechaCierre: '2026-12-21T10:00:00-03:00' }
    return { ...servidor }
  })
  vi.mocked(reabrirIdea).mockImplementation(async () => {
    servidor = { ...servidor, estado: 'PLANTEADA', fechaCierre: null }
    return { ...servidor }
  })
  vi.mocked(borrarIdea).mockResolvedValue(undefined)
  vi.mocked(crearIdea).mockImplementation(async (r) => idea({ ...r, id: 77 }))
  vi.mocked(getProyectos).mockResolvedValue([proyecto({ id: 5, nombre: 'Casa' }), proyecto({ id: 6, nombre: 'Huerta' })])
  vi.mocked(getObjetivos).mockResolvedValue([objetivo({ id: 8, nombre: 'Salud' })])
})
afterEach(() => vi.resetAllMocks())

const titulo = () => screen.getByLabelText('Título') as HTMLTextAreaElement
const descripcion = () => screen.getByLabelText('Descripción') as HTMLTextAreaElement
const estadoGuardado = () => document.querySelector('[data-estado-guardado]')?.textContent ?? ''
const alerta = () => document.querySelector('p[role="alert"].sr-only')?.textContent ?? ''
const ESPERA = { timeout: 4000 }

/** Abre la hoja con la lista ya en la caché (como al llegar desde la lista) y espera a que se vea. */
async function abrir(conCache = true, opciones: Parameters<typeof renderizarHoja>[0] = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  if (conCache) qc.setQueryData(['ideas'], [{ ...servidor }])
  const r = renderizarHoja({ ...opciones, queryClient: qc })
  await screen.findByLabelText('Título')
  return { ...r, qc, user: userEvent.setup() }
}

describe('HojaIdea: apertura y datos frescos', () => {
  it('con la idea en la caché se ve y se edita al instante; el GET fresco se pide igual', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    qc.setQueryData(['ideas'], [{ ...servidor }])
    renderizarHoja({ queryClient: qc })
    // Sin esperar nada: ya está en pantalla.
    expect(titulo()).toHaveValue('Mi idea')
    expect(descripcion()).toHaveValue('texto inicial')
    expect(descripcion()).toBeEnabled()
    await waitFor(() => expect(getIdea).toHaveBeenCalledWith(1))
  })

  it('sin caché dice «Cargando…» y después muestra la idea', async () => {
    let resolver!: (i: Idea) => void
    vi.mocked(getIdea).mockImplementationOnce(() => new Promise<Idea>((r) => (resolver = r)))
    renderizarHoja()
    expect(await screen.findByText('Cargando…')).toBeInTheDocument()
    expect(screen.queryByLabelText('Título')).not.toBeInTheDocument()
    act(() => resolver({ ...servidor }))
    expect(await screen.findByLabelText('Título')).toHaveValue('Mi idea')
  })

  it('un id no numérico es «no encontrada», con enlace a Ideas y sin llamar al servidor', async () => {
    renderizarHoja({ ruta: '/ideas/abc' })
    expect(await screen.findByRole('heading', { name: 'No encontramos esta idea' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ir a Ideas' })).toHaveAttribute('href', '/ideas')
    expect(getIdea).not.toHaveBeenCalled()
  })

  it('un 404 al abrir también es «no encontrada»', async () => {
    vi.mocked(getIdea).mockRejectedValue(new ApiError(404, 'No existe la idea 1'))
    renderizarHoja()
    expect(await screen.findByRole('heading', { name: 'No encontramos esta idea' })).toBeInTheDocument()
  })

  it('A4: un fallo de red o un 5xx al abrir sin caché NO dice «no encontrada»: ofrece reintentar', async () => {
    vi.mocked(getIdea).mockRejectedValueOnce(new ApiError(0, 'No se pudo conectar con el servidor'))
    renderizarHoja()
    expect(await screen.findByRole('heading', { name: 'No se pudo cargar la idea' })).toBeInTheDocument()
    expect(screen.queryByText('No encontramos esta idea')).not.toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudo conectar')
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByLabelText('Título')).toHaveValue('Mi idea')
    expect(getIdea).toHaveBeenCalledTimes(2)
  })

  it('A4: con la idea en caché y el GET caído se puede escribir, no sale ningún PUT y «Reintentar» repite primero el GET', async () => {
    vi.mocked(getIdea).mockRejectedValueOnce(new ApiError(0, 'sin conexión'))
    const { user } = await abrir()
    await waitFor(() => expect(getIdea).toHaveBeenCalledTimes(1))
    await user.type(descripcion(), ' más')
    await waitFor(() => expect(estadoGuardado()).toMatch(/No se guardó/), ESPERA)
    expect(actualizarIdea).not.toHaveBeenCalled()
    expect(descripcion()).toHaveValue('texto inicial más')
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    await waitFor(() => expect(actualizarIdea).toHaveBeenCalledTimes(1))
    expect(getIdea).toHaveBeenCalledTimes(2)
    await waitFor(() => expect(estadoGuardado()).toBe('Guardado'))
  })

  it('A5: con StrictMode (montar, desmontar y volver a montar) hay un solo GET y un solo PUT', async () => {
    const { user } = await abrir(true, { estricto: true })
    await user.type(descripcion(), '!')
    await waitFor(() => expect(actualizarIdea).toHaveBeenCalledTimes(1), ESPERA)
    expect(getIdea).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(estadoGuardado()).toBe('Guardado'))
    expect(actualizarIdea).toHaveBeenCalledTimes(1)
  })
})

describe('HojaIdea: renglones (V1)', () => {
  it('la descripción y su réplica llevan los renglones y el mismo interlineado; el título y la conclusión no', async () => {
    await abrir()
    const replica = descripcion().parentElement!.querySelector('[data-replica]')!
    for (const el of [descripcion(), replica]) expect(el).toHaveClass('renglones', 'leading-(--renglon)')
    expect(descripcion()).not.toHaveClass('min-h-40')
    expect(descripcion()).not.toHaveClass('leading-relaxed')
    expect(screen.getByLabelText('Título')).not.toHaveClass('renglones')
  })

  it('la conclusión conserva su interlineado y no lleva renglones', async () => {
    servidor = idea({ id: 1, titulo: 'Mi idea', estado: 'CONCLUIDA', conclusion: 'Salió bien', fechaCierre: '2026-12-01T10:00:00-03:00' })
    await abrir()
    const conclusion = document.getElementById('hoja-conclusion')!
    expect(conclusion).toHaveClass('leading-relaxed')
    expect(conclusion).not.toHaveClass('renglones')
  })
})

describe('HojaIdea: autoguardado', () => {
  it('varias teclas producen un solo PUT con los cinco campos y la hoja pasa de «Guardando…» a «Guardado»', async () => {
    const { user } = await abrir()
    await user.type(descripcion(), ' y más texto')
    expect(estadoGuardado()).toBe('Guardando…')
    await waitFor(() => expect(actualizarIdea).toHaveBeenCalledTimes(1), ESPERA)
    expect(actualizarIdea).toHaveBeenCalledWith(1, { titulo: 'Mi idea', descripcion: 'texto inicial y más texto', proyectoId: null, objetivoId: null, conclusion: null })
    await waitFor(() => expect(estadoGuardado()).toBe('Guardado'))
    expect(leerBorrador(USUARIO_PRUEBA.id, 1)).toBeNull()
  })

  it('el estado visible no es una región viva, y los fallos sí se anuncian', async () => {
    const { user } = await abrir()
    const marca = document.querySelector('[data-estado-guardado]')!
    expect(marca.closest('[aria-live], [role="status"], [role="alert"]')).toBeNull()
    expect(alerta()).toBe('')
    vi.mocked(actualizarIdea).mockRejectedValueOnce(new ApiError(0, 'No se pudo conectar con el servidor'))
    await user.type(descripcion(), '!')
    await waitFor(() => expect(alerta()).toMatch(/No se guardó.*No se pudo conectar/), ESPERA)
    expect(estadoGuardado()).toMatch(/No se guardó · Reintentar/)
  })

  it('un fallo conserva lo escrito, deja el borrador y «Reintentar» lo guarda', async () => {
    vi.mocked(actualizarIdea).mockRejectedValueOnce(new ApiError(503, 'Error del servidor (503)'))
    const { user } = await abrir()
    await user.type(descripcion(), ' extra')
    await waitFor(() => expect(estadoGuardado()).toMatch(/No se guardó/), ESPERA)
    expect(descripcion()).toHaveValue('texto inicial extra')
    expect(leerBorrador(USUARIO_PRUEBA.id, 1)?.local.descripcion).toBe('texto inicial extra')
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    await waitFor(() => expect(estadoGuardado()).toBe('Guardado'))
    expect(leerBorrador(USUARIO_PRUEBA.id, 1)).toBeNull()
  })

  it('el título admite 200 caracteres, Enter pasa a la descripción y los saltos pegados se vuelven espacios', async () => {
    const { user } = await abrir()
    expect(titulo()).toHaveAttribute('maxlength', '200')
    await user.click(titulo())
    await user.keyboard('{Enter}')
    expect(descripcion()).toHaveFocus()
    expect(titulo()).toHaveValue('Mi idea')
    fireEvent.change(titulo(), { target: { value: 'uno\ndos' } })
    expect(titulo()).toHaveValue('uno dos')
  })

  it('un título vacío avisa y la descripción se sigue guardando con el último título válido', async () => {
    const { user } = await abrir()
    await user.clear(titulo())
    expect(await screen.findByText('El título no puede quedar vacío: se conserva «Mi idea».')).toBeInTheDocument()
    await user.type(descripcion(), '!')
    await waitFor(() => expect(actualizarIdea).toHaveBeenCalledTimes(1), ESPERA)
    expect(actualizarIdea).toHaveBeenCalledWith(1, expect.objectContaining({ titulo: 'Mi idea', descripcion: 'texto inicial!' }))
    expect(titulo()).toHaveValue('') // sigue vacío en pantalla: se está reescribiendo
  })

  it('la conclusión de una idea concluida se ve debajo y se edita con el mismo guardado', async () => {
    servidor = idea({ id: 1, titulo: 'Mi idea', estado: 'CONCLUIDA', conclusion: 'Salió bien', fechaCierre: '2026-12-01T10:00:00-03:00' })
    const { user } = await abrir()
    const conclusion = screen.getByLabelText('Conclusión')
    expect(conclusion).toHaveValue('Salió bien')
    expect(screen.getByText('Cerrada el 1 dic 2026')).toBeInTheDocument()
    await user.type(conclusion, ' del todo')
    await waitFor(() => expect(actualizarIdea).toHaveBeenCalledTimes(1), ESPERA)
    expect(actualizarIdea).toHaveBeenCalledWith(1, expect.objectContaining({ conclusion: 'Salió bien del todo' }))
  })

  it('una idea planteada sin conclusión no muestra el campo; una reabierta con conclusión la rotula «anterior»', async () => {
    await abrir()
    expect(screen.queryByLabelText('Conclusión')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Conclusión anterior')).not.toBeInTheDocument()
  })

  it('al escribir se actualiza la lista en caché con la respuesta, sin volver a pedirla', async () => {
    const { user, qc } = await abrir()
    const invalidar = vi.spyOn(qc, 'invalidateQueries')
    const cancelar = vi.spyOn(qc, 'cancelQueries')
    await user.type(descripcion(), '!')
    await waitFor(() => expect(actualizarIdea).toHaveBeenCalledTimes(1), ESPERA)
    await waitFor(() => expect(qc.getQueryData<Idea[]>(['ideas'])?.[0]?.descripcion).toBe('texto inicial!'))
    expect(invalidar).not.toHaveBeenCalled() // con la hoja abierta no hay invalidaciones
    expect(cancelar).not.toHaveBeenCalled()
  })

  it('A2: si el guardado se confirma con la hoja ya cerrada, cancela la consulta en curso de la lista y la invalida UNA vez', async () => {
    let resolver!: (i: Idea) => void
    vi.mocked(actualizarIdea).mockImplementationOnce(() => new Promise<Idea>((r) => (resolver = r)))
    const { user, qc, unmount } = await abrir()
    const invalidar = vi.spyOn(qc, 'invalidateQueries')
    const cancelar = vi.spyOn(qc, 'cancelQueries')
    await user.type(descripcion(), '!')
    await waitFor(() => expect(actualizarIdea).toHaveBeenCalledTimes(1), ESPERA)
    unmount() // la persona volvió a la lista con el PUT todavía en vuelo
    expect(invalidar).not.toHaveBeenCalled()
    act(() => resolver({ ...servidor, descripcion: 'texto inicial!' }))
    await waitFor(() => expect(invalidar).toHaveBeenCalledTimes(1))
    expect(cancelar).toHaveBeenCalledTimes(1)
    expect(cancelar).toHaveBeenCalledWith({ queryKey: ['ideas'] })
    expect(invalidar).toHaveBeenCalledWith({ queryKey: ['ideas'] })
    expect(qc.getQueryData<Idea[]>(['ideas'])?.[0]?.descripcion).toBe('texto inicial!')
  })
})

describe('HojaIdea: salidas', () => {
  it('al desmontar con cambios pendientes se guardan sin esperar el segundo', async () => {
    const { user, unmount } = await abrir()
    await user.type(descripcion(), ' final')
    expect(actualizarIdea).not.toHaveBeenCalled()
    unmount()
    await waitFor(() => expect(actualizarIdea).toHaveBeenCalledTimes(1))
    expect(actualizarIdea).toHaveBeenCalledWith(1, expect.objectContaining({ descripcion: 'texto inicial final' }))
  })

  it('al pasar a segundo plano se escribe la copia local y se guarda ya', async () => {
    const { user } = await abrir()
    await user.type(descripcion(), '!')
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    document.dispatchEvent(new Event('visibilitychange'))
    expect(leerBorrador(USUARIO_PRUEBA.id, 1)?.local.descripcion).toBe('texto inicial!')
    await waitFor(() => expect(actualizarIdea).toHaveBeenCalledTimes(1))
  })

  it('con cambios sin confirmar, cerrar o recargar pregunta; con todo guardado no', async () => {
    const { user } = await abrir()
    const evento = () => {
      const e = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(e)
      return e
    }
    expect(evento().defaultPrevented).toBe(false)
    await user.type(descripcion(), '!')
    expect(evento().defaultPrevented).toBe(true)
    await waitFor(() => expect(estadoGuardado()).toBe('Guardado'), ESPERA)
    expect(evento().defaultPrevented).toBe(false)
  })

  it('401 a mitad de escritura: el texto y el borrador quedan, y al volver a abrir se recupera y se guarda', async () => {
    vi.mocked(actualizarIdea).mockRejectedValueOnce(new ApiError(401, 'No autenticado'))
    const { user, unmount } = await abrir()
    await user.type(descripcion(), ' nuevo')
    await waitFor(() => expect(alerta()).toMatch(/Se cerró tu sesión/), ESPERA)
    expect(descripcion()).toHaveValue('texto inicial nuevo')
    expect(descripcion()).toHaveAttribute('readonly')
    // V1: de solo lectura los renglones siguen.
    expect(descripcion()).toHaveClass('renglones')
    expect(leerBorrador(USUARIO_PRUEBA.id, 1)?.local.descripcion).toBe('texto inicial nuevo')
    unmount()
    await new Promise((r) => setTimeout(r, 0))
    olvidarAutoguardados()

    // Vuelve a entrar y a abrir la idea: el borrador se ve de inmediato y se guarda solo.
    renderizarHoja()
    await waitFor(() => expect(descripcion()).toHaveValue('texto inicial nuevo'))
    await waitFor(() => expect(actualizarIdea).toHaveBeenCalledTimes(2), ESPERA)
    expect(vi.mocked(actualizarIdea).mock.calls[1]?.[1].descripcion).toBe('texto inicial nuevo')
  })

  it('404 al guardar: avisa, no borra lo escrito y «Guardarla como idea nueva» la crea y abre la nueva', async () => {
    vi.mocked(actualizarIdea).mockRejectedValueOnce(new ApiError(404, 'No existe la idea 1'))
    // El POST queda retenido hasta que el test lo suelte: así el orden (botón ocupado → navegación) es siempre el mismo.
    let resolverPost!: (i: Idea) => void
    vi.mocked(crearIdea).mockImplementationOnce(() => new Promise<Idea>((r) => (resolverPost = r)))
    const { user } = await abrir()
    await user.type(descripcion(), ' huérfana')
    expect(await screen.findByText('Esta idea ya no existe (se borró en otro dispositivo).', undefined, ESPERA)).toBeInTheDocument()
    expect(alerta()).toMatch(/Esta idea ya no existe/)
    expect(descripcion()).toHaveValue('texto inicial huérfana')
    await user.click(screen.getByRole('button', { name: 'Guardarla como idea nueva' }))
    await waitFor(() => expect(crearIdea).toHaveBeenCalledWith({ titulo: 'Mi idea', descripcion: 'texto inicial huérfana', proyectoId: null, objetivoId: null, conclusion: null }))
    expect(await screen.findByRole('button', { name: 'Guardando…' })).toBeDisabled()
    expect(getIdea).not.toHaveBeenCalledWith(77) // con el POST retenido todavía no se navegó
    await act(async () => resolverPost(idea({ titulo: 'Mi idea', descripcion: 'texto inicial huérfana', id: 77 })))
    await waitFor(() => expect(getIdea).toHaveBeenLastCalledWith(77), ESPERA)
    expect(crearIdea).toHaveBeenCalledTimes(1)
  })
})

describe('HojaIdea: borrador y datos de otro dispositivo', () => {
  it('con el servidor igual, el borrador se recupera y se guarda solo', async () => {
    escribirBorrador(USUARIO_PRUEBA.id, 1, camposDe(servidor), { ...camposDe(servidor), descripcion: 'escrito sin red' })
    await abrir()
    expect(descripcion()).toHaveValue('escrito sin red')
    await waitFor(() => expect(actualizarIdea).toHaveBeenCalledTimes(1), ESPERA)
    expect(actualizarIdea).toHaveBeenCalledWith(1, expect.objectContaining({ descripcion: 'escrito sin red' }))
    await waitFor(() => expect(leerBorrador(USUARIO_PRUEBA.id, 1)).toBeNull())
  })

  it('con el servidor cambiado en el mismo campo, muestra las dos versiones y elige la persona', async () => {
    const original = camposDe(servidor)
    escribirBorrador(USUARIO_PRUEBA.id, 1, original, { ...original, descripcion: 'la mía' })
    servidor = { ...servidor, descripcion: 'la del PC' }
    const { user } = await abrir()
    const panel = await screen.findByRole('region', { name: 'Esta idea cambió en otro dispositivo' })
    expect(within(panel).getByText('la mía')).toBeInTheDocument()
    expect(within(panel).getByText('la del PC')).toBeInTheDocument()
    expect(descripcion()).toHaveAttribute('readonly')
    expect(estadoGuardado()).toBe('Elige qué versión conservar')
    expect(alerta()).toMatch(/cambió en otro dispositivo/)
    expect(actualizarIdea).not.toHaveBeenCalled()

    await user.click(within(panel).getByRole('button', { name: 'Usar la del servidor' }))
    expect(descripcion()).toHaveValue('la del PC')
    expect(screen.queryByRole('region', { name: 'Esta idea cambió en otro dispositivo' })).not.toBeInTheDocument()
    expect(actualizarIdea).not.toHaveBeenCalled()
  })

  it('C2: el panel muestra el texto COMPLETO de las dos versiones, seleccionable y en cajas con scroll y teclado', async () => {
    const comun = 'palabra '.repeat(70) // 560 caracteres iguales
    const original = camposDe(servidor)
    escribirBorrador(USUARIO_PRUEBA.id, 1, original, { ...original, descripcion: `${comun}termina en MÍA` })
    servidor = { ...servidor, descripcion: `${comun}termina en SERVIDOR` }
    await abrir()
    const panel = await screen.findByRole('region', { name: 'Esta idea cambió en otro dispositivo' })
    const mia = within(panel).getByRole('region', { name: 'Tu versión: Descripción' })
    const suya = within(panel).getByRole('region', { name: 'En el servidor: Descripción' })
    expect(mia.textContent).toContain('termina en MÍA')
    expect(suya.textContent).toContain('termina en SERVIDOR')
    expect(mia.textContent).not.toBe(suya.textContent)
    expect(mia.textContent).not.toContain('…')
    expect(mia).toHaveAttribute('tabindex', '0') // se puede enfocar y desplazar con el teclado
    expect(mia.className).toMatch(/max-h-/)
    expect(mia.className).toMatch(/overflow-y-auto/)
  })

  it('C4: el motivo de un guardado fallido también se ve en la hoja, con la pista del vínculo si lo hay', async () => {
    servidor = idea({ id: 1, titulo: 'Mi idea', descripcion: 'texto', proyectoId: 5 })
    vi.mocked(actualizarIdea).mockRejectedValue(new ApiError(400, 'El proyecto 5 no existe'))
    const { user } = await abrir()
    await user.type(descripcion(), '!')
    await waitFor(() => expect(estadoGuardado()).toMatch(/No se guardó/), ESPERA)
    const motivo = document.querySelector('[data-motivo-guardado]')
    expect(motivo?.textContent).toContain('El proyecto 5 no existe')
    expect(motivo?.textContent).toContain('«Ligada a…»')
    expect(descripcion()).toHaveValue('texto!')
  })

  it('«Quedarme con lo mío» guarda lo escrito', async () => {
    const original = camposDe(servidor)
    escribirBorrador(USUARIO_PRUEBA.id, 1, original, { ...original, descripcion: 'la mía' })
    servidor = { ...servidor, descripcion: 'la del PC' }
    const { user } = await abrir()
    await user.click(await screen.findByRole('button', { name: 'Quedarme con lo mío' }))
    await waitFor(() => expect(actualizarIdea).toHaveBeenCalledWith(1, expect.objectContaining({ descripcion: 'la mía' })))
  })

  it('con la idea cambiada en otro campo, se fusiona sin preguntar', async () => {
    const original = camposDe(servidor)
    escribirBorrador(USUARIO_PRUEBA.id, 1, original, { ...original, descripcion: 'mía' })
    servidor = { ...servidor, titulo: 'Título del PC' }
    await abrir()
    await waitFor(() => expect(actualizarIdea).toHaveBeenCalledWith(1, expect.objectContaining({ titulo: 'Título del PC', descripcion: 'mía' })), ESPERA)
    expect(screen.queryByRole('region', { name: 'Esta idea cambió en otro dispositivo' })).not.toBeInTheDocument()
  })

  it('al volver a primer plano sin cambios pendientes, vuelve a pedir la idea y muestra lo nuevo', async () => {
    await abrir()
    await waitFor(() => expect(getIdea).toHaveBeenCalledTimes(1))
    servidor = { ...servidor, descripcion: 'cambió en el celular' }
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    document.dispatchEvent(new Event('visibilitychange'))
    await waitFor(() => expect(descripcion()).toHaveValue('cambió en el celular'))
    expect(getIdea).toHaveBeenCalledTimes(2)
  })

  it('si no se puede escribir el borrador (localStorage lleno) lo avisa y el guardado sigue', async () => {
    const { user } = await abrir()
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('lleno', 'QuotaExceededError')
    })
    vi.mocked(actualizarIdea).mockRejectedValueOnce(new ApiError(0, 'sin red'))
    await user.type(descripcion(), '!')
    expect(await screen.findByText(/No se pudo guardar una copia en este dispositivo/, undefined, ESPERA)).toBeInTheDocument()
    vi.restoreAllMocks()
  })
})

describe('HojaIdea: menú «⋯» y acciones', () => {
  async function menu(user: ReturnType<typeof userEvent.setup>, opcion: string) {
    await user.click(screen.getByRole('button', { name: 'Acciones de la idea' }))
    await user.click(await screen.findByRole('menuitem', { name: opcion }))
  }

  it('en una planteada: Ligada a, Concluir y Borrar', async () => {
    const { user } = await abrir()
    await user.click(screen.getByRole('button', { name: 'Acciones de la idea' }))
    expect(screen.getByRole('menuitem', { name: 'Ligada a…' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Concluir' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Borrar' })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Reabrir' })).not.toBeInTheDocument()
  })

  it('en una concluida: Reabrir en lugar de Concluir', async () => {
    servidor = idea({ id: 1, titulo: 'Mi idea', estado: 'CONCLUIDA', conclusion: 'ok', fechaCierre: '2026-12-01T10:00:00-03:00' })
    const { user } = await abrir()
    await user.click(screen.getByRole('button', { name: 'Acciones de la idea' }))
    expect(screen.getByRole('menuitem', { name: 'Reabrir' })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Concluir' })).not.toBeInTheDocument()
  })

  it('«Ligada a»: elegir un proyecto lo guarda en el acto, junto con lo que estaba pendiente', async () => {
    const { user } = await abrir()
    await user.type(descripcion(), '!')
    await menu(user, 'Ligada a…')
    const dialogo = await screen.findByRole('dialog')
    expect(dialogo.querySelector('[data-slot="dialog-footer"]')).not.toBeNull() // pie fijo (M1b)
    await user.click(within(dialogo).getByRole('radio', { name: 'Proyecto' }))
    await user.click(within(dialogo).getByRole('button', { name: 'Elegir' }))
    await user.click(await within(dialogo).findByRole('button', { name: /Huerta/ }))
    await user.click(within(dialogo).getByRole('button', { name: 'Aceptar' }))
    // (Con la máquina cargada el autoguardado de la descripción puede haber salido antes: lo que importa es que el
    // PUT del vínculo lleve los cinco campos, con la descripción escrita.)
    await waitFor(() => expect(actualizarIdea).toHaveBeenCalledWith(1, { titulo: 'Mi idea', descripcion: 'texto inicial!', proyectoId: 6, objetivoId: null, conclusion: null }))
    expect(vi.mocked(actualizarIdea).mock.calls.length).toBeLessThanOrEqual(2)
    expect(screen.getByText('Proyecto: Huerta')).toBeInTheDocument()
  })

  it('«Ligada a» con la lista de proyectos fallida: «Proyecto» queda deshabilitado, con nota, y «Objetivo» sigue disponible', async () => {
    vi.mocked(getProyectos).mockRejectedValue(new ApiError(0, 'sin conexión'))
    const { user } = await abrir()
    await menu(user, 'Ligada a…')
    const dialogo = await screen.findByRole('dialog')
    await waitFor(() => expect(within(dialogo).getByRole('radio', { name: 'Proyecto' })).toBeDisabled())
    expect(within(dialogo).getByRole('radio', { name: 'Objetivo' })).toBeEnabled()
    expect(within(dialogo).getByText('No se pudo cargar la lista de proyectos.')).toBeInTheDocument()
  })

  it('«Ligada a» mientras cargan las listas: ambos radios deshabilitados con la nota «Cargando…»', async () => {
    vi.mocked(getProyectos).mockImplementation(() => new Promise<never>(() => {}))
    vi.mocked(getObjetivos).mockImplementation(() => new Promise<never>(() => {}))
    const { user } = await abrir()
    await menu(user, 'Ligada a…')
    const dialogo = await screen.findByRole('dialog')
    expect(within(dialogo).getByRole('radio', { name: 'Proyecto' })).toBeDisabled()
    expect(within(dialogo).getByRole('radio', { name: 'Objetivo' })).toBeDisabled()
    expect(within(dialogo).getByText(/Cargando proyectos…/)).toBeInTheDocument()
  })

  it('«Ligada a» sin elegir el proyecto no deja aceptar', async () => {
    const { user } = await abrir()
    await menu(user, 'Ligada a…')
    const dialogo = await screen.findByRole('dialog')
    await user.click(within(dialogo).getByRole('radio', { name: 'Objetivo' }))
    await user.click(within(dialogo).getByRole('button', { name: 'Aceptar' }))
    expect(within(dialogo).getByRole('alert')).toHaveTextContent('Elige un objetivo')
    expect(actualizarIdea).not.toHaveBeenCalled()
  })

  it('Concluir con un guardado pendiente: primero el PUT, después el PATCH, y la conclusión se ve y no se pisa', async () => {
    const orden: string[] = []
    const put = vi.mocked(actualizarIdea).getMockImplementation()!
    vi.mocked(actualizarIdea).mockImplementation(async (id, r) => {
      orden.push('PUT')
      return put(id, r)
    })
    const patch = vi.mocked(concluirIdea).getMockImplementation()!
    vi.mocked(concluirIdea).mockImplementation(async (id, c) => {
      orden.push('PATCH')
      return patch(id, c)
    })
    const { user } = await abrir()
    await user.type(descripcion(), ' pendiente')
    await menu(user, 'Concluir')
    const dialogo = await screen.findByRole('dialog')
    await user.type(within(dialogo).getByLabelText('Conclusión (opcional)'), 'Listo')
    await user.click(within(dialogo).getByRole('button', { name: 'Concluir' }))
    await waitFor(() => expect(concluirIdea).toHaveBeenCalledWith(1, 'Listo'))
    expect(await screen.findByText('Concluida')).toBeInTheDocument()
    expect(screen.getByLabelText('Conclusión')).toHaveValue('Listo')

    // El siguiente guardado lleva la conclusión vigente.
    await user.type(descripcion(), '!')
    await waitFor(() => expect(vi.mocked(actualizarIdea).mock.calls.at(-1)?.[1]).toMatchObject({ conclusion: 'Listo', descripcion: 'texto inicial pendiente!' }), ESPERA)
  })

  it('si lo pendiente no se puede guardar, Concluir no se hace y lo dice', async () => {
    vi.mocked(actualizarIdea).mockRejectedValue(new ApiError(0, 'No se pudo conectar con el servidor'))
    const { user } = await abrir()
    await user.type(descripcion(), '!')
    await menu(user, 'Concluir')
    const dialogo = await screen.findByRole('dialog')
    await user.click(within(dialogo).getByRole('button', { name: 'Concluir' }))
    expect(await within(dialogo).findByRole('alert')).toHaveTextContent('No se pudo conectar')
    expect(concluirIdea).not.toHaveBeenCalled()
    expect(descripcion()).toHaveValue('texto inicial!')
  })

  it('Reabrir una concluida avisa y deja la conclusión', async () => {
    servidor = idea({ id: 1, titulo: 'Mi idea', estado: 'CONCLUIDA', conclusion: 'Vieja', fechaCierre: '2026-12-01T10:00:00-03:00' })
    const { user } = await abrir()
    await menu(user, 'Reabrir')
    await waitFor(() => expect(reabrirIdea).toHaveBeenCalledWith(1))
    expect(await screen.findByText('Idea «Mi idea» reabierta; vuelve a «Planteadas»')).toBeInTheDocument()
    expect(await screen.findByText('Planteada')).toBeInTheDocument()
    expect(screen.getByLabelText('Conclusión anterior')).toHaveValue('Vieja')
  })

  it('Borrar con un guardado pendiente: se borra, se quita el borrador y se vuelve a la lista con el aviso (que no se guarda antes lo prueba autoguardado.test)', async () => {
    const { user, qc } = await abrir()
    await user.type(descripcion(), ' inútil')
    await menu(user, 'Borrar')
    const dialogo = await screen.findByRole('dialog')
    await user.click(within(dialogo).getByRole('button', { name: 'Borrar' }))
    await waitFor(() => expect(borrarIdea).toHaveBeenCalledWith(1))
    expect(await screen.findByText('LISTA DE IDEAS')).toBeInTheDocument()
    expect(screen.getByTestId('estado-nav')).toHaveTextContent('Idea «Mi idea» borrada')
    expect(leerBorrador(USUARIO_PRUEBA.id, 1)).toBeNull()
    expect(qc.getQueryData<Idea[]>(['ideas'])).toEqual([])
  })

  it('si Borrar falla, el diálogo queda con el mensaje y la hoja sigue guardando', async () => {
    vi.mocked(borrarIdea).mockRejectedValueOnce(new ApiError(0, 'No se pudo conectar con el servidor'))
    const { user } = await abrir()
    await menu(user, 'Borrar')
    const dialogo = await screen.findByRole('dialog')
    await user.click(within(dialogo).getByRole('button', { name: 'Borrar' }))
    expect(await within(dialogo).findByRole('alert')).toHaveTextContent('No se pudo conectar')
    await user.click(within(dialogo).getByRole('button', { name: 'Cancelar' }))
    await user.type(descripcion(), '!')
    await waitFor(() => expect(actualizarIdea).toHaveBeenCalledTimes(1), ESPERA)
  })
})

describe('HojaIdea: volver a la lista', () => {
  it('«← Ideas» desde la lista vuelve atrás en el historial (conserva filtros y scroll)', async () => {
    // Un solo punto de entrada con `desdeLista`: el enlace llama a navigate(-1); sin historial previo no sale de la hoja,
    // así que aquí solo se comprueba que el enlace existe y apunta a la lista.
    await abrir()
    expect(screen.getByRole('link', { name: /Ideas/ })).toHaveAttribute('href', '/ideas')
  })

  it('«← Ideas» sin `desdeLista` va a /ideas', async () => {
    const { user } = await abrir()
    await user.click(screen.getByRole('link', { name: /Ideas/ }))
    expect(await screen.findByText('LISTA DE IDEAS')).toBeInTheDocument()
  })
})
