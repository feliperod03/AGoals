import { Circle, CircleCheck, CircleDot, CirclePause, CircleX, type LucideIcon } from 'lucide-react'

import type { Estado } from '@/types/tarea'
import { TEXTO_ESTADO } from './textosTarea'

const ESTADOS: Record<Estado, { icono: LucideIcon; texto: string }> = {
  PENDIENTE: { icono: Circle, texto: TEXTO_ESTADO.PENDIENTE },
  EN_PROGRESO: { icono: CircleDot, texto: TEXTO_ESTADO.EN_PROGRESO },
  EN_PAUSA: { icono: CirclePause, texto: TEXTO_ESTADO.EN_PAUSA },
  HECHO: { icono: CircleCheck, texto: TEXTO_ESTADO.HECHO },
  CANCELADO: { icono: CircleX, texto: TEXTO_ESTADO.CANCELADO },
}

/**
 * Indicador de estado, solo informativo (no es un control): icono más el estado para lectores de pantalla.
 * `decorativo` omite ese texto oculto cuando el estado ya se escribe al lado (p. ej. proyectos y objetivos,
 * donde se dice «Hecho» y no «Hecha»).
 */
export function EstadoIcono({ estado, decorativo = false }: { estado: Estado; decorativo?: boolean }) {
  const { icono: Icono, texto } = ESTADOS[estado]
  const cerrada = estado === 'HECHO' || estado === 'CANCELADO'
  return (
    <span className="inline-flex shrink-0">
      <Icono className={cerrada ? 'size-5 text-mut' : 'size-5 text-gold'} aria-hidden="true" />
      {!decorativo && <span className="sr-only">{texto}</span>}
    </span>
  )
}
