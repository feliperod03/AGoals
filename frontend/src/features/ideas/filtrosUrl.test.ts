import { describe, expect, it } from 'vitest'

import { FILTROS_POR_DEFECTO, type FiltrosIdeas } from './filtros'
import { filtrosAQuery, filtrosDesdeQuery } from './filtrosUrl'

const f = (parcial: Partial<FiltrosIdeas>): FiltrosIdeas => ({ ...FILTROS_POR_DEFECTO, ...parcial })

describe('filtrosDesdeQuery', () => {
  const q = (s: string) => filtrosDesdeQuery(new URLSearchParams(s))

  it('proyecto: ese vínculo y estado «Todas»', () => {
    expect(q('proyecto=5')).toEqual({ estado: 'todas', vinculo: { tipo: 'proyecto', id: 5 }, busqueda: '' })
  })
  it('objetivo: ese vínculo y estado «Todas»', () => {
    expect(q('objetivo=8')).toEqual({ estado: 'todas', vinculo: { tipo: 'objetivo', id: 8 }, busqueda: '' })
  })
  it('con estado explícito manda el estado (también con un vínculo concreto)', () => {
    expect(q('proyecto=5&estado=planteadas')).toEqual({ estado: 'planteadas', vinculo: { tipo: 'proyecto', id: 5 }, busqueda: '' })
    expect(q('estado=concluidas')).toEqual(f({ estado: 'concluidas' }))
  })
  it('sin parámetros: la vista por defecto', () => {
    expect(q('')).toEqual(FILTROS_POR_DEFECTO)
  })
  it('proyecto y objetivo a la vez: la vista por defecto', () => {
    expect(q('proyecto=5&objetivo=8')).toEqual(FILTROS_POR_DEFECTO)
  })
  it('id no numérico, vacío o negativo: la vista por defecto', () => {
    for (const s of ['proyecto=abc', 'proyecto=', 'objetivo=-1', 'objetivo=2x', 'proyecto=1.5']) expect(q(s)).toEqual(FILTROS_POR_DEFECTO)
  })
  it('valores inválidos de estado o vínculo valen el valor por defecto de ese campo', () => {
    expect(q('estado=zzz&vinculo=otra')).toEqual(FILTROS_POR_DEFECTO)
  })
  it('lee «sueltas», «cualquier proyecto/objetivo» y la búsqueda', () => {
    expect(q('vinculo=sueltas')).toEqual(f({ vinculo: { tipo: 'sueltas' } }))
    expect(q('vinculo=proyecto')).toEqual(f({ vinculo: { tipo: 'proyecto', id: null } }))
    expect(q('vinculo=objetivo&q=viaje')).toEqual(f({ vinculo: { tipo: 'objetivo', id: null }, busqueda: 'viaje' }))
  })
})

describe('filtrosAQuery', () => {
  it('la vista por defecto queda sin parámetros', () => {
    expect(filtrosAQuery(FILTROS_POR_DEFECTO).toString()).toBe('')
  })

  it('ida y vuelta de cada combinación', () => {
    const casos: FiltrosIdeas[] = [
      f({ estado: 'concluidas' }),
      f({ estado: 'todas' }),
      f({ vinculo: { tipo: 'sueltas' } }),
      f({ vinculo: { tipo: 'proyecto', id: null } }),
      f({ vinculo: { tipo: 'objetivo', id: null }, estado: 'todas' }),
      f({ vinculo: { tipo: 'proyecto', id: 5 }, estado: 'todas' }),
      f({ vinculo: { tipo: 'objetivo', id: 8 }, estado: 'concluidas' }),
      // Con un vínculo concreto, «planteadas» va explícito: sin él se leería como «Todas».
      f({ vinculo: { tipo: 'proyecto', id: 5 }, estado: 'planteadas' }),
      f({ busqueda: 'cantar & coro' }),
    ]
    for (const caso of casos) expect(filtrosDesdeQuery(filtrosAQuery(caso))).toEqual(caso)
  })

  it('«Todas» con un proyecto concreto escribe solo ?proyecto=N (el enlace «Ver todas» del detalle)', () => {
    expect(filtrosAQuery(f({ estado: 'todas', vinculo: { tipo: 'proyecto', id: 5 } })).toString()).toBe('estado=todas&proyecto=5')
  })
})
