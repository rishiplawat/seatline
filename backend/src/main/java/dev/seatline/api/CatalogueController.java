package dev.seatline.api;

import dev.seatline.api.Models.*;
import dev.seatline.catalogue.Catalogue;
import io.swagger.v3.oas.annotations.Operation;
import java.util.UUID;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/events")
public class CatalogueController {
  private final Catalogue catalogue;

  public CatalogueController(Catalogue catalogue) {
    this.catalogue = catalogue;
  }

  @GetMapping
  @Operation(
      summary = "Browse fictional events",
      description =
          "Public catalogue. page 0..10000, size 1..50. q max 100, category max 40, city max 80"
              + " characters; category and city are case-insensitive exact filters.")
  public EventPage list(
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "20") int size,
      @RequestParam(required = false) String q,
      @RequestParam(required = false) String category,
      @RequestParam(required = false) String city) {
    return catalogue.list(page, size, q, category, city);
  }

  @GetMapping("/{id}")
  @Operation(summary = "Get public event details")
  public Event detail(@PathVariable UUID id) {
    return catalogue.detail(id);
  }

  @GetMapping("/{id}/seats")
  @Operation(
      summary = "Get uncached live seat availability",
      description =
          "Point-in-time view, no ownership information; availability is not a promise of"
              + " acquisition.")
  public SeatMap seats(@PathVariable UUID id) {
    return catalogue.seats(id);
  }
}
