# syntax=docker/dockerfile:1

# ---- Etapa 1: compilar y extraer las capas del jar de Spring Boot ----
FROM eclipse-temurin:21-jdk-noble AS build
WORKDIR /build

# El wrapper llega sin permiso de ejecución desde Windows/Git.
COPY mvnw ./
COPY .mvn .mvn
COPY pom.xml ./
RUN chmod +x mvnw
COPY src src

# Sin tests: necesitan Postgres. La caché de ~/.m2 evita bajar las dependencias en cada build.
RUN --mount=type=cache,target=/root/.m2 ./mvnw -B -DskipTests package \
 && cp target/*.jar application.jar \
 && java -Djarmode=tools -jar application.jar extract --layers --destination extracted

# ---- Etapa 2: runtime (solo JRE) ----
FROM eclipse-temurin:21-jre-noble
RUN groupadd --system --gid 10001 agoals \
 && useradd --system --uid 10001 --gid agoals --no-create-home --shell /usr/sbin/nologin agoals
WORKDIR /application

# De la capa que menos cambia a la que más.
COPY --from=build /build/extracted/dependencies/ ./
COPY --from=build /build/extracted/spring-boot-loader/ ./
COPY --from=build /build/extracted/snapshot-dependencies/ ./
COPY --from=build /build/extracted/application/ ./

USER agoals

# Perfil prod fijado en la imagen: si el despliegue olvida la variable, falla cerrada (no corre sin filtro ni cookies Secure).
ENV SPRING_PROFILES_ACTIVE=prod
# Contenedor de 1 GiB: 75 % para el heap (~768 MB), el resto para metaspace, hilos y buffers.
# El ENTRYPOINT en forma exec no expande variables, por eso van en JAVA_TOOL_OPTIONS.
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75 -XX:+UseSerialGC -XX:+ExitOnOutOfMemoryError -Duser.timezone=America/Argentina/Buenos_Aires"

# Cloud Run inyecta PORT; en local, 8080 (ver application-prod.properties).
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "application.jar"]
