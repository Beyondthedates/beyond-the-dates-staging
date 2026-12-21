-- Staging-only performance improvements; no ACL changes or row mutations.
create index if not exists v127_gifts_route_idx on btd_christmas_stage.gifts(route_id);
create index if not exists v127_requests_route_idx on btd_expansion_stage.requests(route_id);
create index if not exists v127_support_email_created_by_idx on btd_support_stage.email_cases(created_by);
create index if not exists v127_support_events_actor_idx on btd_support_stage.events(actor);
