package dev.seatline.api;

import dev.seatline.api.Models.*;
import dev.seatline.reservations.Idempotency;
import dev.seatline.reservations.Reservations;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.security.Principal;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import tools.jackson.databind.ObjectMapper;

@RestController
@RequestMapping("/api/v1")
@SecurityRequirement(name = "demoBearer")
public class ReservationController {
  private final Reservations reservations;
  private final ObjectMapper json;

  public ReservationController(Reservations reservations, ObjectMapper json) {
    this.reservations = reservations;
    this.json = json;
  }

  @PostMapping("/holds")
  @Operation(
      summary = "Atomically hold 1 to 8 seats",
      description =
          "Customer role. Required Idempotency-Key: 1..100 ASCII letters, digits, _, ., :, -."
              + " Replay returns original outcome even after expiry. Seat order is immaterial.")
  @ApiResponse(
      responseCode = "201",
      description = "Hold created (or original response replayed)",
      content = @Content(schema = @Schema(implementation = Hold.class)))
  public ResponseEntity<?> create(
      Principal caller,
      @RequestHeader("Idempotency-Key") String key,
      @Valid @RequestBody CreateHold input,
      HttpServletRequest request) {
    return response(reservations.create(caller.getName(), key, input), request);
  }

  @GetMapping("/holds/{id}")
  @Operation(summary = "Get an owned hold with its current effective status")
  public Hold hold(Principal caller, @PathVariable UUID id) {
    return reservations.hold(caller.getName(), id);
  }

  @DeleteMapping("/holds/{id}")
  @Operation(
      summary = "Cancel an owned active hold",
      description =
          "Repeated cancellation returns CANCELLED. Confirmed holds return 409; expired holds"
              + " return 410.")
  public Hold cancel(Principal caller, @PathVariable UUID id) {
    return reservations.cancel(caller.getName(), id);
  }

  @PostMapping("/holds/{id}/simulated-checkout")
  @Operation(
      summary = "SIMULATOR ONLY: confirm a hold",
      description =
          "No card details or real payment. SUCCESS creates one booking. DECLINE returns 402 and"
              + " leaves the hold active. Requires Idempotency-Key; same key/input replays the"
              + " original outcome. A new key on a confirmed hold returns its existing booking.")
  @ApiResponse(
      responseCode = "200",
      description = "Existing or newly confirmed simulated booking",
      content = @Content(schema = @Schema(implementation = Booking.class)))
  public ResponseEntity<?> confirm(
      Principal caller,
      @PathVariable UUID id,
      @RequestHeader("Idempotency-Key") String key,
      @Valid @RequestBody Confirm input,
      HttpServletRequest request) {
    return response(reservations.confirm(caller.getName(), key, id, input), request);
  }

  @GetMapping("/bookings/{id}")
  @Operation(summary = "Get an owned simulated booking")
  public Booking booking(Principal caller, @PathVariable UUID id) {
    return reservations.booking(caller.getName(), id);
  }

  @GetMapping("/bookings")
  @Operation(
      summary = "List customer bookings",
      description = "page 0..10000, size 1..50; newest first.")
  public BookingPage bookings(
      Principal caller,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "20") int size) {
    return reservations.bookings(caller.getName(), page, size);
  }

  private ResponseEntity<?> response(Idempotency.Outcome result, HttpServletRequest request) {
    Object body = result.body();
    if (result.status() >= 400) {
      var tree = json.valueToTree(body);
      request.setAttribute("errorCode", tree.path("code").asText());
      body =
          new Models.Error(
              tree.path("code").asText(),
              tree.path("message").asText(),
              (String) request.getAttribute("requestId"));
    }
    return ResponseEntity.status(result.status())
        .header("Idempotency-Replayed", Boolean.toString(result.replayed()))
        .body(body);
  }
}
