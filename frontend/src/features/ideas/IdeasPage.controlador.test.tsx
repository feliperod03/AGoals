import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { conSesion, USUARIO_PRUEBA } from '@/test/sesion'
import type { Idea } from '@/types/idea'
import { obtenerAutoguardado, olvidarAutoguardados } from './autoguardado'
import { escribirBorrador, leerBorrador } from './borrador'
import { camposDe } from './campos'
import { idea } from './fabrica'
import { renderizarIdeas } from './renderIdeas'
import { dependenciasReales } from './useHojaIdea'

vi.mock('@/api/ideas', () => ({ getIdeas: vi.fn(), getIdea: vi.fn(), crearIdea: vi.fn(), actualizarIdea: vi.fn(), concluirIdea: vi.fn(), reabrirIdea: vi.fn(), borrarIdea: vi.fn() }))
vi.mock('@/api/proyectos', () => ({ getProyectos: vi.fn(), crearProyecto: vi.fn(), actualizarProyecto: vi.fn(), borrarProyecto: vi.fn(), getImpactoBorradoProyecto: vi.fn() }))
vi.mock('@/api/objetivos', () => ({ getObjetivos: vi.fn(), crearObjetivo: vi.fn(), actualizarObjetivo: vi.fn(), borrarObjetivo: vi.fn(), getImpactoBorradoObjetivo: vi.fn() }))
import { actualizarIdea, borrarIdea, concluirIdea, getIdea, getIdeas, reabrirIdea } from '@/api/ideas'
import { getObjetivos } from '@/api/objetivos'
import { getProyectos } from '@/api/proyectos'

// C3: concluir, reabrir y borrar desde la LISTA, con la hoja ya cerrada pero con un PUT todavía en vuelo.
let servidor: Idea

function diferido<T>() {
  let resolver!: (v: T) => void
  const promesa = new Promise<T>((r) => (resolver = r))
  return { promesa, resolver }
}

beforeEach(() => {
  localStorage.clear()
  olvidarAutoguardados()
  servidor = idea({ id: 1, titulo: 'Primera', descripcion: 'texto' })
  vi.mocked(getIdeas).mockImplementation(async () => [{ ...servidor }])
  vi.mocked(getIdea).mockImplementation(async () => ({ ...servidor }))
  vi.mocked(getProyectos).mockResolvedValue([])
  vi.mocked(getObjetivos).mockResolvedValue([])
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
})
afterEach(() => vi.resetAllMocks())

/** Deja un controlador vivo con un PUT en vuelo (como si se hubiera salido de la hoja justo después de escribir). */
async function conPutEnVuelo(queryClient: ReturnType<typeof renderizarIdeas>) {
  const put = diferido<Idea>()
  vi.mocked(actualizarIdea).mockImplementationOnce(() => put.promesa)
  const ctl = obtenerAutoguardado(USUARIO_PRUEBA.id, 1, () => dependenciasReales(queryClient, USUARIO_PRUEBA.id, 1))
  const desconectar = ctl.conectar()
  await waitFor(() => expect(getIdea).toHaveBeenCalled())
  await waitFor(() => expect(ctl.leer().fase).toBe('limpio'))
  ctl.editar({ descripcion: 'texto nuevo' })
  void ctl.vaciar()
  await waitFor(() => expect(actualizarIdea).toHaveBeenCalledTimes(1))
  desconectar() // la hoja ya no está
  return { ctl, put }
}

async function menu(user: ReturnType<typeof userEvent.setup>, opcion: string) {
  await user.click(await screen.findByRole('button', { name: 'Acciones de «Primera»' }))
  await user.click(await screen.findByRole('menuitem', { name: opcion }))
  return screen.findByRole('dialog')
}

describe('IdeasPage: acciones de la lista con un controlador vivo (C3)', () => {
  it('Concluir espera al PUT en vuelo y el PUT tardío no pisa la conclusión', async () => {
    const user = userEvent.setup()
    const qc = renderizarIdeas()
    conSesion(qc)
    await screen.findByText('Primera')
    const { put } = await conPutEnVuelo(qc)

    const dialogo = await menu(user, 'Concluir')
    await user.type(within(dialogo).getByLabelText('Conclusión (opcional)'), 'Listo')
    await user.click(within(dialogo).getByRole('button', { name: 'Concluir' }))
    await new Promise((r) => setTimeout(r, 50))
    expect(concluirIdea).not.toHaveBeenCalled() // todavía espera al PUT

    servidor = { ...servidor, descripcion: 'texto nuevo' } // el PUT llega al servidor...
    put.resolver({ ...servidor }) // ...y recién entonces responde
    await waitFor(() => expect(concluirIdea).toHaveBeenCalledWith(1, 'Listo'))
    expect(servidor.conclusion).toBe('Listo')
    expect(servidor.descripcion).toBe('texto nuevo')
    expect(servidor.estado).toBe('CONCLUIDA')
    expect(actualizarIdea).toHaveBeenCalledTimes(1) // ningún PUT posterior con la conclusión vieja
  })

  it('Reabrir también espera al PUT en vuelo', async () => {
    servidor = idea({ id: 1, titulo: 'Primera', descripcion: 'texto', estado: 'CONCLUIDA', conclusion: 'Cerrada', fechaCierre: '2026-12-01T10:00:00-03:00' })
    const user = userEvent.setup()
    const qc = renderizarIdeas()
    conSesion(qc)
    await user.selectOptions(await screen.findByLabelText('Estado'), 'todas')
    await screen.findByText('Primera')
    const { put } = await conPutEnVuelo(qc)

    await menu(user, 'Reabrir').catch(() => undefined) // Reabrir no abre diálogo
    await new Promise((r) => setTimeout(r, 50))
    expect(reabrirIdea).not.toHaveBeenCalled()
    servidor = { ...servidor, descripcion: 'texto nuevo' } // el PUT llega al servidor...
    put.resolver({ ...servidor }) // ...y recién entonces responde
    await waitFor(() => expect(reabrirIdea).toHaveBeenCalledWith(1))
    expect(servidor.conclusion).toBe('Cerrada')
  })

  it('Borrar desde la lista elimina también el borrador local (con o sin controlador)', async () => {
    const user = userEvent.setup()
    const qc = renderizarIdeas()
    conSesion(qc)
    await screen.findByText('Primera')
    escribirBorrador(USUARIO_PRUEBA.id, 1, camposDe(servidor), { ...camposDe(servidor), descripcion: 'sin subir' })
    expect(leerBorrador(USUARIO_PRUEBA.id, 1)).not.toBeNull()

    const dialogo = await menu(user, 'Borrar')
    await user.click(within(dialogo).getByRole('button', { name: 'Borrar' }))
    await waitFor(() => expect(borrarIdea).toHaveBeenCalledWith(1))
    await waitFor(() => expect(leerBorrador(USUARIO_PRUEBA.id, 1)).toBeNull())
  })

  it('Borrar con un controlador vivo espera al PUT, no lo reenvía y quita el borrador', async () => {
    const user = userEvent.setup()
    const qc = renderizarIdeas()
    conSesion(qc)
    await screen.findByText('Primera')
    const { put } = await conPutEnVuelo(qc)
    const dialogo = await menu(user, 'Borrar')
    await user.click(within(dialogo).getByRole('button', { name: 'Borrar' }))
    await new Promise((r) => setTimeout(r, 50))
    expect(borrarIdea).not.toHaveBeenCalled()
    servidor = { ...servidor, descripcion: 'texto nuevo' } // el PUT llega al servidor...
    put.resolver({ ...servidor }) // ...y recién entonces responde
    await waitFor(() => expect(borrarIdea).toHaveBeenCalledWith(1))
    expect(actualizarIdea).toHaveBeenCalledTimes(1)
    expect(leerBorrador(USUARIO_PRUEBA.id, 1)).toBeNull()
  })
})
