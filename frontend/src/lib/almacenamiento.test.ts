import { afterEach, describe, expect, it, vi } from 'vitest'

import { borrarBorrador, escribirBorrador, leerBorrador } from '@/features/ideas/borrador'
import { escribirPendiente, leerPendientes, nuevoElemento } from '@/features/pendientes/almacen'
import { borrarCopias, escribirConPrioridad, generacionCopias, hayCopiaDe, PREFIJO_COPIA } from './almacenamiento'

/** Un Storage con cuota fija (en caracteres de clave + valor), como el de un navegador lleno. */
class StorageConCuota implements Storage {
  private datos = new Map<string, string>()
  private cuota: number
  constructor(cuota: number) {
    this.cuota = cuota
  }
  get length() {
    return this.datos.size
  }
  private usado(sin?: string) {
    let total = 0
    for (const [k, v] of this.datos) if (k !== sin) total += k.length + v.length
    return total
  }
  clear() {
    this.datos.clear()
  }
  getItem(k: string) {
    return this.datos.get(k) ?? null
  }
  key(i: number) {
    return [...this.datos.keys()][i] ?? null
  }
  removeItem(k: string) {
    this.datos.delete(k)
  }
  setItem(k: string, v: string) {
    if (this.usado(k) + k.length + v.length > this.cuota) throw new DOMException('lleno', 'QuotaExceededError')
    this.datos.set(k, String(v))
  }
}

function conStorage(s: Storage) {
  vi.stubGlobal('localStorage', s)
}

afterEach(() => {
  vi.unstubAllGlobals()
})

const CAMPOS = { titulo: 'Idea', descripcion: '', conclusion: '', proyectoId: null, objetivoId: null }

describe('borrarCopias y hayCopiaDe', () => {
  it('sin `excepto` borra todas y sube la generación; con `excepto` deja las de ese usuario y no la sube', () => {
    localStorage.setItem(`${PREFIJO_COPIA}1:tareas`, 'a')
    localStorage.setItem(`${PREFIJO_COPIA}2:tareas`, 'b')
    localStorage.setItem('agoals:pendiente:1:x', 'c')
    const g = generacionCopias()
    borrarCopias({ excepto: 1 })
    expect(generacionCopias()).toBe(g)
    expect(hayCopiaDe(1)).toBe(true)
    expect(hayCopiaDe(2)).toBe(false)
    borrarCopias()
    expect(generacionCopias()).toBe(g + 1)
    expect(hayCopiaDe(1)).toBe(false)
    expect(localStorage.getItem('agoals:pendiente:1:x')).toBe('c')
    localStorage.removeItem('agoals:pendiente:1:x')
  })
})

describe('regla A: lo escrito manda sobre la copia', () => {
  it('con la cuota llena por la copia, la cola escribe: se borra la copia y se reintenta una vez', () => {
    const s = new StorageConCuota(2000)
    conStorage(s)
    s.setItem(`${PREFIJO_COPIA}1:tareas`, 'x'.repeat(1500))
    s.setItem(`${PREFIJO_COPIA}1:ideas`, 'y'.repeat(300))
    const elemento = nuevoElemento({ tipo: 'tarea', cuerpo: { titulo: 'Comprar pan', descripcion: null, prioridad: null, fecha: null, horaInicio: null, horaFin: null } }, 'e1', '2026-12-23T10:00:00-03:00')
    expect(escribirPendiente(1, elemento)).toBe(true)
    expect(leerPendientes(1).map((p) => p.id)).toEqual(['e1'])
    expect(s.getItem(`${PREFIJO_COPIA}1:tareas`)).toBeNull()
    expect(s.getItem(`${PREFIJO_COPIA}1:ideas`)).toBeNull()
  })

  it('sin copia que borrar y sin lugar, la cola falla como siempre (`false`)', () => {
    conStorage(new StorageConCuota(10))
    const elemento = nuevoElemento({ tipo: 'tarea', cuerpo: { titulo: 'Comprar pan', descripcion: null, prioridad: null, fecha: null, horaInicio: null, horaFin: null } }, 'e1', '2026-12-23T10:00:00-03:00')
    expect(escribirPendiente(1, elemento)).toBe(false)
  })

  it('el borrador de una idea también desaloja la copia', () => {
    const s = new StorageConCuota(1500)
    conStorage(s)
    s.setItem(`${PREFIJO_COPIA}1:ideas`, 'y'.repeat(1300))
    expect(escribirBorrador(1, 7, CAMPOS, { ...CAMPOS, titulo: 'Idea larga' })).toBe(true)
    expect(leerBorrador(1, 7)?.local.titulo).toBe('Idea larga')
    expect(s.getItem(`${PREFIJO_COPIA}1:ideas`)).toBeNull()
    borrarBorrador(1, 7)
  })

  it('escribirConPrioridad lanza si ni borrando la copia entra', () => {
    const s = new StorageConCuota(5)
    expect(() => escribirConPrioridad(s, 'agoals:pendiente:1:z', 'demasiado largo')).toThrow()
  })
})
