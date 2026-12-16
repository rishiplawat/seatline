package dev.seatline.operations;

import dev.seatline.api.ApiException;
import dev.seatline.catalogue.CatalogueCache;
import dev.seatline.reservations.DatabaseTime;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;

@RestController
@Profile("diagnostic")
@RequestMapping("/api/v1/diagnostics")
@SecurityRequirement(name = "demoBearer")
public class DiagnosticController {
  private final JdbcTemplate jdbc;
  private final DatabaseTime time;
  private final CatalogueCache cache;

  public DiagnosticController(JdbcTemplate jdbc, DatabaseTime time, CatalogueCache cache) {
    this.jdbc = jdbc;
    this.time = time;
    this.cache = cache;
  }

  @GetMapping("/holds/{id}")
  @Operation(
      summary = "Local diagnostic profile only: read reservation state",
      description =
          "Organiser-only, no caller identity or arbitrary query access. No tracing or mutation.")
  public Map<String, Object> hold(@PathVariable UUID id) {
    var rows =
        jdbc.queryForList(
            """
            select h.id,h.event_id,h.status as persisted_status,h.created_at,h.expires_at,
            (select count(*) from hold_seat hs where hs.hold_id=h.id) as selected_seats,
            (select count(*) from allocation a where a.hold_id=h.id) as allocated_seats,
            (select b.id from booking b where b.hold_id=h.id) as booking_id
            from seat_hold h where h.id=?
            """,
            id);
    if (rows.isEmpty()) throw ApiException.missing();
    return Map.of(
        "databaseTime",
        time.now(),
        "reservation",
        rows.getFirst(),
        "catalogueCache",
        cache.diagnostics());
  }
}
