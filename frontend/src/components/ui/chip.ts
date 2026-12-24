import { cn } from '@/lib/utils'
import { PULSAR } from './pulsar'
import { TACTIL } from './tactil'

const FOCO = 'focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'

/**
 * Clase de los chips de filtro (botones con `aria-pressed`): los accesos rápidos y el orden del Cofre y los filtros
 * de vínculo de la recomendación. Antes estaba copiada en dos archivos; aquí lleva además el mínimo táctil.
 */
export function claseChip(activo: boolean, extra?: string) {
  return cn(
    'rounded-full border px-3 py-1 text-sm',
    TACTIL,
    PULSAR,
    FOCO,
    activo ? 'border-acc bg-acc text-acc-tx' : 'border-line bg-card hover:bg-muted',
    extra,
  )
}
