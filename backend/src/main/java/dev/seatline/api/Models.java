package dev.seatline.api;

import jakarta.validation.constraints.*;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public final class Models {
  private Models() {}

  public record Event(
      UUID id,
      String slug,
      String title,
      String category,
      String description,
      String venue,
      String city,
      Instant startsAt,
      String artworkKey,
      String currency) {}

  public record EventPage(List<Event> items, int page, int size, long total) {}

  public record Seat(
      UUID id,
      String section,
      String row,
      String label,
      int x,
      int y,
      long priceMinor,
      String currency,
      String availability) {}

  public record SeatMap(UUID eventId, Instant asOf, List<Seat> seats) {}

  public record SelectedSeat(UUID id, String section, String row, String label, long priceMinor) {}

  public record Hold(
      UUID id,
      UUID eventId,
      String status,
      Instant createdAt,
      Instant expiresAt,
      String currency,
      long totalMinor,
      List<SelectedSeat> seats) {}

  public record Booking(
      UUID id,
      UUID holdId,
      UUID eventId,
      Instant confirmedAt,
      String currency,
      long totalMinor,
      List<SelectedSeat> seats,
      String status,
      Instant refundedAt) {}

  public record Refund(
      UUID id, UUID bookingId, Instant refundedAt, long amountMinor, String currency) {}

  public record BookingPage(List<Booking> items, int page, int size, long total) {}

  public record CreateHold(
      @NotNull UUID eventId, @NotNull @Size(min = 1, max = 8) List<@NotNull UUID> seatIds) {}

  public enum PaymentOutcome {
    SUCCESS,
    DECLINE
  }

  public record Confirm(@NotNull PaymentOutcome outcome) {}

  public record Failure(String code, String message) {}

  public record Error(String code, String message, String requestId) {}

  public record Identity(String id, String role, String mode) {}
}
