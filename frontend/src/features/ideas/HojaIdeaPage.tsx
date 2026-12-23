import { useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import { useSesion } from '@/features/sesion/useSesion'
import { hayWebLocks } from '@/lib/candados'
import { claveDeNueva, borrarBorrador, hayBorradorDeNueva } from './borrador'
import { HojaIdea } from './HojaIdea'
import { IdeaNoEncontrada } from './IdeaNoEncontrada'
import { borradorNuevoOfrecible, nuevoToken, type OfertaBorrador } from './nuevaIdea'
import type { InicioHoja } from './useHojaIdea'

type Arranque = InicioHoja | { oferta: OfertaBorrador }

/**
 * Ruta `/ideas/:id`. Un id que no es un número entero positivo (ni `nueva`) es «no encontrada», sin llamar al servidor.
 * `nueva` abre una hoja vacía. Con `state.token` («Seguir escribiendo» desde «Por enviar») abre la hoja de ese token, pero
 * SOLO si su borrador existe: el estado queda en el historial y, con Adelante o al recargar, ese token puede estar ya en
 * la cola o ya enviado; reusarlo mezclaría dos ideas. Sin Web Locks (no se adoptan huérfanos), si quedó una idea nueva
 * sin guardar en este dispositivo, primero se ofrece seguir con ella, como antes de S1b.
 */
export function HojaIdeaPage() {
  const { id: parametro } = useParams()
  const sesion = useSesion()
  const ubicacion = useLocation()
  const esNueva = parametro === 'nueva'
  const id = parametro !== undefined && /^\d+$/.test(parametro) ? Number(parametro) : null
  if (!esNueva && (id === null || id <= 0 || !Number.isSafeInteger(id))) return <IdeaNoEncontrada />
  if (!sesion.data) return null
  // `key`: entre dos ideas distintas se monta una hoja nueva (estado propio, foco y diálogos limpios). Pero al crearse una
  // idea nueva la URL pasa de /ideas/nueva a /ideas/<id> y la hoja NO debe desmontarse: la hoja anota su clave en el
  // estado de la navegación (`hojaDe`) y aquí se reutiliza, así que la clave no cambia.
  const hojaDe = (ubicacion.state as { hojaDe?: string } | null)?.hojaDe
  const clave = hojaDe ?? (esNueva ? `nueva-${ubicacion.key}` : `idea-${id}`)
  const token = esNueva ? (ubicacion.state as { token?: unknown } | null)?.token : undefined
  return (
    <HojaConInicio
      key={clave}
      claveHoja={clave}
      parametro={esNueva ? 'nueva' : (id as number)}
      tokenPedido={typeof token === 'string' ? token : null}
      usuarioId={sesion.data.id}
    />
  )
}

/** Fija con qué arranca la hoja (al montar): una idea existente, una nueva en blanco o el borrador pendiente por decidir. */
function HojaConInicio({ parametro, usuarioId, claveHoja, tokenPedido }: { parametro: 'nueva' | number; usuarioId: number; claveHoja: string; tokenPedido: string | null }) {
  const [arranque, setArranque] = useState<Arranque>(() => {
    if (parametro !== 'nueva') return { id: parametro }
    if (tokenPedido !== null && hayBorradorDeNueva(usuarioId, tokenPedido)) return { token: tokenPedido }
    // Con Web Locks los borradores sin hoja viva pasan solos a la cola: «Nueva idea» abre siempre en blanco.
    const oferta = hayWebLocks() ? null : borradorNuevoOfrecible(usuarioId)
    return oferta ? { oferta } : { token: nuevoToken() }
  })
  if ('oferta' in arranque) {
    const { oferta } = arranque
    return (
      <BorradorNuevoPendiente
        oferta={oferta}
        alSeguir={() => setArranque({ token: oferta.token })}
        alDescartar={() => {
          borrarBorrador(usuarioId, claveDeNueva(oferta.token))
          setArranque({ token: nuevoToken() })
        }}
      />
    )
  }
  return <HojaIdea inicio={arranque} usuarioId={usuarioId} claveHoja={claveHoja} />
}

function BorradorNuevoPendiente({ oferta, alSeguir, alDescartar }: { oferta: OfertaBorrador; alSeguir: () => void; alDescartar: () => void }) {
  return (
    <section className="mx-auto max-w-xl py-10">
      <h1 data-foco-respaldo tabIndex={-1} className="text-2xl outline-none">
        Tienes una idea nueva sin guardar
      </h1>
      <p className="mt-2 break-words text-sm text-mut">«{oferta.resumen}»</p>
      <p className="mt-1 text-sm text-mut">Quedó en este dispositivo y no llegó al servidor. ¿Quieres seguir con ella o empezar de cero?</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button onClick={alSeguir}>Seguir con ella</Button>
        <Button variant="secondary" onClick={alDescartar}>
          Descartarla
        </Button>
      </div>
      <p className="mt-3">
        <Link to="/ideas" className="rounded-sm text-sm underline">
          Ir a Ideas
        </Link>
      </p>
    </section>
  )
}
