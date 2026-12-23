import { useEffect, useState } from 'react'

import { Button } from '@/components/ui/button'

/** Tras este tiempo sin respuesta de `/yo` se explica el arranque en frío del servidor (~13–20 s). */
export const UMBRAL_SERVIDOR_DORMIDO_MS = 4000

/**
 * Estado de carga mientras `/yo` responde: las páginas no se montan hasta saber si hay sesión. Pasado el umbral, si
 * este dispositivo recuerda a un usuario (`alAnotar`), ofrece entrar igual con la sesión sin confirmar; el `/yo` en
 * vuelo sigue y, cuando responde, manda. Con una copia de sus datos en este dispositivo (S2) el botón dice «Ver la última
 * copia»; sin ella, «Anotar mientras tanto» (la acción es la misma).
 */
export function PantallaCargando({ alAnotar, conCopia = false }: { alAnotar?: () => void; conCopia?: boolean }) {
  const [despertando, setDespertando] = useState(false)
  useEffect(() => {
    const id = setTimeout(() => setDespertando(true), UMBRAL_SERVIDOR_DORMIDO_MS)
    return () => clearTimeout(id)
  }, [])

  return (
    <div className="grid min-h-screen place-items-center bg-bg p-4 text-center text-sm text-mut">
      <div className="flex flex-col items-center gap-4">
        <div role="status">
          {despertando ? (
            <div className="flex flex-col gap-1">
              <p className="font-medium text-tx">Despertando el servidor…</p>
              <p>La primera carga después de un rato puede tardar unos 20 segundos.</p>
            </div>
          ) : (
            'Cargando…'
          )}
        </div>
        {despertando && alAnotar && (
          <Button variant="secondary" onClick={alAnotar}>
            {conCopia ? 'Ver la última copia' : 'Anotar mientras tanto'}
          </Button>
        )}
      </div>
    </div>
  )
}
