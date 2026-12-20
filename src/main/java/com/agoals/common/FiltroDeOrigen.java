package com.agoals.common;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

/**
 * Deja pasar solo las peticiones que traen la cabecera secreta que agrega el proxy del frontend (Vercel). Cualquier
 * otra (por ejemplo, una que llegue directo a la URL del backend) recibe un 404 sin cuerpo, para no revelar que hay una
 * aplicación detrás. Va antes que Spring Security y que el ForwardedHeaderFilter: se rechaza antes de crear sesión,
 * comprobar CSRF, contar intentos de login o confiar en las cabeceras X-Forwarded-*.
 *
 * Solo se registra si la propiedad del secreto está definida (ver ProduccionWebConfig). Nunca se loguea ni el secreto
 * ni el valor recibido.
 */
public class FiltroDeOrigen extends OncePerRequestFilter {

	public static final String CABECERA = "x-agoals-origen";
	public static final int LARGO_MINIMO = 32;

	private final byte[] esperado;

	public FiltroDeOrigen(String secreto) {
		validar(secreto);
		this.esperado = secreto.getBytes(StandardCharsets.UTF_8);
	}

	/** El mensaje nombra la propiedad pero jamás incluye el valor. */
	public static void validar(String secreto) {
		if (secreto == null || secreto.isBlank() || !secreto.equals(secreto.strip()) || secreto.length() < LARGO_MINIMO) {
			throw new IllegalStateException("agoals.seguridad.origen.secreto (variable AGOALS_SECRETO_ORIGEN) debe tener al menos "
					+ LARGO_MINIMO + " caracteres y no empezar ni terminar con espacios");
		}
	}

	@Override
	protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
			throws ServletException, IOException {
		String recibido = request.getHeader(CABECERA);
		byte[] bytes = recibido == null ? new byte[0] : recibido.getBytes(StandardCharsets.UTF_8);
		// El secreto va primero: el tiempo de MessageDigest.isEqual depende del primer argumento, no de lo que manda el cliente.
		if (!MessageDigest.isEqual(esperado, bytes)) {
			response.setStatus(HttpServletResponse.SC_NOT_FOUND);
			response.setContentLength(0);
			return;
		}
		chain.doFilter(request, response);
	}
}
