package com.agoals.usuario;

import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * Sin la estrategia (desarrollo y tests), X-Forwarded-For se sigue ignorando: el freno cuenta por getRemoteAddr().
 * Reutiliza el contexto (y el FrenoDeLogin en memoria) de BaseConRelojMovible, así que usa IPs 198.51.100.4x que no usa
 * ningún test de L2 y emails zz-d1-... propios, para que los contadores no se crucen. No escribe en la base.
 */
class IpDesarrolloIntegracionTest extends BaseConRelojMovible {

	@Autowired
	MockMvc mvc;

	private final String hex = UUID.randomUUID().toString().substring(0, 8);

	private int login(String remoteAddr, String email, String xff) throws Exception {
		Cookie xsrf = mvc.perform(get("/api/auth/csrf")).andReturn().getResponse().getCookie("XSRF-TOKEN");
		MvcResult r = mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
				.content("{\"email\":\"" + email + "\",\"clave\":\"mala\"}").cookie(xsrf)
				.header("X-XSRF-TOKEN", xsrf.getValue()).header("X-Forwarded-For", xff).with(req -> {
					req.setRemoteAddr(remoteAddr);
					return req;
				})).andReturn();
		return r.getResponse().getStatus();
	}

	@Test
	void xForwardedForSeIgnoraYElFrenoCuentaPorLaIpDelSocket() throws Exception {
		String email = "zz-d1-dev-" + hex + "@agoals.local";
		for (int i = 0; i < 5; i++) {
			// X-Forwarded-For distinto en cada intento: si se usara, nunca se llegaría al bloqueo.
			assertThat(login("198.51.100.41", email, "203.0.113." + (60 + i))).as("fallo " + (i + 1)).isEqualTo(401);
		}

		assertThat(login("198.51.100.41", email, "203.0.113.99")).as("mismo socket: bloqueado").isEqualTo(429);
		assertThat(login("198.51.100.42", email, "203.0.113.60")).as("otro socket: no").isEqualTo(401);
	}
}
