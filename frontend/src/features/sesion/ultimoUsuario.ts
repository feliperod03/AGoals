import type { Usuario } from '@/types/usuario'

// Último usuario que entró en este dispositivo: deja abrir la app sin red («sesión sin confirmar»). Se guarda cada vez
// que `/yo` o el login responden bien y se borra SOLO con «Salir» (un 401 no lo borra: lo pendiente sigue siendo suyo).
// Todo con try/catch: localStorage puede no existir, estar lleno o bloqueado.

export const CLAVE_ULTIMO_USUARIO = 'agoals:ultimo-usuario'

function almacen(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

function esUsuario(dato: unknown): dato is Usuario {
  if (typeof dato !== 'object' || dato === null) return false
  const o = dato as Record<string, unknown>
  return typeof o.id === 'number' && Number.isInteger(o.id) && o.id > 0 && typeof o.nombreUsuario === 'string' && typeof o.email === 'string'
}

function deTexto(texto: string | null | undefined): Usuario | null {
  if (!texto) return null
  try {
    const dato: unknown = JSON.parse(texto)
    return esUsuario(dato) ? { id: dato.id, nombreUsuario: dato.nombreUsuario, email: dato.email } : null
  } catch {
    return null
  }
}

export function leerUltimoUsuario(): Usuario | null {
  try {
    return deTexto(almacen()?.getItem(CLAVE_ULTIMO_USUARIO))
  } catch {
    return null
  }
}

export function guardarUltimoUsuario(usuario: Usuario): void {
  try {
    almacen()?.setItem(CLAVE_ULTIMO_USUARIO, JSON.stringify({ id: usuario.id, nombreUsuario: usuario.nombreUsuario, email: usuario.email }))
  } catch {
    // Sin almacenamiento: la app funciona igual, solo no podrá abrir sin red.
  }
}

export function borrarUltimoUsuario(): void {
  try {
    almacen()?.removeItem(CLAVE_ULTIMO_USUARIO)
  } catch {
    // Nada que hacer.
  }
}

/**
 * Avisa cuando OTRA pestaña cambia el último usuario (entró otra cuenta o salió): la cookie de sesión es compartida,
 * así que esta pestaña ya no puede dar por buena su sesión. Recibe el usuario nuevo o `null`.
 */
export function alCambiarUltimoUsuarioEnOtraPestana(oyente: (usuario: Usuario | null) => void): () => void {
  if (typeof window === 'undefined') return () => undefined
  const alAlmacenar = (e: StorageEvent) => {
    if (e.key !== CLAVE_ULTIMO_USUARIO && e.key !== null) return // `null` = otra pestaña hizo clear()
    oyente(deTexto(e.newValue))
  }
  window.addEventListener('storage', alAlmacenar)
  return () => window.removeEventListener('storage', alAlmacenar)
}
