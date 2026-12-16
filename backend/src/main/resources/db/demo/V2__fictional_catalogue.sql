INSERT INTO event VALUES
('10000000-0000-0000-0000-000000000001','aurora-after-dark','Aurora After Dark','MUSIC','An atmospheric evening of electronic soul, live strings and projected light. Fictional event.','The Glasshouse','London','2027-06-12T19:30:00Z','aurora-after-dark','GBP'),
('10000000-0000-0000-0000-000000000002','orbit-chamber','Orbit Chamber Ensemble','CLASSICAL','A contemporary chamber programme beneath a canopy of stars. Fictional event.','Meridian Hall','Bristol','2027-07-03T18:00:00Z','orbit-chamber','GBP'),
('10000000-0000-0000-0000-000000000003','the-last-lantern','The Last Lantern','THEATRE','An intimate theatrical journey through an imaginary coastal town. Fictional event.','Lantern Theatre','Manchester','2027-08-21T18:30:00Z','last-lantern','GBP'),
('10000000-0000-0000-0000-000000000004','contention-lab','Contention Lab','DEMO','Six seats for deterministic concurrency demonstrations. Fictional event.','Seatline Studio','London','2027-09-01T12:00:00Z','contention-lab','GBP');

INSERT INTO event_seat (id,event_id,section,row_label,seat_label,x,y,price_minor)
SELECT md5(e.id::text || ':' || section || ':' || r || ':' || n)::uuid, e.id,
       section, chr(64+r), n::text, n*32, r*36 + CASE WHEN section='Balcony' THEN 200 ELSE 0 END,
       CASE WHEN section='Balcony' THEN 3500 ELSE 5500 END + CASE WHEN e.category='THEATRE' THEN 500 ELSE 0 END
FROM event e CROSS JOIN (VALUES ('Stalls'),('Balcony')) s(section)
CROSS JOIN generate_series(1,4) r CROSS JOIN generate_series(1,12) n
WHERE e.category <> 'DEMO';

INSERT INTO event_seat (id,event_id,section,row_label,seat_label,x,y,price_minor)
SELECT ('20000000-0000-0000-0000-' || lpad(n::text,12,'0'))::uuid,
'10000000-0000-0000-0000-000000000004','Studio','A',n::text,n*32,36,2500
FROM generate_series(1,6) n;
