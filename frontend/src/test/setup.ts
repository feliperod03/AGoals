import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach, vi } from 'vitest'

import { reiniciarConexionApi } from '@/api/client'
import { soltarReservas } from '@/features/ideas/reservas'
import { reiniciarAlmacen } from '@/features/pendientes/almacen'
import { reiniciarCola } from '@/features/pendientes/cola'
import { reiniciarConexion } from '@/features/sesion/conexion'
import { reiniciarAlmacenamiento } from '@/lib/almacenamiento'
import { fijarCookieCsrf, TOKEN_CSRF_PRUEBA } from './csrf'
import { quitarLocks } from './locks'

// jsdom no implementa `scrollTo` (solo avisa por consola): la semana lo usa al abrirse (H-30).
window.scrollTo = vi.fn()

// El módulo virtual del service worker solo existe con el plugin PWA activo; aquí nunca hay versión nueva.
vi.mock('virtual:pwa-register/react', () => ({
  useRegisterSW: vi.fn(() => ({
    needRefresh: [false, vi.fn()],
    offlineReady: [false, vi.fn()],
    updateServiceWorker: vi.fn().mockResolvedValue(undefined),
  })),
}))

// Con una cookie XSRF-TOKEN presente, el cliente real no hace el GET /api/auth/csrf previo y los tests que
// cuentan llamadas a `fetch` siguen viendo solo las suyas. Los que prueban el caso sin cookie la borran.
beforeEach(() => fijarCookieCsrf(TOKEN_CSRF_PRUEBA))

afterEach(() => {
  cleanup()
  fijarCookieCsrf(null)
  // La cola, el último usuario y el estado de conexión son de módulo y de localStorage: cada test arranca de cero.
  reiniciarCola()
  reiniciarAlmacen()
  reiniciarConexion()
  reiniciarConexionApi()
  // S1b: las reservas de «Seguir escribiendo» y los Web Locks simulados son de módulo y de `navigator`.
  soltarReservas()
  quitarLocks()
  // S2: la generación de las copias es de módulo.
  reiniciarAlmacenamiento()
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const clave = localStorage.key(i)
      if (clave?.startsWith('agoals:pendiente') || clave?.startsWith('agoals:copia:') || clave === 'agoals:ultimo-usuario') localStorage.removeItem(clave)
    }
  } catch {
    // Algún test reemplaza localStorage: nada que limpiar.
  }
})
