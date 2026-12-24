import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react'

import type { EnvioEnCurso } from './cola'
import { AVISO_POR_TIPO, ESPERA_DIALOGO_MS } from './textos'
import type { NuevoPendiente, TipoPendiente } from './tipos'
import { useEnviarNueva } from './useEnviarNueva'

interface Opciones {
  /** El mensaje para el aviso de la página (la confirmación o «Quedó en este dispositivo…»). */
  alGuardar: (mensaje: string) => void
  alCerrar: () => void
  /** Donde el diálogo busca cómo cerrarse (la X y Escape): con un alta enviándose, cerrar avisa y no cancela. */
  cierreRef: MutableRefObject<(() => void) | null>
}

export interface AltaPorLaCola {
  /** Esperando la respuesta del alta (para «Guardando…»). */
  guardando: boolean
  /** El 4xx definitivo que devolvió el servidor, con el diálogo abierto. */
  error: string | null
  /**
   * Escribe `nuevo` en este dispositivo y lo envía por el camino de las rondas. 2xx → `alGuardar(mensaje())` y cierra.
   * 4xx definitivo → se quita de la cola y queda en `error`. Sin red, 5xx, sesión sin confirmar o 5 s sin respuesta →
   * se cierra con el aviso y la cola sigue con ese mismo envío. `false` = no se pudo encolar (sin usuario en la caché o
   * sin poder escribir): quien llama manda directo, como antes.
   */
  crear: (nuevo: NuevoPendiente, mensaje: () => string) => boolean
  /** Cancelar, la X o Escape: si hay un alta enviándose, la suelta (sigue en la cola) y avisa. Después, `alCerrar`. */
  cerrar: () => void
}

/** El alta de un diálogo por la cola (S1a), compartida por `TareaDialog` e `ItemDialog`. */
export function useAltaPorLaCola({ alGuardar, alCerrar, cierreRef }: Opciones): AltaPorLaCola {
  const enviarNueva = useEnviarNueva()
  // Un ref y no un estado: un doble clic no crea dos elementos.
  const envioNuevo = useRef<{ envio: EnvioEnCurso; tipo: TipoPendiente } | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Cerrar durante «Guardando…» no cancela el envío: el elemento ya está en la cola.
  const cerrar = useCallback(() => {
    const actual = envioNuevo.current
    if (actual) {
      envioNuevo.current = null
      actual.envio.soltar()
      alGuardar(AVISO_POR_TIPO[actual.tipo])
    }
    alCerrar()
  }, [alCerrar, alGuardar])

  useEffect(() => {
    cierreRef.current = cerrar
    return () => {
      cierreRef.current = null
    }
  }, [cierreRef, cerrar])

  // Si el formulario se desmonta por otra vía (la sesión venció), el envío sigue en la cola sin nadie esperando.
  useEffect(
    () => () => {
      envioNuevo.current?.envio.soltar()
      envioNuevo.current = null
    },
    [],
  )

  const crear = (nuevo: NuevoPendiente, mensaje: () => string): boolean => {
    if (envioNuevo.current) return true
    const envio = enviarNueva(nuevo)
    if (!envio) return false
    const actual = { envio, tipo: nuevo.tipo }
    envioNuevo.current = actual
    setError(null)
    setGuardando(true)
    let reloj: ReturnType<typeof setTimeout> | undefined
    const limite = new Promise<{ tipo: 'pendiente' }>((resolver) => {
      reloj = setTimeout(() => resolver({ tipo: 'pendiente' }), ESPERA_DIALOGO_MS)
    })
    void Promise.race([envio.resultado, limite]).then((r) => {
      clearTimeout(reloj)
      if (envioNuevo.current !== actual) return // ya se cerró (con el aviso)
      envioNuevo.current = null
      if (r.tipo === 'enviado') {
        alGuardar(mensaje())
        alCerrar()
      } else if (r.tipo === 'devuelto') {
        setGuardando(false)
        setError(r.mensaje)
      } else {
        envio.soltar() // un 4xx posterior queda como rechazo, a la vista en «Por enviar»
        alGuardar(AVISO_POR_TIPO[nuevo.tipo])
        alCerrar()
      }
    })
    return true
  }

  return { guardando, error, crear, cerrar }
}
