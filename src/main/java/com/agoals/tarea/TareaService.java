package com.agoals.tarea;

import com.agoals.common.UsuarioActual;
import com.agoals.common.Estado;
import com.agoals.common.Jerarquia;
import com.agoals.objetivo.ObjetivoConsultaService;
import com.agoals.proyecto.ProyectoConsultaService;
import com.agoals.tarea.dto.AgendaResponse;
import com.agoals.tarea.dto.AgendarRequest;
import com.agoals.tarea.dto.PosponerRequest;
import com.agoals.tarea.dto.TareaRequest;
import com.agoals.common.Prioridad;
import com.agoals.tarea.dto.TareaRecomendadaResponse;
import com.agoals.tarea.dto.TareaResponse;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Predicate;
import java.util.stream.Stream;

@Service
@Transactional
public class TareaService {

	private final TareaRepository repository;
	private final ProyectoConsultaService proyectoConsultaService;
	private final ObjetivoConsultaService objetivoConsultaService;
	private final UsuarioActual usuarioActual;

	// tarea -> proyecto/objetivo solo a través de sus *ConsultaService (solo lectura), nunca de ProyectoService ni
	// ObjetivoService: esos dependen de esta clase y habría un ciclo de beans.
	public TareaService(TareaRepository repository, ProyectoConsultaService proyectoConsultaService,
			ObjetivoConsultaService objetivoConsultaService, UsuarioActual usuarioActual) {
		this.repository = repository;
		this.proyectoConsultaService = proyectoConsultaService;
		this.objetivoConsultaService = objetivoConsultaService;
		this.usuarioActual = usuarioActual;
	}

	/** Crea la tarea, ya ligada si trae proyectoId u objetivoId (400 si alguno no existe: no se crea nada). */
	public TareaResponse crear(TareaRequest request) {
		validar(request, null);
		if (request.proyectoId() != null) {
			proyectoConsultaService.validarExiste(request.proyectoId());
		}
		if (request.objetivoId() != null) {
			objetivoConsultaService.validarExiste(request.objetivoId());
		}
		Tarea tarea = new Tarea();
		tarea.setUsuarioId(usuarioActual.id());
		aplicar(tarea, request);
		// Aquí y no en aplicar(), que comparte el PUT: editar nunca cambia el vínculo.
		tarea.setProyectoId(request.proyectoId());
		tarea.setObjetivoId(request.objetivoId());
		return aRespuesta(repository.save(tarea));
	}

	@Transactional(readOnly = true)
	public TareaResponse obtener(Long id) {
		return aRespuesta(buscar(id));
	}

	/** Solo lectura, para otros módulos (recordatorio): 400 si la tarea no existe, para validar el cuerpo de una petición. */
	@Transactional(readOnly = true)
	public void validarExiste(Long id) {
		if (repository.findByIdAndUsuarioId(id, usuarioActual.id()).isEmpty()) {
			throw new TareaInvalidaException("La tarea no existe: " + id);
		}
	}

	@Transactional(readOnly = true)
	public List<TareaResponse> listar() {
		return repository.findByUsuarioIdOrderByFechaAscIdAsc(usuarioActual.id()).stream()
				.map(this::aRespuesta)
				.toList();
	}

	public TareaResponse actualizar(Long id, TareaRequest request) {
		Tarea tarea = buscar(id);
		validar(request, id);
		aplicar(tarea, request);
		return aRespuesta(repository.save(tarea));
	}

	/**
	 * Borra la tarea. Si tiene subtareas hay que elegir ({@code modo}); sin elección es 409, porque la base tiene
	 * ON DELETE CASCADE en padre_id y no queremos que se lleve el subárbol por accidente.
	 * BORRAR: elimina todos los descendientes, de las hojas a la raíz. CONSERVAR: las subtareas directas pasan al
	 * padre de la tarea (o quedan sin madre) y sus propias subtareas las acompañan. Todo en una transacción.
	 */
	public void eliminar(Long id, ModoSubtareas modo) {
		Tarea tarea = buscar(id);
		List<Tarea> hijas = repository.findByPadreIdAndUsuarioId(id, usuarioActual.id());
		if (hijas.isEmpty()) {
			repository.delete(tarea);
			return;
		}
		if (modo == null) {
			throw new TareaConDependenciasException(
					"«" + tarea.getTitulo() + "» tiene subtareas: indica si quieres borrarlas o conservarlas");
		}
		if (modo == ModoSubtareas.CONSERVAR) {
			// Primero reasignar y hacer flush: si se borrara la tarea antes, la cascada de la base se llevaría a las hijas.
			hijas.forEach(h -> h.setPadreId(tarea.getPadreId()));
			repository.saveAllAndFlush(hijas);
			repository.delete(tarea);
		} else {
			borrarConDescendientes(tarea, hijas);
		}
	}

	// Recorrido por niveles; "visitados" es solo red de seguridad ante ciclos (la API los impide).
	// Se borra del nivel más profundo a la raíz, así ninguna fila ya borrada por la cascada se vuelve a borrar.
	private void borrarConDescendientes(Tarea raiz, List<Tarea> hijasDeRaiz) {
		Set<Long> visitados = new HashSet<>();
		visitados.add(raiz.getId());
		List<List<Tarea>> niveles = new ArrayList<>();
		List<Tarea> actual = hijasDeRaiz.stream().filter(h -> visitados.add(h.getId())).toList();
		while (!actual.isEmpty()) {
			niveles.add(actual);
			List<Tarea> siguiente = new ArrayList<>();
			for (Tarea t : actual) {
				for (Tarea h : repository.findByPadreIdAndUsuarioId(t.getId(), usuarioActual.id())) {
					if (visitados.add(h.getId())) {
						siguiente.add(h);
					}
				}
			}
			actual = siguiente;
		}
		for (int i = niveles.size() - 1; i >= 0; i--) {
			repository.deleteAll(niveles.get(i));
		}
		repository.delete(raiz);
		repository.flush();
	}

	// Sueltas: ALTA primero, sin prioridad al final (el orden del enum es BAJA, MEDIA, ALTA), luego por id.
	private static final Comparator<Tarea> ORDEN_SUELTAS = Comparator
			.comparing(Tarea::getPrioridad, Comparator.nullsLast(Comparator.reverseOrder()))
			.thenComparing(Tarea::getId);

	@Transactional(readOnly = true)
	public AgendaResponse agendaDelDia(LocalDate fecha) {
		List<Tarea> delDia = repository.findByUsuarioIdAndFechaOrderByHoraInicioAscIdAsc(usuarioActual.id(), fecha);
		// La consulta ya ordena por hora e id; las que tienen hora conservan ese orden.
		List<TareaResponse> conHora = delDia.stream()
				.filter(t -> t.getHoraInicio() != null)
				.map(this::aRespuesta)
				.toList();
		List<TareaResponse> sinHora = delDia.stream()
				.filter(t -> t.getHoraInicio() == null)
				.sorted(ORDEN_SUELTAS)
				.map(this::aRespuesta)
				.toList();
		return new AgendaResponse(fecha, conHora, sinHora);
	}

	// Estados que siguen "abiertos": una tarea con fecha pasada en alguno de ellos quedó sin hacer.
	private static final List<Estado> ESTADOS_ABIERTOS = List.of(Estado.PENDIENTE, Estado.EN_PROGRESO, Estado.EN_PAUSA);

	// Atrasadas: fecha más vieja primero, luego ALTA primero (sin prioridad al final), luego por id.
	private static final Comparator<Tarea> ORDEN_ATRASADAS = Comparator
			.comparing(Tarea::getFecha)
			.thenComparing(ORDEN_SUELTAS);

	/**
	 * Tareas abiertas con fecha anterior a {@code fecha} (el "hoy" del cliente; el día mismo no cuenta).
	 * Las tareas sin fecha no son atrasadas: están sin agendar. La prioridad se ordena aquí y no en SQL
	 * porque se guarda como texto y el orden alfabético no coincide con ALTA > MEDIA > BAJA.
	 */
	@Transactional(readOnly = true)
	public List<TareaResponse> atrasadas(LocalDate fecha) {
		return repository.findByUsuarioIdAndFechaBeforeAndEstadoIn(usuarioActual.id(), fecha, ESTADOS_ABIERTOS).stream()
				.sorted(ORDEN_ATRASADAS)
				.map(this::aRespuesta)
				.toList();
	}

	static final int LIMITE_RECOMENDACION_DEFECTO = 50;
	static final int LIMITE_RECOMENDACION_MAXIMO = 200;

	/**
	 * Recomendación: tareas abiertas sin fecha o atrasadas (fecha anterior a {@code fecha}), de cualquier tipo.
	 * Se arma un árbol con TODAS las candidatas (sin filtrar). Con filtros, las raíces son las candidatas que
	 * cumplen el filtro y no tienen ningún ancestro candidato que también lo cumpla (así nadie sale dos veces);
	 * bajo cada raíz se anidan todas sus hijas candidatas, cumplan o no el filtro, para una vista previa completa.
	 * El filtro se aplica aquí y no en SQL justamente porque hacen falta las hijas que no lo cumplen.
	 */
	@Transactional(readOnly = true)
	public List<TareaRecomendadaResponse> recomendacion(LocalDate fecha, OrdenRecomendacion orden, SentidoOrden sentido,
			Integer limite, Long proyectoId, Long objetivoId) {
		return recomendacion(fecha, orden, sentido, limite, proyectoId, objetivoId, null);
	}

	/**
	 * Igual que la recomendación base, y con {@code hasta} (5c) suma un bloque de tareas FUTURAS al final: abiertas
	 * con fecha > {@code fecha} y <= {@code hasta}. Las futuras no se anidan bajo nadie (la regla de {@code agendar}
	 * no cambia: {@code hijasDe} sale solo de las candidatas actuales) y su bloque va ordenado por fecha, prioridad
	 * e id, sin importar {@code orden} ni {@code sentido}. El {@code limite} recorta la lista combinada.
	 */
	@Transactional(readOnly = true)
	public List<TareaRecomendadaResponse> recomendacion(LocalDate fecha, OrdenRecomendacion orden, SentidoOrden sentido,
			Integer limite, Long proyectoId, Long objetivoId, LocalDate hasta) {
		if (limite != null && limite <= 0) {
			throw new TareaInvalidaException("limite debe ser mayor que 0");
		}
		if (hasta != null && hasta.isBefore(fecha)) {
			throw new TareaInvalidaException("hasta (" + hasta + ") no puede ser anterior a fecha (" + fecha + ")");
		}
		int tope = limite == null ? LIMITE_RECOMENDACION_DEFECTO : Math.min(limite, LIMITE_RECOMENDACION_MAXIMO);
		Comparator<Tarea> comparador = comparadorRecomendacion(
				orden != null ? orden : OrdenRecomendacion.PRIORIDAD,
				sentido != null ? sentido : SentidoOrden.DESC);

		ArbolCandidatas arbol = cargarCandidatas(fecha);
		List<Tarea> candidatas = arbol.candidatas();
		Map<Long, List<Tarea>> hijasDe = arbol.hijasDe();

		// Con hasta == fecha el rango está vacío: ni se consulta.
		List<Tarea> futuras = hasta == null || hasta.equals(fecha) ? List.of()
				: repository.findFuturasRecomendacion(usuarioActual.id(), fecha, hasta, ESTADOS_ABIERTOS);
		List<Tarea> futurasVisibles = futurasVisibles(futuras, arbol.porId());
		Map<Long, Tarea> porId = new HashMap<>(arbol.porId());
		futurasVisibles.forEach(t -> porId.put(t.getId(), t));

		Predicate<Tarea> cumple = t -> (proyectoId == null || proyectoId.equals(t.getProyectoId()))
				&& (objetivoId == null || objetivoId.equals(t.getObjetivoId()));
		Predicate<Tarea> esRaiz = t -> cumple.test(t) && !tieneAncestroQueCumple(t, porId, cumple);

		Stream<Tarea> bloqueActual = candidatas.stream().filter(esRaiz).sorted(comparador);
		Stream<Tarea> bloqueFuturo = futurasVisibles.stream().filter(esRaiz).sorted(ORDEN_ATRASADAS);
		return Stream.concat(bloqueActual, bloqueFuturo)
				.limit(tope)
				.map(t -> aRecomendada(t, hijasDe, comparador))
				.toList();
	}

	/**
	 * De las futuras, las que se muestran: las que no tienen madre candidata (ni actual ni futura). Una subtarea
	 * futura cuya madre sí es candidata no se muestra, igual que {@code agendar} no la mueve con la madre.
	 */
	private static List<Tarea> futurasVisibles(List<Tarea> futuras, Map<Long, Tarea> actualesPorId) {
		Set<Long> idsFuturas = new HashSet<>();
		futuras.forEach(t -> idsFuturas.add(t.getId()));
		return futuras.stream()
				.filter(t -> t.getPadreId() == null
						|| (!actualesPorId.containsKey(t.getPadreId()) && !idsFuturas.contains(t.getPadreId())))
				.toList();
	}

	/**
	 * Candidatas (abiertas y sin fecha o con fecha anterior a {@code hoy}) con sus índices. {@code hijasDe} agrupa por
	 * {@code padreId} a TODAS las candidatas, aunque el padre no sea candidata (p. ej. fecha de hoy o futura):
	 * {@code recomendacion} solo desciende desde sus raíces, que sí son candidatas, y {@code agendar} necesita
	 * encontrar las hijas de una madre que no lo es. Una sola consulta, sin N+1.
	 */
	private record ArbolCandidatas(List<Tarea> candidatas, Map<Long, Tarea> porId, Map<Long, List<Tarea>> hijasDe) {
	}

	private ArbolCandidatas cargarCandidatas(LocalDate hoy) {
		List<Tarea> candidatas = repository.findCandidatasRecomendacion(usuarioActual.id(), hoy, ESTADOS_ABIERTOS);
		Map<Long, Tarea> porId = new HashMap<>();
		Map<Long, List<Tarea>> hijasDe = new HashMap<>();
		for (Tarea t : candidatas) {
			porId.put(t.getId(), t);
			if (t.getPadreId() != null) {
				hijasDe.computeIfAbsent(t.getPadreId(), k -> new ArrayList<>()).add(t);
			}
		}
		return new ArbolCandidatas(candidatas, porId, hijasDe);
	}

	/**
	 * Agenda la tarea en {@code request.fecha()} y, si {@code incluirSubtareas} (por defecto sí), a sus descendientes
	 * candidatos: los mismos que la vista previa de {@link #recomendacion} anida bajo ella. Se baja solo a través de
	 * candidatas, así que una descendiente con fecha de hoy/futura (o hecha/cancelada) se respeta y corta esa rama.
	 * Todo o nada: una sola transacción. Devuelve la madre primero y luego los descendientes en orden de árbol.
	 */
	public List<TareaResponse> agendar(Long id, AgendarRequest request) {
		Tarea madre = buscar(id);
		if (!ESTADOS_ABIERTOS.contains(madre.getEstado())) {
			throw new TareaEstadoInvalidaException(
					"No se puede agendar una tarea en estado " + madre.getEstado() + ": " + id);
		}
		LocalDate nueva = request.fecha();
		LocalDate hoy = request.hoy();
		if (nueva == null || hoy == null) {
			throw new TareaInvalidaException("fecha y hoy son obligatorias");
		}
		if (nueva.isBefore(hoy)) {
			throw new TareaInvalidaException("La nueva fecha (" + nueva + ") no puede ser anterior a hoy (" + hoy + ")");
		}

		List<Tarea> afectadas = new ArrayList<>();
		afectadas.add(madre);
		if (request.incluirSubtareas() == null || request.incluirSubtareas()) {
			// Mismo orden que la vista previa por defecto (prioridad, ALTA primero).
			Comparator<Tarea> comparador = comparadorRecomendacion(OrdenRecomendacion.PRIORIDAD, SentidoOrden.DESC);
			Map<Long, List<Tarea>> hijasDe = cargarCandidatas(hoy).hijasDe();
			Set<Long> visitadas = new HashSet<>();
			visitadas.add(madre.getId());
			agregarDescendientes(madre.getId(), hijasDe, comparador, visitadas, afectadas);
		}

		for (Tarea t : afectadas) {
			boolean atrasada = t.getFecha() != null && t.getFecha().isBefore(hoy);
			t.agendarEn(nueva, atrasada);
		}
		return repository.saveAll(afectadas).stream().map(this::aRespuesta).toList();
	}

	// Preorden (cada hija seguida de su subárbol). "visitadas" es solo red de seguridad ante ciclos.
	private static void agregarDescendientes(Long padreId, Map<Long, List<Tarea>> hijasDe, Comparator<Tarea> comparador,
			Set<Long> visitadas, List<Tarea> salida) {
		hijasDe.getOrDefault(padreId, List.of()).stream().sorted(comparador).forEach(h -> {
			if (visitadas.add(h.getId())) {
				salida.add(h);
				agregarDescendientes(h.getId(), hijasDe, comparador, visitadas, salida);
			}
		});
	}

	// Sube por padreId mientras el padre sea candidata. La API impide ciclos; el contador es solo una red de seguridad.
	private static boolean tieneAncestroQueCumple(Tarea t, Map<Long, Tarea> porId, Predicate<Tarea> cumple) {
		Tarea actual = t;
		for (int pasos = 0; pasos <= porId.size(); pasos++) {
			Tarea padre = actual.getPadreId() == null ? null : porId.get(actual.getPadreId());
			if (padre == null) {
				return false;
			}
			if (cumple.test(padre)) {
				return true;
			}
			actual = padre;
		}
		return false;
	}

	private TareaRecomendadaResponse aRecomendada(Tarea t, Map<Long, List<Tarea>> hijasDe, Comparator<Tarea> comparador) {
		List<TareaRecomendadaResponse> subtareas = hijasDe.getOrDefault(t.getId(), List.of()).stream()
				.sorted(comparador)
				.map(h -> aRecomendada(h, hijasDe, comparador))
				.toList();
		return new TareaRecomendadaResponse(aRespuesta(t), subtareas);
	}

	private static Comparator<Tarea> comparadorRecomendacion(OrdenRecomendacion orden, SentidoOrden sentido) {
		boolean desc = sentido == SentidoOrden.DESC;
		Comparator<Tarea> principal;
		if (orden == OrdenRecomendacion.PRIORIDAD) {
			// El enum es BAJA < MEDIA < ALTA: el orden natural es asc; desc = ALTA primero. Sin prioridad, al final.
			principal = Comparator.comparing(Tarea::getPrioridad,
					Comparator.nullsLast(desc ? Comparator.<Prioridad>reverseOrder() : Comparator.<Prioridad>naturalOrder()));
		} else {
			// "desc" pone primero la más antigua (fecha más baja), "asc" la más reciente.
			principal = desc
					? Comparator.comparing(TareaService::claveAntiguedad)
					: Comparator.comparing(TareaService::claveAntiguedad, Comparator.reverseOrder());
		}
		return principal.thenComparing(Tarea::getId);
	}

	// Fecha de la tarea si tiene; si no, la de creación. Si ambas faltan (entidad armada a mano, aún sin guardar)
	// cuenta como la más reciente en vez de lanzar NullPointerException.
	private static LocalDate claveAntiguedad(Tarea t) {
		if (t.getFecha() != null) {
			return t.getFecha();
		}
		return t.getFechaCreacion() != null ? t.getFechaCreacion().toLocalDate() : LocalDate.MAX;
	}

	/** Deshace un "hecha" por error: HECHO pasa a PENDIENTE. Si ya estaba abierta no cambia (idempotente). */
	public TareaResponse reabrir(Long id) {
		Tarea tarea = buscar(id);
		if (tarea.getEstado() == Estado.CANCELADO) {
			throw new TareaEstadoInvalidaException("No se puede reabrir una tarea cancelada: " + id);
		}
		if (tarea.getEstado() == Estado.HECHO) {
			// No se guarda el estado previo al "hecha", así que siempre vuelve a PENDIENTE.
			tarea.setEstado(Estado.PENDIENTE);
			return aRespuesta(repository.save(tarea));
		}
		// PENDIENTE, EN_PROGRESO o EN_PAUSA: ya está abierta, se devuelve tal cual (no degrada EN_PROGRESO).
		return aRespuesta(tarea);
	}

	public TareaResponse marcarHecha(Long id) {
		Tarea tarea = buscar(id);
		if (tarea.getEstado() == Estado.CANCELADO) {
			throw new TareaEstadoInvalidaException("No se puede marcar como hecha una tarea cancelada: " + id);
		}
		// Si ya estaba HECHO no pasa nada: la operación es idempotente.
		tarea.setEstado(Estado.HECHO);
		return aRespuesta(repository.save(tarea));
	}

	public TareaResponse posponer(Long id, PosponerRequest request) {
		Tarea tarea = buscar(id);
		if (tarea.getEstado() == Estado.HECHO || tarea.getEstado() == Estado.CANCELADO) {
			throw new TareaEstadoInvalidaException(
					"No se puede posponer una tarea en estado " + tarea.getEstado() + ": " + id);
		}
		LocalDate actual = tarea.getFecha();
		LocalDate pedida = request != null ? request.fecha() : null;
		LocalDate nueva;
		if (pedida != null) {
			if (actual != null && !pedida.isAfter(actual)) {
				throw new TareaInvalidaException("La nueva fecha debe ser posterior a la actual (" + actual + ")");
			}
			nueva = pedida;
		} else if (actual != null) {
			// Por defecto suma un día a la fecha de la TAREA, no a "hoy": si estaba atrasada,
			// el resultado puede seguir en el pasado y hay que posponer de nuevo o indicar fecha.
			nueva = actual.plusDays(1);
		} else {
			throw new TareaInvalidaException("La tarea no tiene fecha: indica a qué día posponerla");
		}
		tarea.posponerA(nueva);
		return aRespuesta(repository.save(tarea));
	}

	// --- Soporte para los módulos proyecto y objetivo ---
	// Estos métodos NO validan que el proyecto u objetivo exista: lo hace quien llama
	// (ProyectoService / ObjetivoService). La FK de la base queda como red de seguridad.

	/** Asigna la tarea a un proyecto, o la deja sin proyecto si proyectoId es null. */
	public TareaResponse asignarProyecto(Long tareaId, Long proyectoId) {
		Tarea tarea = buscar(tareaId);
		tarea.setProyectoId(proyectoId);
		return aRespuesta(repository.save(tarea));
	}

	@Transactional(readOnly = true)
	public List<TareaResponse> listarPorProyecto(Long proyectoId) {
		return repository.findByUsuarioIdAndProyectoIdOrderByFechaAscIdAsc(usuarioActual.id(), proyectoId).stream()
				.map(this::aRespuesta)
				.toList();
	}

	/** Liga la tarea directamente a un objetivo, o la deja sin objetivo si objetivoId es null. */
	public TareaResponse asignarObjetivo(Long tareaId, Long objetivoId) {
		Tarea tarea = buscar(tareaId);
		tarea.setObjetivoId(objetivoId);
		return aRespuesta(repository.save(tarea));
	}

	/** Solo las tareas ligadas directamente al objetivo (objetivo_id), no las que llegan vía sus proyectos. */
	@Transactional(readOnly = true)
	public List<TareaResponse> listarPorObjetivo(Long objetivoId) {
		return repository.findByUsuarioIdAndObjetivoIdOrderByFechaAscIdAsc(usuarioActual.id(), objetivoId).stream()
				.map(this::aRespuesta)
				.toList();
	}

	// --- Borrado de proyectos y objetivos (5e) ---
	// Tampoco validan que existan. "Ligadas" = tareas con proyecto_id en proyectoIds u objetivo_id en objetivoIds
	// (solo esas, no sus subtareas). Una colección vacía significa "ninguno" y no llega a la consulta.

	/** Ids de las tareas ligadas directamente a alguno de esos proyectos u objetivos, sin repetir. */
	@Transactional(readOnly = true)
	public List<Long> idsLigadas(Collection<Long> proyectoIds, Collection<Long> objetivoIds) {
		Set<Long> ids = new LinkedHashSet<>();
		if (!proyectoIds.isEmpty()) {
			repository.findByUsuarioIdAndProyectoIdIn(usuarioActual.id(), proyectoIds).forEach(t -> ids.add(t.getId()));
		}
		if (!objetivoIds.isEmpty()) {
			repository.findByUsuarioIdAndObjetivoIdIn(usuarioActual.id(), objetivoIds).forEach(t -> ids.add(t.getId()));
		}
		return List.copyOf(ids);
	}

	/**
	 * Desliga las tareas: pone a null solo la columna que apunta a algo que se va a borrar (proyecto_id si está en
	 * {@code proyectoIds}, objetivo_id si está en {@code objetivoIds}); la tarea y lo demás no se tocan. Hace flush.
	 */
	public void desligar(Collection<Long> tareaIds, Collection<Long> proyectoIds, Collection<Long> objetivoIds) {
		if (tareaIds.isEmpty()) {
			return;
		}
		List<Tarea> tareas = repository.findByIdInAndUsuarioId(tareaIds, usuarioActual.id());
		for (Tarea t : tareas) {
			if (t.getProyectoId() != null && proyectoIds.contains(t.getProyectoId())) {
				t.setProyectoId(null);
			}
			if (t.getObjetivoId() != null && objetivoIds.contains(t.getObjetivoId())) {
				t.setObjetivoId(null);
			}
		}
		repository.saveAllAndFlush(tareas);
	}

	/**
	 * Borra esas tareas con TODAS sus subtareas de cualquier nivel (estén ligadas o no). Reutiliza la idea de 5d
	 * ({@link ModoSubtareas#BORRAR}) pero en post-orden, porque las raíces pueden estar anidadas entre sí (una tarea
	 * ligada y su hija también ligada). Sus recordatorios caen por la cascada de la base.
	 */
	public void eliminarLigadas(Collection<Long> tareaIds) {
		if (tareaIds.isEmpty()) {
			return;
		}
		repository.deleteAll(conSubtareas(tareaIds));
		repository.flush();
	}

	/**
	 * Cuántas filas desaparecen al borrar esas tareas con {@link #eliminarLigadas}: ellas y todas sus subtareas, sin
	 * contar dos veces una tarea ligada que cuelga de otra también ligada. Solo lectura (5f, vista previa).
	 */
	@Transactional(readOnly = true)
	public int contarConSubtareas(Collection<Long> tareaIds) {
		return tareaIds.isEmpty() ? 0 : conSubtareas(tareaIds).size();
	}

	// Las tareas con todos sus descendientes, hojas primero. Lo comparten el borrado y su conteo para que no diverjan.
	private List<Tarea> conSubtareas(Collection<Long> tareaIds) {
		List<Tarea> raices = repository.findByIdInAndUsuarioId(tareaIds, usuarioActual.id());
		return Jerarquia.hojasPrimero(raices, Tarea::getId,
				id -> repository.findByPadreIdAndUsuarioId(id, usuarioActual.id()), t -> false);
	}

	private Tarea buscar(Long id) {
		return repository.findByIdAndUsuarioId(id, usuarioActual.id())
				.orElseThrow(() -> new TareaNoEncontradaException(id));
	}

	// Espejo de los CHECK de V1, para responder 400 con mensaje claro en vez de 500.
	private void validar(TareaRequest r, Long idActual) {
		if (r.horaInicio() != null && r.fecha() == null) {
			throw new TareaInvalidaException("hora_inicio exige fecha");
		}
		if (r.horaFin() != null && r.horaInicio() == null) {
			throw new TareaInvalidaException("hora_fin exige hora_inicio");
		}
		if (r.horaFin() != null && !r.horaFin().isAfter(r.horaInicio())) {
			throw new TareaInvalidaException("hora_fin debe ser posterior a hora_inicio");
		}
		// Padre existente y sin ciclos (una tarea no puede quedar como su propia descendiente).
		Jerarquia.validarPadre("tarea", true, r.padreId(), idActual,
				id -> repository.findByIdAndUsuarioId(id, usuarioActual.id()), Tarea::getPadreId,
				TareaInvalidaException::new);
	}

	private void aplicar(Tarea tarea, TareaRequest r) {
		tarea.setTitulo(r.titulo());
		tarea.setDescripcion(r.descripcion());
		tarea.setEstado(r.estado() != null ? r.estado() : Estado.PENDIENTE);
		tarea.setPrioridad(r.prioridad());
		tarea.setFecha(r.fecha());
		tarea.setHoraInicio(r.horaInicio());
		tarea.setHoraFin(r.horaFin());
		tarea.setPadreId(r.padreId());
	}

	private TareaResponse aRespuesta(Tarea t) {
		return new TareaResponse(t.getId(), t.getTitulo(), t.getDescripcion(), t.getEstado(),
				t.getPrioridad(), t.getFecha(), t.getHoraInicio(), t.getHoraFin(), t.getPadreId(), t.getProyectoId(), t.getObjetivoId(),
				t.getVecesPospuesta(), t.getFechaCreacion());
	}
}
