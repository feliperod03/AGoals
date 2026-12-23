import { describe, expect, it, vi } from 'vitest'

import { borrarCopia, claveCopia, guardarCopia, leerCopia, TOPE_CARACTERES_COPIA, VERSION_COPIA, type NombreLista } from './almacen'

const EJEMPLOS: Record<NombreLista, unknown> = {
  tareas: { id: 1, titulo: 'Comprar pan', fecha: null },
  eventos: { id: 2, titulo: 'Dentista', fechaHoraInicio: '2026-12-23T10:00:00-03:00', fechaHoraFin: '2026-12-23T11:00:00-03:00' },
  recordatorios: { id: 3, fechaHora: '2026-12-23T10:00:00-03:00', descripcion: null },
  proyectos: { id: 4, nombre: 'Casa' },
  objetivos: { id: 5, nombre: 'Salud' },
  ideas: { id: 6, titulo: 'Un libro' },
}
const LISTAS = Object.keys(EJEMPLOS) as NombreLista[]

describe('copia/almacen', () => {
  it.each(LISTAS)('guarda y lee la lista %s, con su fecha', (nombre) => {
    expect(guardarCopia(1, nombre, [EJEMPLOS[nombre]], 1234)).toBe('guardada')
    expect(leerCopia(1, nombre)).toEqual({ en: 1234, datos: [EJEMPLOS[nombre]] })
    expect(leerCopia(2, nombre)).toBeNull()
    borrarCopia(1, nombre)
  })

  it.each(LISTAS)('%s ilegible, de otra versión, sin arreglo o con un elemento inválido: se ignora y se borra', (nombre) => {
    const clave = claveCopia(1, nombre)
    const casos = [
      '{roto',
      JSON.stringify({ v: VERSION_COPIA + 1, en: 1, datos: [EJEMPLOS[nombre]] }),
      JSON.stringify({ v: VERSION_COPIA, en: 'ayer', datos: [EJEMPLOS[nombre]] }),
      JSON.stringify({ v: VERSION_COPIA, en: 1, datos: {} }),
      JSON.stringify({ v: VERSION_COPIA, en: 1, datos: [EJEMPLOS[nombre], { id: 'x' }] }),
      JSON.stringify({ v: VERSION_COPIA, en: 1, datos: [null] }),
    ]
    for (const texto of casos) {
      localStorage.setItem(clave, texto)
      expect(leerCopia(1, nombre)).toBeNull()
      expect(localStorage.getItem(clave)).toBeNull()
    }
  })

  it('demasiado grande: no se guarda y se borra la copia vieja de esa lista', () => {
    expect(guardarCopia(1, 'ideas', [EJEMPLOS.ideas], 1)).toBe('guardada')
    guardarCopia(1, 'tareas', [EJEMPLOS.tareas], 1)
    const enorme = [{ id: 1, titulo: 'x'.repeat(TOPE_CARACTERES_COPIA) }]
    expect(guardarCopia(1, 'ideas', enorme, 2)).toBe('grande')
    expect(leerCopia(1, 'ideas')).toBeNull()
    expect(leerCopia(1, 'tareas')).not.toBeNull()
    borrarCopia(1, 'tareas')
  })

  it('si setItem falla (cuota llena) no lanza ni desaloja nada', () => {
    localStorage.setItem('agoals:pendiente:1:a', 'x')
    const espia = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('lleno', 'QuotaExceededError')
    })
    expect(guardarCopia(1, 'tareas', [EJEMPLOS.tareas], 1)).toBe('fallo')
    espia.mockRestore()
    expect(localStorage.getItem('agoals:pendiente:1:a')).toBe('x')
    localStorage.removeItem('agoals:pendiente:1:a')
  })
})
