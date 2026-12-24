import { actualizarObjetivo, borrarObjetivo, crearObjetivo, getImpactoBorradoObjetivo, getObjetivos } from '@/api/objetivos'
import { actualizarProyecto, borrarProyecto, crearProyecto, getImpactoBorradoProyecto, getProyectos } from '@/api/proyectos'
import type { NuevoPendiente } from '@/features/pendientes/tipos'
import type { Elecciones, ImpactoBorrado } from '@/types/impactoBorrado'
import type { Objetivo, ObjetivoRequest } from '@/types/objetivo'
import type { Proyecto, ProyectoRequest } from '@/types/proyecto'
import type { Estado } from '@/types/tarea'
import type { DefCategoria } from './borrado'
import { aRequestObjetivo, aRequestProyecto, requestObjetivoDe, requestProyectoDe, type ValoresItem } from './formulario'
import type { ItemJerarquico } from './tipos'
import { CLAVE_OBJETIVOS, CLAVE_PROYECTOS } from './useListasVinculo'

/**
 * Todo lo que distingue a proyectos de objetivos para las pantallas compartidas de `features/jerarquia/`:
 * qué función de `api/` llamar, la clave de la consulta y los textos. `T` es el ítem y `R` su cuerpo de POST/PUT.
 */
export interface ConfigJerarquia<T extends ItemJerarquico, R> {
  /** Clave de la lista completa; es la misma que usa el Cofre (comparten caché). */
  claveLista: readonly string[]
  rutaBase: string
  /** «Proyecto»: para frases con mayúscula inicial. */
  etiqueta: string
  singular: string
  plural: string
  /** Título de la página: «Proyectos». */
  titulo: string
  descripcion: string
  listar: () => Promise<T[]>
  crear: (request: R) => Promise<T>
  actualizar: (id: number, request: R) => Promise<T>
  /** Sin `elecciones` = DELETE sin parámetros (elemento sin hijos ni dependencias). */
  borrar: (id: number, elecciones?: Elecciones) => Promise<void>
  /** Vista previa del borrado con estas elecciones (solo lectura). */
  impactoBorrado: (id: number, elecciones: Elecciones) => Promise<ImpactoBorrado>
  /** Categorías sobre las que se elige al borrar, en el orden en que se muestran. */
  categoriasBorrado: readonly DefCategoria[]
  /** Cuerpo del formulario. `padreId`: `undefined` = sin tocar, `null` = sin padre, número = nuevo padre. */
  aRequest: (valores: Partial<ValoresItem>, original?: T, padreId?: number | null) => R
  /** Cuerpo del cambio rápido de estado: reenvía todo lo demás tal cual (el PUT reemplaza todo). */
  requestConEstado: (item: T, estado: Estado) => R
  /** El alta por la cola (S3a): el tipo de pendiente con su cuerpo. Aquí `R` es concreto y TypeScript comprueba la pareja. */
  aPendiente: (request: R) => NuevoPendiente
  textos: {
    cargando: string
    sinDatos: string
    sinCoincidencias: string
    /** «Subproyecto de»: va seguido del nombre del padre entre comillas angulares. */
    subDe: string
    /** «Proyecto principal»: detalle de un candidato a padre sin padre propio. */
    principal: string
    ocultoUno: string
    ocultoVarios: string
    /** Título de la sección de hijos directos del detalle: «Subproyectos». */
    hijos: string
    sinHijos: string
  }
}

export const CONFIG_PROYECTO: ConfigJerarquia<Proyecto, ProyectoRequest> = {
  claveLista: CLAVE_PROYECTOS,
  rutaBase: '/proyectos',
  etiqueta: 'Proyecto',
  singular: 'proyecto',
  plural: 'proyectos',
  titulo: 'Proyectos',
  descripcion: 'Tus proyectos, con sus subproyectos. Por defecto, los abiertos.',
  // Envuelta: como `queryFn`, TanStack le pasaría su contexto como `opciones`.
  listar: () => getProyectos(),
  crear: crearProyecto,
  actualizar: actualizarProyecto,
  borrar: borrarProyecto,
  impactoBorrado: getImpactoBorradoProyecto,
  categoriasBorrado: [
    { clave: 'subproyectos', etiqueta: 'Subproyectos', singular: 'subproyecto', plural: 'subproyectos', mover: 'Pasan al nivel superior', incluye: 'subproyectos' },
    { clave: 'tareas', etiqueta: 'Tareas', singular: 'tarea', plural: 'tareas', mover: 'Quedan sueltas', incluye: 'subtareas' },
    { clave: 'ideas', etiqueta: 'Ideas', singular: 'idea', plural: 'ideas', mover: 'Quedan sueltas' },
  ],
  aRequest: aRequestProyecto,
  requestConEstado: (p, estado) => requestProyectoDe(p, { estado }),
  aPendiente: (cuerpo) => ({ tipo: 'proyecto', cuerpo }),
  textos: {
    cargando: 'Cargando tus proyectos…',
    sinDatos: 'Aún no tienes proyectos.',
    sinCoincidencias: 'Ningún proyecto coincide con los filtros.',
    subDe: 'Subproyecto de',
    principal: 'Proyecto principal',
    ocultoUno: 'subproyecto oculto',
    ocultoVarios: 'subproyectos ocultos',
    hijos: 'Subproyectos',
    sinHijos: 'Este proyecto no tiene subproyectos.',
  },
}

export const CONFIG_OBJETIVO: ConfigJerarquia<Objetivo, ObjetivoRequest> = {
  claveLista: CLAVE_OBJETIVOS,
  rutaBase: '/objetivos',
  etiqueta: 'Objetivo',
  singular: 'objetivo',
  plural: 'objetivos',
  titulo: 'Objetivos',
  descripcion: 'Tus objetivos, con sus subobjetivos. Por defecto, los abiertos.',
  listar: () => getObjetivos(),
  crear: crearObjetivo,
  actualizar: actualizarObjetivo,
  borrar: borrarObjetivo,
  impactoBorrado: getImpactoBorradoObjetivo,
  categoriasBorrado: [
    { clave: 'subobjetivos', etiqueta: 'Subobjetivos', singular: 'subobjetivo', plural: 'subobjetivos', mover: 'Pasan al nivel superior', incluye: 'subobjetivos' },
    { clave: 'proyectos', etiqueta: 'Proyectos', singular: 'proyecto', plural: 'proyectos', mover: 'Quedan sin objetivo', incluye: 'subproyectos' },
    { clave: 'tareas', etiqueta: 'Tareas', singular: 'tarea', plural: 'tareas', mover: 'Quedan sueltas', incluye: 'subtareas' },
    { clave: 'ideas', etiqueta: 'Ideas', singular: 'idea', plural: 'ideas', mover: 'Quedan sueltas' },
  ],
  aRequest: aRequestObjetivo,
  requestConEstado: (o, estado) => requestObjetivoDe(o, { estado }),
  aPendiente: (cuerpo) => ({ tipo: 'objetivo', cuerpo }),
  textos: {
    cargando: 'Cargando tus objetivos…',
    sinDatos: 'Aún no tienes objetivos.',
    sinCoincidencias: 'Ningún objetivo coincide con los filtros.',
    subDe: 'Subobjetivo de',
    principal: 'Objetivo principal',
    ocultoUno: 'subobjetivo oculto',
    ocultoVarios: 'subobjetivos ocultos',
    hijos: 'Subobjetivos',
    sinHijos: 'Este objetivo no tiene subobjetivos.',
  },
}
