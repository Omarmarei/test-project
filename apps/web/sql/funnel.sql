-- The setup funnel (RELAY step 63b): the installs whose `install` came in the last 30 days (the
-- server's clock), and how many of them reached each step, each install once. The licence's
-- steps (step 72c) come last: a trial's start and the lock.
WITH cohort AS (
  SELECT DISTINCT "installId" FROM "TelemetryEvent"
  WHERE kind = 'funnel' AND data->>'step' = 'install' AND "receivedAt" >= now() - interval '30 days'
)
SELECT e.data->>'step' AS step, count(DISTINCT e."installId")::int AS installs
FROM "TelemetryEvent" e JOIN cohort c ON c."installId" = e."installId"
WHERE e.kind = 'funnel'
GROUP BY 1
ORDER BY array_position(ARRAY['install', 'first_source', 'first_play', 'return_d7', 'trial_start', 'locked'], e.data->>'step'), 1;
