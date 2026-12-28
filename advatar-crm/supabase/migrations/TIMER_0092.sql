-- Only if CHECK_EVERYTHING asks for it: starts the 5 minute timer for phone
-- alerts, once pg_cron is switched on. Safe to run more than once.
select cron.schedule('advatar-alerts', '*/5 * * * *', 'select public.alerts_tick()');
select cron.schedule('advatar-alerts-tidy', '17 3 * * *', 'delete from cron.job_run_details where end_time < now() - interval ''7 days'' and jobid in (select jobid from cron.job where jobname like ''advatar-alerts%'')');
