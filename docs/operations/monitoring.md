# Monitoring and alerting

The API exposes Prometheus metrics at `GET /metrics` on port `3101`. The public
Ingress routes only `/api`, `/socket.io`, `/healthz`, and `/readyz`, so the
metrics endpoint is reachable from inside the cluster and is not published on
the apex host. It returns `Cache-Control: no-store`.

## Metrics

| Metric | Type | Labels | Use |
| --- | --- | --- | --- |
| `diary_v3_http_requests_total` | counter | `method`, `route`, `status` | Request rate and 5xx ratio. `route` is the matched Hono pattern (`/api/diaries/:id`), never the raw path. |
| `diary_v3_http_request_duration_seconds` | histogram | `method`, `route`, `status` | Latency percentiles. |
| `diary_v3_db_pool_clients` | gauge | `state` (`total`, `idle`, `waiting`) | Pool saturation. A sustained `waiting > 0` means requests are queueing for a connection. |

The process also logs one structured JSON line per request in production with
`requestId`, method, path, status, and duration. `/healthz` is liveness and
`/readyz` checks PostgreSQL and the rate-limit backend.

## Example Prometheus scrape

```yaml
scrape_configs:
  - job_name: diary-v3-api
    metrics_path: /metrics
    static_configs:
      - targets: ['diary-v3-api.diary-v3.svc.cluster.local:3101']
```

For multi-environment clusters, use Kubernetes service discovery with the
`diary-v3`/`diary-v3-staging` namespaces rather than a second static target.

The API has an ingress NetworkPolicy that allows the Web pods, Traefik, and
release smoke pods. A Prometheus instance in another namespace needs an explicit
ingress rule for that namespace on port `3101`; do not widen the policy to all
namespaces just to scrape metrics.

## Suggested alerts

```promql
# 5xx ratio above 1% for five minutes.
sum(rate(diary_v3_http_requests_total{status=~"5.."}[5m]))
/
sum(rate(diary_v3_http_requests_total[5m])) > 0.01

# p95 latency above two seconds.
histogram_quantile(
  0.95,
  sum by (le) (rate(diary_v3_http_request_duration_seconds_bucket[5m]))
) > 2

# The connection pool has been queueing for five minutes.
max_over_time(diary_v3_db_pool_clients{state="waiting"}[5m]) > 0

# Readiness has failed.
up{job="diary-v3-api"} == 0

# The daily backup has not succeeded for 26 hours (kube-state-metrics).
time() - kube_cronjob_status_last_successful_time{cronjob="diary-v3-postgres-backup"} > 93600
```

Also alert on worker progress and backlog. The queue workers claim rows through
PostgreSQL leases; a simple starting point is the age of the oldest unprocessed
row in each worker's queue table, or the count of terminal failures over the
last hour. Keep thresholds tied to the observed poll interval rather than a
fixed request-rate number.

## Scope

This adds metrics, not distributed tracing or hosted error aggregation. If
tracing is added later, keep the same bounded route label and do not attach
account identifiers, request bodies, or tokens to spans.
