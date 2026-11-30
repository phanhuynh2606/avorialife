BEGIN;

CREATE TABLE analytics_events (
    id UUID NOT NULL DEFAULT gen_random_uuid(),
    event_name TEXT NOT NULL,
    player_id TEXT NOT NULL,
    payload JSONB NOT NULL,
    occurred_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT analytics_events_pkey PRIMARY KEY (id, occurred_at),
    CONSTRAINT analytics_events_name_check CHECK (event_name IN (
        'tutorial_step', 'session_start', 'level_up', 'daily_claim',
        'friend_add', 'farm_help', 'steal', 'zone_join'
    ))
) PARTITION BY RANGE (occurred_at);

CREATE INDEX analytics_events_event_name_occurred_at_idx ON analytics_events (event_name, occurred_at);
CREATE INDEX analytics_events_player_id_occurred_at_idx ON analytics_events (player_id, occurred_at);
CREATE TABLE analytics_events_default PARTITION OF analytics_events DEFAULT;

CREATE FUNCTION ensure_analytics_partitions() RETURNS void
LANGUAGE plpgsql
SET search_path FROM CURRENT
AS $$
DECLARE
    month_utc TIMESTAMP := date_trunc('month', CURRENT_TIMESTAMP AT TIME ZONE 'UTC');
    retention_cutoff TIMESTAMP := (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') - INTERVAL '13 months';
    part_month TIMESTAMP;
    part_name TEXT;
    range_start TIMESTAMPTZ;
    range_end TIMESTAMPTZ;
BEGIN
    PERFORM pg_advisory_xact_lock(hashtextextended(current_schema() || '.ensure_analytics_partitions', 0));

    FOR part_month IN
        SELECT generate_series(month_utc, month_utc + INTERVAL '3 months', INTERVAL '1 month')
        UNION
        SELECT DISTINCT date_trunc('month', occurred_at AT TIME ZONE 'UTC')
        FROM analytics_events_default
        WHERE occurred_at >= (date_trunc('month', retention_cutoff) AT TIME ZONE 'UTC')
          AND occurred_at < (month_utc AT TIME ZONE 'UTC')
        ORDER BY 1
    LOOP
        part_name := 'analytics_events_' || to_char(part_month, 'YYYYMM');
        IF EXISTS (
            SELECT 1 FROM pg_inherits
            WHERE inhparent = 'analytics_events'::regclass AND inhrelid = to_regclass(part_name)
        ) THEN
            CONTINUE;
        END IF;
        range_start := part_month AT TIME ZONE 'UTC';
        range_end := (part_month + INTERVAL '1 month') AT TIME ZONE 'UTC';

        -- Block routing writes while rows move out of DEFAULT and the new range is attached.
        LOCK TABLE ONLY analytics_events IN ACCESS EXCLUSIVE MODE;
        EXECUTE format('CREATE TABLE %I (LIKE analytics_events INCLUDING DEFAULTS INCLUDING CONSTRAINTS)', part_name);
        EXECUTE format(
            'WITH moved AS (
                DELETE FROM analytics_events_default WHERE occurred_at >= $1 AND occurred_at < $2 RETURNING *
             ) INSERT INTO %I SELECT * FROM moved',
            part_name
        ) USING range_start, range_end;
        EXECUTE format(
            'ALTER TABLE analytics_events ATTACH PARTITION %I FOR VALUES FROM (%L) TO (%L)',
            part_name, range_start, range_end
        );
    END LOOP;

    FOR part_name IN
        SELECT c.relname
        FROM pg_inherits i JOIN pg_class c ON c.oid = i.inhrelid
        WHERE i.inhparent = 'analytics_events'::regclass
          AND c.relname ~ '^analytics_events_[0-9]{6}$'
    LOOP
        IF to_date(right(part_name, 6), 'YYYYMM') + INTERVAL '1 month' <= retention_cutoff THEN
            EXECUTE format('DROP TABLE %I', part_name);
        END IF;
    END LOOP;

    DELETE FROM analytics_events_default
    WHERE occurred_at < (retention_cutoff AT TIME ZONE 'UTC');
END;
$$;

SELECT ensure_analytics_partitions();
COMMIT;
