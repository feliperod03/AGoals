import { useQueryClient, type Query, type QueryClient } from '@tanstack/react-query'
import { useEffect, useState, useSyncExternalStore } from 'react'

import { ApiError } from '@/api/client'
import { hayConexion, suscribirConexion } from '@/features/sesion/conexion'
import { CLAVE_SESION } from '@/features/sesion/limpiar'
import type { UsuarioSesion } from '@/features/sesion/useSesion'

// ¿Lo que se ve es una copia? (S2, regla B: nunca se escribe en el servidor a partir de datos de la copia.)

export const MENSAJE_COPIA = 'Todavía no se puede guardar: estás viendo la última copia. Inténtalo cuando haya conexión.'
export const NOTA_DIALOGO_COPIA = 'Es una copia sin conexión. Para editarla, ciérrala y vuelve a abrirla cuando haya conexión.'
export const MENSAJE_NO_ESTA = 'Esto todavía no está en este dispositivo. Se verá cuando vuelva la conexión.'

// --- Momento de frescura ------------------------------------------------------------------------
// El último momento en que se confirmó la sesión o volvió la conexión. Un dato de una consulta activa anterior a él
// puede ser de la copia (o de antes de un corte): hasta que se refresque, nada se escribe. Uno por cliente.

const momentos = new WeakMap<QueryClient, number>()
const oyentesMomento = new Set<() => void>()

/**
 * Sube el momento de frescura. Con `aunqueMenor` (al volver la conexión) el momento es ese instante aunque sea menor: si
 * el reloj retrocedió, un momento en el futuro no dejaría salir nunca de la copia.
 */
export function marcarFrescura(queryClient: QueryClient, instante: number, opciones?: { aunqueMenor?: boolean }) {
  const actual = momentos.get(queryClient) ?? 0
  if (actual === instante || (!opciones?.aunqueMenor && actual > instante)) return
  momentos.set(queryClient, instante)
  for (const oyente of [...oyentesMomento]) oyente()
}

export function momentoDeFrescura(queryClient: QueryClient): number {
  return momentos.get(queryClient) ?? 0
}

const esSesion = (q: Query) => q.queryKey[0] === CLAVE_SESION[0]

/** Activa y con datos (lo que se está viendo). `['sesion']` no cuenta. */
function aLaVista(q: Query): boolean {
  return !esSesion(q) && q.state.data !== undefined && q.isActive()
}

/**
 * ¿Esta consulta a la vista tiene datos de antes del momento? Si su último intento terminó en un 4xx después del momento,
 * cuenta como fresca: el servidor respondió (p. ej. un 404 de una tarea derivada que ya no existe), y si no la página
 * quedaría bloqueada para siempre.
 */
function esVieja(q: Query, momento: number): boolean {
  if (q.state.dataUpdatedAt >= momento) return false
  const e = q.state.error
  if (q.state.status === 'error' && e instanceof ApiError && e.status >= 400 && e.status < 500 && q.state.errorUpdatedAt >= momento) return false
  return true
}

function sesionEn(queryClient: QueryClient): UsuarioSesion | null | undefined {
  return queryClient.getQueryData<UsuarioSesion | null>(CLAVE_SESION)
}

export function sesionSinConfirmarEn(queryClient: QueryClient): boolean {
  return sesionEn(queryClient)?.sinConfirmar === true
}

/**
 * La función única: true con la sesión sin confirmar, sin conexión, o con alguna consulta a la vista cuyos datos son
 * anteriores al momento de frescura. Sin sesión, false (el login no tiene nada de la copia).
 */
export function enCopia(queryClient: QueryClient): boolean {
  const sesion = sesionEn(queryClient)
  if (!sesion) return false
  if (sesion.sinConfirmar || !hayConexion()) return true
  const momento = momentoDeFrescura(queryClient)
  return queryClient.getQueryCache().getAll().some((q) => aLaVista(q) && esVieja(q, momento))
}

/** El `dataUpdatedAt` más viejo de lo que se está viendo (de cuándo son los datos), o `null` si no hay nada. */
export function datosMasViejos(queryClient: QueryClient): number | null {
  let menor: number | null = null
  for (const q of queryClient.getQueryCache().getAll()) {
    if (!aLaVista(q)) continue
    const en = q.state.dataUpdatedAt
    if (en > 0 && (menor === null || en < menor)) menor = en
  }
  return menor
}

// --- Para React ---------------------------------------------------------------------------------

export interface EstadoCopia {
  enCopia: boolean
  /** De cuándo son los datos más viejos a la vista (solo con `enCopia`). */
  desde: number | null
}

const FUERA: EstadoCopia = { enCopia: false, desde: null }
const cacheEstados = new WeakMap<QueryClient, EstadoCopia>()

function leerEstado(queryClient: QueryClient): EstadoCopia {
  const copia = enCopia(queryClient)
  const desde = copia ? datosMasViejos(queryClient) : null
  const previo = cacheEstados.get(queryClient) ?? FUERA
  if (previo.enCopia === copia && previo.desde === desde) return previo
  const nuevo = { enCopia: copia, desde }
  cacheEstados.set(queryClient, nuevo)
  return nuevo
}

function suscribir(queryClient: QueryClient, oyente: () => void): () => void {
  const bajaCache = queryClient.getQueryCache().subscribe(oyente)
  const bajaConexion = suscribirConexion(oyente)
  oyentesMomento.add(oyente)
  return () => {
    bajaCache()
    bajaConexion()
    oyentesMomento.delete(oyente)
  }
}

/** `enCopia` y de cuándo son los datos, al día con la caché, la conexión y la sesión. */
export function useEstadoCopia(): EstadoCopia {
  const queryClient = useQueryClient()
  return useSyncExternalStore(
    (oyente) => suscribir(queryClient, oyente),
    () => leerEstado(queryClient),
    () => FUERA,
  )
}

/** Con conexión, la franja dice «Actualizando» solo si la copia sigue a la vista más que esto (sin parpadeo al cargar). */
export const ESPERA_ACTUALIZANDO_MS = 1000

/**
 * Lo que la franja dice de la copia. Sin conexión: de cuándo son los datos, enseguida. Con conexión y `enCopia` (sesión
 * sin confirmar, GET colgado, 5xx): «Actualizando» y de cuándo son, si dura más de 1 s.
 */
export function useCopiaEnFranja(conexion: boolean): { actualizando: boolean; desde: number | null } {
  const { enCopia: copia, desde } = useEstadoCopia()
  const conRed = conexion && copia
  const [largo, setLargo] = useState(false)
  useEffect(() => {
    if (!conRed) return
    const id = setTimeout(() => setLargo(true), ESPERA_ACTUALIZANDO_MS)
    return () => {
      clearTimeout(id)
      setLargo(false)
    }
  }, [conRed])
  const actualizando = conRed && largo
  return { actualizando, desde: copia && (!conexion || actualizando) ? desde : null }
}

/**
 * Diálogos que arman un PUT con un objeto capturado al abrirse: si al abrirse se veía una copia, quedan congelados
 * HASTA CERRARLOS, aunque vuelva la conexión (el objeto sigue siendo el de la copia y el PUT reemplaza todo).
 * Requiere que el componente se monte en cada apertura.
 */
export function useCongeladoEnCopia(activo: boolean): boolean {
  const queryClient = useQueryClient()
  const [congelado] = useState(() => activo && enCopia(queryClient))
  return congelado
}

/**
 * El error de carga que muestra una página. Con datos y sin conexión (status 0) no se muestra: la franja ya dice de
 * cuándo son. Sin datos y status 0, que eso no está en este dispositivo. Cualquier otro (un 5xx con datos incluido), tal cual.
 */
export function errorVisible(consulta: { data: unknown; error: Error | null }): Error | null {
  const e = consulta.error
  if (!e) return null
  if (!(e instanceof ApiError) || e.status !== 0) return e
  return consulta.data !== undefined ? null : new ApiError(0, MENSAJE_NO_ESTA)
}
