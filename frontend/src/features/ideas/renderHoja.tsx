import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import { StrictMode, type ReactNode } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

import { conSesion } from '@/test/sesion'
import { HojaIdeaPage } from './HojaIdeaPage'
import { IdeasPage } from './IdeasPage'
import { UbicacionDePrueba, UrlActual } from './UbicacionDePrueba'

interface Opciones {
  ruta?: string | { pathname: string; state?: unknown }
  /** Con `false` no se siembra la sesión. */
  sesion?: boolean
  /** Envuelve todo en `StrictMode` (montaje, desmontaje y remontaje en desarrollo). */
  estricto?: boolean
  queryClient?: QueryClient
  /** Entradas anteriores del historial (para probar «Atrás»). */
  historial?: string[]
  /** Con `true`, `/ideas` es la página de Ideas de verdad (necesita los mocks de la API de ideas, proyectos y objetivos). */
  listaReal?: boolean
}


/**
 * Renderiza `/ideas/:id` con un router en memoria y una «lista» de verdad mínima en `/ideas`. Los `vi.mock` de
 * `@/api/...` van en cada test.
 */
export function renderizarHoja({ ruta = '/ideas/1', sesion = true, estricto = false, queryClient, historial = [], listaReal = false }: Opciones = {}) {
  const qc = queryClient ?? new QueryClient({ defaultOptions: { queries: { retry: false } } })
  if (sesion) conSesion(qc)
  const entrada = typeof ruta === 'string' ? ruta : { pathname: ruta.pathname, state: ruta.state }
  const arbol: ReactNode = (
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[...historial, entrada]} initialIndex={historial.length}>
        <Routes>
          <Route path="/ideas" element={listaReal ? <IdeasPage /> : <UbicacionDePrueba nombre="LISTA DE IDEAS" />} />
          <Route path="/ideas/:id" element={<HojaIdeaPage />} />
          <Route path="*" element={<UbicacionDePrueba nombre="OTRA" />} />
        </Routes>
        <UrlActual />
      </MemoryRouter>
    </QueryClientProvider>
  )
  const r = render(estricto ? <StrictMode>{arbol}</StrictMode> : arbol)
  return { ...r, queryClient: qc }
}
