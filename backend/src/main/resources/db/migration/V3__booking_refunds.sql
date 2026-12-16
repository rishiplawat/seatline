ALTER TABLE seat_hold DROP CONSTRAINT seat_hold_status_check;
ALTER TABLE seat_hold ADD CONSTRAINT seat_hold_status_check
    CHECK (status IN ('ACTIVE','CONFIRMED','CANCELLED','REFUNDED'));

CREATE TABLE booking_refund (
    id uuid PRIMARY KEY,
    booking_id uuid NOT NULL UNIQUE REFERENCES booking,
    refunded_at timestamptz NOT NULL,
    amount_minor bigint NOT NULL CHECK (amount_minor >= 0),
    currency char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$')
);
