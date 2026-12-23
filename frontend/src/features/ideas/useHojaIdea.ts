import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'

import { actualizarIdea, crearIdea, getIdea, getIdeas } from '@/api/ideas'
import { atribuir, leerAtribuidos } from '@/features/pendientes/almacen'
import { encolar, TIEMPO_MAXIMO_POST_MS } from '@/features/pendientes/cola'
import { buscarCreado } from '@/features/pendientes/conciliar'
import { INTERVALO_PENDIENTES_MS } from '@/features/pendientes/textos'
import { hayConexion, suscribirConexion } from '@/features/sesion/conexion'
import { CLAVE_SESION } from '@/features/sesion/limpiar'
import { usuarioConfirmadoEn } from '@/features/sesion/useSesion'
import { sostenerCandado } from '@/lib/candados'
import { aIsoConDesfase } from '@/lib/fechas'
import type { Idea } from '@/types/idea'
import type { Usuario } from '@/types/usuario'
import { crearAutoguardadoNuevo, obtenerAutoguardado, type Autoguardado, type Dependencias, type EstadoHoja } from './autoguardado'
import { borrarBorrador, claveDeNueva, escribirBorrador, leerBorrador } from './borrador'
import { candadoDeNueva, soltarReserva } from './reservas'
import { CLAVE_IDEAS } from './useIdeas'

/**
 * S2: un cambio puesto a mano conserva la fecha que tenía la lista. Lo demás sigue siendo de entonces (no se le pone
 * fecha nueva a toda la lista); el volcado de la copia lo lleva igual al disco.
 */
function conFechaDeLaLista(queryClient: QueryClient) {
  const estado = queryClient.getQueryState(CLAVE_IDEAS)
  // También un 0 (copia con fecha futura, ver `hidratar`): sigue contando como vieja.
  return estado?.data !== undefined ? { updatedAt: estado.dataUpdatedAt } : undefined
}

/**
 * Cambia la lista en caché a mano (S2). Si la lista se está pidiendo (p. ej. `MantenerCopia`), esa respuesta trae la
 * foto de ANTES del cambio: se cancela antes de poner el dato y la lista queda invalidada sin refrescarla aquí
 * (`MantenerCopia` la trae a los 3 s). El orden importa: el revert de `cancelQueries` es síncrono, así que ocurre antes
 * del `setQueryData` y no lo deshace.
 */
function cambiarLista(queryClient: QueryClient, cambio: (lista: Idea[] | undefined) => Idea[] | undefined) {
  const enVuelo = queryClient.getQueryState(CLAVE_IDEAS)?.fetchStatus === 'fetching'
  if (enVuelo) void queryClient.cancelQueries({ queryKey: CLAVE_IDEAS, exact: true })
  queryClient.setQueryData<Idea[]>(CLAVE_IDEAS, cambio, conFechaDeLaLista(queryClient))
  if (enVuelo) void queryClient.invalidateQueries({ queryKey: CLAVE_IDEAS, exact: true, refetchType: 'none' })
}

/** Pone la idea confirmada en la lista en caché (si la lista está cargada), sin pedir nada al servidor. */
function ponerEnLista(queryClient: QueryClient, idea: Idea) {
  cambiarLista(queryClient, (lista) => {
    if (!lista) return undefined
    return lista.some((i) => i.id === idea.id) ? lista.map((i) => (i.id === idea.id ? idea : i)) : [...lista, idea]
  })
}

/**
 * Con la hoja ya cerrada, un GET de `useIdeas` que salió antes del guardado puede llegar después y pisar lo que se
 * acaba de poner en la caché (A2): se cancela la consulta en curso y se invalida UNA vez. Con la hoja abierta no se
 * invalida nada: la lista no está montada y se pone al día sola al volver.
 */
async function refrescarLista(queryClient: QueryClient) {
  await queryClient.cancelQueries({ queryKey: CLAVE_IDEAS })
  await queryClient.invalidateQueries({ queryKey: CLAVE_IDEAS })
}

/** Lo que el controlador le dice a la lista en caché. Una respuesta que llega después de cambiar de cuenta no toca la caché de la cuenta nueva. */
function avisosALista(queryClient: QueryClient, usuarioId: number): Pick<Dependencias, 'alGuardar' | 'alActualizar' | 'alBorrar'> {
  const esElMismoUsuario = () => queryClient.getQueryData<Usuario | null>(CLAVE_SESION)?.id === usuarioId
  return {
    alGuardar: (idea, desmontada) => {
      if (!esElMismoUsuario()) return
      ponerEnLista(queryClient, idea)
      if (desmontada) void refrescarLista(queryClient)
    },
    alActualizar: (idea) => {
      if (esElMismoUsuario()) ponerEnLista(queryClient, idea)
    },
    alBorrar: (borrada, desmontada) => {
      if (!esElMismoUsuario()) return
      cambiarLista(queryClient, (lista) => lista?.filter((i) => i.id !== borrada))
      if (desmontada) void refrescarLista(queryClient)
    },
  }
}

/** Las dependencias reales del controlador: la API, el borrador local y la caché de la lista de ideas. */
export function dependenciasReales(queryClient: QueryClient, usuarioId: number, id: number): Dependencias {
  return {
    api: { getIdea, actualizarIdea, crearIdea },
    ideaInicial: queryClient.getQueryData<Idea[]>(CLAVE_IDEAS)?.find((i) => i.id === id) ?? null,
    leerBorrador: () => leerBorrador(usuarioId, id),
    escribirBorrador: (base, local, enviado) => escribirBorrador(usuarioId, id, base, local, enviado),
    borrarBorrador: () => borrarBorrador(usuarioId, id),
    ...avisosALista(queryClient, usuarioId),
  }
}

/**
 * Las de una idea NUEVA: el borrador vive en `nueva-<token>` hasta que el servidor da el id; desde entonces, en el id.
 * S1b: el token es también el id del elemento en la cola de pendientes (un solo dueño: la hoja o la cola). Todo va con
 * el usuario de la hoja, aunque la sesión ya haya cambiado.
 */
export function dependenciasNuevas(queryClient: QueryClient, usuarioId: number, token: string): Dependencias {
  let id: number | null = null
  const clave = () => id ?? claveDeNueva(token)
  const opciones = { tiempoMaximoMs: TIEMPO_MAXIMO_POST_MS }
  return {
    // Con tiempo máximo: un POST colgado no puede retener la hoja (ni impedir que ceda a la cola) para siempre.
    api: { getIdea, actualizarIdea, crearIdea: (r) => crearIdea(r, opciones) },
    ideaInicial: null,
    leerBorrador: () => leerBorrador(usuarioId, clave()),
    escribirBorrador: (base, local, enviado, intento) => escribirBorrador(usuarioId, clave(), base, local, enviado, new Date(), intento ?? null),
    borrarBorrador: () => borrarBorrador(usuarioId, clave()),
    alCreada: (idea) => {
      borrarBorrador(usuarioId, claveDeNueva(token))
      id = idea.id
    },
    sesionConfirmada: () => usuarioConfirmadoEn(queryClient) === usuarioId,
    // La misma conciliación que la cola: misma idea, creada desde el intento, y que no sea de otro elemento.
    conciliar: async (intento) => {
      const lista = await getIdeas(opciones)
      const deOtros = new Set(
        leerAtribuidos(usuarioId, new Date())
          .filter((a) => a.tipo === 'idea' && a.idElemento !== token)
          .map((a) => a.idServidor),
      )
      const hallado = buscarCreado('idea', intento, lista, deOtros)
      return hallado ? (lista.find((i) => i.id === hallado.id) ?? null) : null
    },
    atribuir: (idServidor) => {
      const ahora = new Date()
      atribuir(usuarioId, { tipo: 'idea', idServidor, idElemento: token, en: aIsoConDesfase(ahora) }, ahora)
    },
    traspasar: ({ cuerpo, intento, rechazo }) => encolar(usuarioId, { tipo: 'idea', cuerpo }, { id: token, intento, rechazo }) !== null,
    candado: () => sostenerCandado(candadoDeNueva(usuarioId, token)),
    ...avisosALista(queryClient, usuarioId),
  }
}

/**
 * Conecta la hoja de una idea con su controlador de autoguardado (que vive fuera de React) y con los eventos de la
 * página: a segundo plano o al irse, la copia local y lo pendiente salen ya; al volver a primer plano se comprueba
 * la versión del servidor; al volver la conexión se reintenta; y con cambios sin confirmar el PC pregunta antes de
 * cerrar o recargar (en la PWA de Android `beforeunload` no es fiable: ahí vale el borrador).
 */
export type InicioHoja = { id: number } | { token: string }

export function useHojaIdea(inicio: InicioHoja, usuarioId: number): { controlador: Autoguardado; estado: EstadoHoja } {
  const queryClient = useQueryClient()
  const token = 'token' in inicio ? inicio.token : null
  const id = 'id' in inicio ? inicio.id : null
  // Una hoja nueva crea su controlador UNA vez por montaje: sigue siendo el mismo cuando la URL pasa a /ideas/<id>.
  const [deNueva] = useState(() => (token !== null ? crearAutoguardadoNuevo(usuarioId, token, dependenciasNuevas(queryClient, usuarioId, token)) : null))
  const controlador = useMemo(
    () => deNueva ?? obtenerAutoguardado(usuarioId, id as number, () => dependenciasReales(queryClient, usuarioId, id as number)),
    [deNueva, queryClient, usuarioId, id],
  )

  useEffect(() => {
    const desconectar = controlador.conectar()
    // La hoja ya pidió su candado: si venía de «Seguir escribiendo», la reserva del token ya no hace falta.
    if (token !== null) soltarReserva(usuarioId, token)
    return desconectar
  }, [controlador, token, usuarioId])

  // S1b, solo mientras sea una idea NUEVA (las que ya existen no cambian): reintenta al volver la conexión según las
  // peticiones (no solo `online`) y al confirmarse la sesión de este usuario.
  useEffect(() => {
    const esNueva = () => controlador.leer().id === null
    const bajaConexion = suscribirConexion(() => {
      if (hayConexion() && esNueva()) controlador.alReconectar()
    })
    let confirmada = usuarioConfirmadoEn(queryClient) === usuarioId
    const bajaSesion = queryClient.getQueryCache().subscribe(() => {
      const ahora = usuarioConfirmadoEn(queryClient) === usuarioId
      if (ahora && !confirmada) queueMicrotask(() => esNueva() && controlador.alReconectar())
      confirmada = ahora
    })
    return () => {
      bajaConexion()
      bajaSesion()
    }
  }, [controlador, queryClient, usuarioId])

  useEffect(() => {
    const alCambiarVisibilidad = () => {
      if (document.visibilityState === 'hidden') controlador.alOcultarse()
      else controlador.refrescarAlVolver()
    }
    const alIrse = () => controlador.alOcultarse()
    const alVolverLaRed = () => controlador.alReconectar()
    const preguntar = (e: BeforeUnloadEvent) => {
      if (!controlador.leer().pendiente) return
      e.preventDefault()
      e.returnValue = ''
    }
    document.addEventListener('visibilitychange', alCambiarVisibilidad)
    window.addEventListener('pagehide', alIrse)
    window.addEventListener('online', alVolverLaRed)
    window.addEventListener('beforeunload', preguntar)
    return () => {
      document.removeEventListener('visibilitychange', alCambiarVisibilidad)
      window.removeEventListener('pagehide', alIrse)
      window.removeEventListener('online', alVolverLaRed)
      window.removeEventListener('beforeunload', preguntar)
    }
  }, [controlador])

  const estado = useSyncExternalStore(controlador.suscribir, controlador.leer)

  // «Guardada en este dispositivo · se enviará sola» tiene que ser verdad también con la hoja abierta y sin escribir
  // (un 5xx o un tiempo vencido con conexión no dispara nada más): cada 30 s, con la página visible, reintenta (el
  // controlador concilia antes de repetir). Con la sesión sin confirmar, ese tic pide `/yo`; al confirmarse, reintenta.
  const fase = estado.fase
  useEffect(() => {
    if (fase !== 'enDispositivo') return
    const reloj = setInterval(() => {
      if (document.visibilityState !== 'visible') return
      if (usuarioConfirmadoEn(queryClient) !== usuarioId) void queryClient.refetchQueries({ queryKey: CLAVE_SESION, exact: true }, { cancelRefetch: false })
      else void controlador.reintentar()
    }, INTERVALO_PENDIENTES_MS)
    return () => clearInterval(reloj)
  }, [fase, controlador, queryClient, usuarioId])

  return { controlador, estado }
}
