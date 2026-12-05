drop function if exists spike_settle_batch(timestamptz, int);
drop function if exists spike_reset(timestamptz);
drop table if exists spike_ledger, spike_tasks, spike_day_plans, spike_users;
