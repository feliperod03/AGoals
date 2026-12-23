import { ArrowLeft, CircleCheck, Lightbulb } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'

import { borrarIdea, concluirIdea, reabrirIdea } from '@/api/ideas'
import { Aviso } from '@/components/Aviso'
import { TextoAutoajustable } from '@/components/TextoAutoajustable'
import { Button } from '@/components/ui/button'
import { TACTIL } from '@/components/ui/tactil'
import { useMensajeTemporal } from '@/features/agenda/useMensajeTemporal'
import { FOCO } from '@/features/cofre/estilos'
import { CONFIG_OBJETIVO, CONFIG_PROYECTO } from '@/features/jerarquia/config'
import { useListaJerarquia } from '@/features/jerarquia/useListaJerarquia'
import { UMBRAL_SERVIDOR_DORMIDO_MS } from '@/features/sesion/PantallaCargando'
import { formatearFechaCorta, mensajeIdeaBorrada, mensajeIdeaConcluida, mensajeIdeaReabierta } from '@/lib/fechas'
import { cn } from '@/lib/utils'
import { conclusionEditableEn } from './campos'
import { BorrarIdeaDialog, type BorradoIdea } from './BorrarIdeaDialog'
import { ConcluirIdeaDialog, type ConcluirIdea } from './ConcluirIdeaDialog'
import { ConflictoBorrador } from './ConflictoBorrador'
import { EstadoGuardado } from './EstadoGuardado'
import { IdeaNoEncontrada } from './IdeaNoEncontrada'
import { MAX_TITULO, type TipoVinculoIdea } from './formulario'
import { MenuHojaIdea } from './MenuHojaIdea'
import { recordarIdeaAbierta } from './retornoLista'
import { useHojaIdea, type InicioHoja } from './useHojaIdea'
import { VinculoIdeaDialog } from './VinculoIdeaDialog'
import { textoVinculoDe } from './vinculo'
import { errorVisible } from '@/features/copia/estado'

const TEXTO_TITULO = 'w-full rounded-md bg-transparent px-1 py-1 font-serif text-2xl leading-tight text-tx outline-none placeholder:text-mut sm:text-3xl'
// Sin interlineado: la descripción usa el de sus renglones y la conclusión `leading-relaxed`.
const TEXTO_NOTAS = 'w-full rounded-md bg-transparent px-1 py-1 text-base text-tx outline-none placeholder:text-mut'
const ENLACE = cn('inline-flex items-center gap-1 rounded-sm text-sm underline', FOCO, TACTIL)

type Dialogo = 'vinculo' | 'concluir' | 'borrar' | null

function Cargando() {
  const [despertando, setDespertando] = useState(false)
  useEffect(() => {
    const id = setTimeout(() => setDespertando(true), UMBRAL_SERVIDOR_DORMIDO_MS)
    return () => clearTimeout(id)
  }, [])
  return (
    <div role="status" className="py-10 text-center text-sm text-mut">
      {despertando ? 'Despertando el servidor… La primera carga después de un rato puede tardar unos 20 segundos.' : 'Cargando…'}
    </div>
  )
}

/**
 * La hoja de una idea (`/ideas/:id`): título editable en el lugar, descripción como bloc de notas y guardado
 * automático (ver `autoguardado.ts`). En el celular ocupa toda la pantalla (`index.css` oculta la barra de navegación
 * mientras haya un `[data-hoja-idea]`); en el PC es una hoja centrada.
 */
export function HojaIdea({ inicio, usuarioId, claveHoja }: { inicio: InicioHoja; usuarioId: number; claveHoja?: string }) {
  const { controlador: ctl, estado } = useHojaIdea(inicio, usuarioId)
  // `null` en una idea nueva hasta que el POST la crea.
  const id = estado.id
  const esNueva = 'token' in inicio
  const proyectos = useListaJerarquia(CONFIG_PROYECTO)
  const objetivos = useListaJerarquia(CONFIG_OBJETIVO)
  const navigate = useNavigate()
  const ubicacion = useLocation()
  const confirmacion = useMensajeTemporal()
  const [dialogo, setDialogo] = useState<Dialogo>(null)
  const [errorAccion, setErrorAccion] = useState<string | null>(null)
  const [haciendo, setHaciendo] = useState(false)
  const descripcion = useRef<HTMLTextAreaElement>(null)

  // Al irse la hoja anota cuál era: la lista le devuelve el foco a esa fila si se vuelve con «Atrás».
  useEffect(() => {
    if (id === null) return
    return () => recordarIdeaAbierta(id)
  }, [id])

  // Al crearse la idea la URL pasa de /ideas/nueva a /ideas/<id> con `replace`. La `claveHoja` viaja en el estado para que
  // la página siga usando la MISMA hoja (sin desmontar: foco, cursor y teclado quedan). Solo si la hoja sigue abierta: si
  // ya saliste, el POST termina en segundo plano y no te mueve de página. Se conserva el resto del estado (`desdeLista`).
  const { state: estadoUrl, pathname } = ubicacion
  useEffect(() => {
    if (!esNueva || id === null || pathname !== '/ideas/nueva') return
    navigate(`/ideas/${id}`, { replace: true, state: { ...(estadoUrl as object | null), hojaDe: claveHoja } })
  }, [esNueva, id, pathname, estadoUrl, claveHoja, navigate])

  const { fase, base, local } = estado
  if (fase === 'cargando') return <Cargando />
  if (fase === 'errorCarga') {
    return (
      <section className="mx-auto max-w-xl py-10 text-center">
        <h1 data-foco-respaldo tabIndex={-1} className="text-2xl outline-none">
          No se pudo cargar la idea
        </h1>
        <p role="alert" className="mt-2 text-sm text-mut">
          {estado.mensajeError}
        </p>
        <Button className="mt-4" onClick={() => void ctl.reintentar()}>
          Reintentar
        </Button>
        <p className="mt-3">
          <Link to="/ideas" className={ENLACE}>
            Ir a Ideas
          </Link>
        </p>
      </section>
    )
  }
  if (!local) return fase === 'noExiste' ? <IdeaNoEncontrada /> : <Cargando />

  const desdeLista = (ubicacion.state as { desdeLista?: boolean } | null)?.desdeLista === true
  const editable = estado.editable
  const concluida = base?.estado === 'CONCLUIDA'
  const vinculoActual = {
    tipo: (local.proyectoId !== null ? 'proyecto' : local.objetivoId !== null ? 'objetivo' : 'ninguno') as TipoVinculoIdea,
    id: local.proyectoId ?? local.objetivoId,
  }

  // --- Acciones ------------------------------------------------------------------------------------
  async function concluirConfirmado(conclusion: string) {
    if (id === null) return
    setHaciendo(true)
    setErrorAccion(null)
    const r = await ctl.accionIdea(() => concluirIdea(id, conclusion))
    setHaciendo(false)
    if (r.ok) {
      setDialogo(null)
      confirmacion.mostrar(mensajeIdeaConcluida(r.valor.titulo))
    } else {
      setErrorAccion(r.mensaje)
      ctl.refrescarAlVolver() // un 409 es «ya estaba concluida en otro dispositivo»: se pone al día
    }
  }

  async function reabrir() {
    if (id === null) return
    const r = await ctl.accionIdea(() => reabrirIdea(id))
    if (r.ok) confirmacion.mostrar(mensajeIdeaReabierta(r.valor.titulo))
    else {
      confirmacion.mostrar(r.mensaje, { persistente: true })
      ctl.refrescarAlVolver()
    }
  }

  async function borrarConfirmado() {
    if (id === null) return
    setHaciendo(true)
    setErrorAccion(null)
    const titulo = base?.titulo ?? local?.titulo ?? ''
    const r = await ctl.borrar(() => borrarIdea(id))
    setHaciendo(false)
    if (r.ok) navigate('/ideas', { replace: true, state: { aviso: mensajeIdeaBorrada(titulo) } })
    else setErrorAccion(r.mensaje)
  }

  async function guardarComoNueva() {
    const nueva = await ctl.guardarComoNueva()
    if (nueva) navigate(`/ideas/${nueva.id}`, { replace: true })
  }

  const concluir: ConcluirIdea | null =
    dialogo === 'concluir' && base
      ? { idea: base, error: errorAccion, pendiente: haciendo, confirmar: (c) => void concluirConfirmado(c), cancelar: () => setDialogo(null) }
      : null
  const borrado: BorradoIdea | null =
    dialogo === 'borrar' && base
      ? { idea: base, error: errorAccion, pendiente: haciendo, confirmar: () => void borrarConfirmado(), cancelar: () => setDialogo(null) }
      : null

  const abrirDialogo = (d: Exclude<Dialogo, null>) => {
    setErrorAccion(null)
    setDialogo(d)
  }

  return (
    <div data-hoja-idea className="mx-auto w-full max-w-3xl">
      {/* Barra pegada arriba, debajo del aviso de vencidos (z-30) si lo hay. */}
      <div className="sticky top-[var(--alto-vencidos,0px)] z-20 -mx-4 mb-4 flex min-h-12 items-center gap-2 border-b border-line bg-bg px-4 md:-mx-10 md:px-10">
        <Link
          to="/ideas"
          onClick={(e) => {
            // Con «Atrás» la lista conserva filtros, búsqueda y scroll: se vuelve a la misma entrada del historial.
            if (desdeLista) {
              e.preventDefault()
              navigate(-1)
            }
          }}
          className={cn('inline-flex items-center gap-1 rounded-full px-2 text-sm font-medium', FOCO, TACTIL)}
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Ideas
        </Link>
        <div className="ml-auto flex items-center gap-2">
          <EstadoGuardado estado={estado} alReintentar={() => void ctl.reintentar()} />
          {base && (
            <MenuHojaIdea
              estado={base.estado}
              deshabilitado={!editable || estado.ocupada}
              alLigar={() => abrirDialogo('vinculo')}
              alConcluir={() => abrirDialogo('concluir')}
              alReabrir={() => void reabrir()}
              alBorrar={() => abrirDialogo('borrar')}
            />
          )}
        </div>
      </div>

      <Aviso
        mensaje={confirmacion.mensaje}
        saliendo={confirmacion.saliendo}
        persistente={confirmacion.persistente}
        alCerrar={confirmacion.cerrar}
        alPausar={confirmacion.pausar}
        alReanudar={confirmacion.reanudar}
      />

      {fase === 'error' && estado.mensajeError && (
        // El motivo también a la vista (el lector de pantalla ya lo recibe por la alerta oculta). Un 400 suele ser que el
        // proyecto u objetivo ligado se borró: con vínculo, se sugiere cambiarlo.
        <p data-motivo-guardado className="mb-3 text-xs text-mut">
          {estado.mensajeError}
          {(local.proyectoId !== null || local.objetivoId !== null) && ' Si dice que el proyecto u objetivo ya no existe, cámbialo en «Ligada a…».'}
        </p>
      )}

      {fase === 'noExiste' && (
        <section className="mb-4 flex flex-col gap-2 rounded-xl border border-alta px-4 py-3 text-sm">
          <p className="font-medium">Esta idea ya no existe (se borró en otro dispositivo).</p>
          <p className="text-mut">Lo que escribiste sigue aquí. Puedes guardarlo como una idea nueva.</p>
          {estado.mensajeError && <p role="alert">{estado.mensajeError}</p>}
          <div>
            <Button disabled={estado.guardandoComoNueva} onClick={() => void guardarComoNueva()}>
              {estado.guardandoComoNueva ? 'Guardando…' : 'Guardarla como idea nueva'}
            </Button>
          </div>
        </section>
      )}

      {fase === 'conflicto' && estado.conflicto && (
        <ConflictoBorrador conflicto={estado.conflicto} local={local} proyectos={proyectos.data} objetivos={objetivos.data} alElegir={(e) => ctl.resolverConflicto(e)} />
      )}

      <article className="rounded-card bg-card p-4 shadow-card max-md:bg-transparent max-md:p-0 max-md:shadow-none sm:p-6">
        <TextoAutoajustable
          id="hoja-titulo"
          aria-label="Título"
          aria-describedby={estado.tituloVacio ? 'hoja-titulo-aviso' : undefined}
          placeholder="Título"
          className={TEXTO_TITULO}
          maxLength={MAX_TITULO}
          readOnly={!editable}
          autoFocus={esNueva}
          value={local.titulo}
          onChange={(v) => ctl.editar({ titulo: v.replace(/\s*[\r\n]+\s*/g, ' ') })}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              descripcion.current?.focus()
            }
          }}
        />
        {estado.tituloVacio && base && (
          <p id="hoja-titulo-aviso" className="px-1 text-xs text-tx">
            El título no puede quedar vacío: se conserva «{base?.titulo}».
          </p>
        )}
        {local.titulo.length >= MAX_TITULO - 20 && (
          <p className="px-1 text-xs text-mut">
            {local.titulo.length}/{MAX_TITULO}
          </p>
        )}

        {id !== null && (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-xs text-mut">
          {base && (
            <span className="inline-flex items-center gap-1">
              {concluida ? <CircleCheck className="size-4 text-mut" aria-hidden="true" /> : <Lightbulb className="size-4 text-gold" aria-hidden="true" />}
              {concluida ? 'Concluida' : 'Planteada'}
            </span>
          )}
          <span>{textoVinculoDe(local.proyectoId, local.objetivoId, proyectos.data, objetivos.data)}</span>
          {base && <span>Creada el {formatearFechaCorta(base.fechaCreacion)}</span>}
          {concluida && base?.fechaCierre && <span>Cerrada el {formatearFechaCorta(base.fechaCierre)}</span>}
        </div>
        )}

        <div className="mt-4">
          <TextoAutoajustable
            ref={descripcion}
            id="hoja-descripcion"
            aria-label="Descripción"
            placeholder="Escribe lo que se te ocurre…"
            // V1: renglones de bloc (ver `renglones` en index.css). El interlineado va con `leading-` para que gane a `text-base`.
            className={cn(TEXTO_NOTAS, 'renglones leading-(--renglon)')}
            readOnly={!editable}
            value={local.descripcion}
            onChange={(v) => ctl.editar({ descripcion: v })}
          />
        </div>
      </article>

      {base && conclusionEditableEn(base) && (
        <section className="mt-4 rounded-card bg-muted p-4 sm:p-6">
          <h2 id="hoja-conclusion-titulo" className="text-sm font-medium">
            {concluida ? 'Conclusión' : 'Conclusión anterior'}
          </h2>
          <TextoAutoajustable
            id="hoja-conclusion"
            aria-labelledby="hoja-conclusion-titulo"
            placeholder="Cómo terminó esta idea…"
            className={cn(TEXTO_NOTAS, 'mt-1 leading-relaxed')}
            readOnly={!editable}
            value={local.conclusion}
            onChange={(v) => ctl.editar({ conclusion: v })}
          />
        </section>
      )}

      {estado.sinCopia && <p className="mt-3 text-xs text-mut">No se pudo guardar una copia en este dispositivo: si se corta la conexión, lo escrito podría perderse.</p>}

      <VinculoIdeaDialog
        abierto={dialogo === 'vinculo'}
        actual={vinculoActual}
        proyectos={{ lista: proyectos.data, error: errorVisible(proyectos) !== null }}
        objetivos={{ lista: objetivos.data, error: errorVisible(objetivos) !== null }}
        alCerrar={() => setDialogo(null)}
        alGuardar={(tipo, vinculoId) => {
          setDialogo(null)
          void ctl.cambiarVinculo(tipo === 'proyecto' ? vinculoId : null, tipo === 'objetivo' ? vinculoId : null)
        }}
      />
      <ConcluirIdeaDialog concluir={concluir} />
      <BorrarIdeaDialog borrado={borrado} />
    </div>
  )
}
