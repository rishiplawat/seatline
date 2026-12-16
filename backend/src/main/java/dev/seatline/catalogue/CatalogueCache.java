package dev.seatline.catalogue;

import dev.seatline.reservations.Idempotency;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.LongSupplier;
import java.util.function.Supplier;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

@Component
public class CatalogueCache {
  private final StringRedisTemplate redis;
  private final ObjectMapper json;
  private final String version;
  private final LongSupplier nanoTime;
  private final AtomicLong failures = new AtomicLong();
  private volatile Instant lastFailure;
  private volatile long retryAfter;
  private volatile boolean degraded;

  @Autowired
  public CatalogueCache(
      StringRedisTemplate redis,
      ObjectMapper json,
      @Value("${seatline.catalogue-version}") String version) {
    this(redis, json, version, System::nanoTime);
  }

  CatalogueCache(
      StringRedisTemplate redis, ObjectMapper json, String version, LongSupplier nanoTime) {
    this.redis = redis;
    this.json = json;
    this.version = version;
    this.nanoTime = nanoTime;
  }

  public <T> T read(String key, Class<T> type, Supplier<T> load) {
    // nanoTime has an arbitrary origin and may wrap. Subtraction preserves elapsed-time semantics.
    if (degraded && nanoTime.getAsLong() - retryAfter < 0) return load.get();
    String cacheKey = "catalogue:v1:" + version + ":" + Idempotency.hash(key);
    try {
      String value = redis.opsForValue().get(cacheKey);
      if (value != null) {
        T cached = json.readValue(value, type);
        if (cached == null) throw new IllegalStateException("Null catalogue cache entry");
        degraded = false;
        return cached;
      }
    } catch (RuntimeException e) {
      failed();
      return load.get();
    }
    T result = load.get();
    try {
      redis.opsForValue().set(cacheKey, json.writeValueAsString(result), Duration.ofSeconds(60));
      degraded = false;
    } catch (RuntimeException e) {
      failed();
    }
    return result;
  }

  private void failed() {
    failures.incrementAndGet();
    lastFailure = Instant.now();
    retryAfter = nanoTime.getAsLong() + Duration.ofSeconds(5).toNanos();
    if (!degraded)
      LoggerFactory.getLogger(CatalogueCache.class)
          .warn("catalogue_cache_degraded fallback=postgresql");
    degraded = true;
  }

  public Map<String, Object> diagnostics() {
    return Map.of(
        "status",
        degraded ? "DEGRADED" : "NO_KNOWN_FAILURE",
        "failures",
        failures.get(),
        "lastFailure",
        lastFailure == null ? "never" : lastFailure.toString(),
        "optional",
        true);
  }
}
