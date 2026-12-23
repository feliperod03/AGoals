import type { QueryClient, QueryKey } from '@tanstack/react-query'

import { generacionCopias } from '@/lib/almacenamiento'
import { usuarioConfirmadoEn } from '@/features/sesion/useSesion'
import { guardarCopia, leerCopia, type NombreLista } from './almacen'
import { LISTAS, listaDeHash } from './listas'

/** Cuánto se agrupan los cambios antes de escribir. */
export const AGRUPAR_VOLCADO_MS = 1000

// --- Marca de la hidratación ----------------------------------------------------------------------
// Poner la copia en la caché NO debe reescribirla (con la fecha nueva de la caché, ni aunque sea la misma). Se marca con
// una bandera propia y no con `action.manual`: los `setQueryData` manuales de la app (p. ej. la hoja de una idea) SÍ
// deben llegar al disco. La caché avisa de forma síncrona, así que basta con la bandera alrededor del `setQueryData`.

let hidratando = 0

function sinVolcar(fn: () => void) {
  hidratando++
  try {
    fn()
  } finally {
    hidratando--
  }
}

/**
 * Pone en la caché las listas guardadas de ese usuario, cada una con su fecha (`updatedAt: en`), solo si en la caché no
 * hay ya algo igual o más nuevo. Al montarse, las páginas las piden otra vez (están viejas).
 *
 * Una copia con `en` FUTURO (el reloj se corrigió hacia atrás) se pone con `updatedAt: 0`: si no, TanStack la daría por
 * fresca (no se volvería a pedir y `enCopia` sería false). Con 0 cuenta como vieja, las derivadas también nacen con 0
 * y `datosMasViejos` lo ignora, así que la franja no muestra una hora falsa.
 */
export function hidratar(queryClient: QueryClient, usuarioId: number): void {
  const ahora = Date.now()
  for (const lista of LISTAS) {
    const copia = leerCopia(usuarioId, lista.nombre)
    if (!copia) continue
    const en = copia.en > ahora ? 0 : copia.en
    const actual = queryClient.getQueryState(lista.clave)
    if (actual?.data !== undefined && actual.dataUpdatedAt >= en) continue
    sinVolcar(() => queryClient.setQueryData(lista.clave, copia.datos, { updatedAt: en }))
  }
}

// --- Volcado ------------------------------------------------------------------------------------

interface Programado {
  usuarioId: number
  generacion: number
  listas: Map<NombreLista, QueryKey>
  reloj: ReturnType<typeof setTimeout>
}

/**
 * Escucha las seis listas: cada actualización con datos (del servidor o un `setQueryData` de la app, no la hidratación)
 * se agrupa 1 s y se escribe; también al ocultarse la página y en `pagehide`. Solo con la sesión CONFIRMADA y para su
 * usuario: si al volcar la sesión ya es otra, o hubo «Salir» (sube la generación), se descarta. Un fallo de red no es
 * una actualización con datos: la copia anterior sigue. Devuelve cómo desinstalarlo (descarta lo pendiente).
 */
export function instalarVolcado(queryClient: QueryClient): () => void {
  let programado: Programado | null = null

  const descartar = () => {
    if (programado) clearTimeout(programado.reloj)
    programado = null
  }

  const volcar = () => {
    const p = programado
    descartar()
    if (!p) return
    if (usuarioConfirmadoEn(queryClient) !== p.usuarioId || generacionCopias() !== p.generacion) return
    for (const [nombre, clave] of p.listas) {
      const estado = queryClient.getQueryState(clave)
      if (!estado || !Array.isArray(estado.data)) continue
      guardarCopia(p.usuarioId, nombre, estado.data as unknown[], estado.dataUpdatedAt)
    }
  }

  const bajaCache = queryClient.getQueryCache().subscribe((evento) => {
    if (evento.type !== 'updated' || evento.action.type !== 'success' || hidratando > 0) return
    const lista = listaDeHash(evento.query.queryHash)
    if (!lista) return
    const usuarioId = usuarioConfirmadoEn(queryClient)
    if (usuarioId === null) return
    const generacion = generacionCopias()
    if (programado && (programado.usuarioId !== usuarioId || programado.generacion !== generacion)) descartar()
    if (!programado) programado = { usuarioId, generacion, listas: new Map(), reloj: setTimeout(volcar, AGRUPAR_VOLCADO_MS) }
    programado.listas.set(lista.nombre, lista.clave)
  })

  const alOcultarse = () => {
    if (document.visibilityState === 'hidden') volcar()
  }
  window.addEventListener('pagehide', volcar)
  document.addEventListener('visibilitychange', alOcultarse)

  return () => {
    descartar()
    bajaCache()
    window.removeEventListener('pagehide', volcar)
    document.removeEventListener('visibilitychange', alOcultarse)
  }
}
