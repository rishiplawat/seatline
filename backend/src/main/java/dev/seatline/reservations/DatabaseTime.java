package dev.seatline.reservations;

import java.time.Instant;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

@Component
public class DatabaseTime {
  private final JdbcTemplate jdbc;

  public DatabaseTime(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  public Instant now() {
    return jdbc.queryForObject("select clock_timestamp()", (r, n) -> r.getTimestamp(1).toInstant());
  }
}
