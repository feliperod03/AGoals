import { useEffect, useState, type ReactNode } from 'react'

import { UMBRAL_SERVIDOR_DORMIDO_MS } from '@/features/sesion/PantallaCargando'
import type { EstadoHoja } from './autoguardado'
import { alertaDeGuardado } from './alertaGuardado'

/** Pasado el umbral sin respuesta, un guardado lento probablemente es el servidor despertando. */
function useLento(activo: boolean): boolean {
  const [lento, setLento] = useState(false)
  useEffect(() => {
    if (!activo) return
    const id = setTimeout(() => setLento(true), UMBRAL_SERVIDOR_DORMIDO_MS)
    return () => {
      clearTimeout(id)
      setLento(false)
    }
  }, [activo])
  return activo && lento
}

/**
 * Estado del guardado, discreto. El texto visible NO es una región viva (no se anuncia en cada pausa); los fallos sí,
 * por la región `alert` oculta de al lado.
 */
export function EstadoGuardado({ estado, alReintentar }: { estado: EstadoHoja; alReintentar: () => void }) {
  const lento = useLento(estado.fase === 'guardando')
  const alerta = alertaDeGuardado(estado)

  let contenido: ReactNode
  switch (estado.fase) {
    case 'limpio':
      contenido = 'Guardado'
      break
    case 'verificando':
      contenido = estado.pendiente ? 'Guardando…' : 'Guardado'
      break
    case 'esperando':
      contenido = 'Guardando…'
      break
    case 'guardando':
      contenido = lento ? 'Guardando… (el servidor está despertando)' : 'Guardando…'
      break
    case 'error':
      contenido = (
        <>
          No se guardó ·{' '}
          <button type="button" onClick={alReintentar} className="rounded-sm font-medium underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none pointer-coarse:min-h-11 pointer-coarse:px-1">
            Reintentar
          </button>
        </>
      )
      break
    case 'sinTitulo':
      contenido = 'Ponle un título para guardarla'
      break
    case 'conflicto':
      contenido = 'Elige qué versión conservar'
      break
    case 'noExiste':
      contenido = 'La idea ya no existe'
      break
    case 'sesionPerdida':
      contenido = 'Sesión cerrada'
      break
    default:
      contenido = null
  }

  return (
    <>
      <span data-estado-guardado={estado.fase} className={estado.fase === 'error' ? 'text-xs text-tx' : 'text-xs text-mut'}>
        {contenido}
      </span>
      <p role="alert" className="sr-only">
        {alerta}
      </p>
    </>
  )
}
