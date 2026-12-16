package dev.seatline.catalogue;

import dev.seatline.api.ApiException;
import dev.seatline.api.Models.*;
import dev.seatline.reservations.DatabaseTime;
import dev.seatline.reservations.Reservations;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
public class Catalogue {
  private final JdbcTemplate jdbc;
  private final CatalogueCache cache;
  private final DatabaseTime time;

  public Catalogue(JdbcTemplate jdbc, CatalogueCache cache, DatabaseTime time) {
    this.jdbc = jdbc;
    this.cache = cache;
    this.time = time;
  }

  public EventPage list(int page, int size, String q, String category, String city) {
    Reservations.bounds(page, size);
    String query = clean(q, 100), kind = clean(category, 40), town = clean(city, 80);
    String key =
        "list:"
            + page
            + ":"
            + size
            + ":"
            + query.length()
            + ":"
            + query
            + ":"
            + kind.length()
            + ":"
            + kind
            + ":"
            + town.length()
            + ":"
            + town;
    return cache.read(
        key,
        EventPage.class,
        () -> {
          String where =
              " where (position(lower(?) in lower(title || ' ' || description))>0) and (?='' or"
                  + " lower(category)=lower(?)) and (?='' or lower(city)=lower(?))";
          var args = new Object[] {query, kind, kind, town, town};
          long count = jdbc.queryForObject("select count(*) from event" + where, Long.class, args);
          var full = new ArrayList<Object>(Arrays.asList(args));
          full.add(size);
          full.add(page * size);
          var items =
              jdbc.query(
                  "select * from event" + where + " order by starts_at,id limit ? offset ?",
                  Catalogue::event,
                  full.toArray());
          return new EventPage(items, page, size, count);
        });
  }

  public Event detail(UUID id) {
    return cache.read(
        "event:" + id,
        Event.class,
        () -> {
          var found = jdbc.query("select * from event where id=?", Catalogue::event, id);
          if (found.isEmpty()) throw ApiException.missing();
          return found.getFirst();
        });
  }

  public SeatMap seats(UUID event) {
    // Never answer an inventory request from Redis, including event existence/currency.
    if (jdbc.queryForObject("select count(*) from event where id=?", Integer.class, event) == 0)
      throw ApiException.missing();
    var now = time.now();
    var seats =
        jdbc.query(
            """
            select s.*,e.currency,case when h.status='CONFIRMED' then 'BOOKED'
            when h.status='ACTIVE' and h.expires_at>? then 'HELD' else 'AVAILABLE' end availability
            from event_seat s join event e on e.id=s.event_id
            left join allocation a on a.seat_id=s.id left join seat_hold h on h.id=a.hold_id
            where s.event_id=? order by s.section,s.row_label,s.x
            """,
            (r, n) ->
                new Seat(
                    r.getObject("id", UUID.class),
                    r.getString("section"),
                    r.getString("row_label"),
                    r.getString("seat_label"),
                    r.getInt("x"),
                    r.getInt("y"),
                    r.getLong("price_minor"),
                    r.getString("currency"),
                    r.getString("availability")),
            Timestamp.from(now),
            event);
    return new SeatMap(event, now, seats);
  }

  private static Event event(ResultSet r, int n) throws SQLException {
    return new Event(
        r.getObject("id", UUID.class),
        r.getString("slug"),
        r.getString("title"),
        r.getString("category"),
        r.getString("description"),
        r.getString("venue"),
        r.getString("city"),
        r.getTimestamp("starts_at").toInstant(),
        r.getString("artwork_key"),
        r.getString("currency"));
  }

  private static String clean(String value, int max) {
    String v = value == null ? "" : value.strip();
    if (v.length() > max) throw new ApiException(400, "INVALID_FILTER", "Filter is too long");
    return v;
  }
}
