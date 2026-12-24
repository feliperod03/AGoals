import { describe, expect, it } from 'vitest'

import { buscarCreado, idDeRespuesta, mismoContenido } from './conciliar'

const CUERPO = { titulo: '  Pagar la luz ', descripcion: '', prioridad: null, fecha: '2026-12-23', horaInicio: '09:00', horaFin: null }
const SERVIDOR = { id: 7, titulo: 'Pagar la luz', descripcion: null, prioridad: null, fecha: '2026-12-23', horaInicio: '09:00:00', horaFin: null, padreId: null, fechaCreacion: '2026-12-22T10:00:30-03:00' }
const INTENTO = { cuerpo: CUERPO, en: '2026-12-22T10:00:00-03:00' }

describe('mismoContenido', () => {
  it('recorta textos, iguala null con vacío y con ausente, y HH:mm con HH:mm:ss', () => {
    expect(mismoContenido('tarea', CUERPO, SERVIDOR)).toBe(true)
  })

  it('cualquier campo distinto (también padreId) no es la misma', () => {
    expect(mismoContenido('tarea', CUERPO, { ...SERVIDOR, horaInicio: '09:30:00' })).toBe(false)
    expect(mismoContenido('tarea', CUERPO, { ...SERVIDOR, padreId: 3 })).toBe(false)
    expect(mismoContenido('tarea', { ...CUERPO, padreId: 3 }, { ...SERVIDOR, padreId: 3 })).toBe(true)
    expect(mismoContenido('tarea', CUERPO, { ...SERVIDOR, prioridad: 'ALTA' })).toBe(false)
  })

  it('tareas: proyectoId u objetivoId distintos no son la misma (S3b); ausentes = null', () => {
    expect(mismoContenido('tarea', CUERPO, { ...SERVIDOR, proyectoId: null, objetivoId: null })).toBe(true)
    expect(mismoContenido('tarea', { ...CUERPO, proyectoId: 8, objetivoId: 6 }, { ...SERVIDOR, proyectoId: 8, objetivoId: 6 })).toBe(true)
    expect(mismoContenido('tarea', { ...CUERPO, proyectoId: 8 }, { ...SERVIDOR, proyectoId: 9 })).toBe(false)
    expect(mismoContenido('tarea', { ...CUERPO, objetivoId: 6 }, { ...SERVIDOR, objetivoId: null })).toBe(false)
  })

  it('ideas: sus cinco campos', () => {
    const idea = { titulo: 'Idea', descripcion: 'x', proyectoId: null, objetivoId: 2, conclusion: null }
    expect(mismoContenido('idea', idea, { ...idea, conclusion: '' })).toBe(true)
    expect(mismoContenido('idea', idea, { ...idea, objetivoId: 3 })).toBe(false)
  })

  // S3a
  const PROYECTO = { nombre: ' Casa ', descripcion: null, estado: 'PENDIENTE', prioridad: 'ALTA', padreId: 4, objetivoId: 6 }
  const PROYECTO_SERVIDOR = { id: 10, nombre: 'Casa', descripcion: '', estado: 'PENDIENTE', prioridad: 'ALTA', padreId: 4, objetivoId: 6, fechaCreacion: '2026-12-22T10:00:30-03:00' }

  it('proyectos: la descripcion "" del servidor es la null enviada, y el nombre se recorta', () => {
    expect(mismoContenido('proyecto', PROYECTO, PROYECTO_SERVIDOR)).toBe(true)
  })

  it('proyectos: estado, prioridad, padreId u objetivoId distintos no son el mismo', () => {
    expect(mismoContenido('proyecto', PROYECTO, { ...PROYECTO_SERVIDOR, estado: 'EN_PROGRESO' })).toBe(false)
    expect(mismoContenido('proyecto', PROYECTO, { ...PROYECTO_SERVIDOR, prioridad: null })).toBe(false)
    expect(mismoContenido('proyecto', PROYECTO, { ...PROYECTO_SERVIDOR, padreId: null })).toBe(false)
    expect(mismoContenido('proyecto', PROYECTO, { ...PROYECTO_SERVIDOR, objetivoId: null })).toBe(false)
    expect(mismoContenido('proyecto', PROYECTO, { ...PROYECTO_SERVIDOR, nombre: 'Casa 2' })).toBe(false)
  })

  it('objetivos: los mismos campos sin objetivoId', () => {
    const objetivo = { nombre: ' Casa ', descripcion: null, estado: 'PENDIENTE', prioridad: 'ALTA', padreId: 4 }
    const servidor = { id: 10, nombre: 'Casa', descripcion: '', estado: 'PENDIENTE', prioridad: 'ALTA', padreId: 4, fechaCreacion: '2026-12-22T10:00:30-03:00' }
    expect(mismoContenido('objetivo', objetivo, servidor)).toBe(true)
    expect(mismoContenido('objetivo', objetivo, { ...servidor, estado: 'HECHO' })).toBe(false)
    expect(mismoContenido('objetivo', objetivo, { ...servidor, descripcion: 'algo' })).toBe(false)
  })
})

describe('buscarCreado', () => {
  it('la encuentra si se creó desde 5 min antes del intento', () => {
    expect(buscarCreado('tarea', INTENTO, [SERVIDOR], new Set())?.id).toBe(7)
    expect(buscarCreado('tarea', INTENTO, [{ ...SERVIDOR, fechaCreacion: '2026-12-22T09:55:00-03:00' }], new Set())?.id).toBe(7)
    expect(buscarCreado('tarea', INTENTO, [{ ...SERVIDOR, fechaCreacion: '2026-12-22T09:54:59-03:00' }], new Set())).toBeNull()
  })

  it('no toma las excluidas y, entre varias, la creada primero', () => {
    const lista = [{ ...SERVIDOR, id: 9, fechaCreacion: '2026-12-22T10:01:00-03:00' }, SERVIDOR]
    expect(buscarCreado('tarea', INTENTO, lista, new Set())?.id).toBe(7)
    expect(buscarCreado('tarea', INTENTO, lista, new Set([7]))?.id).toBe(9)
    expect(buscarCreado('tarea', INTENTO, lista, new Set([7, 9]))).toBeNull()
  })

  it('ignora lo que no tiene forma de recurso', () => {
    expect(buscarCreado('tarea', INTENTO, [null, 'x', { id: 'a' }], new Set())).toBeNull()
  })
})

describe('idDeRespuesta', () => {
  it('solo un id entero positivo', () => {
    expect(idDeRespuesta({ id: 4 })).toBe(4)
    expect(idDeRespuesta({ id: '4' })).toBeNull()
    expect(idDeRespuesta(undefined)).toBeNull()
    expect(idDeRespuesta({ id: 0 })).toBeNull()
  })
})
