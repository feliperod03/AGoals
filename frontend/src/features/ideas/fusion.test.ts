import { describe, expect, it } from 'vitest'

import type { CamposIdea } from './campos'
import { fusionar, tituloDerivado, tomarDelServidor } from './fusion'

const c = (p: Partial<CamposIdea> = {}): CamposIdea => ({ titulo: 'T', descripcion: 'd', conclusion: '', proyectoId: null, objetivoId: null, ...p })

describe('fusionar (tres bandas, por campo)', () => {
  it('servidor igual al ancestro: se queda lo escrito', () => {
    const r = fusionar(c(), c({ descripcion: 'mía' }), c())
    expect(r.fusion.descripcion).toBe('mía')
    expect(r.conflictos).toEqual([])
  })

  it('cambió solo el servidor: se toma lo del servidor', () => {
    const r = fusionar(c(), c(), c({ descripcion: 'del PC' }))
    expect(r.fusion.descripcion).toBe('del PC')
    expect(r.conflictos).toEqual([])
  })

  it('cambiaron campos distintos: se queda cada cambio', () => {
    const r = fusionar(c(), c({ descripcion: 'mía' }), c({ titulo: 'T del PC' }))
    expect(r.fusion).toMatchObject({ titulo: 'T del PC', descripcion: 'mía' })
    expect(r.conflictos).toEqual([])
  })

  it('el mismo campo cambiado en los dos lados y distinto: conflicto, y en pantalla queda lo escrito', () => {
    const r = fusionar(c(), c({ descripcion: 'mía' }), c({ descripcion: 'del PC' }))
    expect(r.conflictos).toEqual(['descripcion'])
    expect(r.fusion.descripcion).toBe('mía')
  })

  it('el mismo campo cambiado igual en los dos lados no es conflicto', () => {
    expect(fusionar(c(), c({ descripcion: 'igual' }), c({ descripcion: 'igual' })).conflictos).toEqual([])
  })

  it('el vínculo cuenta como un solo campo (proyecto y objetivo juntos)', () => {
    expect(fusionar(c({ proyectoId: 5 }), c({ proyectoId: null, objetivoId: 8 }), c({ proyectoId: 6 })).conflictos).toEqual(['vinculo'])
    const r = fusionar(c({ proyectoId: 5 }), c({ proyectoId: 5, descripcion: 'x' }), c({ proyectoId: null }))
    expect(r.conflictos).toEqual([])
    expect(r.fusion.proyectoId).toBeNull()
  })

  it('un título vacío en pantalla no es una edición: no choca con un título nuevo del servidor', () => {
    const r = fusionar(c(), c({ titulo: '' }), c({ titulo: 'T del PC' }))
    expect(r.conflictos).toEqual([])
    expect(r.fusion.titulo).toBe('') // se sigue viendo vacío; al guardar se usará el último válido
  })

  it('la conclusión se compara sin espacios en los bordes', () => {
    expect(fusionar(c({ conclusion: 'a' }), c({ conclusion: 'a ' }), c({ conclusion: 'b' })).conflictos).toEqual([])
  })
})

describe('tomarDelServidor', () => {
  it('solo cambia los campos indicados', () => {
    const r = tomarDelServidor(c({ descripcion: 'mía', titulo: 'mi T' }), c({ descripcion: 'del PC', titulo: 'T PC' }), ['descripcion'])
    expect(r).toMatchObject({ descripcion: 'del PC', titulo: 'mi T' })
  })
  it('el vínculo se toma completo', () => {
    expect(tomarDelServidor(c({ proyectoId: 5 }), c({ objetivoId: 9 }), ['vinculo'])).toMatchObject({ proyectoId: null, objetivoId: 9 })
  })
})

describe('tituloDerivado', () => {
  it('la primera línea con texto', () => {
    expect(tituloDerivado('\n\n  Hola mundo \nsegunda')).toBe('Hola mundo')
  })
  it('sin texto: un título de relleno', () => {
    expect(tituloDerivado('  \n ')).toBe('Idea sin título')
  })
  it('máximo 200 caracteres, sin partir una palabra si se puede', () => {
    const largo = `${'palabra '.repeat(40)}final`
    const t = tituloDerivado(largo)
    expect(t.length).toBeLessThanOrEqual(200)
    expect(largo.startsWith(t)).toBe(true)
    expect(t.endsWith('palabra')).toBe(true)
    expect(tituloDerivado('x'.repeat(300))).toHaveLength(200)
  })
})
