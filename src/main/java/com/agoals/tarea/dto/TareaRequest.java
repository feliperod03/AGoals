package com.agoals.tarea.dto;

import com.agoals.common.Estado;
import com.agoals.common.Prioridad;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.time.LocalDate;
import java.time.LocalTime;

/**
 * Cuerpo de POST y PUT /api/tareas.
 *
 * <p>{@code proyectoId} y {@code objetivoId} son opcionales (pueden ir los dos) y SOLO los usa el POST. El PUT los
 * ignora: nunca cambia ni borra el vínculo, vengan o no. Para cambiarlo están
 * {@code /api/proyectos/{id}/tareas/{tareaId}} y {@code /api/objetivos/{id}/tareas/{tareaId}}.
 */
public record TareaRequest(
		@NotBlank @Size(max = 200) String titulo,
		String descripcion,
		Estado estado,
		Prioridad prioridad,
		LocalDate fecha,
		LocalTime horaInicio,
		LocalTime horaFin,
		Long padreId,
		Long proyectoId,
		Long objetivoId) {
}
