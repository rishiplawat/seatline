package dev.seatline.catalogue;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import java.time.Duration;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;
import tools.jackson.databind.json.JsonMapper;

class CatalogueCacheTest {
  public record Entry(String title) {}

  private final StringRedisTemplate redis = mock(StringRedisTemplate.class);

  @SuppressWarnings("unchecked")
  private final ValueOperations<String, String> values = mock(ValueOperations.class);

  private final AtomicLong nanos = new AtomicLong();
  private CatalogueCache cache;

  @BeforeEach
  void configure() {
    when(redis.opsForValue()).thenReturn(values);
    cache = new CatalogueCache(redis, JsonMapper.builder().build(), "test", nanos::get);
  }

  @Test
  void validHitAvoidsTheDatabaseAndWorksWithANegativeClockOrigin() {
    nanos.set(Long.MIN_VALUE);
    when(values.get(anyString())).thenReturn("{\"title\":\"cached\"}");
    assertThat(
            cache.read(
                "event",
                Entry.class,
                () -> {
                  throw new AssertionError("Unexpected DB read");
                }))
        .isEqualTo(new Entry("cached"));
    assertThat(cache.diagnostics().get("status")).isEqualTo("NO_KNOWN_FAILURE");
    verify(values, never()).set(anyString(), anyString(), any(Duration.class));
  }

  @Test
  void missLoadsTheDatabaseAndWritesWithTheDocumentedTtl() {
    var result = cache.read("event", Entry.class, () -> new Entry("database"));
    assertThat(result).isEqualTo(new Entry("database"));
    verify(values)
        .set(
            startsWith("catalogue:v1:test:"),
            eq("{\"title\":\"database\"}"),
            eq(Duration.ofSeconds(60)));
  }

  @ParameterizedTest
  @ValueSource(strings = {"null", "not-json"})
  void corruptEntriesFallBackAndExposeDegradation(String payload) {
    when(values.get(anyString())).thenReturn(payload);
    assertThat(cache.read("event", Entry.class, () -> new Entry("database")))
        .isEqualTo(new Entry("database"));
    assertThat(cache.diagnostics().get("status")).isEqualTo("DEGRADED");
    assertThat(cache.diagnostics().get("failures")).isEqualTo(1L);
  }

  @ParameterizedTest
  @ValueSource(longs = {0L, Long.MAX_VALUE - 1_000_000_000L})
  void outageBackoffAndRecoveryAreDeterministicEvenAcrossClockWrap(long origin) {
    nanos.set(origin);
    when(values.get(anyString())).thenThrow(new DataAccessResourceFailureException("unavailable"));
    assertThat(cache.read("event", Entry.class, () -> new Entry("fallback")))
        .isEqualTo(new Entry("fallback"));
    assertThat(cache.read("event", Entry.class, () -> new Entry("during backoff")))
        .isEqualTo(new Entry("during backoff"));
    verify(values, times(1)).get(anyString());

    doReturn("{\"title\":\"recovered\"}").when(values).get(anyString());
    nanos.addAndGet(Duration.ofSeconds(5).toNanos());
    assertThat(
            cache.read(
                "event",
                Entry.class,
                () -> {
                  throw new AssertionError("Expected cache recovery");
                }))
        .isEqualTo(new Entry("recovered"));
    assertThat(cache.diagnostics().get("status")).isEqualTo("NO_KNOWN_FAILURE");
    assertThat(cache.diagnostics().get("failures")).isEqualTo(1L);
  }

  @Test
  void cacheWriteFailureKeepsTheDatabaseResultAvailable() {
    doThrow(new DataAccessResourceFailureException("unavailable"))
        .when(values)
        .set(anyString(), anyString(), any(Duration.class));
    assertThat(cache.read("event", Entry.class, () -> new Entry("database")))
        .isEqualTo(new Entry("database"));
    assertThat(cache.diagnostics().get("status")).isEqualTo("DEGRADED");
  }

  @Test
  void databaseFailuresAreNotMistakenForCacheFailures() {
    assertThatThrownBy(() ->
            cache.read(
                "event",
                Entry.class,
                () -> {
                  throw new DataAccessResourceFailureException("database unavailable");
                }))
        .isInstanceOf(DataAccessResourceFailureException.class)
        .hasMessage("database unavailable");
    assertThat(cache.diagnostics().get("failures")).isEqualTo(0L);
  }
}
