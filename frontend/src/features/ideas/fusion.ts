import type { IdeaRequest } from '@/types/idea'
import { tituloValido, type CamposIdea } from './campos'
import { MAX_TITULO } from './formulario'

// Fusión a tres bandas por campo: `ancestro` = lo que había en el servidor cuando se empezó a escribir, `local` = lo
// escrito, `servidor` = lo que hay ahora. Sin fecha de modificación en el backend no se puede decidir «gana el más
// reciente»: si el MISMO campo cambió en los dos lados, hay conflicto y elige la persona.

export type CampoEnConflicto = 'titulo' | 'descripcion' | 'conclusion' | 'vinculo'

export interface Conflicto {
  campo: CampoEnConflicto
  local: CamposIdea
  servidor: CamposIdea
}

export interface ResultadoFusion {
  /** Lo que queda en pantalla: lo escrito donde solo cambió la persona, lo del servidor donde solo cambió el servidor. */
  fusion: CamposIdea
  conflictos: CampoEnConflicto[]
}

const mismoVinculo = (a: CamposIdea, b: CamposIdea) => a.proyectoId === b.proyectoId && a.objetivoId === b.objetivoId

export function fusionar(ancestro: CamposIdea, local: CamposIdea, servidor: CamposIdea): ResultadoFusion {
  const fusion: CamposIdea = { ...local }
  const conflictos: CampoEnConflicto[] = []

  // Cada campo: (cambió la persona?, cambió el servidor?, ¿terminaron iguales?).
  const decidir = (campo: CampoEnConflicto, localCambio: boolean, servidorCambio: boolean, iguales: boolean, tomarServidor: () => void) => {
    if (!servidorCambio || iguales) return
    if (!localCambio) tomarServidor()
    else conflictos.push(campo)
  }

  // Un título vacío o demasiado largo no es una edición: se conserva el escrito en pantalla y se guardará el último válido.
  const tituloLocalEdit = tituloValido(local.titulo) && local.titulo.trim() !== ancestro.titulo.trim()
  decidir('titulo', tituloLocalEdit, servidor.titulo.trim() !== ancestro.titulo.trim(), local.titulo.trim() === servidor.titulo.trim(), () => {
    fusion.titulo = servidor.titulo
  })
  if (!tituloValido(local.titulo)) fusion.titulo = local.titulo

  decidir('descripcion', local.descripcion !== ancestro.descripcion, servidor.descripcion !== ancestro.descripcion, local.descripcion === servidor.descripcion, () => {
    fusion.descripcion = servidor.descripcion
  })
  decidir('conclusion', local.conclusion.trim() !== ancestro.conclusion.trim(), servidor.conclusion.trim() !== ancestro.conclusion.trim(), local.conclusion.trim() === servidor.conclusion.trim(), () => {
    fusion.conclusion = servidor.conclusion
  })
  decidir('vinculo', !mismoVinculo(local, ancestro), !mismoVinculo(servidor, ancestro), mismoVinculo(local, servidor), () => {
    fusion.proyectoId = servidor.proyectoId
    fusion.objetivoId = servidor.objetivoId
  })
  return { fusion, conflictos }
}

/** Resuelve un conflicto a favor del servidor: esos campos toman su valor. */
export function tomarDelServidor(local: CamposIdea, servidor: CamposIdea, campos: CampoEnConflicto[]): CamposIdea {
  const r = { ...local }
  for (const c of campos) {
    if (c === 'vinculo') {
      r.proyectoId = servidor.proyectoId
      r.objetivoId = servidor.objetivoId
    } else r[c] = servidor[c]
  }
  return r
}


/**
 * Título para una idea que se guarda sin él (se usa en «Guardarla como idea nueva» y, en la tanda B, al salir de una
 * idea nueva con solo descripción): la primera línea con texto, de hasta 200 caracteres.
 */
export function tituloDerivado(descripcion: string): string {
  const linea = descripcion.split('\n').map((l) => l.trim()).find((l) => l !== '')
  if (!linea) return 'Idea sin título'
  if (linea.length <= MAX_TITULO) return linea
  const corte = linea.slice(0, MAX_TITULO)
  const espacio = corte.lastIndexOf(' ')
  return (espacio > MAX_TITULO / 2 ? corte.slice(0, espacio) : corte).trim()
}

/**
 * Cuerpo del POST de una idea NUEVA con lo escrito: el título (o, con `derivar`, el derivado de la descripción si falta)
 * y la descripción tal cual (solo espacios = sin descripción). Una idea nueva nace sin vínculo ni conclusión. `null`
 * sin título válido y sin `derivar`.
 */
export function cuerpoDeIdeaNueva(local: CamposIdea, derivar: boolean): IdeaRequest | null {
  let titulo: string
  if (tituloValido(local.titulo)) titulo = local.titulo.trim()
  else if (derivar) titulo = tituloDerivado(local.descripcion)
  else return null
  return { titulo, descripcion: local.descripcion.trim() === '' ? null : local.descripcion, proyectoId: null, objetivoId: null, conclusion: null }
}

/** ¿Hay algo escrito en una idea nueva? (Una hoja vacía no deja nada.) */
export const hayContenidoNuevo = (local: CamposIdea) => local.titulo.trim() !== '' || local.descripcion.trim() !== ''
