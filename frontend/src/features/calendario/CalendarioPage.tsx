import { useEffect, useId, useMemo, useRef } from 'react'

import { Aviso } from '@/components/Aviso'
import { ErrorEnLinea } from '@/components/Tarjeta'
import { useAhora } from '@/features/agenda/useAhora'
import { useMensajeTemporal } from '@/features/agenda/useMensajeTemporal'
import { useTodasLasTareas } from '@/features/agenda/useTodasLasTareas'
import { DialogosEvento } from '@/features/eventos/DialogosEvento'
import { valoresParaHueco, valoresParaNuevo, valoresTodoElDia } from '@/features/eventos/formularioEvento'
import { useAccionesEvento } from '@/features/eventos/useAccionesEvento'
import { diasDeLaSemana, formatearMes, formatearRangoSemana, mesDe, partesLocales, rangoDeFechas, sumarDias, sumarMeses } from '@/lib/fechas'
import type { Evento } from '@/types/evento'
import { diasDeLaCuadricula, elementosPorDia } from './calendario'
import { CuadriculaMes } from './CuadriculaMes'
import { DetalleDia } from './DetalleDia'
import { EncabezadoCalendario } from './EncabezadoCalendario'
import { useDeslizar, type Sentido } from './useDeslizar'
import { useEntradaCalendario } from './useEntradaCalendario'
import { useEstadoCalendario } from './useEstadoCalendario'
import { useEventosEnRango } from './useEventosEnRango'
import { VistaSemana } from './VistaSemana'
import { errorVisible, MENSAJE_NO_ESTA } from '@/features/copia/estado'

/**
 * Calendario: vista mensual (9a: cuadrícula lunes a domingo con panel de detalle) y semanal (9b: eje de horas y siete
 * columnas), con la vista y el día en la URL. Eventos y tareas se piden por separado: si una fuente falla, la otra se
 * sigue viendo y el error sale en línea. Un solo `useEventosEnRango` para las dos vistas, así `keepPreviousData`
 * también evita el parpadeo al cambiar de vista.
 *
 * 9c: crear, editar y borrar eventos. «Nuevo evento» crea en el día seleccionado; las filas del panel, los bloques y
 * los chips de la semana abren la edición. Tras crear, el calendario va al día de inicio del evento (replace si ya se
 * ve, push si no); editar solo navega si el evento queda fuera del mes o la semana que se ve (H-34). Crear no depende
 * de que la lista de eventos haya cargado.
 */
export function CalendarioPage() {
  const { ahora, hoy } = useAhora()
  const estado = useEstadoCalendario(hoy)
  const { vista, mes, dia, lunes } = estado
  const idTitulo = useId()
  const confirmacion = useMensajeTemporal()
  const botonNuevo = useRef<HTMLButtonElement>(null)
  const panelDetalle = useRef<HTMLElement>(null)
  const tituloRef = useRef<HTMLHeadingElement>(null)
  const zona = useRef<HTMLDivElement>(null)
  useEntradaCalendario(zona, vista, vista === 'semana' ? lunes : mes)

  const dias = useMemo(() => (vista === 'semana' ? diasDeLaSemana(lunes) : diasDeLaCuadricula(mes)), [vista, lunes, mes])
  const rango = rangoDeFechas(dias[0] as string, dias[dias.length - 1] as string)
  const eventos = useEventosEnRango(rango)
  const tareas = useTodasLasTareas()

  // S2: con datos y sin conexión no se muestra el error (lo dice la franja); sin datos, una sola vez «no está aquí».
  const erroresDeCarga = [
    ...new Set(
      [
        { error: errorVisible(eventos), que: 'los eventos' },
        { error: errorVisible(tareas), que: 'las tareas' },
      ].flatMap(({ error, que }) => (error ? [error.message === MENSAJE_NO_ESTA ? error.message : `No se pudieron cargar ${que}: ${error.message}`] : [])),
    ),
  ]

  const porDia = useMemo(() => elementosPorDia(dias, eventos.data ?? [], tareas.data ?? []), [dias, eventos.data, tareas.data])

  /*
    «A la vista» (H-34): en la semana, sus 7 días; en el mes, el MES mostrado (no los días grises de otro mes que la
    cuadrícula también dibuja). Un evento en un día gris cambia de mes, igual que uno en otro mes cualquiera. Un clic en
    un día gris de la cuadrícula, en cambio, sigue seleccionándolo sin cambiar de mes (eso es intencional).
  */
  const estaALaVista = (fecha: string) => (vista === 'semana' ? dias.includes(fecha) : mesDe(fecha) === mes)
  function irAlDiaDe(evento: Evento) {
    const inicio = partesLocales(evento.fechaHoraInicio).fecha
    if (estaALaVista(inicio)) estado.seleccionarDia(inicio)
    else estado.saltarADia(inicio)
  }
  /** Tras editar: solo navega si el evento quedó fuera de lo que se ve; si sigue a la vista, la página no se mueve. */
  function irSiQuedoFuera(evento: Evento) {
    const inicio = partesLocales(evento.fechaHoraInicio).fecha
    if (!estaALaVista(inicio)) estado.saltarADia(inicio)
  }

  /*
    M1b (H-42): debajo de md la barra inferior de navegación (fixed) tapa el pie de la ventana, y `nearest` no la cuenta:
    el panel «se veía» pero sus últimas filas quedaban detrás. Por eso el panel lleva `scroll-margin-bottom` = alto de la
    barra + zona segura (también lo mueve el toque: `event.detail` es 1 con un toque, no hizo falta tocar `CeldaDia`).
    Con el panel debajo de la cuadrícula, un clic en un día no mostraría nada sin hacer scroll. `nearest` mueve lo
    justo para que se vea el panel (la cuadrícula sigue asomando) y no hace nada si ya se ve, p. ej. con el panel al
    lado. Respeta `prefers-reduced-motion`. Solo lo pide el clic de mouse, no el teclado. Si el día cambia, el scroll se
    hace DESPUÉS de que el panel muestre el día nuevo (su alto puede cambiar y el destino con él).
  */
  const scrollPendiente = useRef(false)
  function scrollAlPanel() {
    const sinMovimiento = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    panelDetalle.current?.scrollIntoView?.({ block: 'nearest', behavior: sinMovimiento ? 'auto' : 'smooth' })
  }
  function alClicDia(fecha: string) {
    if (fecha === dia) scrollAlPanel()
    else scrollPendiente.current = true
  }
  useEffect(() => {
    if (!scrollPendiente.current) return
    scrollPendiente.current = false
    scrollAlPanel()
  }, [dia])

  /*
    D1 (C1): ‹ › y el gesto de deslizar comparten estas dos funciones, así que la navegación (push) es la misma.
    D8: SOLO el gesto lleva primero el título a la vista, y ANTES de navegar: con la página bajada el título queda fuera
    y no se sabría a qué mes o semana se llegó. `nearest` no mueve nada si ya se ve; el título lleva `scroll-margin-top`
    con el banner de vencidos. En la grilla semanal el desplazamiento de H-30 corre después (efecto del render nuevo) y manda.
  */
  const irAnterior = () => (vista === 'semana' ? estado.irASemana(sumarDias(dia, -7)) : estado.irAMes(sumarMeses(mes, -1)))
  const irSiguiente = () => (vista === 'semana' ? estado.irASemana(sumarDias(dia, 7)) : estado.irAMes(sumarMeses(mes, 1)))
  const deslizar = useDeslizar((sentido: Sentido) => {
    tituloRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'auto' })
    if (sentido === 'siguiente') irSiguiente()
    else irAnterior()
  })

  const acciones = useAccionesEvento({ alMensaje: confirmacion.mostrar, alCrear: irAlDiaDe, alGuardar: irSiQuedoFuera })
  const crearEnDia = (fecha: string) => acciones.abrirCrear(valoresParaNuevo(fecha, hoy, ahora))
  const crearEnHueco = (fecha: string, minutos: number | null) =>
    acciones.abrirCrear(minutos === null ? valoresTodoElDia(fecha) : valoresParaHueco(fecha, minutos))

  return (
    <div>
      <EncabezadoCalendario
        titulo={vista === 'semana' ? formatearRangoSemana(lunes) : formatearMes(mes)}
        idTitulo={idTitulo}
        vista={vista}
        cargando={eventos.isFetching || tareas.isFetching}
        alCambiarVista={estado.cambiarVista}
        tituloRef={tituloRef}
        alAnterior={irAnterior}
        alSiguiente={irSiguiente}
        alHoy={estado.irAHoy}
        alNuevoEvento={() => crearEnDia(dia)}
        botonNuevoRef={botonNuevo}
      />
      <Aviso
        mensaje={confirmacion.mensaje}
        saliendo={confirmacion.saliendo}
        persistente={confirmacion.persistente}
        alCerrar={confirmacion.cerrar}
        alPausar={confirmacion.pausar}
        alReanudar={confirmacion.reanudar}
      />

      {erroresDeCarga.length > 0 && (
        <div className="mb-4 flex flex-col gap-2">
          {erroresDeCarga.map((mensaje) => (
            <ErrorEnLinea key={mensaje} mensaje={mensaje} />
          ))}
        </div>
      )}

      {vista === 'semana' ? (
        // Sin `overflow` en este envoltorio: rompería los encabezados sticky de la grilla.
        <div ref={zona} {...deslizar} className="touch-pan-y touch-pinch-zoom">
          <VistaSemana
            dias={dias}
            dia={dia}
            hoy={hoy}
            ahora={ahora}
            elementosPorDia={porDia}
            etiquetadaPor={idTitulo}
            alSeleccionar={estado.seleccionarDia}
            alSaltar={estado.saltarADia}
            alAbrirEvento={acciones.abrirEditar}
            alCrearEnHueco={crearEnHueco}
            listo={!eventos.isPending && !eventos.isPlaceholderData && !tareas.isPending}
          />
        </div>
      ) : (
        /*
          Disposición sin JS con un container query sobre el ancho del contenido. 1224 px = 900 (base de la cuadrícula)
          + 24 (separación) + 300 (base del panel): desde ahí el panel va al lado (~1544 px de ventana); por debajo se
          apila y ocupa todo el ancho bajo la cuadrícula, para que la cuadrícula conserve celdas anchas.
        */
        <div className="@container">
          <div className="flex flex-col gap-6 @min-[1224px]:flex-row @min-[1224px]:items-start">
            <div ref={zona} {...deslizar} className="min-w-0 touch-pan-y touch-pinch-zoom @min-[1224px]:flex-[1_1_900px]">
              <CuadriculaMes
                mes={mes}
                hoy={hoy}
                dia={dia}
                elementosPorDia={porDia}
                etiquetadaPor={idTitulo}
                alSeleccionar={estado.seleccionarDia}
                alSaltar={estado.saltarADia}
                alAbrirEvento={acciones.abrirEditar}
                alClicDia={alClicDia}
              />
            </div>
            <aside ref={panelDetalle} aria-label="Detalle del día" className="scroll-mb-4 max-md:scroll-mb-[calc(var(--alto-nav-movil)+env(safe-area-inset-bottom)+1rem)] min-w-0 @min-[1224px]:max-w-[380px] @min-[1224px]:flex-[1_1_300px]">
              <DetalleDia
                fecha={dia}
                hoy={hoy}
                elementos={porDia.get(dia) ?? []}
                alAbrirEvento={acciones.abrirEditar}
                alAgregarEvento={crearEnDia}
              />
            </aside>
          </div>
        </div>
      )}

      <DialogosEvento acciones={acciones} focoAlternativo={botonNuevo} />
    </div>
  )
}
