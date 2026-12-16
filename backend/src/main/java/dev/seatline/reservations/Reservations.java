package dev.seatline.reservations;

import dev.seatline.api.ApiException;
import dev.seatline.api.Models.*;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

@Service
public class Reservations {
  private final JdbcTemplate jdbc;
  private final DatabaseTime time;
  private final Idempotency idempotency;
  private final TransactionTemplate tx;
  private final Duration duration;

  public Reservations(
      JdbcTemplate jdbc,
      DatabaseTime time,
      Idempotency idempotency,
      TransactionTemplate tx,
      @Value("${seatline.hold-duration}") Duration duration) {
    if (duration.compareTo(Duration.ofSeconds(10)) < 0
        || duration.compareTo(Duration.ofMinutes(30)) > 0)
      throw new IllegalArgumentException("Hold duration must be between 10 seconds and 30 minutes");
    this.jdbc = jdbc;
    this.time = time;
    this.idempotency = idempotency;
    this.tx = tx;
    this.duration = duration;
  }

  public Idempotency.Outcome create(String caller, String key, CreateHold input) {
    var ids = input.seatIds();
    if (input.eventId() == null
        || ids == null
        || ids.isEmpty()
        || ids.size() > 8
        || ids.stream().anyMatch(Objects::isNull))
      throw new ApiException(400, "INVALID_SEATS", "Choose 1 to 8 seats");
    String canonical = input.eventId() + ":" + ids.stream().map(UUID::toString).sorted().toList();
    return idempotency.execute(
        caller,
        "create-hold",
        key,
        canonical,
        () -> {
          if (new HashSet<>(ids).size() != ids.size())
            throw new ApiException(400, "DUPLICATE_SEATS", "Seat IDs must be unique");
          if (jdbc.queryForObject(
                  "select count(*) from event where id=?", Integer.class, input.eventId())
              != 1) throw ApiException.missing();
          var locked = lockSeats(ids);
          if (locked.size() != ids.size()
              || locked.stream().anyMatch(e -> !e.equals(input.eventId())))
            throw new ApiException(
                400, "INVALID_SEATS", "All seats must belong to the requested event");
          Instant now = time.now(); // Deliberately after waiting for every seat lock.
          long occupied =
              jdbc.queryForObject(
                  "select count(*) from allocation a join seat_hold h on h.id=a.hold_id where"
                      + " a.seat_id in ("
                      + marks(ids.size())
                      + ") and (h.status='CONFIRMED' or (h.status='ACTIVE' and h.expires_at>?))",
                  Long.class,
                  append(ids, now));
          if (occupied > 0)
            throw new ApiException(
                409,
                "SEAT_UNAVAILABLE",
                "At least one requested seat is unavailable; no seats were acquired");
          // Only stale/cancelled allocations remain for these locked seats.
          jdbc.update(
              "delete from allocation where seat_id in (" + marks(ids.size()) + ")", ids.toArray());
          UUID hold = UUID.randomUUID();
          jdbc.update(
              "insert into seat_hold(id,customer_id,event_id,status,created_at,expires_at) values"
                  + " (?,?,?,'ACTIVE',?,?)",
              hold,
              caller,
              input.eventId(),
              stamp(now),
              stamp(now.plus(duration)));
          for (UUID seat : ids) {
            jdbc.update(
                "insert into hold_seat(hold_id,seat_id,event_id,price_minor) select"
                    + " ?,id,event_id,price_minor from event_seat where id=?",
                hold,
                seat);
            jdbc.update("insert into allocation(seat_id,hold_id) values (?,?)", seat, hold);
          }
          return Idempotency.Outcome.of(201, hold(caller, hold));
        });
  }

  public Idempotency.Outcome confirm(String caller, String key, UUID id, Confirm input) {
    if (input.outcome() == null)
      throw new ApiException(400, "INVALID_REQUEST", "A simulator outcome is required");
    return idempotency.execute(
        caller,
        "confirm",
        key,
        id + ":" + input.outcome(),
        () -> {
          lockedOwnedHold(caller, id);
          Hold hold = hold(caller, id);
          if (hold.status().equals("CONFIRMED"))
            return Idempotency.Outcome.of(200, bookingForHold(caller, id));
          if (hold.status().equals("REFUNDED"))
            throw new ApiException(409, "BOOKING_REFUNDED", "This booking has been refunded");
          if (hold.status().equals("CANCELLED"))
            throw new ApiException(409, "HOLD_CANCELLED", "Cancelled holds cannot be confirmed");
          Instant now =
              time.now(); // All inventory and hold locks are held; never sample before a wait.
          if (!now.isBefore(hold.expiresAt()))
            throw new ApiException(410, "HOLD_EXPIRED", "The hold has expired");
          int allocations =
              jdbc.queryForObject(
                  "select count(*) from allocation where hold_id=?", Integer.class, id);
          if (allocations != hold.seats().size())
            throw new ApiException(
                409, "HOLD_UNAVAILABLE", "The hold no longer owns all its seats");
          if (input.outcome() == PaymentOutcome.DECLINE)
            throw new ApiException(
                402,
                "PAYMENT_DECLINED",
                "Simulated payment declined; the hold remains active until expiry or cancellation");
          UUID booking = UUID.randomUUID();
          jdbc.update("update seat_hold set status='CONFIRMED' where id=?", id);
          jdbc.update(
              "insert into booking(id,hold_id,confirmed_at) values (?,?,?)",
              booking,
              id,
              stamp(now));
          return Idempotency.Outcome.of(200, booking(caller, booking));
        });
  }

  public Hold cancel(String caller, UUID id) {
    return tx.execute(s -> {
      jdbc.execute("SET LOCAL lock_timeout = '3s'");
      lockedOwnedHold(caller, id);
      Hold h = hold(caller, id);
      if (h.status().equals("REFUNDED"))
        throw new ApiException(409, "BOOKING_REFUNDED", "This booking has been refunded");
      if (h.status().equals("CONFIRMED"))
        throw new ApiException(409, "HOLD_CONFIRMED", "A confirmed hold cannot be cancelled");
      if (h.status().equals("EXPIRED"))
        throw new ApiException(410, "HOLD_EXPIRED", "The hold has expired");
      jdbc.update("update seat_hold set status='CANCELLED' where id=?", id);
      jdbc.update("delete from allocation where hold_id=?", id);
      return hold(caller, id);
    });
  }

  private void lockedOwnedHold(String caller, UUID id) {
    requireOwned(caller, id);
    List<UUID> ids =
        jdbc.query(
            "select seat_id from hold_seat where hold_id=?",
            (r, n) -> r.getObject(1, UUID.class),
            id);
    lockSeats(ids);
    jdbc.queryForObject(
        "select id from seat_hold where id=? and customer_id=? for update", UUID.class, id, caller);
  }

  private List<UUID> lockSeats(List<UUID> ids) {
    return jdbc.query(
        "select event_id from event_seat where id in ("
            + marks(ids.size())
            + ") order by id for update",
        (r, n) -> r.getObject(1, UUID.class),
        ids.toArray());
  }

  private void requireOwned(String caller, UUID id) {
    if (jdbc.queryForObject(
            "select count(*) from seat_hold where id=? and customer_id=?",
            Integer.class,
            id,
            caller)
        != 1) throw ApiException.missing();
  }

  public Hold hold(String caller, UUID id) {
    requireOwned(caller, id);
    Instant now = time.now();
    return jdbc.queryForObject(
        "select h.*,e.currency from seat_hold h join event e on e.id=h.event_id where h.id=? and"
            + " h.customer_id=?",
        (r, n) -> {
          var seats = selected(id);
          Instant expires = r.getTimestamp("expires_at").toInstant();
          String status = r.getString("status");
          if (status.equals("ACTIVE") && !now.isBefore(expires)) status = "EXPIRED";
          return new Hold(
              id,
              r.getObject("event_id", UUID.class),
              status,
              r.getTimestamp("created_at").toInstant(),
              expires,
              r.getString("currency"),
              total(seats),
              seats);
        },
        id,
        caller);
  }

  private List<SelectedSeat> selected(UUID hold) {
    return jdbc.query(
        "select s.id,s.section,s.row_label,s.seat_label,hs.price_minor from hold_seat hs join"
            + " event_seat s on s.id=hs.seat_id where hs.hold_id=? order by"
            + " s.section,s.row_label,s.x",
        (r, n) ->
            new SelectedSeat(
                r.getObject(1, UUID.class),
                r.getString(2),
                r.getString(3),
                r.getString(4),
                r.getLong(5)),
        hold);
  }

  public Booking booking(String caller, UUID id) {
    return readBooking(caller, id);
  }

  private Booking readBooking(String caller, UUID id) {
    var bookings =
        jdbc.query(
            "select b.id,b.hold_id,b.confirmed_at,h.event_id,e.currency,f.refunded_at from booking"
                + " b join seat_hold h on h.id=b.hold_id join event e on e.id=h.event_id left join"
                + " booking_refund f on f.booking_id=b.id where b.id=?"
                + (caller == null ? "" : " and h.customer_id=?"),
            (r, n) -> {
              UUID hold = r.getObject("hold_id", UUID.class);
              var seats = selected(hold);
              return new Booking(
                  r.getObject("id", UUID.class),
                  hold,
                  r.getObject("event_id", UUID.class),
                  r.getTimestamp("confirmed_at").toInstant(),
                  r.getString("currency"),
                  total(seats),
                  seats,
                  r.getTimestamp("refunded_at") == null ? "CONFIRMED" : "REFUNDED",
                  r.getTimestamp("refunded_at") == null
                      ? null
                      : r.getTimestamp("refunded_at").toInstant());
            },
            caller == null ? new Object[] {id} : new Object[] {id, caller});
    if (bookings.isEmpty()) throw ApiException.missing();
    return bookings.getFirst();
  }

  // Controller access is restricted to organisers. No customer identities are returned.
  public BookingPage organiserBookings(int page, int size) {
    bounds(page, size);
    var ids =
        jdbc.query(
            "select id from booking order by confirmed_at desc,id limit ? offset ?",
            (r, n) -> r.getObject(1, UUID.class),
            size,
            page * size);
    long count = jdbc.queryForObject("select count(*) from booking", Long.class);
    return new BookingPage(
        ids.stream().map(id -> readBooking(null, id)).toList(), page, size, count);
  }

  public Refund refund(UUID bookingId) {
    return tx.execute(transaction -> {
      jdbc.execute("SET LOCAL lock_timeout = '3s'");
      var bookings =
          jdbc.query(
              "select hold_id from booking where id=?",
              (r, n) -> r.getObject(1, UUID.class),
              bookingId);
      if (bookings.isEmpty()) throw ApiException.missing();
      UUID holdId = bookings.getFirst();
      // Same order as confirmation/cancellation: sorted seat rows, then the hold.
      var seats =
          jdbc.query(
              "select seat_id from hold_seat where hold_id=?",
              (r, n) -> r.getObject(1, UUID.class),
              holdId);
      lockSeats(seats);
      String status =
          jdbc.queryForObject(
              "select status from seat_hold where id=? for update", String.class, holdId);
      var existing =
          jdbc.query(
              "select * from booking_refund where booking_id=?",
              (r, n) ->
                  new Refund(
                      r.getObject("id", UUID.class),
                      bookingId,
                      r.getTimestamp("refunded_at").toInstant(),
                      r.getLong("amount_minor"),
                      r.getString("currency")),
              bookingId);
      if (!existing.isEmpty()) return existing.getFirst();
      if (!"CONFIRMED".equals(status))
        throw new ApiException(
            409, "BOOKING_UNAVAILABLE", "Only confirmed bookings can be refunded");
      Booking booking = readBooking(null, bookingId);
      Refund refund =
          new Refund(
              UUID.randomUUID(), bookingId, time.now(), booking.totalMinor(), booking.currency());
      jdbc.update(
          "insert into booking_refund(id,booking_id,refunded_at,amount_minor,currency) values"
              + " (?,?,?,?,?)",
          refund.id(),
          bookingId,
          stamp(refund.refundedAt()),
          refund.amountMinor(),
          refund.currency());
      jdbc.update("update seat_hold set status='REFUNDED' where id=?", holdId);
      jdbc.update("delete from allocation where hold_id=?", holdId);
      return refund;
    });
  }

  private Booking bookingForHold(String caller, UUID hold) {
    return booking(
        caller, jdbc.queryForObject("select id from booking where hold_id=?", UUID.class, hold));
  }

  public BookingPage bookings(String caller, int page, int size) {
    bounds(page, size);
    var ids =
        jdbc.query(
            "select b.id from booking b join seat_hold h on h.id=b.hold_id where h.customer_id=?"
                + " order by b.confirmed_at desc,b.id limit ? offset ?",
            (r, n) -> r.getObject(1, UUID.class),
            caller,
            size,
            page * size);
    long count =
        jdbc.queryForObject(
            "select count(*) from booking b join seat_hold h on h.id=b.hold_id where"
                + " h.customer_id=?",
            Long.class,
            caller);
    return new BookingPage(ids.stream().map(id -> booking(caller, id)).toList(), page, size, count);
  }

  public static void bounds(int page, int size) {
    if (page < 0 || page > 10000 || size < 1 || size > 50)
      throw new ApiException(400, "INVALID_PAGINATION", "Page must be 0 to 10000 and size 1 to 50");
  }

  private static long total(List<SelectedSeat> seats) {
    return seats.stream().mapToLong(SelectedSeat::priceMinor).sum();
  }

  private static String marks(int n) {
    return String.join(",", Collections.nCopies(n, "?"));
  }

  private static java.sql.Timestamp stamp(Instant value) {
    return java.sql.Timestamp.from(value);
  }

  private static Object[] append(List<UUID> ids, Instant time) {
    var args = new ArrayList<Object>(ids);
    args.add(stamp(time));
    return args.toArray();
  }
}
