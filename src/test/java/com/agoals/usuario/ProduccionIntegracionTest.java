package com.agoals.usuario;

import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * Filtro de origen + IP real (X-Forwarded-For) de punta a punta, con el contexto real de Spring y MockMvc aplicando los
 * filtros de servlet. Un solo contexto, con pool mínimo (Postgres admite 100 conexiones y la suite ya está cerca).
 * No escribe en la base: todos los intentos de login usan emails inexistentes (zz-d1-...@agoals.local), y cada test usa
 * sus propias IPs (rangos de documentación), así que los contadores en memoria no se cruzan.
 * Los límites del freno se fijan aquí para no depender de AGOALS_LOGIN_MAX_FALLOS_IP en la consola.
 */
@SpringBootTest(properties = { "spring.datasource.hikari.maximum-pool-size=2", "spring.datasource.hikari.minimum-idle=0",
		"agoals.seguridad.origen.secreto=secreto-de-prueba-d1-0123456789-abcdef",
		"server.forward-headers-strategy=framework", "agoals.seguridad.login.max-fallos-ip=20",
		"agoals.seguridad.login.max-fallos-email=5" })
@AutoConfigureMockMvc
class ProduccionIntegracionTest {

	private static final String SECRETO = "secreto-de-prueba-d1-0123456789-abcdef";
	private static final String CABECERA = "x-agoals-origen";

	@Autowired
	MockMvc mvc;

	private final String hex = UUID.randomUUID().toString().substring(0, 8);

	private MvcResult login(String email, String xff, String forwarded) throws Exception {
		Cookie xsrf = mvc.perform(get("/api/auth/csrf").header(CABECERA, SECRETO)).andReturn().getResponse()
				.getCookie("XSRF-TOKEN");
		var req = post("/api/auth/login").header(CABECERA, SECRETO).contentType(MediaType.APPLICATION_JSON)
				.content("{\"email\":\"" + email + "\",\"clave\":\"mala\"}").cookie(xsrf)
				.header("X-XSRF-TOKEN", xsrf.getValue());
		if (xff != null) {
			req.header("X-Forwarded-For", xff);
		}
		if (forwarded != null) {
			req.header("Forwarded", forwarded);
		}
		return mvc.perform(req).andReturn();
	}

	private String email(String n) {
		return "zz-d1-" + n + "-" + hex + "@agoals.local";
	}

	@Test
	void sinCabeceraDa404VacioYSinCookiesAntesDeSeguridad() throws Exception {
		MvcResult r = mvc.perform(get("/api/auth/csrf")).andReturn();
		assertThat(r.getResponse().getStatus()).isEqualTo(404);
		assertThat(r.getResponse().getContentAsByteArray()).isEmpty();
		assertThat(r.getResponse().getHeaders("Set-Cookie")).isEmpty();

		// Un POST sin CSRF y sin cabecera da 404 (no 403): el rechazo ocurre antes que Spring Security.
		MvcResult p = mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
				.content("{\"email\":\"a@b.c\",\"clave\":\"x\"}")).andReturn();
		assertThat(p.getResponse().getStatus()).isEqualTo(404);
		assertThat(p.getResponse().getContentAsByteArray()).isEmpty();
	}

	@Test
	void conValorIncorrectoDa404() throws Exception {
		MvcResult r = mvc.perform(get("/api/auth/csrf").header(CABECERA, "incorrecto")).andReturn();
		assertThat(r.getResponse().getStatus()).isEqualTo(404);
		assertThat(r.getResponse().getContentAsByteArray()).isEmpty();
	}

	@Test
	void conLaCabeceraCorrectaPasaAlResto() throws Exception {
		MvcResult r = mvc.perform(get("/api/auth/csrf").header(CABECERA, SECRETO)).andReturn();
		assertThat(r.getResponse().getStatus()).isEqualTo(204);
		assertThat(r.getResponse().getCookie("XSRF-TOKEN")).isNotNull();
	}

	@Test
	void elFrenoPorIpUsaLaPrimeraIpDeXForwardedFor() throws Exception {
		String xff = "198.51.100.31, 35.191.0.1";
		for (int i = 0; i < 20; i++) {
			assertThat(login(email("a" + i), xff, null).getResponse().getStatus()).as("fallo " + (i + 1)).isEqualTo(401);
		}

		assertThat(login(email("a-extra"), xff, null).getResponse().getStatus()).as("IP bloqueada").isEqualTo(429);
		// Otra IP de cliente detrás del mismo proxy (misma IP a la derecha) sigue entrando a verificar la clave.
		assertThat(login(email("b"), "203.0.113.31, 35.191.0.1", null).getResponse().getStatus()).isEqualTo(401);
	}

	@Test
	void laCabeceraForwardedEstandarNoCambiaLaIp() throws Exception {
		String xff = "198.51.100.32, 35.191.0.1";
		String mismoEmail = email("c");
		for (int i = 0; i < 5; i++) {
			// Un cliente que intenta rotar de IP con Forwarded: se ignora, y los fallos se acumulan en 198.51.100.32.
			assertThat(login(mismoEmail, xff, "for=203.0.113." + (50 + i)).getResponse().getStatus()).isEqualTo(401);
		}
		assertThat(login(mismoEmail, xff, "for=203.0.113.99").getResponse().getStatus()).isEqualTo(429);
	}
}
