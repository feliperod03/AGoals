import { describe, expect, it } from 'vitest'

import { camposDe, cuerpoDe, hayCambios, normalizar } from './campos'
import { idea } from './fabrica'

describe('cuerpoDe', () => {
  it('manda siempre los cinco campos, con null donde no hay valor', () => {
    const base = idea({ titulo: 'T' })
    expect(cuerpoDe(camposDe(base), base)).toEqual({ titulo: 'T', descripcion: null, proyectoId: null, objetivoId: null, conclusion: null })
  })

  it('no recorta la descripción; solo espacios cuenta como vacía', () => {
    const base = idea()
    expect(cuerpoDe({ ...camposDe(base), descripcion: '  a\n' }, base).descripcion).toBe('  a\n')
    expect(cuerpoDe({ ...camposDe(base), descripcion: ' \n ' }, base).descripcion).toBeNull()
  })

  it('una idea reabierta conserva su conclusión aunque el campo no se toque; una suelta sin conclusión manda null', () => {
    const reabierta = idea({ conclusion: 'Salió bien', proyectoId: 5 })
    expect(cuerpoDe(camposDe(reabierta), reabierta)).toMatchObject({ conclusion: 'Salió bien', proyectoId: 5 })
  })

  it('una conclusión escrita en una idea sin conclusión que no es editable se ignora', () => {
    const base = idea()
    expect(cuerpoDe({ ...camposDe(base), conclusion: 'no debería' }, base).conclusion).toBeNull()
  })

  it('con el campo editable, vaciarlo borra la conclusión', () => {
    const base = idea({ conclusion: 'vieja' })
    expect(cuerpoDe({ ...camposDe(base), conclusion: '  ' }, base).conclusion).toBeNull()
  })

  it('nunca manda proyecto y objetivo a la vez', () => {
    const base = idea()
    expect(cuerpoDe({ ...camposDe(base), proyectoId: 5, objetivoId: 8 }, base)).toMatchObject({ proyectoId: 5, objetivoId: null })
  })
})

describe('normalizar y hayCambios', () => {
  it('un título vacío o de más de 200 caracteres vale el último título válido', () => {
    const base = idea({ titulo: 'Válido' })
    expect(normalizar({ ...camposDe(base), titulo: '  ' }, base).titulo).toBe('Válido')
    expect(normalizar({ ...camposDe(base), titulo: 'x'.repeat(201) }, base).titulo).toBe('Válido')
  })

  it('sin cambios reales no hay cambios (los espacios del título no cuentan)', () => {
    const base = idea({ titulo: 'T', descripcion: 'd' })
    expect(hayCambios(camposDe(base), base)).toBe(false)
    expect(hayCambios({ ...camposDe(base), titulo: ' T ' }, base)).toBe(false)
    expect(hayCambios({ ...camposDe(base), descripcion: 'd!' }, base)).toBe(true)
  })

  it('un título vacío con la misma descripción no es un cambio', () => {
    const base = idea({ titulo: 'T' })
    expect(hayCambios({ ...camposDe(base), titulo: '' }, base)).toBe(false)
  })
})
