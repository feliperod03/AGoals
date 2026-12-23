import { describe, expect, it, vi } from 'vitest'

import { USUARIO_PRUEBA } from '@/test/sesion'
import { alCambiarUltimoUsuarioEnOtraPestana, borrarUltimoUsuario, CLAVE_ULTIMO_USUARIO, guardarUltimoUsuario, leerUltimoUsuario } from './ultimoUsuario'

describe('ultimoUsuario', () => {
  it('guarda, lee y borra solo id, nombre y email', () => {
    guardarUltimoUsuario({ ...USUARIO_PRUEBA, extra: 'x' } as typeof USUARIO_PRUEBA)
    expect(leerUltimoUsuario()).toEqual(USUARIO_PRUEBA)
    borrarUltimoUsuario()
    expect(leerUltimoUsuario()).toBeNull()
  })

  it('algo ilegible es «no hay»', () => {
    localStorage.setItem(CLAVE_ULTIMO_USUARIO, '{roto')
    expect(leerUltimoUsuario()).toBeNull()
    localStorage.setItem(CLAVE_ULTIMO_USUARIO, JSON.stringify({ id: 'uno', email: 'a' }))
    expect(leerUltimoUsuario()).toBeNull()
  })

  it('sin almacenamiento no rompe', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('bloqueado')
    })
    expect(() => guardarUltimoUsuario(USUARIO_PRUEBA)).not.toThrow()
    vi.restoreAllMocks()
  })

  it('avisa los cambios hechos en otra pestaña', () => {
    const oyente = vi.fn()
    const baja = alCambiarUltimoUsuarioEnOtraPestana(oyente)
    window.dispatchEvent(new StorageEvent('storage', { key: CLAVE_ULTIMO_USUARIO, newValue: JSON.stringify(USUARIO_PRUEBA) }))
    window.dispatchEvent(new StorageEvent('storage', { key: CLAVE_ULTIMO_USUARIO, newValue: null }))
    window.dispatchEvent(new StorageEvent('storage', { key: 'otra', newValue: 'x' }))
    expect(oyente.mock.calls).toEqual([[USUARIO_PRUEBA], [null]])
    baja()
  })
})
