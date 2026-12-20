package com.agoals.common;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.ConfigDataApplicationContextInitializer;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.core.Ordered;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.web.filter.ForwardedHeaderFilter;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Sin base de datos: solo ProduccionWebConfig, cargando los application*.properties reales (incluido el perfil prod).
 */
class ProduccionWebConfigTest {

	private static final String SECRETO = "secreto-de-prueba-d1-0123456789-abcdef";

	private final ApplicationContextRunner runner = new ApplicationContextRunner()
			.withInitializer(new ConfigDataApplicationContextInitializer())
			.withUserConfiguration(ProduccionWebConfig.class);

	@Test
	void sinPropiedadesNoHayNingunFiltro() {
		runner.run(ctx -> {
			assertThat(ctx).hasNotFailed();
			assertThat(ctx).doesNotHaveBean(FiltroDeOrigen.class);
			assertThat(ctx.getBeansOfType(FilterRegistrationBean.class)).isEmpty();
		});
	}

	@Test
	void conSecretoYEstrategiaFrameworkHayLosDosFiltrosEnOrden() {
		runner.withPropertyValues("agoals.seguridad.origen.secreto=" + SECRETO, "server.forward-headers-strategy=framework")
				.run(ctx -> {
					assertThat(ctx).hasNotFailed();
					@SuppressWarnings("unchecked")
					FilterRegistrationBean<FiltroDeOrigen> origen = ctx.getBean("filtroDeOrigen", FilterRegistrationBean.class);
					@SuppressWarnings("unchecked")
					FilterRegistrationBean<ForwardedHeaderFilter> fwd = ctx.getBean("forwardedHeaderFilter",
							FilterRegistrationBean.class);
					assertThat(origen.getOrder()).isEqualTo(Ordered.HIGHEST_PRECEDENCE);
					assertThat(fwd.getOrder()).isEqualTo(Ordered.HIGHEST_PRECEDENCE + 1);
					assertThat(origen.getOrder()).isLessThan(fwd.getOrder());
				});
	}

	@Test
	void elForwardedHeaderFilterUsaLaPrimeraIpDeXForwardedForEIgnoraForwarded() {
		runner.withPropertyValues("server.forward-headers-strategy=framework").run(ctx -> {
			ForwardedHeaderFilter filtro = (ForwardedHeaderFilter) ctx
					.getBean("forwardedHeaderFilter", FilterRegistrationBean.class).getFilter();

			MockHttpServletRequest req = new MockHttpServletRequest("GET", "/api/auth/csrf");
			req.setRemoteAddr("10.0.0.1");
			req.addHeader("X-Forwarded-For", "198.51.100.7, 35.191.0.1");
			req.addHeader("Forwarded", "for=203.0.113.99");
			MockFilterChain cadena = new MockFilterChain();
			filtro.doFilter(req, new MockHttpServletResponse(), cadena);

			assertThat(cadena.getRequest().getRemoteAddr()).isEqualTo("198.51.100.7");
		});
	}

	@Test
	void prodSinSecretoNoArranca() {
		runner.withPropertyValues("spring.profiles.active=prod").run(ctx -> {
			assertThat(ctx).hasFailed();
			assertThat(rastro(ctx.getStartupFailure())).contains("AGOALS_SECRETO_ORIGEN");
		});
	}

	@Test
	void prodConSecretoCortoNoArranca() {
		runner.withPropertyValues("spring.profiles.active=prod", "AGOALS_SECRETO_ORIGEN=corto").run(ctx -> {
			assertThat(ctx).hasFailed();
			assertThat(rastro(ctx.getStartupFailure())).contains("al menos").doesNotContain("=corto");
		});
	}

	@Test
	void prodConSecretoValidoArrancaConElFiltroYLasCookiesSeguras() {
		runner.withPropertyValues("spring.profiles.active=prod", "AGOALS_SECRETO_ORIGEN=" + SECRETO).run(ctx -> {
			assertThat(ctx).hasNotFailed();
			assertThat(ctx).hasBean("filtroDeOrigen").hasBean("forwardedHeaderFilter");
			assertThat(ctx.getEnvironment().getProperty("agoals.seguridad.cookie-segura")).isEqualTo("true");
			assertThat(ctx.getEnvironment().getProperty("server.forward-headers-strategy")).isEqualTo("framework");
		});
	}

	@Test
	void prodSinVariablesDeBaseNoTieneValoresPorDefectoDeDesarrollo() {
		runner.withPropertyValues("spring.profiles.active=prod", "AGOALS_SECRETO_ORIGEN=" + SECRETO).run(ctx -> {
			for (String propiedad : new String[] { "spring.datasource.url", "spring.datasource.username",
					"spring.datasource.password" }) {
				assertThatThrownBy(() -> ctx.getEnvironment().getProperty(propiedad)).as(propiedad)
						.hasMessageContaining("DB_");
			}
		});
	}

	@Test
	void prodConVariablesDeBaseLasUsa() {
		runner.withPropertyValues("spring.profiles.active=prod", "AGOALS_SECRETO_ORIGEN=" + SECRETO, "DB_URL=jdbc:x",
				"DB_USER=u", "DB_PASSWORD=p").run(ctx -> {
					assertThat(ctx.getEnvironment().getProperty("spring.datasource.url")).isEqualTo("jdbc:x");
					assertThat(ctx.getEnvironment().getProperty("spring.datasource.hikari.maximum-pool-size")).isEqualTo("3");
				});
	}

	@Test
	void elPoolDeProdSeBindeaAHikariConLosValoresEsperados() {
		runner.withPropertyValues("spring.profiles.active=prod", "AGOALS_SECRETO_ORIGEN=" + SECRETO, "DB_URL=jdbc:x",
				"DB_USER=u", "DB_PASSWORD=p").run(ctx -> {
					// Hikari toma milisegundos: un sufijo como "60s" haría fallar el arranque real.
					com.zaxxer.hikari.HikariDataSource ds = new com.zaxxer.hikari.HikariDataSource();
					org.springframework.boot.context.properties.bind.Binder.get(ctx.getEnvironment())
							.bind("spring.datasource.hikari", org.springframework.boot.context.properties.bind.Bindable.ofInstance(ds));
					assertThat(ds.getMaximumPoolSize()).isEqualTo(3);
					assertThat(ds.getMinimumIdle()).isZero();
					assertThat(ds.getIdleTimeout()).isEqualTo(60_000);
					assertThat(ds.getMaxLifetime()).isEqualTo(300_000);
				});
	}

	private static String rastro(Throwable t) {
		StringBuilder sb = new StringBuilder();
		for (; t != null; t = t.getCause()) {
			sb.append(t.getMessage()).append('\n');
		}
		return sb.toString();
	}
}
