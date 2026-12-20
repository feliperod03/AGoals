package com.agoals.common;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class FiltroDeOrigenTest {

	private static final String SECRETO = "secreto-de-prueba-d1-0123456789-abcdef";

	private final FiltroDeOrigen filtro = new FiltroDeOrigen(SECRETO);

	private MockHttpServletResponse ejecutar(String cabecera, MockFilterChain cadena) throws Exception {
		MockHttpServletRequest req = new MockHttpServletRequest("GET", "/api/auth/csrf");
		if (cabecera != null) {
			req.addHeader(FiltroDeOrigen.CABECERA, cabecera);
		}
		MockHttpServletResponse res = new MockHttpServletResponse();
		filtro.doFilter(req, res, cadena);
		return res;
	}

	@Test
	void sinCabeceraDa404SinCuerpoYNoSigueLaCadena() throws Exception {
		MockFilterChain cadena = new MockFilterChain();
		MockHttpServletResponse res = ejecutar(null, cadena);

		assertThat(res.getStatus()).isEqualTo(404);
		assertThat(res.getContentAsByteArray()).isEmpty();
		assertThat(cadena.getRequest()).isNull();
	}

	@Test
	void conValorIncorrectoDa404() throws Exception {
		MockFilterChain cadena = new MockFilterChain();
		MockHttpServletResponse res = ejecutar("otro", cadena);

		assertThat(res.getStatus()).isEqualTo(404);
		assertThat(res.getContentAsByteArray()).isEmpty();
		assertThat(cadena.getRequest()).isNull();
	}

	@Test
	void conValorDelMismoLargoPeroDistintoDa404() throws Exception {
		String parecido = SECRETO.substring(0, SECRETO.length() - 1) + "X";
		MockFilterChain cadena = new MockFilterChain();

		assertThat(ejecutar(parecido, cadena).getStatus()).isEqualTo(404);
		assertThat(cadena.getRequest()).isNull();
	}

	@Test
	void conElValorCorrectoSigueLaCadena() throws Exception {
		MockFilterChain cadena = new MockFilterChain();
		MockHttpServletResponse res = ejecutar(SECRETO, cadena);

		assertThat(res.getStatus()).isEqualTo(200);
		assertThat(cadena.getRequest()).isNotNull();
	}

	@Test
	void unSecretoVacioCortoOConEspaciosNoSeAcepta() {
		for (String malo : new String[] { null, "", "   ", "corto-corto", " " + SECRETO, SECRETO + " " }) {
			assertThatThrownBy(() -> new FiltroDeOrigen(malo)).isInstanceOf(IllegalStateException.class)
					.hasMessageContaining("AGOALS_SECRETO_ORIGEN");
		}
	}

	@Test
	void elMensajeDeErrorNoContieneElValor() {
		String corto = "valor-secreto-corto";
		assertThatThrownBy(() -> new FiltroDeOrigen(corto)).hasMessageNotContaining(corto);
	}
}
