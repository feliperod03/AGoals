import { useRegisterSW } from 'virtual:pwa-register/react'

import { Button } from '@/components/ui/button'
import { ejecutarAntesDeSalir } from '@/lib/antesDeSalir'

/** Cada cuánto se busca una versión nueva con la app abierta (ms). */
const CADA_MS = 60 * 60 * 1000

/**
 * Aviso persistente de versión nueva (PWA, registerType «prompt»). Franja DENTRO del flujo, arriba de todo: no tapa el
 * encabezado, la barra inferior de móvil ni el `Aviso` flotante. No recarga nunca por sí solo: la página cambia
 * únicamente cuando se pulsa «Actualizar», así que no se pierde un formulario abierto.
 */
export function AvisoVersionNueva() {
  const {
    needRefresh: [hayNueva],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registro) {
      if (!registro) return
      setInterval(() => {
        if (navigator.onLine) void registro.update()
      }, CADA_MS)
    },
  })

  if (!hayNueva) return null
  return (
    <section
      aria-label="Actualización disponible"
      className="flex items-center justify-between gap-3 border-b border-line bg-card px-4 py-2 text-sm text-tx"
    >
      <p>Hay una versión nueva</p>
      <Button
        size="sm"
        onClick={() => {
          // «Actualizar» recarga la página: antes se termina de guardar lo pendiente (el borrador queda si no se puede).
          void ejecutarAntesDeSalir().then(() => updateServiceWorker(true))
        }}
      >
        Actualizar
      </Button>
    </section>
  )
}
