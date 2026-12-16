package dev.seatline;

import static org.assertj.core.api.Assertions.*;

import dev.seatline.api.ApiException;
import dev.seatline.reservations.Idempotency;
import dev.seatline.reservations.Reservations;
import org.junit.jupiter.api.Test;

class ContractTest {
  @Test
  void fingerprintIsStableSha256() {
    assertThat(Idempotency.hash("abc"))
        .isEqualTo("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    assertThat(Idempotency.hash("ab:c")).isNotEqualTo(Idempotency.hash("a:bc"));
  }

  @Test
  void boundsPreventUnboundedQueriesAndIntegerOverflow() {
    Reservations.bounds(0, 1);
    Reservations.bounds(10000, 50);
    for (int[] invalid :
        new int[][] {{-1, 20}, {10001, 20}, {0, 0}, {0, 51}, {Integer.MAX_VALUE, 50}}) {
      assertThatThrownBy(() -> Reservations.bounds(invalid[0], invalid[1]))
          .isInstanceOf(ApiException.class);
    }
  }
}
