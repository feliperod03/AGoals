import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/api/client'
import { objetivo, proyecto } from '@/features/jerarquia/fabrica'
import { enfocarRespaldo } from '@/components/ui/focoRespaldo'
import { renderizarIdeas } from './renderIdeas'
import { idea } from './fabrica'

vi.mock('@/api/ideas', () => ({ getIdeas: vi.fn(), crearIdea: vi.fn(), actualizarIdea: vi.fn(), concluirIdea: vi.fn(), reabrirIdea: vi.fn(), borrarIdea: vi.fn() }))
vi.mock('@/api/proyectos', () => ({ getProyectos: vi.fn(), crearProyecto: vi.fn(), actualizarProyecto: vi.fn(), borrarProyecto: vi.fn(), getImpactoBorradoProyecto: vi.fn() }))
vi.mock('@/api/objetivos', () => ({ getObjetivos: vi.fn(), crearObjetivo: vi.fn(), actualizarObjetivo: vi.fn(), borrarObjetivo: vi.fn(), getImpactoBorradoObjetivo: vi.fn() }))
import { getIdeas } from '@/api/ideas'
import { getObjetivos } from '@/api/objetivos'
import { getProyectos } from '@/api/proyectos'
import { MENSAJE_NO_ESTA } from '@/features/copia/estado'

const IDEAS = [
  idea({ id: 1, titulo: 'Aprender a cantar', descripcion: 'En un coro', proyectoId: 5, fechaCreacion: '2026-11-03T10:00:00-03:00' }),
  idea({ id: 2, titulo: 'Pintar la sala', estado: 'CONCLUIDA', objetivoId: 8, conclusion: 'Quedó lindo', fechaCreacion: '2026-11-01T10:00:00-03:00', fechaCierre: '2026-11-08T22:30:00-03:00' }),
  idea({ id: 3, titulo: 'Viajar', fechaCreacion: '2026-11-05T10:00:00-03:00' }),
]

beforeEach(() => {
  vi.mocked(getIdeas).mockResolvedValue(IDEAS)
  vi.mocked(getProyectos).mockResolvedValue([proyecto({ id: 5, nombre: 'Casa' })])
  vi.mocked(getObjetivos).mockResolvedValue([objetivo({ id: 8, nombre: 'Salud' })])
})
afterEach(() => vi.resetAllMocks())

/** Títulos de las filas visibles, en orden (salen del `aria-label` de su menú). */
const titulos = () => screen.queryAllByRole('button', { name: /^Acciones de «/ }).map((b) => /«(.*)»/.exec(b.getAttribute('aria-label') ?? '')?.[1])

describe('IdeasPage: lectura', () => {
  it('por defecto muestra las planteadas, las más recientes primero', async () => {
    renderizarIdeas()
    expect(await screen.findByText('Viajar')).toBeInTheDocument()
    expect(titulos()).toEqual(['Viajar', 'Aprender a cantar'])
    expect(screen.queryByText('Pintar la sala')).not.toBeInTheDocument()
    expect(screen.getByText('2 ideas')).toBeInTheDocument()
  })

  it('cada fila muestra estado (en texto), vínculo, descripción y fecha de creación', async () => {
    renderizarIdeas()
    await screen.findByText('Aprender a cantar')
    const fila = screen.getByText('Aprender a cantar').closest('li')!
    expect(within(fila).getByText('Planteada')).toBeInTheDocument()
    expect(within(fila).getByText('Proyecto: Casa')).toBeInTheDocument()
    expect(within(fila).getByText('En un coro')).toBeInTheDocument()
    expect(within(fila).getByText('Creada el 3 nov 2026')).toBeInTheDocument()
    expect(within(screen.getByText('Viajar').closest('li')!).getByText('Suelta')).toBeInTheDocument()
  })

  it('el orden de cada fila es: título, estado, vínculo y una sola fecha; sin la conclusión', async () => {
    const user = userEvent.setup()
    renderizarIdeas()
    await screen.findByText('Viajar')
    await user.selectOptions(screen.getByLabelText('Estado'), 'todas')
    const fila = (await screen.findByText('Pintar la sala')).closest('li')!
    const antes = (a: HTMLElement, b: HTMLElement) => expect(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    const titulo = within(fila).getByText('Pintar la sala')
    const estado = within(fila).getByText('Concluida')
    const vinculo = within(fila).getByText('Objetivo: Salud')
    const cerrada = within(fila).getByText(/^Cerrada el/)
    antes(titulo, estado)
    antes(estado, vinculo)
    antes(vinculo, cerrada)
    // Una concluida muestra solo cuándo se cerró, y la conclusión se ve en la hoja, no en la lista.
    expect(within(fila).queryByText(/^Creada el/)).not.toBeInTheDocument()
    expect(fila).not.toHaveTextContent('Quedó lindo')
  })

  it('con descripción, el estado, el vínculo y la fecha van ANTES del adelanto', async () => {
    renderizarIdeas()
    const fila = (await screen.findByText('Aprender a cantar')).closest('li')!
    const antes = (a: HTMLElement, b: HTMLElement) => expect(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    const descripcion = within(fila).getByText('En un coro')
    antes(within(fila).getByText('Planteada'), descripcion)
    antes(within(fila).getByText('Proyecto: Casa'), descripcion)
    antes(within(fila).getByText(/^Creada el/), descripcion)
  })

  it('las concluidas muestran fecha de cierre y objetivo; la conclusión no sale en la lista', async () => {
    const user = userEvent.setup()
    renderizarIdeas()
    await screen.findByText('Viajar')
    await user.selectOptions(screen.getByLabelText('Estado'), 'concluidas')
    const fila = (await screen.findByText('Pintar la sala')).closest('li')!
    expect(titulos()).toEqual(['Pintar la sala'])
    expect(within(fila).getByText('Concluida')).toBeInTheDocument()
    expect(within(fila).getByText('Objetivo: Salud')).toBeInTheDocument()
    expect(within(fila).getByText('Cerrada el 8 nov 2026')).toBeInTheDocument()
    expect(fila).not.toHaveTextContent('Conclusión')
  })

  it('cada fila es un enlace a la hoja de esa idea', async () => {
    renderizarIdeas()
    const fila = (await screen.findByText('Aprender a cantar')).closest('li')!
    expect(within(fila).getByRole('link')).toHaveAttribute('href', '/ideas/1')
    expect(within(fila).getByRole('link')).toHaveTextContent('Aprender a cantar')
    // El menú «⋯» es hermano del enlace, no está adentro: abrirlo no navega.
    expect(within(fila).getByRole('link')).not.toContainElement(within(fila).getByRole('button', { name: /^Acciones de/ }))
  })

  it('el adelanto de la descripción se limita a dos renglones, pero la búsqueda mira la descripción completa', async () => {
    const larga = `${'palabra '.repeat(80)}al final aparece el kiwi`
    vi.mocked(getIdeas).mockResolvedValue([idea({ id: 9, titulo: 'Con texto largo', descripcion: larga }), ...IDEAS])
    const user = userEvent.setup()
    renderizarIdeas()
    const fila = (await screen.findByText('Con texto largo')).closest('li')!
    const adelanto = within(fila).getByText(/^palabra palabra/)
    expect(adelanto).toHaveClass('line-clamp-2')
    await user.type(screen.getByLabelText('Buscar en título y descripción'), 'kiwi')
    expect(titulos()).toEqual(['Con texto largo'])
  })

  it('«Todas» ordena las concluidas por cierre y las planteadas por creación', async () => {
    const user = userEvent.setup()
    renderizarIdeas()
    await screen.findByText('Viajar')
    await user.selectOptions(screen.getByLabelText('Estado'), 'todas')
    // Pintar (cerrada el 8) > Viajar (creada el 5) > Aprender (creada el 3).
    await vi.waitFor(() => expect(titulos()).toEqual(['Pintar la sala', 'Viajar', 'Aprender a cantar']))
  })

  it('busca por título y descripción sin tildes ni mayúsculas', async () => {
    const user = userEvent.setup()
    renderizarIdeas()
    await screen.findByText('Viajar')
    await user.type(screen.getByLabelText('Buscar en título y descripción'), 'CORO')
    expect(titulos()).toEqual(['Aprender a cantar'])
    await user.clear(screen.getByLabelText('Buscar en título y descripción'))
    await user.type(screen.getByLabelText('Buscar en título y descripción'), 'vIaJáR')
    expect(titulos()).toEqual(['Viajar'])
  })

  it('si el vínculo apunta a algo que la lista no tiene, dice «n.º N»', async () => {
    vi.mocked(getProyectos).mockRejectedValue(new ApiError(0, 'sin conexión'))
    renderizarIdeas()
    expect(await screen.findByText('Proyecto: n.º 5')).toBeInTheDocument()
    expect(screen.getByText(/No se pudieron cargar los proyectos u objetivos/)).toBeInTheDocument()
  })
})

describe('IdeasPage: estados vacíos y de error', () => {
  it('mientras carga dice «Cargando ideas…»', () => {
    vi.mocked(getIdeas).mockReturnValue(new Promise(() => {}))
    renderizarIdeas()
    expect(screen.getByText('Cargando ideas…')).toBeInTheDocument()
  })

  it('sin ninguna idea: «Aún no tienes ideas.»', async () => {
    vi.mocked(getIdeas).mockResolvedValue([])
    renderizarIdeas()
    expect(await screen.findByText('Aún no tienes ideas.')).toBeInTheDocument()
  })

  it('con ideas pero ninguna planteada: «No hay ideas planteadas.» y dónde están las concluidas', async () => {
    vi.mocked(getIdeas).mockResolvedValue(IDEAS.filter((i) => i.estado === 'CONCLUIDA'))
    renderizarIdeas()
    expect(await screen.findByText('No hay ideas planteadas. Las que concluyas están en el filtro «Concluidas».')).toBeInTheDocument()
  })

  it('el texto de vacío nombra los filtros activos', async () => {
    const user = userEvent.setup()
    renderizarIdeas()
    await screen.findByText('Viajar')
    await user.selectOptions(screen.getByLabelText('Estado'), 'concluidas')
    await user.type(screen.getByLabelText('Buscar en título y descripción'), 'zzz')
    expect(screen.getByText('No hay ideas con estos filtros: Concluidas, Título o descripción contiene «zzz».')).toBeInTheDocument()
  })

  it('«Volver a la vista por defecto» restablece los filtros', async () => {
    const user = userEvent.setup()
    renderizarIdeas()
    await screen.findByText('Viajar')
    expect(screen.queryByRole('button', { name: 'Volver a la vista por defecto' })).not.toBeInTheDocument()
    await user.type(screen.getByLabelText('Buscar en título y descripción'), 'zzz')
    await user.click(screen.getByRole('button', { name: 'Volver a la vista por defecto' }))
    expect(titulos()).toEqual(['Viajar', 'Aprender a cantar'])
    expect(screen.getByLabelText('Buscar en título y descripción')).toHaveValue('')
  })

  it('un fallo de red al cargar, sin nada en este dispositivo, dice que todavía no está aquí (S2)', async () => {
    vi.mocked(getIdeas).mockRejectedValue(new ApiError(0, 'No se pudo conectar con el servidor.'))
    renderizarIdeas()
    expect(await screen.findByRole('alert')).toHaveTextContent(MENSAJE_NO_ESTA)
  })

  it('un 5xx al cargar se muestra como alerta', async () => {
    vi.mocked(getIdeas).mockRejectedValue(new ApiError(503, 'Error del servidor (503).'))
    renderizarIdeas()
    expect(await screen.findByRole('alert')).toHaveTextContent('Error del servidor (503).')
  })
})

describe('IdeasPage: foco de respaldo (H-07)', () => {
  it('el encabezado es el elemento de respaldo del foco', async () => {
    renderizarIdeas()
    await screen.findByText('Viajar')
    const h1 = screen.getByRole('heading', { level: 1 })
    expect(h1).toHaveAttribute('data-foco-respaldo')
    enfocarRespaldo()
    expect(h1).toHaveFocus()
  })
})
