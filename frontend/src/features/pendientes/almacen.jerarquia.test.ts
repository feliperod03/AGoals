import { describe, expect, it } from 'vitest'

import { atribuir, leerAtribuidos, leerPendiente, leerPendientes } from './almacen'

// S3a: el almacén lee proyectos y objetivos (con `nombre`, no `titulo`) y sigue leyendo lo que ya estaba guardado.

const U = 1
const AHORA = new Date('2026-12-23T10:00:00-03:00')
const PROYECTO = { nombre: 'Casa', descripcion: null, estado: 'PENDIENTE', prioridad: null, padreId: 4, objetivoId: 6 }
const OBJETIVO = { nombre: 'Salud', descripcion: 'Correr', estado: 'EN_PROGRESO', prioridad: 'ALTA', padreId: null }

function guardar(id: string, dato: unknown) {
  localStorage.setItem(`agoals:pendiente:${U}:${id}`, JSON.stringify(dato))
}

function elemento(id: string, tipo: string, cuerpo: unknown, extra: Record<string, unknown> = {}) {
  return { v: 1, id, tipo, cuerpo, creadoEn: '2026-12-23T09:00:00-03:00', intento: null, rechazo: null, ...extra }
}

describe('almacén: proyectos y objetivos', () => {
  it('lee un proyecto y un objetivo válidos, también con su intento', () => {
    guardar('p', elemento('p', 'proyecto', PROYECTO, { intento: { cuerpo: PROYECTO, en: '2026-12-23T09:01:00-03:00' } }))
    guardar('o', elemento('o', 'objetivo', OBJETIVO))
    expect(leerPendiente(U, 'p')).toMatchObject({ tipo: 'proyecto', cuerpo: PROYECTO })
    expect(leerPendiente(U, 'o')).toMatchObject({ tipo: 'objetivo', cuerpo: OBJETIVO })
  })

  it.each([
    ['sin nombre', { ...PROYECTO, nombre: undefined }],
    ['con titulo en vez de nombre', { titulo: 'Casa', descripcion: null, estado: 'PENDIENTE', prioridad: null, padreId: null, objetivoId: null }],
    ['con un estado desconocido', { ...PROYECTO, estado: 'ABIERTO' }],
    ['sin estado', { ...PROYECTO, estado: undefined }],
    ['con una prioridad rara', { ...PROYECTO, prioridad: 'URGENTE' }],
    ['con objetivoId de texto', { ...PROYECTO, objetivoId: '6' }],
    ['con padreId decimal', { ...PROYECTO, padreId: 1.5 }],
    ['con descripcion numérica', { ...PROYECTO, descripcion: 3 }],
  ])('ignora (sin borrarlo) un proyecto %s', (_caso, cuerpo) => {
    guardar('p', elemento('p', 'proyecto', cuerpo))
    expect(leerPendiente(U, 'p')).toBeNull()
    expect(localStorage.getItem(`agoals:pendiente:${U}:p`)).not.toBeNull()
  })

  it('ignora un objetivo con un intento de cuerpo inválido', () => {
    guardar('o', elemento('o', 'objetivo', OBJETIVO, { intento: { cuerpo: { ...OBJETIVO, nombre: 4 }, en: '2026-12-23T09:01:00-03:00' } }))
    expect(leerPendiente(U, 'o')).toBeNull()
  })

  it('ignora un tipo desconocido', () => {
    guardar('x', elemento('x', 'evento', PROYECTO))
    expect(leerPendiente(U, 'x')).toBeNull()
  })

  it('una tarea y una idea guardadas como hasta hoy se siguen leyendo, junto a los nuevos', () => {
    // Literales tal como los escribía S1a/S1b.
    localStorage.setItem(
      `agoals:pendiente:${U}:t`,
      '{"v":1,"id":"t","tipo":"tarea","cuerpo":{"titulo":"Pagar la luz","descripcion":null,"prioridad":null,"fecha":null,"horaInicio":null,"horaFin":null},"creadoEn":"2026-12-23T08:00:00-03:00","intento":null,"rechazo":null}',
    )
    localStorage.setItem(
      `agoals:pendiente:${U}:i`,
      '{"v":1,"id":"i","tipo":"idea","cuerpo":{"titulo":"Huerta","descripcion":"tomates","proyectoId":null,"objetivoId":null,"conclusion":null},"creadoEn":"2026-12-23T08:30:00-03:00","intento":null,"rechazo":{"status":400,"mensaje":"No"}}',
    )
    guardar('p', elemento('p', 'proyecto', PROYECTO))
    expect(leerPendientes(U).map((e) => e.tipo)).toEqual(['tarea', 'idea', 'proyecto'])
  })

  it('las atribuciones de proyectos y objetivos se conservan (si no, se duplicaría lo ya enviado)', () => {
    atribuir(U, { tipo: 'proyecto', idServidor: 10, idElemento: 'p', en: '2026-12-23T09:59:00-03:00' }, AHORA)
    atribuir(U, { tipo: 'objetivo', idServidor: 10, idElemento: 'o', en: '2026-12-23T09:59:00-03:00' }, AHORA)
    atribuir(U, { tipo: 'tarea', idServidor: 10, idElemento: 't', en: '2026-12-23T09:59:00-03:00' }, AHORA)
    expect(leerAtribuidos(U, AHORA).map((a) => `${a.tipo}:${a.idServidor}:${a.idElemento}`).sort()).toEqual([
      'objetivo:10:o',
      'proyecto:10:p',
      'tarea:10:t',
    ])
  })
})
