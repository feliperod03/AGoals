package com.agoals.tarea;

import com.agoals.common.UsuarioActual;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * S3b: el vínculo viaja en el POST de la tarea, de punta a punta contra el PostgreSQL real. Carga el contexto completo,
 * así que también falla si la dependencia tarea -> proyecto/objetivo formara un ciclo de beans. Usa un usuario propio
 * (ZZ-s3b-…), que se borra por id al terminar (ON DELETE CASCADE); nunca toca al usuario 1.
 */
@SpringBootTest
@AutoConfigureMockMvc(addFilters = false)
class TareaVinculoAlCrearIntegracionTest {

	private static final long INEXISTENTE = 999_999_999L;

	@Autowired
	MockMvc mvc;

	@Autowired
	JdbcTemplate jdbc;

	@MockitoBean
	UsuarioActual usuarioActual;

	Long usuario;
	long proyecto;
	long objetivo;

	@BeforeEach
	void preparar() throws Exception {
		String nombre = "ZZ-s3b-" + UUID.randomUUID().toString().substring(0, 8);
		usuario = jdbc.queryForObject(
				"INSERT INTO usuario (nombre_usuario, email, contrasena_hash) VALUES (?, ?, 'sin-login-test') RETURNING id",
				Long.class, nombre, nombre.toLowerCase() + "@agoals.local");
		when(usuarioActual.id()).thenReturn(usuario);
		proyecto = id(enviar(post("/api/proyectos"), "{\"nombre\":\"ZZ-s3b P\"}", 201));
		objetivo = id(enviar(post("/api/objetivos"), "{\"nombre\":\"ZZ-s3b O\"}", 201));
	}

	@AfterEach
	void limpiar() {
		if (usuario != null) {
			jdbc.update("DELETE FROM usuario WHERE id = ?", usuario);
		}
	}

	private String enviar(MockHttpServletRequestBuilder peticion, String json, int statusEsperado) throws Exception {
		MvcResult r = mvc.perform(peticion.contentType(MediaType.APPLICATION_JSON).content(json)).andReturn();
		String cuerpo = r.getResponse().getContentAsString(StandardCharsets.UTF_8);
		assertThat(r.getResponse().getStatus()).as(cuerpo).isEqualTo(statusEsperado);
		return cuerpo;
	}

	private static long id(String cuerpo) {
		return ((Number) JsonPath.read(cuerpo, "$.id")).longValue();
	}

	private static String ligada(String titulo, Long proyectoId, Long objetivoId) {
		return "{\"titulo\":\"" + titulo + "\",\"proyectoId\":" + proyectoId + ",\"objetivoId\":" + objetivoId + "}";
	}

	private List<Long> idsEn(String url) throws Exception {
		List<Object> crudos = JsonPath.read(
				mvc.perform(get(url)).andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8), "$[*].id");
		return crudos.stream().map(n -> ((Number) n).longValue()).toList();
	}

	private void assertVinculo(long tarea, Long proyectoId, Long objetivoId) {
		var fila = jdbc.queryForMap("SELECT proyecto_id, objetivo_id FROM tarea WHERE id = ?", tarea);
		assertThat(fila.get("proyecto_id")).isEqualTo(proyectoId);
		assertThat(fila.get("objetivo_id")).isEqualTo(objetivoId);
	}

	@Test
	void creaLigadaALosDosYSaleEnLasListasDeAmbos() throws Exception {
		long tarea = id(enviar(post("/api/tareas"), ligada("ambos", proyecto, objetivo), 201));

		assertVinculo(tarea, proyecto, objetivo);
		assertThat(idsEn("/api/proyectos/" + proyecto + "/tareas")).containsExactly(tarea);
		assertThat(idsEn("/api/objetivos/" + objetivo + "/tareas")).containsExactly(tarea);
	}

	@Test
	void elPutNoTocaElVinculoConOtrosIdsNiSinIds() throws Exception {
		long otroProyecto = id(enviar(post("/api/proyectos"), "{\"nombre\":\"ZZ-s3b P2\"}", 201));
		long tarea = id(enviar(post("/api/tareas"), ligada("ambos", proyecto, objetivo), 201));

		enviar(put("/api/tareas/" + tarea), ligada("con otros", otroProyecto, INEXISTENTE), 200);
		assertVinculo(tarea, proyecto, objetivo);

		enviar(put("/api/tareas/" + tarea), "{\"titulo\":\"sin ids\"}", 200);
		assertVinculo(tarea, proyecto, objetivo);
	}

	@Test
	void unIdInexistenteDa400SinCrearNada() throws Exception {
		assertThat(enviar(post("/api/tareas"), ligada("x", INEXISTENTE, objetivo), 400))
				.contains("El proyecto no existe: " + INEXISTENTE);
		assertThat(enviar(post("/api/tareas"), ligada("x", proyecto, INEXISTENTE), 400))
				.contains("El objetivo no existe: " + INEXISTENTE);

		assertThat(jdbc.queryForObject("SELECT count(*) FROM tarea WHERE usuario_id = ?", Integer.class, usuario)).isZero();
	}
}
