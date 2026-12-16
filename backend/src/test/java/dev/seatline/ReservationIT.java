package dev.seatline;

import static org.assertj.core.api.Assertions.*;

import dev.seatline.api.ApiException;
import dev.seatline.api.Models.*;
import dev.seatline.catalogue.Catalogue;
import dev.seatline.catalogue.CatalogueCache;
import dev.seatline.reservations.*;
import java.net.URI;
import java.net.http.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.BooleanSupplier;
import java.util.function.Supplier;
import org.junit.jupiter.api.*;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.JdbcTemplate;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.ObjectMapper;

class ReservationIT {
  static final UUID EVENT = UUID.fromString("10000000-0000-0000-0000-000000000004");
  static final AtomicReference<Instant> NOW =
      new AtomicReference<>(Instant.parse("2027-01-01T00:00:00Z"));
  static ConfigurableApplicationContext context;
  static PostgreSQLContainer postgres;
  static String url, user, password;
  static Reservations reservations;
  static JdbcTemplate jdbc;
  static ObjectMapper json;

  @TestConfiguration(proxyBeanMethods = false)
  static class ClockConfiguration {
    @Bean
    @Primary
    DatabaseTime controlledTime(JdbcTemplate jdbc) {
      return new DatabaseTime(jdbc) {
        @Override
        public Instant now() {
          return NOW.get();
        }
      };
    }
  }

  @BeforeAll
  static void start() {
    // Explicit opt-in to a real external PostgreSQL supports native local verification.
    // Default and CI always require Testcontainers: no disabledWithoutDocker or silent skips.
    url = System.getProperty("seatline.test.database-url");
    if (url == null) {
      postgres = new PostgreSQLContainer("postgres:18.6-alpine");
      postgres.start();
      url = postgres.getJdbcUrl();
      user = postgres.getUsername();
      password = postgres.getPassword();
    } else {
      user = System.getProperty("seatline.test.database-user", "seatline");
      password = System.getProperty("seatline.test.database-password", "");
    }
    context = newContext();
    bind();
  }

  static ConfigurableApplicationContext newContext() {
    return new SpringApplicationBuilder(SeatlineApplication.class, ClockConfiguration.class)
        .run(
            "--spring.profiles.active=demo,diagnostic",
            "--server.port=0",
            "--spring.datasource.url=" + url,
            "--spring.datasource.username=" + user,
            "--spring.datasource.password=" + password,
            "--spring.datasource.hikari.data-source-properties.ApplicationName=seatline-tests",
            "--spring.data.redis.port=1",
            "--spring.data.redis.host=127.0.0.1",
            "--spring.main.banner-mode=off");
  }

  static void bind() {
    reservations = context.getBean(Reservations.class);
    jdbc = context.getBean(JdbcTemplate.class);
    json = context.getBean(ObjectMapper.class);
  }

  @AfterAll
  static void stop() {
    if (context != null) context.close();
    if (postgres != null) postgres.stop();
  }

  @BeforeEach
  void reset() {
    jdbc.execute("truncate booking_refund,booking,allocation,hold_seat,seat_hold,idempotency");
    NOW.set(Instant.parse("2027-01-01T00:00:00Z"));
  }

  static UUID seat(int n) {
    return UUID.fromString("20000000-0000-0000-0000-" + String.format("%012d", n));
  }

  @Test
  void simultaneousRefundsReleaseAllSeatsOnceAndCannotReleaseAReplacementOwnersSeats()
      throws Exception {
    UUID hold = holdId(reservations.create("alice", "held", input(1, 2)));
    UUID booking =
        holdId(reservations.confirm("alice", "paid", hold, new Confirm(PaymentOutcome.SUCCESS)));
    var results =
        overlap(
            seat(1),
            () -> Idempotency.Outcome.of(200, reservations.refund(booking)),
            () -> Idempotency.Outcome.of(200, reservations.refund(booking)));
    assertThat(results)
        .extracting(r -> ((Refund) r.body()).id())
        .containsOnly(((Refund) results.getFirst().body()).id());
    assertThat(jdbc.queryForObject("select count(*) from booking_refund", Integer.class))
        .isEqualTo(1);
    assertThat(jdbc.queryForObject("select count(*) from allocation", Integer.class)).isZero();
    assertThat(reservations.booking("alice", booking).status()).isEqualTo("REFUNDED");
    assertThat(reservations.booking("alice", booking).refundedAt()).isEqualTo(NOW.get());
    assertThat(reservations.bookings("alice", 0, 20).items()).hasSize(1);
    assertThat(reservations.create("bob", "replacement", input(1, 2)).status()).isEqualTo(201);
    reservations.refund(booking);
    assertThat(jdbc.queryForObject("select count(*) from allocation", Integer.class)).isEqualTo(2);
    assertCode(
        reservations.confirm("alice", "after-refund", hold, new Confirm(PaymentOutcome.SUCCESS)),
        409,
        "BOOKING_REFUNDED");
    assertThat(
            reservations
                .confirm("alice", "paid", hold, new Confirm(PaymentOutcome.SUCCESS))
                .replayed())
        .isTrue();
    assertThat(jdbc.queryForObject("select count(*) from booking", Integer.class)).isEqualTo(1);
  }

  @Test
  void refundAndConfirmationRetryCannotReconfirmOrDuplicateABooking() throws Exception {
    UUID hold = holdId(reservations.create("alice", "held", input(1)));
    UUID booking =
        holdId(reservations.confirm("alice", "paid", hold, new Confirm(PaymentOutcome.SUCCESS)));
    overlap(
        seat(1),
        () -> Idempotency.Outcome.of(200, reservations.refund(booking)),
        () -> reservations.confirm("alice", "retry", hold, new Confirm(PaymentOutcome.SUCCESS)));
    assertThat(reservations.hold("alice", hold).status()).isEqualTo("REFUNDED");
    assertThat(jdbc.queryForObject("select count(*) from booking", Integer.class)).isEqualTo(1);
    assertThat(jdbc.queryForObject("select count(*) from allocation", Integer.class)).isZero();
  }

  static CreateHold input(int... seats) {
    return new CreateHold(EVENT, Arrays.stream(seats).mapToObj(ReservationIT::seat).toList());
  }

  static UUID holdId(Idempotency.Outcome o) {
    return UUID.fromString(json.valueToTree(o.body()).path("id").asText());
  }

  static void assertCode(Idempotency.Outcome o, int status, String code) {
    assertThat(o.status()).isEqualTo(status);
    assertThat(json.valueToTree(o.body()).path("code").asText()).isEqualTo(code);
  }

  @Test
  void competingCustomersHaveOneWinnerAndOnePersistedAllocation() throws Exception {
    var results =
        overlap(
            seat(1),
            () -> reservations.create("alice", "a", input(1)),
            () -> reservations.create("bob", "b", input(1)));
    assertThat(results).extracting(Idempotency.Outcome::status).containsExactlyInAnyOrder(201, 409);
    assertThat(jdbc.queryForObject("select count(*) from allocation", Integer.class)).isEqualTo(1);
    assertThat(jdbc.queryForObject("select count(*) from seat_hold", Integer.class)).isEqualTo(1);
  }

  @Test
  void overlappingMultiSeatRequestsRollBackEveryLosingSeat() throws Exception {
    var results =
        overlap(
            seat(2),
            () -> reservations.create("alice", "multi-a", input(1, 2)),
            () -> reservations.create("bob", "multi-b", input(2, 3)));
    assertThat(results).extracting(Idempotency.Outcome::status).containsExactlyInAnyOrder(201, 409);
    assertThat(jdbc.queryForObject("select count(*) from allocation", Integer.class)).isEqualTo(2);
    assertThat(jdbc.queryForObject("select count(distinct hold_id) from allocation", Integer.class))
        .isEqualTo(1);
    assertThat(jdbc.queryForObject("select count(*) from hold_seat", Integer.class)).isEqualTo(2);
  }

  @Test
  void duplicateInvalidAndMismatchedSeatsChangeNoInventory() {
    assertCode(reservations.create("alice", "dup", input(1, 1)), 400, "DUPLICATE_SEATS");
    assertCode(reservations.create("alice", "invalid", input(1, 99)), 400, "INVALID_SEATS");
    UUID other =
        jdbc.queryForObject(
            "select id from event_seat where event_id<>? limit 1", UUID.class, EVENT);
    assertCode(
        reservations.create("alice", "wrong-event", new CreateHold(EVENT, List.of(seat(1), other))),
        400,
        "INVALID_SEATS");
    assertThatThrownBy(
            () -> reservations.create("alice", "large", input(1, 2, 3, 4, 5, 6, 1, 2, 3)))
        .isInstanceOf(ApiException.class);
    assertThat(jdbc.queryForObject("select count(*) from allocation", Integer.class)).isZero();
  }

  @Test
  void expiryRequiresNoCleanupAndOldHoldCannotStealReallocatedSeat() {
    UUID old = holdId(reservations.create("alice", "old", input(1)));
    NOW.set(reservations.hold("alice", old).expiresAt());
    assertThat(reservations.hold("alice", old).status()).isEqualTo("EXPIRED");
    assertCode(
        reservations.confirm("alice", "expired", old, new Confirm(PaymentOutcome.SUCCESS)),
        410,
        "HOLD_EXPIRED");
    assertThat(reservations.create("bob", "replacement", input(1)).status()).isEqualTo(201);
    assertCode(
        reservations.confirm("alice", "expired-again", old, new Confirm(PaymentOutcome.SUCCESS)),
        410,
        "HOLD_EXPIRED");
    assertThat(jdbc.queryForObject("select count(*) from booking", Integer.class)).isZero();
  }

  @Test
  void confirmationSamplesTimeAfterDatabaseLockWait() throws Exception {
    UUID hold = holdId(reservations.create("alice", "held", input(1)));
    try (Connection blocker = lock(seat(1));
        var pool = Executors.newFixedThreadPool(1)) {
      Future<Idempotency.Outcome> result =
          pool.submit(() ->
              reservations.confirm("alice", "late", hold, new Confirm(PaymentOutcome.SUCCESS)));
      awaitLocks(1);
      NOW.set(reservations.hold("alice", hold).expiresAt());
      blocker.commit();
      assertCode(result.get(10, TimeUnit.SECONDS), 410, "HOLD_EXPIRED");
      assertThat(jdbc.queryForObject("select count(*) from booking", Integer.class)).isZero();
    }
  }

  @Test
  void simultaneousDuplicateHoldCreationHasOneOutcome() throws Exception {
    var results =
        overlap(
            seat(1),
            () -> reservations.create("alice", "same", input(1, 2)),
            () -> reservations.create("alice", "same", input(2, 1)));
    assertThat(results).extracting(Idempotency.Outcome::status).containsOnly(201);
    assertThat(results).extracting(ReservationIT::holdId).containsOnly(holdId(results.getFirst()));
    assertThat(results.stream().filter(Idempotency.Outcome::replayed).count()).isEqualTo(1);
    assertThat(jdbc.queryForObject("select count(*) from seat_hold", Integer.class)).isEqualTo(1);
  }

  @Test
  void simultaneousConfirmationAndRetriesNeverDuplicateBookings() throws Exception {
    UUID hold = holdId(reservations.create("alice", "held", input(1)));
    var results =
        overlap(
            seat(1),
            () ->
                reservations.confirm("alice", "confirm", hold, new Confirm(PaymentOutcome.SUCCESS)),
            () ->
                reservations.confirm(
                    "alice", "confirm", hold, new Confirm(PaymentOutcome.SUCCESS)));
    assertThat(results).extracting(Idempotency.Outcome::status).containsOnly(200);
    assertThat(holdId(results.get(0))).isEqualTo(holdId(results.get(1)));
    assertThat(
            holdId(
                reservations.confirm(
                    "alice", "another-key", hold, new Confirm(PaymentOutcome.SUCCESS))))
        .isEqualTo(holdId(results.getFirst()));
    assertThat(jdbc.queryForObject("select count(*) from booking", Integer.class)).isEqualTo(1);
  }

  @Test
  void cancellationAndConfirmationHaveOneTerminalWinner() throws Exception {
    UUID hold = holdId(reservations.create("alice", "held", input(1)));
    var results =
        overlap(
            seat(1),
            () ->
                reservations.confirm("alice", "confirm", hold, new Confirm(PaymentOutcome.SUCCESS)),
            () -> {
              try {
                return Idempotency.Outcome.of(200, reservations.cancel("alice", hold));
              } catch (ApiException e) {
                return Idempotency.Outcome.of(e.status(), new Failure(e.code(), e.getMessage()));
              }
            });
    assertThat(results).extracting(Idempotency.Outcome::status).containsExactlyInAnyOrder(200, 409);
    String status = reservations.hold("alice", hold).status();
    assertThat(status).isIn("CONFIRMED", "CANCELLED");
    int expected = status.equals("CONFIRMED") ? 1 : 0;
    assertThat(jdbc.queryForObject("select count(*) from booking", Integer.class))
        .isEqualTo(expected);
    assertThat(jdbc.queryForObject("select count(*) from allocation", Integer.class))
        .isEqualTo(expected);
  }

  @Test
  void expiryRaceRechecksConfirmationAndAllowsNewCustomer() throws Exception {
    UUID hold = holdId(reservations.create("alice", "held", input(1)));
    NOW.set(reservations.hold("alice", hold).expiresAt());
    var results =
        overlap(
            seat(1),
            () ->
                reservations.confirm(
                    "alice", "too-late", hold, new Confirm(PaymentOutcome.SUCCESS)),
            () -> reservations.create("bob", "new", input(1)));
    assertThat(results).extracting(Idempotency.Outcome::status).containsExactlyInAnyOrder(410, 201);
    assertThat(jdbc.queryForObject("select count(*) from booking", Integer.class)).isZero();
    assertThat(
            jdbc.queryForObject(
                "select h.customer_id from allocation a join seat_hold h on h.id=a.hold_id",
                String.class))
        .isEqualTo("bob");
  }

  @Test
  void keyMismatchIsRejectedAndCallerAndOperationScopesAreIndependent() {
    UUID hold = holdId(reservations.create("alice", "scoped", input(1)));
    assertThatThrownBy(() -> reservations.create("alice", "scoped", input(2)))
        .isInstanceOfSatisfying(
            ApiException.class, e -> assertThat(e.code()).isEqualTo("IDEMPOTENCY_CONFLICT"));
    assertThat(reservations.create("bob", "scoped", input(2)).status()).isEqualTo(201);
    assertThat(
            reservations
                .confirm("alice", "scoped", hold, new Confirm(PaymentOutcome.SUCCESS))
                .status())
        .isEqualTo(200);
    assertThatThrownBy(() ->
            reservations.confirm("alice", "scoped", hold, new Confirm(PaymentOutcome.DECLINE)))
        .isInstanceOfSatisfying(
            ApiException.class, e -> assertThat(e.code()).isEqualTo("IDEMPOTENCY_CONFLICT"));
  }

  @Test
  void declineRetainsHoldAndReplaysUntilNewAttemptUsesNewKey() {
    UUID hold = holdId(reservations.create("alice", "held", input(1)));
    assertCode(
        reservations.confirm("alice", "decline", hold, new Confirm(PaymentOutcome.DECLINE)),
        402,
        "PAYMENT_DECLINED");
    assertThat(reservations.hold("alice", hold).status()).isEqualTo("ACTIVE");
    assertCode(reservations.create("bob", "loser", input(1)), 409, "SEAT_UNAVAILABLE");
    assertThat(
            reservations
                .confirm("alice", "decline", hold, new Confirm(PaymentOutcome.DECLINE))
                .replayed())
        .isTrue();
    assertThat(
            reservations
                .confirm("alice", "success", hold, new Confirm(PaymentOutcome.SUCCESS))
                .status())
        .isEqualTo(200);
  }

  @Test
  void holdReplayIsHistoricalAfterExpiryAndBusinessFailureReplaysAfterAvailabilityChanges() {
    UUID hold = holdId(reservations.create("alice", "held", input(1)));
    assertCode(reservations.create("bob", "conflict", input(1)), 409, "SEAT_UNAVAILABLE");
    NOW.set(reservations.hold("alice", hold).expiresAt());
    var replay = reservations.create("alice", "held", input(1));
    assertThat(replay.replayed()).isTrue();
    assertThat(json.valueToTree(replay.body()).path("status").asText()).isEqualTo("ACTIVE");
    assertCode(reservations.create("bob", "conflict", input(1)), 409, "SEAT_UNAVAILABLE");
    assertThat(reservations.create("bob", "new", input(1)).status()).isEqualTo(201);
  }

  @Test
  void cancelledHoldIsRepeatableAndCannotConfirm() {
    UUID hold = holdId(reservations.create("alice", "held", input(1)));
    assertThat(reservations.cancel("alice", hold).status()).isEqualTo("CANCELLED");
    assertThat(reservations.cancel("alice", hold).status()).isEqualTo("CANCELLED");
    assertCode(
        reservations.confirm("alice", "cancelled", hold, new Confirm(PaymentOutcome.SUCCESS)),
        409,
        "HOLD_CANCELLED");
    assertThat(reservations.create("bob", "released", input(1)).status()).isEqualTo(201);
  }

  @Test
  void httpOwnershipRolesValidationAndRequestCorrelation() throws Exception {
    UUID hold = holdId(reservations.create("alice", "held", input(1)));
    assertThat(http("GET", "/api/v1/holds/" + hold, null, null, null).statusCode()).isEqualTo(401);
    var privateHold = http("GET", "/api/v1/holds/" + hold, "demo-bob-token", null, null);
    assertThat(privateHold.statusCode()).isEqualTo(404);
    assertThat(json.readTree(privateHold.body()).path("requestId").asText())
        .isEqualTo(privateHold.headers().firstValue("X-Request-ID").orElseThrow());
    assertThat(http("DELETE", "/api/v1/holds/" + hold, "demo-bob-token", null, null).statusCode())
        .isEqualTo(404);
    assertThat(
            http(
                    "POST",
                    "/api/v1/holds/" + hold + "/simulated-checkout",
                    "demo-bob-token",
                    "{\"outcome\":\"SUCCESS\"}",
                    "other")
                .statusCode())
        .isEqualTo(404);
    assertThat(
            http("GET", "/api/v1/organiser/summary", "demo-alice-token", null, null).statusCode())
        .isEqualTo(403);
    assertThat(
            http("GET", "/api/v1/organiser/summary", "demo-organiser-token", null, null)
                .statusCode())
        .isEqualTo(200);
    assertThat(
            http("GET", "/api/v1/diagnostics/holds/" + hold, "demo-alice-token", null, null)
                .statusCode())
        .isEqualTo(403);
    assertThat(
            http("GET", "/api/v1/diagnostics/holds/" + hold, "demo-organiser-token", null, null)
                .statusCode())
        .isEqualTo(200);
    assertThat(
            http(
                    "POST",
                    "/api/v1/holds",
                    "demo-organiser-token",
                    json.writeValueAsString(input(2)),
                    "org")
                .statusCode())
        .isEqualTo(403);
    assertThat(
            http(
                    "POST",
                    "/api/v1/holds",
                    "demo-alice-token",
                    "{\"eventId\":\"" + EVENT + "\",\"seatIds\":[]}",
                    "empty")
                .statusCode())
        .isEqualTo(400);
    assertThat(
            http(
                    "POST",
                    "/api/v1/holds",
                    "demo-alice-token",
                    json.writeValueAsString(input(2)),
                    null)
                .statusCode())
        .isEqualTo(400);
    assertThat(http("GET", "/api/v1/events?size=500", null, null, null).statusCode())
        .isEqualTo(400);
    assertThat(http("GET", "/api/v1/events/not-a-uuid", null, null, null).statusCode())
        .isEqualTo(400);
    assertThat(http("GET", "/api/v1/me", "alice", null, null).statusCode()).isEqualTo(401);
    UUID booking =
        holdId(reservations.confirm("alice", "confirm", hold, new Confirm(PaymentOutcome.SUCCESS)));
    assertThat(
            http("GET", "/api/v1/bookings/" + booking, "demo-bob-token", null, null).statusCode())
        .isEqualTo(404);
    assertThat(
            json.readTree(http("GET", "/api/v1/bookings", "demo-bob-token", null, null).body())
                .path("total")
                .asInt())
        .isZero();
    assertThat(http("GET", "/actuator/health/liveness", null, null, null).statusCode())
        .isEqualTo(200);
    assertThat(http("GET", "/actuator/health/readiness", null, null, null).statusCode())
        .isEqualTo(200);
    assertThat(http("GET", "/actuator/env", "demo-organiser-token", null, null).statusCode())
        .isEqualTo(403);
  }

  @Test
  void httpReplayUsesCurrentRequestIdAndOpenApiMatchesCoreOperations() throws Exception {
    var created =
        http(
            "POST", "/api/v1/holds", "demo-alice-token", json.writeValueAsString(input(1)), "http");
    assertThat(created.statusCode()).isEqualTo(201);
    var replay =
        http(
            "POST", "/api/v1/holds", "demo-alice-token", json.writeValueAsString(input(1)), "http");
    assertThat(replay.headers().firstValue("Idempotency-Replayed")).contains("true");
    assertThat(replay.body()).isEqualTo(created.body());
    var api = http("GET", "/api/openapi", null, null, null);
    assertThat(api.statusCode()).isEqualTo(200);
    assertThat(json.readTree(api.body()).path("paths").has("/api/v1/holds/{id}/simulated-checkout"))
        .isTrue();
    var contract = json.readTree(api.body());
    var createdResponse =
        contract.path("paths").path("/api/v1/holds").path("post").path("responses").path("201");
    assertThat(
            createdResponse
                .path("content")
                .path("application/json")
                .path("schema")
                .path("$ref")
                .asText())
        .isEqualTo("#/components/schemas/Hold");
    assertThat(
            createdResponse
                .path("headers")
                .path("Idempotency-Replayed")
                .path("schema")
                .path("type")
                .asText())
        .isEqualTo("boolean");
    assertThat(
            contract
                .path("components")
                .path("schemas")
                .path("ApiError")
                .path("properties")
                .path("requestId")
                .path("type")
                .asText())
        .isEqualTo("string");
  }

  @Test
  void committedStateSurvivesRestartAndAnotherInstanceUsesSameLocks() {
    UUID active = holdId(reservations.create("alice", "active", input(1)));
    UUID toBook = holdId(reservations.create("alice", "book", input(2)));
    UUID booking =
        holdId(
            reservations.confirm("alice", "confirm", toBook, new Confirm(PaymentOutcome.SUCCESS)));
    try (var second = newContext()) {
      assertCode(
          second.getBean(Reservations.class).create("bob", "instance-two", input(1)),
          409,
          "SEAT_UNAVAILABLE");
    }
    context.close();
    context = newContext();
    bind();
    assertThat(reservations.hold("alice", active).status()).isEqualTo("ACTIVE");
    assertThat(reservations.booking("alice", booking).holdId()).isEqualTo(toBook);
    assertThat(
            holdId(
                reservations.confirm(
                    "alice", "confirm", toBook, new Confirm(PaymentOutcome.SUCCESS))))
        .isEqualTo(booking);
    assertThat(jdbc.queryForObject("select count(*) from booking", Integer.class)).isEqualTo(1);
  }

  @Test
  void unsupportedMediaTypesReturnStructuredClientErrors() throws Exception {
    String origin = "http://localhost:" + context.getEnvironment().getProperty("local.server.port");
    var xml =
        HttpRequest.newBuilder(URI.create(origin + "/api/v1/holds"))
            .header("Authorization", "Bearer demo-alice-token")
            .header("Idempotency-Key", "xml")
            .header("Content-Type", "application/xml")
            .POST(HttpRequest.BodyPublishers.ofString("<hold/>"))
            .build();
    var rejected = HttpClient.newHttpClient().send(xml, HttpResponse.BodyHandlers.ofString());
    assertThat(rejected.statusCode()).isEqualTo(415);
    assertThat(json.readTree(rejected.body()).path("code").asText())
        .isEqualTo("UNSUPPORTED_MEDIA_TYPE");
    var plain =
        HttpRequest.newBuilder(URI.create(origin + "/api/v1/events"))
            .header("Accept", "text/plain")
            .GET()
            .build();
    assertThat(
            HttpClient.newHttpClient()
                .send(plain, HttpResponse.BodyHandlers.ofString())
                .statusCode())
        .isEqualTo(406);
  }

  @Test
  void seatMapDoesNotDiscloseOwnerAndReclaimsEffectiveExpiry() {
    UUID hold = holdId(reservations.create("alice", "held", input(1)));
    var catalogue = context.getBean(Catalogue.class);
    assertThat(catalogue.seats(EVENT).seats().getFirst().availability()).isEqualTo("HELD");
    NOW.set(reservations.hold("alice", hold).expiresAt());
    assertThat(catalogue.seats(EVENT).seats().getFirst().availability()).isEqualTo("AVAILABLE");
  }

  @Test
  void unavailableRedisFallsBackAndDoesNotBlockBooking() {
    var catalogue = context.getBean(Catalogue.class);
    assertThat(catalogue.list(0, 20, "Contention", "", "").total()).isEqualTo(1);
    assertThat(context.getBean(CatalogueCache.class).diagnostics().get("status"))
        .isEqualTo("DEGRADED");
    UUID hold = holdId(reservations.create("alice", "no-cache", input(1)));
    assertThat(
            reservations
                .confirm("alice", "no-cache-pay", hold, new Confirm(PaymentOutcome.SUCCESS))
                .status())
        .isEqualTo(200);
  }

  @Test
  void bodiesAreBoundedAndCannotInjectIdentityOrRoles() throws Exception {
    String injected = json.writeValueAsString(input(1));
    injected =
        injected.substring(0, injected.length() - 1)
            + ",\"userId\":\"bob\",\"role\":\"ORGANISER\"}";
    assertThat(http("POST", "/api/v1/holds", "demo-alice-token", injected, "spoof").statusCode())
        .isEqualTo(400);
    var large = http("POST", "/api/v1/holds", "demo-alice-token", "x".repeat(16385), "large");
    assertThat(large.statusCode()).isEqualTo(413);
    assertThat(json.readTree(large.body()).path("code").asText()).isEqualTo("REQUEST_TOO_LARGE");
    assertThat(jdbc.queryForObject("select count(*) from seat_hold", Integer.class)).isZero();
  }

  @Test
  void diagnosticsAreAbsentWithoutExplicitProfileAndProductionAuthFailsClosed() throws Exception {
    try (var standard =
        new SpringApplicationBuilder(SeatlineApplication.class)
            .run(
                "--spring.profiles.active=demo",
                "--server.port=0",
                "--spring.datasource.url=" + url,
                "--spring.datasource.username=" + user,
                "--spring.datasource.password=" + password,
                "--spring.data.redis.port=1")) {
      String port = standard.getEnvironment().getProperty("local.server.port");
      var response =
          HttpClient.newHttpClient()
              .send(
                  HttpRequest.newBuilder(
                          URI.create(
                              "http://localhost:"
                                  + port
                                  + "/api/v1/diagnostics/holds/"
                                  + UUID.randomUUID()))
                      .header("Authorization", "Bearer demo-organiser-token")
                      .GET()
                      .build(),
                  HttpResponse.BodyHandlers.ofString());
      assertThat(response.statusCode()).isEqualTo(404);
    }
    assertThatThrownBy(() ->
            new SpringApplicationBuilder(SeatlineApplication.class)
                .run(
                    "--spring.profiles.active=production",
                    // An empty non-demo schema isolates auth startup from demo-only migration
                    // history.
                    "--spring.flyway.default-schema=production_auth_test",
                    "--server.port=0",
                    "--spring.datasource.url=" + url,
                    "--spring.datasource.username=" + user,
                    "--spring.datasource.password=" + password))
        .hasStackTraceContaining("Production authentication is not configured");
  }

  static List<Idempotency.Outcome> overlap(
      UUID lockedSeat, Supplier<Idempotency.Outcome> first, Supplier<Idempotency.Outcome> second)
      throws Exception {
    try (Connection blocker = lock(lockedSeat);
        var pool = Executors.newFixedThreadPool(2)) {
      var gate = new CyclicBarrier(2);
      Future<Idempotency.Outcome> a =
          pool.submit(() -> {
            gate.await(5, TimeUnit.SECONDS);
            return first.get();
          });
      Future<Idempotency.Outcome> b =
          pool.submit(() -> {
            gate.await(5, TimeUnit.SECONDS);
            return second.get();
          });
      awaitLocks(2); // Both transactions must actually wait inside PostgreSQL before release.
      blocker.commit();
      return List.of(a.get(10, TimeUnit.SECONDS), b.get(10, TimeUnit.SECONDS));
    }
  }

  static Connection lock(UUID seat) throws SQLException {
    Connection connection = DriverManager.getConnection(url, user, password);
    connection.setAutoCommit(false);
    try (var statement =
        connection.prepareStatement("select id from event_seat where id=? for update")) {
      statement.setObject(1, seat);
      statement.executeQuery().close();
    }
    return connection;
  }

  static void awaitLocks(int count) {
    await(() ->
        jdbc.queryForObject(
                "select count(*) from pg_stat_activity where datname=current_database() and"
                    + " application_name='seatline-tests' and wait_event_type='Lock'",
                Integer.class)
            >= count);
  }

  static void await(BooleanSupplier ready) {
    long deadline = System.nanoTime() + Duration.ofSeconds(2).toNanos();
    while (!ready.getAsBoolean()) {
      if (System.nanoTime() > deadline) fail("Expected deliberate overlapping database lock waits");
      Thread.yield();
    }
  }

  static HttpResponse<String> http(
      String method, String path, String token, String body, String key) throws Exception {
    int port = Integer.parseInt(context.getEnvironment().getProperty("local.server.port"));
    var request =
        HttpRequest.newBuilder(URI.create("http://localhost:" + port + path))
            .timeout(Duration.ofSeconds(15));
    if (token != null) request.header("Authorization", "Bearer " + token);
    if (key != null) request.header("Idempotency-Key", key);
    if (body != null) request.header("Content-Type", "application/json");
    return HttpClient.newHttpClient()
        .send(
            request
                .method(
                    method,
                    body == null
                        ? HttpRequest.BodyPublishers.noBody()
                        : HttpRequest.BodyPublishers.ofString(body))
                .build(),
            HttpResponse.BodyHandlers.ofString());
  }
}
