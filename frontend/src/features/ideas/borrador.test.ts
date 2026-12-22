import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { suscribirBorradores } from './avisoBorradores'
import { borradoresNuevos, borrarBorrador, claveDeNueva, escribirBorrador, idsConBorrador, leerBorrador } from './borrador'
import type { CamposIdea } from './campos'

const campos = (p: Partial<CamposIdea> = {}): CamposIdea => ({ titulo: 'T', descripcion: 'd', conclusion: '', proyectoId: null, objetivoId: null, ...p })

beforeEach(() => localStorage.clear())
afterEach(() => vi.restoreAllMocks())

describe('borrador local', () => {
  it('escribe y lee por usuario e idea', () => {
    expect(escribirBorrador(1, 7, campos(), campos({ descripcion: 'nueva' }))).toBe(true)
    expect(leerBorrador(1, 7)?.local.descripcion).toBe('nueva')
    expect(leerBorrador(1, 7)?.base.descripcion).toBe('d')
    expect(leerBorrador(2, 7)).toBeNull() // otra cuenta no ve el borrador
    expect(leerBorrador(1, 8)).toBeNull()
  })

  it('borra', () => {
    escribirBorrador(1, 7, campos(), campos())
    borrarBorrador(1, 7)
    expect(leerBorrador(1, 7)).toBeNull()
  })

  it('un JSON corrupto o de otra forma no rompe: no hay borrador', () => {
    localStorage.setItem('agoals:idea-borrador:1:7', '{no es json')
    expect(leerBorrador(1, 7)).toBeNull()
    localStorage.setItem('agoals:idea-borrador:1:7', JSON.stringify({ v: 99, base: campos(), local: campos(), guardadoEn: 'x' }))
    expect(leerBorrador(1, 7)).toBeNull()
    localStorage.setItem('agoals:idea-borrador:1:7', JSON.stringify({ v: 1, base: campos(), local: { titulo: 3 }, guardadoEn: 'x' }))
    expect(leerBorrador(1, 7)).toBeNull()
  })

  it('si setItem lanza (cuota llena) devuelve false y no rompe', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('lleno', 'QuotaExceededError')
    })
    expect(escribirBorrador(1, 7, campos(), campos())).toBe(false)
  })

  it('si localStorage no se puede ni leer, todo devuelve vacío', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('bloqueado', 'SecurityError')
    })
    expect(leerBorrador(1, 7)).toBeNull()
    expect(() => borrarBorrador(1, 7)).not.toThrow()
  })

  it('idsConBorrador lista solo las ideas de ese usuario', () => {
    escribirBorrador(1, 7, campos(), campos())
    escribirBorrador(1, 9, campos(), campos())
    escribirBorrador(2, 11, campos(), campos())
    localStorage.setItem('otra-cosa', 'x')
    expect([...idsConBorrador(1)].sort()).toEqual([7, 9])
    expect([...idsConBorrador(2)]).toEqual([11])
  })
})

describe('borrador: lo enviado sin confirmar (C1)', () => {
  const campos = { titulo: 'T', descripcion: 'd', conclusion: '', proyectoId: null, objetivoId: null }
  it('se guarda y se lee junto al borrador; sin él, el borrador sigue siendo válido', () => {
    expect(escribirBorrador(1, 5, campos, { ...campos, descripcion: 'nueva' }, { ...campos, descripcion: 'enviada' })).toBe(true)
    expect(leerBorrador(1, 5)?.enviado?.descripcion).toBe('enviada')
    escribirBorrador(1, 5, campos, campos)
    expect(leerBorrador(1, 5)?.enviado).toBeUndefined()
  })
})

describe('borradores de ideas nuevas', () => {
  it('se guardan con la clave nueva-<token>, no cuentan como una idea de la lista y salen del más reciente al más viejo', () => {
    escribirBorrador(1, claveDeNueva('a'), campos({ titulo: '' }), campos({ titulo: 'Vieja' }), null, new Date('2026-12-20T10:00:00Z'))
    escribirBorrador(1, claveDeNueva('b'), campos({ titulo: '' }), campos({ titulo: 'Reciente' }), null, new Date('2026-12-21T10:00:00Z'))
    escribirBorrador(2, claveDeNueva('c'), campos({ titulo: '' }), campos({ titulo: 'De otro usuario' }))
    escribirBorrador(1, 5, campos(), campos({ titulo: 'De una idea' }))
    expect(borradoresNuevos(1).map((b) => [b.token, b.borrador.local.titulo])).toEqual([['b', 'Reciente'], ['a', 'Vieja']])
    expect(idsConBorrador(1)).toEqual(new Set([5]))
  })

  it('avisan cuando se escribe o se borra uno, y no por los de ideas con id', () => {
    const aviso = vi.fn()
    const baja = suscribirBorradores(aviso)
    escribirBorrador(1, 5, campos(), campos({ titulo: 'x' }))
    expect(aviso).not.toHaveBeenCalled()
    escribirBorrador(1, claveDeNueva('a'), campos(), campos({ titulo: 'x' }))
    borrarBorrador(1, claveDeNueva('a'))
    borrarBorrador(1, claveDeNueva('a')) // ya no había: sin aviso
    expect(aviso).toHaveBeenCalledTimes(2)
    baja()
  })

  it('un JSON corrupto no se ofrece', () => {
    localStorage.setItem('agoals:idea-borrador:1:nueva-z', '{no es json')
    expect(borradoresNuevos(1)).toEqual([])
  })
})
