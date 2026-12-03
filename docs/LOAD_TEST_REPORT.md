# ORLINA load-test report

The Cloudflare preview is designed for bounded smoke tests and uses the existing catalog database for reads. Concurrency, failure-injection, checkout, stress, spike and endurance tests require a disposable copy of the database and disabled or sandbox integrations. Continuous traffic against this preview would consume live Supabase capacity.

Run isolated tiers at 10, 50, 100, 250 and 500 concurrent clients with incremental ramp, a finite request budget, synthetic orders, and error/latency abort thresholds. Collect route p50/p95/p99 wall time, Worker CPU time, requests in each service, database operations, errors, cache status, memory and recovery times. The preview smoke test is a functional check. It supplies no concurrency or capacity result.
