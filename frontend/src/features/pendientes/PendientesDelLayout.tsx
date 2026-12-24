import { useQueryClient } from '@tanstack/react-query'
import { CloudOff, RefreshCw, UploadCloud } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { PULSAR } from '@/components/ui/pulsar'
import { TACTIL } from '@/components/ui/tactil'
import { useCopiaEnFranja } from '@/features/copia/estado'
import { hayConexion, suscribirConexion, useConexion } from '@/features/sesion/conexion'
import { useConfirmarSesion } from '@/features/sesion/useConfirmarSesion'
import { useSesion, type UsuarioSesion } from '@/features/sesion/useSesion'
import { registrarAntesDeSalir } from '@/lib/antesDeSalir'
import { formatearDatosDe } from '@/lib/fechas'
import { descartar, reintentar, ronda } from './cola'
import { crearDependencias } from './dependencias'
import { PorEnviarDialog } from './PorEnviarDialog'
import { INTERVALO_PENDIENTES_MS, textoFranja } from './textos'
import type { PendienteIdea } from './tipos'
import { usePendientes } from './usePendientes'

/**
 * «Seguir escribiendo» de una idea: la pone el Layout desde `ideas/` (esta carpeta no importa de `ideas/`). Devuelve
 * `null` si abrió la hoja, o el motivo por el que no se pudo (se muestra en «Por enviar»).
 */
export type SeguirEscribiendo = (usuarioId: number, elemento: PendienteIdea) => Promise<string | null>

/** Va en el Layout, arriba del contenido: el motor de la cola, la franja de estado y el diálogo «Por enviar». */
export function PendientesDelLayout({ alSeguirEscribiendo }: { alSeguirEscribiendo?: SeguirEscribiendo }) {
  const { data: usuario } = useSesion()
  if (!usuario) return null
  // `key`: con otra cuenta todo arranca de cero (nunca se ven ni se envían elementos de otro usuario).
  return <Pendientes key={usuario.id} usuario={usuario} alSeguirEscribiendo={alSeguirEscribiendo} />
}

function Pendientes({ usuario, alSeguirEscribiendo }: { usuario: UsuarioSesion; alSeguirEscribiendo?: SeguirEscribiendo }) {
  const queryClient = useQueryClient()
  const dependencias = useMemo(() => crearDependencias(queryClient), [queryClient])
  const confirmar = useConfirmarSesion()
  const conexion = useConexion()
  const { elementos, enviando, porEnviar, rechazados } = usePendientes(usuario.id)
  const [abierto, setAbierto] = useState(false)
  const [motivoSeguir, setMotivoSeguir] = useState<string | null>(null)
  const sinConfirmar = usuario.sinConfirmar === true
  const usuarioId = usuario.id

  // Con la sesión sin confirmar, todo disparador pide `/yo` primero; al confirmarse, el efecto de abajo lanza la ronda.
  const disparar = useCallback(() => {
    if (sinConfirmar) confirmar()
    else void ronda(usuarioId, dependencias)
  }, [sinConfirmar, confirmar, usuarioId, dependencias])

  // Al confirmarse la sesión (al montar con sesión confirmada, tras el login o al pasar de sin confirmar a confirmada).
  useEffect(() => {
    if (!sinConfirmar) void ronda(usuarioId, dependencias)
  }, [sinConfirmar, usuarioId, dependencias])

  // Vuelta de la conexión, `online` y volver a primer plano (con o sin pendientes: confirman la sesión).
  useEffect(() => {
    const alVolverAPrimerPlano = () => {
      if (document.visibilityState === 'visible') disparar()
    }
    const bajaConexion = suscribirConexion(() => {
      if (hayConexion()) disparar()
    })
    window.addEventListener('online', disparar)
    document.addEventListener('visibilitychange', alVolverAPrimerPlano)
    return () => {
      bajaConexion()
      window.removeEventListener('online', disparar)
      document.removeEventListener('visibilitychange', alVolverAPrimerPlano)
    }
  }, [disparar])

  // Cada 30 s mientras haya algo por enviar (los rechazados no cuentan) y la página esté visible.
  useEffect(() => {
    if (porEnviar === 0) return
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') disparar()
    }, INTERVALO_PENDIENTES_MS)
    return () => clearInterval(id)
  }, [porEnviar, disparar])

  // «Salir» y «Actualizar» esperan (5 s) a que la cola envíe lo que pueda. Lo que quede sigue en este dispositivo.
  useEffect(() => registrarAntesDeSalir(() => ronda(usuarioId, dependencias)), [usuarioId, dependencias])

  const copia = useCopiaEnFranja(conexion)
  const datos = copia.desde === null ? null : formatearDatosDe(copia.desde)
  const texto = textoFranja(conexion, porEnviar, rechazados, { actualizando: copia.actualizando, datos })
  // Lo que se anuncia: el estado, SIN la hora (cambiaría con cada minuto o página y se anunciaría cada vez).
  const textoVivo = textoFranja(conexion, porEnviar, rechazados, { actualizando: copia.actualizando })
  const conElementos = elementos.length > 0
  // Al vaciarse la cola el diálogo queda cerrado de verdad: si no, reaparecería solo con el siguiente pendiente.
  if (abierto && !conElementos) setAbierto(false)

  return (
    <>
      {/* Región viva propia, siempre en el DOM: su texto solo cambia con el estado (no anuncia cada reintento). */}
      <p role="status" aria-live="polite" data-franja-viva className="sr-only">
        {textoVivo}
      </p>
      <div data-franja className="mb-4 empty:mb-0">
        {texto !== '' &&
          (conElementos ? (
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={() => {
                setMotivoSeguir(null)
                setAbierto(true)
              }}
              className={`inline-flex items-center gap-2 rounded-full border border-line bg-card px-3 py-1.5 text-xs font-medium text-tx shadow-card hover:bg-line/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none ${TACTIL} ${PULSAR}`}
            >
              {conexion ? <UploadCloud className="size-4 text-gold" aria-hidden="true" /> : <CloudOff className="size-4 text-mut" aria-hidden="true" />}
              {texto}
            </button>
          ) : (
            <p className="inline-flex items-center gap-2 rounded-full border border-line bg-card px-3 py-1.5 text-xs font-medium text-mut">
              {conexion ? <RefreshCw className="size-4" aria-hidden="true" /> : <CloudOff className="size-4" aria-hidden="true" />}
              {texto}
            </p>
          ))}
      </div>
      <PorEnviarDialog
        abierto={abierto}
        alCerrar={() => {
          setAbierto(false)
          setMotivoSeguir(null)
        }}
        motivo={motivoSeguir}
        elementos={elementos}
        enviando={enviando}
        alEnviarAhora={disparar}
        alDescartar={(id) => descartar(usuarioId, id)}
        alReintentar={(id) => {
          reintentar(usuarioId, id)
          disparar()
        }}
        alSeguirEscribiendo={
          alSeguirEscribiendo
            ? async (e) => {
                setMotivoSeguir(null)
                const motivo = await alSeguirEscribiendo(usuarioId, e)
                setMotivoSeguir(motivo)
                if (motivo === null) setAbierto(false)
              }
            : undefined
        }
      />
    </>
  )
}
