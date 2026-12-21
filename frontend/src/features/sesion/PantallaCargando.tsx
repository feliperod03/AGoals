import { useEffect, useState } from 'react'

/** Tras este tiempo sin respuesta de `/yo` se explica el arranque en frío del servidor (~13–20 s). */
export const UMBRAL_SERVIDOR_DORMIDO_MS = 4000

/** Estado de carga mientras `/yo` responde: las páginas no se montan hasta saber si hay sesión. */
export function PantallaCargando() {
  const [despertando, setDespertando] = useState(false)
  useEffect(() => {
    const id = setTimeout(() => setDespertando(true), UMBRAL_SERVIDOR_DORMIDO_MS)
    return () => clearTimeout(id)
  }, [])

  return (
    <div role="status" className="grid min-h-screen place-items-center bg-bg p-4 text-center text-sm text-mut">
      {despertando ? (
        <div className="flex flex-col gap-1">
          <p className="font-medium text-tx">Despertando el servidor…</p>
          <p>La primera carga después de un rato puede tardar unos 20 segundos.</p>
        </div>
      ) : (
        'Cargando…'
      )}
    </div>
  )
}
