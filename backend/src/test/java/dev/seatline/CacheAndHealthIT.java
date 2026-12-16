package dev.seatline;

import static org.assertj.core.api.Assertions.*;

import dev.seatline.api.Models.*;
import dev.seatline.catalogue.*;
import dev.seatline.reservations.Reservations;
import java.net.URI;
import java.net.http.*;
import java.time.Duration;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.jdbc.core.JdbcTemplate;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.postgresql.PostgreSQLContainer;

class CacheAndHealthIT {
  @Test
  void realRedisCacheTtlVersionInvalidationOutageAndReadiness() throws Exception {
    try (var postgres = new PostgreSQLContainer("postgres:18.6-alpine");
        var redis = new GenericContainer<>("redis:8.4.10-alpine").withExposedPorts(6379)) {
      postgres.start();
      redis.start();
      try (var app = start(postgres, redis, "1")) {
        var catalogue = app.getBean(Catalogue.class);
        var sql = app.getBean(JdbcTemplate.class);
        var cache = app.getBean(CatalogueCache.class);
        var client = app.getBean(StringRedisTemplate.class);
        UUID event = ReservationIT.EVENT;
        assertThat(catalogue.detail(event).title()).isEqualTo("Contention Lab");
        var keys = client.keys("catalogue:v1:1:*");
        assertThat(keys).hasSize(1);
        assertThat(client.getExpire(keys.iterator().next())).isBetween(1L, 60L);
        sql.update("update event set title='Changed catalogue' where id=?", event);
        assertThat(catalogue.detail(event).title())
            .isEqualTo("Contention Lab"); // Actual cache hit.
        try (var changed = start(postgres, redis, "2")) {
          assertThat(changed.getBean(Catalogue.class).detail(event).title())
              .isEqualTo("Changed catalogue");
        }
        // Use a separate cache instance so corruption backoff cannot mask the outage below.
        try (var corrupted = start(postgres, redis, "corruption")) {
          var corruptedCatalogue = corrupted.getBean(Catalogue.class);
          assertThat(corruptedCatalogue.detail(event).title()).isEqualTo("Changed catalogue");
          var corruptionKeys = client.keys("catalogue:v1:corruption:*");
          assertThat(corruptionKeys).hasSize(1);
          client
              .opsForValue()
              .set(corruptionKeys.iterator().next(), "null", Duration.ofSeconds(60));
          assertThat(corruptedCatalogue.detail(event).title()).isEqualTo("Changed catalogue");
          assertThat(corrupted.getBean(CatalogueCache.class).diagnostics().get("status"))
              .isEqualTo("DEGRADED");
        }
        assertThat(catalogue.list(0, 20, "", "", "").total()).isEqualTo(4);
        // Seat maps remain live even while catalogue data is cached.
        var reservations = app.getBean(Reservations.class);
        var created = reservations.create("alice", "cache-test", ReservationIT.input(1));
        UUID hold = ((Hold) created.body()).id();
        assertThat(catalogue.seats(event).seats().getFirst().availability()).isEqualTo("HELD");
        redis.stop();
        assertThat(catalogue.detail(event).title()).isEqualTo("Changed catalogue");
        assertThat(catalogue.list(0, 10, "Changed", "", "").total()).isEqualTo(1);
        assertThat(cache.diagnostics().get("status")).isEqualTo("DEGRADED");
        assertThat(
                reservations
                    .confirm("alice", "pay", hold, new Confirm(PaymentOutcome.SUCCESS))
                    .status())
            .isEqualTo(200);
        assertThat(status(app, "readiness")).isEqualTo(200);
        postgres.stop();
        assertThat(status(app, "readiness")).isEqualTo(503);
        assertThat(status(app, "liveness")).isEqualTo(200);
      }
    }
  }

  static ConfigurableApplicationContext start(
      PostgreSQLContainer postgres, GenericContainer<?> redis, String version) {
    return new SpringApplicationBuilder(SeatlineApplication.class)
        .run(
            "--spring.profiles.active=demo",
            "--server.port=0",
            "--spring.datasource.url=" + postgres.getJdbcUrl(),
            "--spring.datasource.username=" + postgres.getUsername(),
            "--spring.datasource.password=" + postgres.getPassword(),
            "--spring.data.redis.host=" + redis.getHost(),
            "--spring.data.redis.port=" + redis.getMappedPort(6379),
            "--seatline.catalogue-version=" + version,
            "--spring.main.banner-mode=off");
  }

  static int status(ConfigurableApplicationContext app, String group) throws Exception {
    String port = app.getEnvironment().getProperty("local.server.port");
    return HttpClient.newHttpClient()
        .send(
            HttpRequest.newBuilder(
                    URI.create("http://localhost:" + port + "/actuator/health/" + group))
                .timeout(Duration.ofSeconds(15))
                .GET()
                .build(),
            HttpResponse.BodyHandlers.discarding())
        .statusCode();
  }
}
