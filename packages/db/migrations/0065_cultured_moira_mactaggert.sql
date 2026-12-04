CREATE INDEX "diaries_user_pending_review_idx" ON "diaries" USING btree ("user_id","review_due_at","id") WHERE review_status <> 'reviewed' and review_due_at is not null;--> statement-breakpoint
CREATE INDEX "institutional_filings_period_end_idx" ON "institutional_filings" USING btree ("period_end");--> statement-breakpoint
CREATE INDEX "refresh_tokens_expiry_idx" ON "refresh_tokens" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "refresh_tokens_revoked_idx" ON "refresh_tokens" USING btree ("revoked_at");--> statement-breakpoint
CREATE INDEX "transactions_user_symbol_trade_idx" ON "transactions" USING btree ("user_id","symbol","trade_date" DESC NULLS LAST,"id" DESC NULLS LAST);
CREATE OR REPLACE FUNCTION "diary_search_vector"("value" text) RETURNS tsvector LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT AS $$ SELECT ts_delete(to_tsvector('simple', public.unaccent('public.unaccent', $1)), ARRAY['a','an','and','are','as','at','be','by','for','from','in','is','it','of','on','or','that','the','this','to','was','with','about']::text[]) $$;--> statement-breakpoint
CREATE INDEX "posts_title_unaccent_search_idx" ON "posts" USING gin ("diary_search_vector"(coalesce("title", '')));--> statement-breakpoint
CREATE INDEX "posts_combined_unaccent_search_idx" ON "posts" USING gin ("diary_search_vector"(coalesce("title", '') || ' ' || coalesce("excerpt", '')));--> statement-breakpoint
DROP INDEX IF EXISTS "market_daily_price_symbol_date_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "etf_prices_etf_date_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "market_breadth_daily_universe_date_idx";--> statement-breakpoint
ALTER TABLE "institutional_13f_holdings" ADD CONSTRAINT "institutional_13f_holdings_value_unit_valid" CHECK ("reported_value_unit" in ('USD', 'THOUSANDS_USD')) NOT VALID;--> statement-breakpoint
ALTER TABLE "institutional_effective_holdings" ADD CONSTRAINT "institutional_effective_holdings_value_unit_valid" CHECK ("reported_value_unit" in ('USD', 'THOUSANDS_USD')) NOT VALID;--> statement-breakpoint
CREATE INDEX "ai_reports_body_purge_idx" ON "ai_report" USING btree ("finished_at") WHERE input_snapshot_encrypted is not null and status not in ('queued', 'running');--> statement-breakpoint
