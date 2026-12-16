package dev.seatline.reservations;

import dev.seatline.api.ApiException;
import dev.seatline.api.Models;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.function.Supplier;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;

@Component
public class Idempotency {
  public record Outcome(int status, Object body, boolean replayed) {
    public static Outcome of(int status, Object body) {
      return new Outcome(status, body, false);
    }
  }

  private final JdbcTemplate jdbc;
  private final TransactionTemplate tx;
  private final ObjectMapper json;

  public Idempotency(JdbcTemplate jdbc, TransactionTemplate tx, ObjectMapper json) {
    this.jdbc = jdbc;
    this.tx = tx;
    this.json = json;
  }

  public Outcome execute(
      String caller, String operation, String key, String canonical, Supplier<Outcome> work) {
    if (key == null || !key.matches("[A-Za-z0-9_.:-]{1,100}"))
      throw new ApiException(
          400,
          "INVALID_IDEMPOTENCY_KEY",
          "Use an Idempotency-Key of 1 to 100 ASCII token characters");
    String fingerprint = hash(canonical);
    return tx.execute(s -> {
      jdbc.execute("SET LOCAL lock_timeout = '3s'");
      jdbc.update(
          "insert into idempotency(caller,operation,key,fingerprint) values (?,?,?,?) on conflict"
              + " do nothing",
          caller,
          operation,
          key,
          fingerprint);
      var row =
          jdbc.queryForMap(
              "select fingerprint,http_status,body from idempotency where caller=? and operation=?"
                  + " and key=? for update",
              caller,
              operation,
              key);
      if (!fingerprint.equals(row.get("fingerprint")))
        throw new ApiException(
            409, "IDEMPOTENCY_CONFLICT", "This key was already used with different input");
      if (row.get("http_status") != null)
        return new Outcome(
            ((Number) row.get("http_status")).intValue(),
            json.readTree((String) row.get("body")),
            true);
      Outcome outcome;
      try {
        outcome = work.get();
      } catch (ApiException e) {
        outcome = Outcome.of(e.status(), new Models.Failure(e.code(), e.getMessage()));
      }
      jdbc.update(
          "update idempotency set http_status=?,body=? where caller=? and operation=? and key=?",
          outcome.status(),
          json.writeValueAsString(outcome.body()),
          caller,
          operation,
          key);
      return outcome;
    });
  }

  public static String hash(String value) {
    try {
      return HexFormat.of()
          .formatHex(
              MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8)));
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }
}
