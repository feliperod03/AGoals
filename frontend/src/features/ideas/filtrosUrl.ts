import { FILTROS_POR_DEFECTO, type FiltroEstadoIdea, type FiltroVinculoIdea, type FiltrosIdeas } from './filtros'

// Filtros y búsqueda de /ideas en la URL (H-26): recargar o volver con «Atrás» deja la misma vista.
//   ?estado=concluidas|todas        (planteadas es el valor por defecto y no se escribe)
//   ?vinculo=sueltas|proyecto|objetivo   (cualquiera de ese tipo)
//   ?proyecto=N | ?objetivo=N        (uno concreto; el enlace «Ver todas» del detalle usa solo este)
//   ?q=texto
// Compatibilidad: `?proyecto=N` u `?objetivo=N` SIN `estado` significa «Todas» (el detalle muestra planteadas y concluidas).

const ENTERO = /^\d+$/
const ESTADOS: readonly FiltroEstadoIdea[] = ['planteadas', 'concluidas', 'todas']

export function filtrosDesdeQuery(params: URLSearchParams): FiltrosIdeas {
  const busqueda = params.get('q') ?? ''
  const proyecto = params.get('proyecto')
  const objetivo = params.get('objetivo')
  const estadoParam = params.get('estado')
  const estadoExplicito = ESTADOS.find((e) => e === estadoParam)

  // Proyecto y objetivo a la vez (una idea no puede tener los dos) o un id inválido: sin vínculo.
  let vinculo: FiltroVinculoIdea = FILTROS_POR_DEFECTO.vinculo
  let concreto = false
  if ((proyecto !== null) !== (objetivo !== null)) {
    const valor = proyecto ?? objetivo ?? ''
    if (ENTERO.test(valor)) {
      vinculo = { tipo: proyecto !== null ? 'proyecto' : 'objetivo', id: Number(valor) }
      concreto = true
    }
  } else if (proyecto === null) {
    const tipo = params.get('vinculo')
    if (tipo === 'sueltas') vinculo = { tipo: 'sueltas' }
    else if (tipo === 'proyecto' || tipo === 'objetivo') vinculo = { tipo, id: null }
  }

  const estado = estadoExplicito ?? (concreto ? 'todas' : FILTROS_POR_DEFECTO.estado)
  return { estado, vinculo, busqueda }
}

/** La query de unos filtros. Con la vista por defecto queda vacía. */
export function filtrosAQuery(f: FiltrosIdeas): URLSearchParams {
  const p = new URLSearchParams()
  const v = f.vinculo
  const concreto = (v.tipo === 'proyecto' || v.tipo === 'objetivo') && v.id !== null
  // Con un vínculo concreto, el estado va siempre explícito: sin él se leería como «Todas».
  if (f.estado !== FILTROS_POR_DEFECTO.estado || (concreto && f.estado === 'planteadas')) p.set('estado', f.estado)
  if (v.tipo === 'sueltas') p.set('vinculo', 'sueltas')
  else if (v.tipo === 'proyecto' || v.tipo === 'objetivo') {
    if (v.id === null) p.set('vinculo', v.tipo)
    else p.set(v.tipo, String(v.id))
  }
  if (f.busqueda !== '') p.set('q', f.busqueda)
  return p
}
