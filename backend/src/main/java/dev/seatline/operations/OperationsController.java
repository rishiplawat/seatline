package dev.seatline.operations;

import dev.seatline.api.Models;
import dev.seatline.catalogue.CatalogueCache;
import dev.seatline.reservations.DatabaseTime;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1")
public class OperationsController {
  private final JdbcTemplate jdbc;
  private final CatalogueCache cache;
  private final DatabaseTime time;

  public OperationsController(JdbcTemplate jdbc, CatalogueCache cache, DatabaseTime time) {
    this.jdbc = jdbc;
    this.cache = cache;
    this.time = time;
  }

  @GetMapping("/meta")
  @Operation(summary = "Public application and API capabilities")
  public Map<String, Object> meta() {
    return Map.of(
        "application",
        "Seatline",
        "version",
        "0.1.0",
        "apiVersion",
        "v1",
        "operationalContract",
        "v1",
        "mode",
        "demo",
        "capabilities",
        List.of(
            "catalogue",
            "atomic-holds",
            "durable-idempotency",
            "simulated-checkout",
            "booking-history",
            "organiser-summary"),
        "payments",
        "simulated-only");
  }

  @GetMapping("/me")
  @SecurityRequirement(name = "demoBearer")
  @Operation(summary = "Inspect the authenticated demo identity")
  public Models.Identity me(Authentication authentication) {
    String role = authentication.getAuthorities().iterator().next().getAuthority().substring(5);
    return new Models.Identity(authentication.getName(), role, "demo");
  }

  @GetMapping("/organiser/summary")
  @SecurityRequirement(name = "demoBearer")
  @Operation(
      summary = "Organiser-only aggregate sales and cache status",
      description =
          "Counts and money only; no customer records. Amounts grouped by event/currency.")
  public Map<String, Object> summary() {
    var now = time.now();
    var events =
        jdbc.queryForList(
            """
            select e.id as event_id,e.title,e.currency,
            (select count(*) from event_seat s where s.event_id=e.id) as total_seats,
            (select count(*) from allocation a join seat_hold h on h.id=a.hold_id where h.event_id=e.id and h.status='CONFIRMED') as booked_seats,
            (select count(*) from allocation a join seat_hold h on h.id=a.hold_id where h.event_id=e.id and h.status='ACTIVE' and h.expires_at>?) as held_seats,
            (select coalesce(sum(hs.price_minor),0) from hold_seat hs join seat_hold h on h.id=hs.hold_id where h.event_id=e.id and h.status='CONFIRMED') as simulated_revenue_minor
            from event e order by e.starts_at,e.id
            """,
            java.sql.Timestamp.from(now));
    return Map.of("asOf", now, "events", events, "catalogueCache", cache.diagnostics());
  }
}
