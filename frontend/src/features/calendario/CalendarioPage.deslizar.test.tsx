import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Evento } from '@/types/evento'
import { CalendarioPage } from './CalendarioPage'

// C1: deslizar a los lados cambia de mes o de semana con la misma navegación que ‹ ›.

vi.mock('@/api/eventos', () => ({
  getEventos: vi.fn(),
  getEvento: vi.fn(),
  crearEvento: vi.fn(),
  actualizarEvento: vi.fn(),
  borrarEvento: vi.fn(),
}))
vi.mock('@/api/tareas', () => ({ getTareas: vi.fn() }))
vi.mock('@/api/recordatorios', () => ({
  getRecordatoriosDeEvento: vi.fn(),
  crearRecordatorio: vi.fn(),
  actualizarRecordatorio: vi.fn(),
  borrarRecordatorio: vi.fn(),
}))
import { getEventos } from '@/api/eventos'
import { getRecordatoriosDeEvento } from '@/api/recordatorios'
import { getTareas } from '@/api/tareas'

let servidor: Evento[] = []
let siguienteId = 1
const evento = (titulo: string, inicio: string, fin: string): Evento => ({
  id: siguienteId++,
  titulo,
  descripcion: '',
  fechaHoraInicio: inicio,
  fechaHoraFin: fin,
  prioridad: null,
  serieId: null,
})

function Auxiliar() {
  const ubicacion = useLocation()
  const navigate = useNavigate()
  return (
    <>
      <span data-testid="ubicacion">{ubicacion.pathname + ubicacion.search}</span>
      <button type="button" onClick={() => navigate(-1)}>
        Atrás
      </button>
    </>
  )
}

function montar(entrada: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/fuera', entrada]} initialIndex={1}>
        <Routes>
          <Route path="/calendario" element={<CalendarioPage />} />
          <Route path="*" element={<p>Fuera del calendario</p>} />
        </Routes>
        <Auxiliar />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const ubicacion = () => screen.getByTestId('ubicacion').textContent
const titulo = () => screen.getByRole('heading', { level: 1 })
const celda = (nombre: RegExp) => within(screen.getByRole('grid')).getByRole('button', { name: nombre })
const grilla = () => within(screen.getByTestId('semana-por-horas'))
const lista = () => within(screen.getByTestId('semana-en-lista'))

interface Gesto {
  de?: [number, number]
  a?: [number, number]
  /** Duración entre el `pointerdown` y el `pointerup`. */
  ms?: number
  tipo?: 'touch' | 'mouse'
  /** Algo que pasa entre el `pointerdown` y el `pointerup` (un segundo dedo, un `pointercancel`). */
  entre?: (el: Element) => void
}

const base = (x: number, y: number, extra = {}) => ({ pointerType: 'touch', pointerId: 1, isPrimary: true, clientX: x, clientY: y, ...extra })

/** Un dedo que empieza en `el` y termina donde diga `a`. El `pointerup` va al mismo elemento (captura implícita). */
function deslizar(el: Element, { de = [300, 300], a = [150, 300], ms = 150, tipo = 'touch', entre }: Gesto = {}) {
  fireEvent.pointerDown(el, base(de[0], de[1], { pointerType: tipo }))
  entre?.(el)
  vi.setSystemTime(Date.now() + ms)
  fireEvent.pointerUp(el, base(a[0], a[1], { pointerType: tipo }))
}
const haciaLaIzquierda: Gesto = { de: [300, 300], a: [150, 300] }
const haciaLaDerecha: Gesto = { de: [150, 300], a: [300, 300] }
/** Lo que haría el navegador tras un toque: un `click` con `detail` 1. */
const clicDeToque = (el: Element, extra = {}) => fireEvent.click(el, { detail: 1, ...extra })

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-10T12:20:00-03:00'))
  servidor = []
  vi.mocked(getEventos).mockReset().mockImplementation(async () => [...servidor])
  vi.mocked(getTareas).mockReset().mockResolvedValue([])
  vi.mocked(getRecordatoriosDeEvento).mockReset().mockResolvedValue([])
})
afterEach(() => {
  vi.useRealTimers()
  delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView
})

describe('deslizar en el mes', () => {
  it('a la izquierda da la misma URL que «Mes siguiente»; a la derecha, la de «Mes anterior»; Atrás vuelve', () => {
    montar('/calendario')
    deslizar(celda(/martes 10 de noviembre/), haciaLaIzquierda)
    const tras = ubicacion()
    expect(titulo()).toHaveTextContent('Diciembre de 2026')
    expect(tras).toBe('/calendario?mes=2026-12')
    deslizar(celda(/miércoles 16 de diciembre/), haciaLaDerecha)
    expect(ubicacion()).toBe('/calendario?mes=2026-11')
    expect(titulo()).toHaveTextContent('Noviembre de 2026')

    fireEvent.click(screen.getByRole('button', { name: 'Atrás' }))
    expect(titulo()).toHaveTextContent('Diciembre de 2026')
    fireEvent.click(screen.getByRole('button', { name: 'Atrás' }))
    expect(ubicacion()).toBe('/calendario')
  }, 20000)

  it('la URL es idéntica a la de ‹ › (no solo el título)', () => {
    montar('/calendario?mes=2026-11&dia=2026-11-20')
    fireEvent.click(screen.getByRole('button', { name: 'Mes siguiente' }))
    const conBoton = ubicacion()
    fireEvent.click(screen.getByRole('button', { name: 'Atrás' }))
    deslizar(celda(/viernes 20 de noviembre/), haciaLaIzquierda)
    expect(ubicacion()).toBe(conBoton)
  })

  it('sobre el panel «Detalle del día» no navega', () => {
    montar('/calendario')
    deslizar(screen.getByRole('complementary', { name: 'Detalle del día' }), haciaLaIzquierda)
    expect(ubicacion()).toBe('/calendario')
  })

  it('con un diálogo abierto, un gesto sobre él no navega', () => {
    montar('/calendario')
    fireEvent.click(screen.getByRole('button', { name: 'Nuevo evento' }))
    deslizar(screen.getByRole('dialog'), haciaLaIzquierda)
    expect(ubicacion()).toBe('/calendario')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('un gesto que empieza sobre un chip de evento del lunes 30 (sigue montado en diciembre) navega sin elegir el día ni abrir el evento', async () => {
    servidor = [evento('Cierre', '2026-11-30T10:00:00-03:00', '2026-11-30T11:00:00-03:00')]
    montar('/calendario')
    const chip = await within(celda(/lunes 30 de noviembre/)).findByText('Cierre')
    const chipDelEvento = chip.closest('[data-evento-id]') as HTMLElement
    expect(chipDelEvento).not.toBeNull()

    deslizar(chipDelEvento, haciaLaIzquierda)
    expect(titulo()).toHaveTextContent('Diciembre de 2026')
    // A2: el nodo sigue en el documento, así que el clic llega a React y SOLO la guarda lo detiene.
    expect(document.contains(chipDelEvento)).toBe(true)
    clicDeToque(chipDelEvento)

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(ubicacion()).toBe('/calendario?mes=2026-12')
  })

  it('un gesto que empieza sobre un día navega sin elegirlo', () => {
    montar('/calendario')
    const lunes = celda(/lunes 30 de noviembre/)
    deslizar(lunes, haciaLaIzquierda)
    expect(document.contains(lunes)).toBe(true)
    clicDeToque(lunes)
    expect(ubicacion()).toBe('/calendario?mes=2026-12')
  })

  it('el toque siguiente funciona: elige el día', () => {
    montar('/calendario')
    deslizar(celda(/martes 10 de noviembre/), haciaLaIzquierda)
    const dia = celda(/miércoles 16 de diciembre/)
    fireEvent.pointerDown(dia, base(200, 300))
    fireEvent.pointerUp(dia, base(200, 300))
    clicDeToque(dia)
    expect(ubicacion()).toBe('/calendario?mes=2026-12&dia=2026-12-16')
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('miércoles 16 de diciembre')
  })

  it('el clic de teclado (detail 0) tras un gesto no se corta', () => {
    montar('/calendario')
    deslizar(celda(/martes 10 de noviembre/), haciaLaIzquierda)
    fireEvent.click(celda(/miércoles 16 de diciembre/), { detail: 0 })
    expect(ubicacion()).toBe('/calendario?mes=2026-12&dia=2026-12-16')
  })
})

describe('lo que NO es un deslizamiento', () => {
  it.each([
    ['un pointercancel antes de soltar', { entre: (el: Element) => fireEvent.pointerCancel(el, base(250, 300)) }],
    ['el mouse', { tipo: 'mouse' as const }],
    ['un segundo dedo', { entre: (el: Element) => fireEvent.pointerDown(el, base(100, 100, { pointerId: 2, isPrimary: false })) }],
    ['un gesto lento (701 ms)', { ms: 701 }],
    ['un gesto corto (59 px)', { de: [300, 300] as [number, number], a: [241, 300] as [number, number] }],
    ['un gesto diagonal', { de: [300, 300] as [number, number], a: [200, 400] as [number, number] }],
    ['un arrastre vertical', { de: [300, 300] as [number, number], a: [290, 500] as [number, number] }],
    ['un gesto que empieza a 10 px del borde izquierdo', { de: [10, 300] as [number, number], a: [200, 300] as [number, number] }],
    ['un gesto que empieza a 10 px del borde derecho', { de: [1014, 300] as [number, number], a: [800, 300] as [number, number] }],
  ])('%s no navega', (_nombre, gesto: Gesto) => {
    montar('/calendario')
    deslizar(celda(/martes 10 de noviembre/), gesto)
    expect(ubicacion()).toBe('/calendario')
    expect(titulo()).toHaveTextContent('Noviembre de 2026')
  })

  it('un pointercancel descarta el gesto aunque llegue un pointerup suelto', () => {
    montar('/calendario')
    const dia = celda(/martes 10 de noviembre/)
    fireEvent.pointerDown(dia, base(300, 300))
    fireEvent.pointerCancel(dia, base(250, 300))
    fireEvent.pointerUp(dia, base(100, 300))
    expect(ubicacion()).toBe('/calendario')
  })

  it('un pointerdown sin pointerup y luego un deslizamiento completo navega una sola vez', () => {
    montar('/calendario')
    const dia = celda(/martes 10 de noviembre/)
    fireEvent.pointerDown(dia, base(200, 200)) // el pointerup se perdió
    deslizar(dia, haciaLaIzquierda)
    expect(ubicacion()).toBe('/calendario?mes=2026-12')
    fireEvent.click(screen.getByRole('button', { name: 'Atrás' }))
    expect(ubicacion()).toBe('/calendario')
  })
})

describe('deslizar en la semana', () => {
  beforeEach(() => {
    servidor = [evento('Reunión', '2026-11-17T10:00:00-03:00', '2026-11-17T11:00:00-03:00')]
  })

  it('da la misma URL que «Semana siguiente» y «Semana anterior»; Atrás vuelve', () => {
    montar('/calendario?vista=semana&dia=2026-11-10')
    const zona = screen.getByTestId('semana-por-horas')
    deslizar(zona, haciaLaIzquierda)
    expect(ubicacion()).toBe('/calendario?vista=semana&dia=2026-11-17')
    expect(titulo()).toHaveTextContent('16–22 de noviembre de 2026')
    deslizar(screen.getByTestId('semana-por-horas'), haciaLaDerecha)
    deslizar(screen.getByTestId('semana-por-horas'), haciaLaDerecha)
    expect(ubicacion()).toBe('/calendario?vista=semana&dia=2026-11-03')
    fireEvent.click(screen.getByRole('button', { name: 'Atrás' }))
    expect(ubicacion()).toBe('/calendario?vista=semana&dia=2026-11-10')
  })

  it('también sobre la lista de la semana angosta', () => {
    montar('/calendario?vista=semana&dia=2026-11-10')
    deslizar(screen.getByTestId('semana-en-lista'), haciaLaIzquierda)
    expect(ubicacion()).toBe('/calendario?vista=semana&dia=2026-11-17')
  })

  it('V1: también si el dedo empieza en el hueco entre dos tarjetas de día de la lista', () => {
    montar('/calendario?vista=semana&dia=2026-11-10')
    // El hueco (gap) es del contenedor de las tarjetas: no cae en ninguna sección de día.
    const hueco = screen.getByTestId('semana-en-lista').firstElementChild!
    expect(hueco.tagName).not.toBe('SECTION')
    deslizar(hueco, haciaLaIzquierda)
    expect(ubicacion()).toBe('/calendario?vista=semana&dia=2026-11-17')
  })

  it('un gesto sobre un hueco de la grilla navega y el clic posterior no crea un evento', async () => {
    montar('/calendario?vista=semana&dia=2026-11-10')
    deslizar(within(screen.getByRole('group', { name: /^martes 10 de noviembre/ })).getByTestId('linea-de-tiempo'), haciaLaIzquierda)
    expect(ubicacion()).toBe('/calendario?vista=semana&dia=2026-11-17')
    // A2: el nodo VIEJO está desmontado; el clic va al DOM nuevo, donde sí llegaría a React.
    const linea = within(screen.getByRole('group', { name: /^martes 17 de noviembre/ })).getByTestId('linea-de-tiempo')
    linea.getBoundingClientRect = () => ({ top: 0, left: 0, right: 100, bottom: 700, width: 100, height: 700, x: 0, y: 0, toJSON: () => ({}) })
    clicDeToque(linea, { clientY: 96 })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    // El toque siguiente SÍ crea (la guarda no se traga un toque legítimo).
    fireEvent.pointerDown(linea, base(200, 300))
    fireEvent.pointerUp(linea, base(200, 300))
    clicDeToque(linea, { clientY: 96 })
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
  })

  it('un gesto que termina sobre un bloque de la grilla no lo abre', async () => {
    montar('/calendario?vista=semana&dia=2026-11-10')
    deslizar(screen.getByTestId('semana-por-horas'), haciaLaIzquierda)
    const bloque = await grilla().findByRole('button', { name: 'Editar evento: Reunión, 10:00–11:00' })
    clicDeToque(bloque)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    // Y el toque siguiente abre el evento.
    fireEvent.pointerDown(bloque, base(200, 300))
    fireEvent.pointerUp(bloque, base(200, 300))
    clicDeToque(bloque)
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
  })

  it('un gesto sobre la lista no abre la fila de evento de la semana nueva', async () => {
    montar('/calendario?vista=semana&dia=2026-11-10')
    deslizar(screen.getByTestId('semana-en-lista'), haciaLaIzquierda)
    const fila = await lista().findByRole('button', { name: /Editar evento: Reunión/ })
    clicDeToque(fila)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    fireEvent.pointerDown(fila, base(200, 300))
    fireEvent.pointerUp(fila, base(200, 300))
    clicDeToque(fila)
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
  })
})

describe('zona del gesto (D3/D4)', () => {
  it('en el mes, la cuadrícula lleva touch-action pan-y y pinch-zoom y el panel no', () => {
    montar('/calendario')
    const zona = screen.getByRole('grid').parentElement as HTMLElement
    expect(zona).toHaveClass('touch-pan-y', 'touch-pinch-zoom')
    expect(screen.getByRole('complementary', { name: 'Detalle del día' })).not.toHaveClass('touch-pan-y')
    expect(zona.className).not.toMatch(/overflow/)
  })

  it('en la semana, el envoltorio de grilla y lista lleva el touch-action y no lleva overflow', () => {
    montar('/calendario?vista=semana&dia=2026-11-10')
    const zona = screen.getByTestId('semana-por-horas').closest('section')?.parentElement as HTMLElement
    expect(zona).toHaveClass('touch-pan-y', 'touch-pinch-zoom')
    expect(zona).toContainElement(screen.getByTestId('semana-en-lista'))
    expect(zona.className).not.toMatch(/overflow/)
  })

  it('el título deja margen superior para el banner de vencidos', () => {
    montar('/calendario')
    expect(titulo().className).toContain('scroll-mt-[calc(var(--alto-vencidos,0px)+1rem)]')
  })
})

describe('D8: llevar el título a la vista', () => {
  const scrollIntoView = vi.fn()
  let ubicacionAlLlamar: string | null | undefined
  beforeEach(() => {
    ubicacionAlLlamar = undefined
    scrollIntoView.mockReset().mockImplementation(() => {
      ubicacionAlLlamar = ubicacion()
    })
    Element.prototype.scrollIntoView = scrollIntoView
  })

  it('el gesto pide el scroll del título ANTES de navegar; ‹ › no lo pide', () => {
    montar('/calendario')
    fireEvent.click(screen.getByRole('button', { name: 'Mes siguiente' }))
    fireEvent.click(screen.getByRole('button', { name: 'Mes anterior' }))
    expect(scrollIntoView).not.toHaveBeenCalled()
    const antes = ubicacion()

    deslizar(celda(/martes 10 de noviembre/), haciaLaIzquierda)
    expect(scrollIntoView).toHaveBeenCalledTimes(1)
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest', behavior: 'auto' })
    expect(scrollIntoView.mock.contexts[0]).toBe(titulo())
    expect(ubicacionAlLlamar).toBe(antes) // todavía la URL vieja
    expect(ubicacion()).toBe('/calendario?mes=2026-12')
  })

  it('un gesto descartado no mueve la pantalla', () => {
    montar('/calendario')
    deslizar(celda(/martes 10 de noviembre/), { tipo: 'mouse' })
    deslizar(celda(/martes 10 de noviembre/), { ms: 900 })
    expect(scrollIntoView).not.toHaveBeenCalled()
  })

  it('en la grilla, el desplazamiento de H-30 corre después del del título y manda', async () => {
    servidor = [evento('Reunión', '2026-11-17T15:00:00-03:00', '2026-11-17T16:00:00-03:00')]
    montar('/calendario?vista=semana&dia=2026-11-10')
    const scrollTo = vi.mocked(window.scrollTo)
    await waitFor(() => expect(scrollTo).toHaveBeenCalled())
    scrollTo.mockClear()

    act(() => deslizar(screen.getByTestId('semana-por-horas'), haciaLaIzquierda))
    await waitFor(() => expect(scrollTo).toHaveBeenCalledWith({ top: 224, behavior: 'auto' }))
    expect(scrollIntoView).toHaveBeenCalledTimes(1)
    expect(Math.min(...scrollIntoView.mock.invocationCallOrder)).toBeLessThan(Math.min(...scrollTo.mock.invocationCallOrder))
  })
})

describe('entrada de la cuadrícula (A1)', () => {
  const proto = Element.prototype as { animate?: unknown }
  const animate = vi.fn<(cuadros: PropertyIndexedKeyframes) => { cancel: () => void }>(() => ({ cancel: () => undefined }))
  const ultimo = () => (animate.mock.lastCall?.[0].transform as string[])[0]
  beforeEach(() => {
    animate.mockClear()
    proto.animate = animate
  })
  afterEach(() => {
    delete proto.animate
  })

  it.each([
    ['mes', '/calendario?mes=2026-11', 'Mes'],
    ['semana', '/calendario?vista=semana&dia=2026-11-10', 'Semana'],
  ])('%s: el siguiente entra desde la derecha y el anterior desde la izquierda; no al montar', (_, ruta, nombre) => {
    montar(ruta)
    expect(animate).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: `${nombre} siguiente` }))
    expect(ultimo()).toBe('translateX(12px)')
    fireEvent.click(screen.getByRole('button', { name: `${nombre} anterior` }))
    expect(ultimo()).toBe('translateX(-12px)')
    expect(animate).toHaveBeenCalledTimes(2)
  })
})
