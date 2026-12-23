import { CloudOff } from 'lucide-react'

import { NOTA_DIALOGO_COPIA } from './estado'

/**
 * Va ARRIBA del formulario de un diálogo congelado (`useCongeladoEnCopia`): así nadie escribe mucho y descubre al
 * final que no puede guardar.
 */
export function NotaCopia() {
  return (
    <p role="note" className="flex items-start gap-2 rounded-xl border border-line bg-bg px-3 py-2 text-sm text-tx">
      <CloudOff className="mt-0.5 size-4 shrink-0 text-mut" aria-hidden="true" />
      {NOTA_DIALOGO_COPIA}
    </p>
  )
}
