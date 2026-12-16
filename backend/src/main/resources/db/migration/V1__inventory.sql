CREATE TABLE event (
    id uuid PRIMARY KEY,
    slug varchar(100) NOT NULL UNIQUE,
    title varchar(160) NOT NULL,
    category varchar(40) NOT NULL,
    description text NOT NULL,
    venue varchar(160) NOT NULL,
    city varchar(80) NOT NULL,
    starts_at timestamptz NOT NULL,
    artwork_key varchar(100) NOT NULL,
    currency char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$')
);
CREATE TABLE event_seat (
    id uuid PRIMARY KEY,
    event_id uuid NOT NULL REFERENCES event,
    section varchar(60) NOT NULL,
    row_label varchar(8) NOT NULL,
    seat_label varchar(8) NOT NULL,
    x integer NOT NULL,
    y integer NOT NULL,
    price_minor bigint NOT NULL CHECK (price_minor >= 0),
    UNIQUE (event_id, section, row_label, seat_label),
    UNIQUE (id, event_id)
);
CREATE TABLE seat_hold (
    id uuid PRIMARY KEY,
    customer_id varchar(40) NOT NULL,
    event_id uuid NOT NULL REFERENCES event,
    status varchar(12) NOT NULL CHECK (status IN ('ACTIVE','CONFIRMED','CANCELLED')),
    created_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL CHECK (expires_at > created_at),
    UNIQUE (id, event_id)
);
CREATE TABLE hold_seat (
    hold_id uuid NOT NULL,
    seat_id uuid NOT NULL,
    event_id uuid NOT NULL,
    price_minor bigint NOT NULL CHECK (price_minor >= 0),
    PRIMARY KEY (hold_id, seat_id),
    FOREIGN KEY (hold_id, event_id) REFERENCES seat_hold(id, event_id),
    FOREIGN KEY (seat_id, event_id) REFERENCES event_seat(id, event_id)
);
CREATE TABLE allocation (
    seat_id uuid PRIMARY KEY REFERENCES event_seat,
    hold_id uuid NOT NULL,
    FOREIGN KEY (hold_id, seat_id) REFERENCES hold_seat(hold_id, seat_id)
);
CREATE INDEX allocation_hold_idx ON allocation(hold_id);
CREATE TABLE booking (
    id uuid PRIMARY KEY,
    hold_id uuid NOT NULL UNIQUE REFERENCES seat_hold,
    confirmed_at timestamptz NOT NULL
);
CREATE INDEX holds_customer_idx ON seat_hold(customer_id, created_at DESC);
CREATE TABLE idempotency (
    caller varchar(40) NOT NULL,
    operation varchar(30) NOT NULL,
    key varchar(100) NOT NULL,
    fingerprint char(64) NOT NULL,
    http_status integer,
    body text,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (caller, operation, key),
    CHECK ((http_status IS NULL AND body IS NULL) OR (http_status BETWEEN 200 AND 499 AND body IS NOT NULL))
);
