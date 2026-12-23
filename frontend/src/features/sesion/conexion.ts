import { useSyncExternalStore } from 'react'

import { alCambiarConexion, conexionSegunApi } from '@/api/client'

// ¿Hay conexión? No se confía solo en `navigator.onLine` (en Android dice «en línea» con señal inútil): pasa a `false`
// con el evento `offline` o con un `fetch` que lanza, y a `true` con `online` o con cualquier respuesta HTTP.

type Oyente = () => void

const oyentes = new Set<Oyente>()
let hay = typeof navigator === 'undefined' || navigator.onLine !== false
let bajas: (() => void) | null = null

function fijar(valor: boolean) {
  if (hay === valor) return
  hay = valor
  for (const oyente of [...oyentes]) oyente()
}

function iniciar() {
  if (bajas) return
  const alOnline = () => fijar(true)
  const alOffline = () => fijar(false)
  window.addEventListener('online', alOnline)
  window.addEventListener('offline', alOffline)
  const bajaApi = alCambiarConexion(fijar)
  // `/yo` pudo fallar ANTES de que alguien se suscribiera (el Layout se monta después): se toma lo que ya vio la API.
  const segunApi = conexionSegunApi()
  if (segunApi !== null) fijar(segunApi)
  bajas = () => {
    window.removeEventListener('online', alOnline)
    window.removeEventListener('offline', alOffline)
    bajaApi()
  }
}

export function hayConexion(): boolean {
  return hay
}

/** Avisa en cada cambio (sin repetir). Devuelve cómo darse de baja. */
export function suscribirConexion(oyente: Oyente): () => void {
  iniciar()
  oyentes.add(oyente)
  return () => {
    oyentes.delete(oyente)
  }
}

export function useConexion(): boolean {
  return useSyncExternalStore(suscribirConexion, hayConexion, () => true)
}

/** Solo para los tests: vuelve al estado inicial (según `navigator.onLine`). */
export function reiniciarConexion() {
  bajas?.()
  bajas = null
  oyentes.clear()
  hay = typeof navigator === 'undefined' || navigator.onLine !== false
}
