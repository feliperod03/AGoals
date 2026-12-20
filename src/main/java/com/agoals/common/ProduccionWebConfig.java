package com.agoals.common;

import jakarta.servlet.DispatcherType;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.core.Ordered;
import org.springframework.web.filter.ForwardedHeaderFilter;

/**
 * Filtros de servlet para el despliegue detrás de Vercel + Cloud Run. Orden (menor número, antes):
 * FiltroDeOrigen (HIGHEST_PRECEDENCE) → ForwardedHeaderFilter (HIGHEST_PRECEDENCE + 1) → Spring Security (-100).
 *
 * - FiltroDeOrigen solo existe si hay secreto configurado: en desarrollo y en los tests no se registra.
 * - ForwardedHeaderFilter propio solo con server.forward-headers-strategy=framework. Se registra uno propio, y no el de
 *   Boot, porque el de Boot usa new ForwardedHeaderFilter(), que prefiere la cabecera RFC 7239 "Forwarded" a
 *   X-Forwarded-For (un cliente podría falsificarla). Con new ForwardedHeaderFilter(false) solo se leen X-Forwarded-*,
 *   y de X-Forwarded-For se toma la primera IP (la que pone Vercel). Al existir este bean, el de Boot no se crea
 *   (@ConditionalOnMissingFilterBean).
 */
@Configuration
public class ProduccionWebConfig {

	@Bean
	@ConditionalOnProperty("agoals.seguridad.origen.secreto")
	public FilterRegistrationBean<FiltroDeOrigen> filtroDeOrigen(@Value("${agoals.seguridad.origen.secreto}") String secreto) {
		FilterRegistrationBean<FiltroDeOrigen> registro = new FilterRegistrationBean<>(new FiltroDeOrigen(secreto));
		registro.setOrder(Ordered.HIGHEST_PRECEDENCE);
		return registro;
	}

	@Bean
	@ConditionalOnProperty(name = "server.forward-headers-strategy", havingValue = "framework")
	public FilterRegistrationBean<ForwardedHeaderFilter> forwardedHeaderFilter(
			@Value("${server.tomcat.use-relative-redirects:false}") boolean redireccionesRelativas) {
		ForwardedHeaderFilter filtro = new ForwardedHeaderFilter(false);
		filtro.setRelativeRedirects(redireccionesRelativas);
		FilterRegistrationBean<ForwardedHeaderFilter> registro = new FilterRegistrationBean<>(filtro);
		// Mismos dispatchers que registra Boot para su ForwardedHeaderFilter.
		registro.setDispatcherTypes(DispatcherType.REQUEST, DispatcherType.ASYNC, DispatcherType.ERROR);
		registro.setOrder(Ordered.HIGHEST_PRECEDENCE + 1);
		return registro;
	}

	/**
	 * Fail-fast en prod: el secreto es obligatorio y válido, sin depender de cómo evalúe @ConditionalOnProperty un
	 * placeholder sin resolver. Sin la variable (o con un valor corto) la app no arranca.
	 */
	@Configuration
	@Profile("prod")
	static class SecretoObligatorioEnProd {

		@Bean
		Object secretoDeOrigenValidado(@Value("${agoals.seguridad.origen.secreto}") String secreto) {
			FiltroDeOrigen.validar(secreto);
			return new Object();
		}
	}
}
