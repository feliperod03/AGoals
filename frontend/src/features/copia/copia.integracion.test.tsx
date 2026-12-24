import { QueryClientProvider, type QueryClient } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { App } from '@/app/App'
import { crearQueryClient } from '@/app/queryClient'
import { guardarUltimoUsuario } from '@/features/sesion/ultimoUsuario'
import { aFechaLocal, sumarDias } from '@/lib/fechas'
import { conSesion, USUARIO_PRUEBA } from '@/test/sesion'
import type { Evento } from '@/types/evento'
import type { Idea } from '@/types/idea'
import type { Tarea } from '@/types/tarea'
import type { Usuario } from '@/types/usuario'
import { guardarCopia, leerCopia } from './almacen'
import { enCopia, MENSAJE_COPIA, MENSAJE_NO_ESTA, momentoDeFrescura, NOTA_DIALOGO_COPIA } from './estado'

// Las páginas reales con el cliente real (`crearQueryClient`, con su guard) y un servidor falso detrás de `fetch`:
// «sin red» = `fetch` lanza, como en el navegador.

const OTRA: Usuario = { id: 2, nombreUsuario: 'otra', email: 'otra@agoals.local' }

function tarea(id: number, titulo: string, cambios: Partial<Tarea> = {}): Tarea {
  return {
    id,
    titulo,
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
    fechaCreacion: '2026-12-01T10:00:00-03:00',
    ...cambios,
  }
}

function idea(id: number, titulo: string): Idea {
  return { id, titulo, descripcion: null, estado: 'PLANTEADA', conclusion: null, proyectoId: null, objetivoId: null, fechaCreacion: '2026-12-01T10:00:00-03:00', fechaCierre: null }
}

interface Servidor {
  red: boolean
  usuario: Usuario
  tareas: Tarea[]
  eventos: Evento[]
  ideas: Idea[]
  escrituras: { metodo: string; ruta: string }[]
  /** Todo lo que llegó al servidor, en orden (`GET /api/ideas/1`). */
  registro: string[]
}

let servidor: Servidor

function json(cuerpo: unknown, status = 200) {
  return Promise.resolve(new Response(cuerpo === undefined ? '' : JSON.stringify(cuerpo), { status }))
}

function atender(url: string, init?: RequestInit): Promise<Response> {
  if (!servidor.red) return Promise.reject(new TypeError('Failed to fetch'))
  const { pathname, searchParams } = new URL(url, 'http://localhost')
  const metodo = init?.method ?? 'GET'
  servidor.registro.push(`${metodo} ${pathname}`)
  if (metodo !== 'GET') {
    servidor.escrituras.push({ metodo, ruta: pathname })
    const id = Number(pathname.split('/')[3])
    if (pathname.startsWith('/api/ideas/') && metodo === 'PUT') {
      const cuerpo = JSON.parse(String(init?.body)) as Partial<Idea>
      const nueva = { ...(servidor.ideas.find((i) => i.id === id) as Idea), ...cuerpo }
      servidor.ideas = servidor.ideas.map((i) => (i.id === id ? nueva : i))
      return json(nueva)
    }
    if (pathname.endsWith('/hecha')) {
      const hecha = { ...(servidor.tareas.find((t) => t.id === id) as Tarea), estado: 'HECHO' as const }
      servidor.tareas = servidor.tareas.map((t) => (t.id === id ? hecha : t))
      return json(hecha)
    }
    return json(undefined, 204)
  }
  switch (pathname) {
    case '/api/auth/yo':
      return json(servidor.usuario)
    case '/api/tareas':
      return json(servidor.tareas)
    case '/api/tareas/agenda': {
      const fecha = searchParams.get('fecha')
      const delDia = servidor.tareas.filter((t) => t.fecha === fecha)
      return json({ fecha, conHora: delDia.filter((t) => t.horaInicio), sinHora: delDia.filter((t) => !t.horaInicio) })
    }
    case '/api/eventos':
      return json(servidor.eventos)
    case '/api/ideas':
      return json(servidor.ideas)
    default:
      if (pathname.startsWith('/api/ideas/')) return json(servidor.ideas.find((i) => i.id === Number(pathname.split('/')[3])))
      return json([])
  }
}

beforeEach(() => {
  servidor = { red: true, usuario: USUARIO_PRUEBA, tareas: [], eventos: [], ideas: [], escrituras: [], registro: [] }
  vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => atender(url, init)))
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }))
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/** Abre la app. Con `sesion` la deja confirmada (como si `/yo` ya hubiera respondido); sin ella, `/yo` de verdad. */
function abrir(ruta: string, sesion?: Usuario): { qc: QueryClient; cerrar: () => void } {
  const qc = crearQueryClient()
  if (sesion) conSesion(qc, sesion)
  const r = render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[ruta]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return { qc, cerrar: r.unmount }
}

/** Abre sin red: `/yo` falla y entra el último usuario del dispositivo, sin confirmar. */
function abrirSinRed(ruta: string, usuario: Usuario = USUARIO_PRUEBA) {
  servidor.red = false
  guardarUltimoUsuario(usuario)
  return abrir(ruta)
}

const franja = () => document.querySelector('[data-franja]') as HTMLElement

/**
 * Retiene los GET a `ruta` (exacta): cada uno responde, al soltarlo, con la foto del servidor del momento en que se
 * PIDIÓ (como una respuesta lenta que salió antes de un cambio).
 */
function retenerGet(ruta: string) {
  const retenidos: (() => void)[] = []
  const original = atender
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      if (servidor.red && new URL(url, 'http://localhost').pathname === ruta && (init?.method ?? 'GET') === 'GET') {
        servidor.registro.push(`GET ${ruta} (retenido)`)
        const foto = ruta === '/api/ideas' ? JSON.stringify(servidor.ideas) : JSON.stringify(servidor.tareas)
        return new Promise<Response>((r) => retenidos.push(() => r(new Response(foto, { status: 200 }))))
      }
      return original(url, init)
    }),
  )
  return {
    pedidos: () => retenidos.length,
    soltarTodos: () => retenidos.splice(0).forEach((soltar) => soltar()),
  }
}

describe('S2: arreglos tras la revisión', () => {
  it('1. lista de ideas tardía: el GET de la lista que salió antes de guardar no pisa el texto nuevo (ni la caché ni el disco)', async () => {
    const user = userEvent.setup()
    servidor.ideas = [idea(1, 'Título viejo')]
    // Copia de hace 10 min: `MantenerCopia` pide la lista al abrir.
    guardarCopia(1, 'ideas', [idea(1, 'Título viejo')], Date.now() - 10 * 60_000)
    const get = retenerGet('/api/ideas')
    const { qc } = abrir('/ideas/1', USUARIO_PRUEBA)
    const titulo = await screen.findByLabelText('Título')
    await waitFor(() => expect(get.pedidos()).toBeGreaterThan(0), { timeout: 5000 })

    await user.clear(titulo)
    await user.type(titulo, 'Título nuevo')
    await waitFor(() => expect(servidor.ideas[0]?.titulo).toBe('Título nuevo'), { timeout: 5000 })
    await waitFor(() => expect(qc.getQueryData<Idea[]>(['ideas'])?.[0]?.titulo).toBe('Título nuevo'), { timeout: 5000 })
    expect(qc.getQueryState(['ideas'])?.isInvalidated).toBe(true)

    // Llega la respuesta vieja (la foto de antes del PUT).
    await act(async () => {
      get.soltarTodos()
      await new Promise((r) => setTimeout(r, 50))
    })
    act(() => void window.dispatchEvent(new Event('pagehide')))
    expect(qc.getQueryData<Idea[]>(['ideas'])?.[0]?.titulo).toBe('Título nuevo')
    expect((leerCopia(1, 'ideas')?.datos as Idea[] | undefined)?.[0]?.titulo).toBe('Título nuevo')
  })

  it('2. copia con `en` futuro (reloj corregido): cuenta como vieja, se pide al montar y enCopia es true hasta que llega', async () => {
    guardarCopia(1, 'tareas', [tarea(1, 'Vieja del futuro')], Date.now() + 24 * 3600_000)
    servidor.tareas = [tarea(2, 'Del servidor')]
    const get = retenerGet('/api/tareas')
    const { qc } = abrir('/cofre', USUARIO_PRUEBA)
    expect(await screen.findByText('Vieja del futuro')).toBeInTheDocument()
    expect(qc.getQueryState(['tareas', 'todas'])?.dataUpdatedAt).toBe(0)
    await waitFor(() => expect(get.pedidos()).toBeGreaterThan(0))
    expect(enCopia(qc)).toBe(true)
    await act(async () => get.soltarTodos())
    expect(await screen.findByText('Del servidor')).toBeInTheDocument()
    await waitFor(() => expect(enCopia(qc)).toBe(false))
  })

  it('3. reloj que retrocede 1 h: al volver la conexión el momento es el instante actual y, tras refrescar, enCopia es false', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const ahora = Date.now()
    vi.setSystemTime(ahora)
    servidor.tareas = [tarea(1, 'Comprar pan')]
    const { qc } = abrir('/cofre', USUARIO_PRUEBA)
    await screen.findByText('Comprar pan')
    await waitFor(() => expect(enCopia(qc)).toBe(false))

    vi.setSystemTime(ahora - 3600_000)
    act(() => void window.dispatchEvent(new Event('offline')))
    expect(enCopia(qc)).toBe(true)
    act(() => void window.dispatchEvent(new Event('online')))
    expect(momentoDeFrescura(qc)).toBe(ahora - 3600_000)
    await waitFor(() => expect(enCopia(qc)).toBe(false))
  })
})

describe('S2: ver sin conexión la última copia', () => {
  it('con red se guarda la copia; al abrir sin red el Cofre la muestra, sin error rojo, y la franja dice de cuándo es', async () => {
    servidor.tareas = [tarea(1, 'Comprar pan')]
    const a = abrir('/cofre', USUARIO_PRUEBA)
    expect(await screen.findByText('Comprar pan')).toBeInTheDocument()
    await waitFor(() => expect(leerCopia(1, 'eventos')).not.toBeNull(), { timeout: 5000 })
    act(() => void window.dispatchEvent(new Event('pagehide')))
    expect(leerCopia(1, 'tareas')?.datos).toEqual([tarea(1, 'Comprar pan')])
    a.cerrar()

    abrirSinRed('/cofre')
    expect(await screen.findByText('Comprar pan')).toBeInTheDocument()
    await waitFor(() => expect(franja()).toHaveTextContent(/^Sin conexión · datos de las \d\d:\d\d$/))
    expect(screen.queryByText(/No se pudo conectar/)).not.toBeInTheDocument()
    expect(screen.queryByText(MENSAJE_NO_ESTA)).not.toBeInTheDocument()
  })

  it('la región viva anuncia el estado sin la hora', async () => {
    guardarCopia(1, 'tareas', [tarea(1, 'Comprar pan')], Date.now() - 60_000)
    abrirSinRed('/cofre')
    await screen.findByText('Comprar pan')
    const viva = document.querySelector('[data-franja-viva]') as HTMLElement
    await waitFor(() => expect(viva).toHaveTextContent(/^Sin conexión$/))
  })

  it('con sesión confirmada y red, si el GET se cuelga: pasado 1 s, «Actualizando · datos de las…»', async () => {
    guardarCopia(1, 'tareas', [tarea(1, 'Comprar pan')], Date.now() - 60_000)
    const original = atender
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => (String(url) === '/api/tareas' ? new Promise(() => undefined) : original(url, init))),
    )
    abrir('/cofre', USUARIO_PRUEBA)
    expect(await screen.findByText('Comprar pan')).toBeInTheDocument()
    expect(franja()).toBeEmptyDOMElement() // antes de 1 s, nada (sin parpadeo)
    await waitFor(() => expect(franja()).toHaveTextContent(/^Actualizando · datos de las \d\d:\d\d$/), { timeout: 3000 })
  })

  it('una carga normal con copia nunca dice «Actualizando»', async () => {
    guardarCopia(1, 'tareas', [tarea(1, 'Comprar pan')], Date.now() - 60_000)
    servidor.tareas = [tarea(1, 'Comprar pan')]
    abrir('/cofre', USUARIO_PRUEBA)
    await screen.findByText('Comprar pan')
    const vistos: string[] = []
    const observador = new MutationObserver(() => vistos.push(franja()?.textContent ?? ''))
    observador.observe(document.body, { subtree: true, childList: true, characterData: true })
    await new Promise((r) => setTimeout(r, 1500))
    observador.disconnect()
    expect(vistos.filter((t) => t.includes('Actualizando'))).toEqual([])
    expect(franja()).toBeEmptyDOMElement()
  })

  it('sin copia y sin red: «Esto todavía no está en este dispositivo», una vez', async () => {
    abrirSinRed('/cofre')
    expect(await screen.findByText(MENSAJE_NO_ESTA)).toBeInTheDocument()
  })

  it('Hoy de un día nunca visitado sale de la lista de tareas y de eventos (también mañana)', async () => {
    const manana = sumarDias(aFechaLocal(new Date()), 1)
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(`${manana}T09:00:00`))
    guardarCopia(1, 'tareas', [tarea(1, 'Llamar al banco', { fecha: manana }), tarea(2, 'Reunión', { fecha: manana, horaInicio: '15:00:00' })], Date.now() - 60_000)
    guardarCopia(1, 'eventos', [{ id: 5, titulo: 'Dentista', descripcion: null, fechaHoraInicio: `${manana}T11:00:00-03:00`, fechaHoraFin: `${manana}T12:00:00-03:00`, prioridad: null, serieId: null }], Date.now() - 60_000)
    abrirSinRed('/')
    expect(await screen.findByText('Llamar al banco')).toBeInTheDocument()
    expect(screen.getAllByText('Reunión').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Dentista').length).toBeGreaterThan(0)
    expect(screen.queryByText(MENSAJE_NO_ESTA)).not.toBeInTheDocument()
  })

  it.each([
    ['semana', '/calendario?vista=semana'],
    ['mes', '/calendario'],
  ])('Calendario de la semana que viene (%s), nunca visitado, desde la copia', async (_, ruta) => {
    const enUnaSemana = sumarDias(aFechaLocal(new Date()), 7)
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(`${enUnaSemana}T09:00:00`))
    guardarCopia(1, 'tareas', [], Date.now() - 60_000)
    guardarCopia(1, 'eventos', [{ id: 5, titulo: 'Viaje', descripcion: null, fechaHoraInicio: `${enUnaSemana}T11:00:00-03:00`, fechaHoraFin: `${enUnaSemana}T12:00:00-03:00`, prioridad: null, serieId: null }], Date.now() - 60_000)
    abrirSinRed(ruta)
    await waitFor(() => expect(screen.getAllByText('Viaje').length).toBeGreaterThan(0))
    expect(screen.queryByText(/No se pudieron cargar/)).not.toBeInTheDocument()
  })

  it('otra cuenta no ve la copia; al confirmarse, la de la otra cuenta se borra', async () => {
    guardarCopia(1, 'tareas', [tarea(1, 'Secreto de la cuenta 1')], Date.now() - 60_000)
    const a = abrirSinRed('/cofre', OTRA)
    expect(await screen.findByText(MENSAJE_NO_ESTA)).toBeInTheDocument()
    expect(screen.queryByText('Secreto de la cuenta 1')).not.toBeInTheDocument()
    a.cerrar()

    servidor.red = true
    servidor.usuario = OTRA
    abrir('/cofre', OTRA)
    await waitFor(() => expect(leerCopia(1, 'tareas')).toBeNull())
    expect(screen.queryByText('Secreto de la cuenta 1')).not.toBeInTheDocument()
  })

  it('cambio de cuenta con las páginas montadas: lo de la cuenta anterior no vuelve (ni derivado)', async () => {
    const hoy = aFechaLocal(new Date())
    guardarCopia(1, 'tareas', [tarea(1, 'De la cuenta 1', { fecha: hoy })], Date.now() - 60_000)
    const { qc } = abrirSinRed('/')
    expect(await screen.findByText('De la cuenta 1')).toBeInTheDocument()

    servidor.red = true
    servidor.usuario = OTRA
    servidor.tareas = [tarea(9, 'De la cuenta 2', { fecha: hoy })]
    act(() => void window.dispatchEvent(new Event('online')))
    // Las páginas se vuelven a montar al cambiar de cuenta: se espera al estado final.
    await waitFor(
      () => {
        expect(screen.getByText('De la cuenta 2')).toBeInTheDocument()
        expect(screen.queryByText('De la cuenta 1')).not.toBeInTheDocument()
      },
      { timeout: 5000 },
    )
    expect(qc.getQueryData<Tarea[]>(['tareas', 'todas'])?.map((t) => t.id) ?? []).not.toContain(1)
    await waitFor(() => expect(leerCopia(1, 'tareas')).toBeNull())
  })

  it('diálogo de editar abierto en copia: nota arriba, Guardar deshabilitado aunque vuelva la conexión, y 0 PUT', async () => {
    const user = userEvent.setup()
    guardarCopia(1, 'tareas', [tarea(1, 'Comprar pan')], Date.now() - 60_000)
    abrirSinRed('/cofre')
    await user.click((await screen.findByText('Comprar pan')).closest('button') as HTMLElement)
    const dialogo = await screen.findByRole('dialog')
    expect(within(dialogo).getByRole('note')).toHaveTextContent(NOTA_DIALOGO_COPIA)
    expect(within(dialogo).getByRole('button', { name: 'Guardar' })).toBeDisabled()

    // «Desde el PC» cambió el título; vuelve la conexión y la sesión se confirma.
    servidor.tareas = [tarea(1, 'Comprar pan integral')]
    servidor.red = true
    act(() => void window.dispatchEvent(new Event('online')))
    await waitFor(() => expect(franja()).not.toHaveTextContent('Sin conexión'))
    expect(within(dialogo).getByRole('button', { name: 'Guardar' })).toBeDisabled()
    await user.type(within(dialogo).getByLabelText('Título'), ' y leche{Enter}')
    expect(servidor.escrituras).toEqual([])
  })

  it('EventoDialog abierto en copia (desde el calendario): nota, Guardar y Borrar deshabilitados, 0 PUT', async () => {
    const user = userEvent.setup()
    const hoy = aFechaLocal(new Date())
    guardarCopia(1, 'tareas', [], Date.now() - 60_000)
    guardarCopia(1, 'eventos', [{ id: 5, titulo: 'Dentista', descripcion: null, fechaHoraInicio: `${hoy}T11:00:00-03:00`, fechaHoraFin: `${hoy}T12:00:00-03:00`, prioridad: null, serieId: null }], Date.now() - 60_000)
    abrirSinRed(`/calendario?dia=${hoy}`)
    const filas = await screen.findAllByRole('button', { name: /Dentista/ })
    await user.click(filas[filas.length - 1] as HTMLElement)
    const dialogo = await screen.findByRole('dialog', { name: 'Editar evento' })
    expect(within(dialogo).getByRole('note')).toHaveTextContent(NOTA_DIALOGO_COPIA)
    servidor.red = true
    act(() => void window.dispatchEvent(new Event('online')))
    await waitFor(() => expect(franja()).not.toHaveTextContent('Sin conexión'))
    expect(within(dialogo).getByRole('button', { name: 'Guardar' })).toBeDisabled()
    expect(within(dialogo).getByRole('button', { name: 'Borrar evento' })).toBeDisabled()
    await user.type(within(dialogo).getByLabelText('Título'), '{Enter}')
    expect(servidor.escrituras).toEqual([])
  })

  it('acción rápida en copia: 0 peticiones, un mensaje, y el guard queda libre (con red, la misma acción sale)', async () => {
    const user = userEvent.setup()
    guardarCopia(1, 'tareas', [tarea(1, 'Comprar pan')], Date.now() - 60_000)
    abrirSinRed('/cofre')
    const boton = await screen.findByRole('button', { name: 'Marcar «Comprar pan» como hecha' })
    await user.click(boton)
    expect(await screen.findByText(MENSAJE_COPIA)).toBeInTheDocument()
    await user.click(boton)
    expect(screen.getAllByText(MENSAJE_COPIA)).toHaveLength(1)
    expect(servidor.escrituras).toEqual([])

    servidor.tareas = [tarea(1, 'Comprar pan')]
    servidor.red = true
    act(() => void window.dispatchEvent(new Event('online')))
    await waitFor(() => expect(franja()).not.toHaveTextContent(/Sin conexión|Actualizando/))
    await user.click(screen.getByRole('button', { name: 'Marcar «Comprar pan» como hecha' }))
    await waitFor(() => expect(servidor.escrituras).toEqual([{ metodo: 'PATCH', ruta: '/api/tareas/1/hecha' }]))
  })

  it('«Salir» sin red borra la copia (el logout está exento del guard)', async () => {
    const user = userEvent.setup()
    guardarCopia(1, 'tareas', [tarea(1, 'Comprar pan')], Date.now() - 60_000)
    localStorage.setItem('agoals:pendiente:1:x', '{}')
    abrirSinRed('/cofre')
    await screen.findByText('Comprar pan')
    await user.click(screen.getByRole('button', { name: 'Salir' }))
    await screen.findByRole('heading', { name: /Entrar|AGoals/ })
    expect(Object.keys(localStorage).filter((k) => k.startsWith('agoals:copia:'))).toEqual([])
    expect(localStorage.getItem('agoals:pendiente:1:x')).toBe('{}')
  })

  it('hoja de una idea abierta desde la copia: se lee, lo escrito queda en el borrador y ningún PUT sale sin un GET fresco', async () => {
    const user = userEvent.setup()
    guardarCopia(1, 'ideas', [idea(1, 'Idea guardada')], Date.now() - 60_000)
    servidor.ideas = [idea(1, 'Idea guardada')]
    abrirSinRed('/ideas')
    await user.click((await screen.findByText('Idea guardada')).closest('a') as HTMLElement)
    const titulo = await screen.findByLabelText('Título')
    expect(titulo).toHaveValue('Idea guardada')
    await user.type(titulo, ' y algo más')
    await waitFor(() => expect(Object.keys(localStorage).some((k) => k.startsWith('agoals:idea-borrador:1:1'))).toBe(true))

    servidor.red = true
    act(() => void window.dispatchEvent(new Event('online')))
    await waitFor(() => expect(servidor.registro).toContain('PUT /api/ideas/1'), { timeout: 8000 })
    const put = servidor.registro.indexOf('PUT /api/ideas/1')
    expect(servidor.registro.slice(0, put)).toContain('GET /api/ideas/1')
    expect(servidor.ideas[0]?.titulo).toBe('Idea guardada y algo más')
  })

  it('editar una idea con señal, «Guardado», cerrar desde la hoja y abrir sin señal: se ve el texto nuevo', async () => {
    const user = userEvent.setup()
    servidor.ideas = [idea(1, 'Título viejo')]
    const a = abrir('/ideas', USUARIO_PRUEBA)
    await user.click((await screen.findByText('Título viejo')).closest('a') as HTMLElement)
    const titulo = await screen.findByLabelText('Título')
    await user.clear(titulo)
    await user.type(titulo, 'Título nuevo')
    await waitFor(() => expect(servidor.escrituras.some((e) => e.metodo === 'PUT')).toBe(true), { timeout: 5000 })
    await waitFor(() => expect(screen.getByText('Guardado')).toBeInTheDocument(), { timeout: 5000 })
    act(() => void window.dispatchEvent(new Event('pagehide')))
    a.cerrar()

    abrirSinRed('/ideas')
    expect(await screen.findByText('Título nuevo')).toBeInTheDocument()
    expect(screen.queryByText('Título viejo')).not.toBeInTheDocument()
  })
})
