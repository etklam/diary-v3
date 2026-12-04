UPDATE "research_run" SET "handoff_post_id" = NULL WHERE "handoff_post_id" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "posts" WHERE "posts"."id" = "research_run"."handoff_post_id");--> statement-breakpoint
ALTER TABLE "research_run" ADD CONSTRAINT "research_run_handoff_post_id_posts_id_fk" FOREIGN KEY ("handoff_post_id") REFERENCES "public"."posts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "diaries_user_pending_review_idx" ON "diaries" USING btree ("user_id","review_due_at","id") WHERE review_status <> 'reviewed' and review_due_at is not null;--> statement-breakpoint
CREATE INDEX "institutional_filings_period_end_idx" ON "institutional_filings" USING btree ("period_end");--> statement-breakpoint
CREATE INDEX "refresh_tokens_expiry_idx" ON "refresh_tokens" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "refresh_tokens_revoked_idx" ON "refresh_tokens" USING btree ("revoked_at");--> statement-breakpoint
CREATE INDEX "transactions_user_symbol_trade_idx" ON "transactions" USING btree ("user_id","symbol","trade_date" DESC NULLS LAST,"id" DESC NULLS LAST);
CREATE OR REPLACE FUNCTION "diary_immutable_unaccent"("value" text) RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT AS $$ SELECT public.unaccent('public.unaccent', $1) $$;--> statement-breakpoint
CREATE INDEX "posts_title_unaccent_search_idx" ON "posts" USING gin (to_tsvector('simple', "diary_immutable_unaccent"(coalesce("title", ''))));--> statement-breakpoint
CREATE INDEX "posts_combined_unaccent_search_idx" ON "posts" USING gin (to_tsvector('simple', "diary_immutable_unaccent"(coalesce("title", '') || ' ' || coalesce("excerpt", ''))));--> statement-breakpoint
DROP INDEX IF EXISTS "market_daily_price_symbol_date_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "etf_prices_etf_date_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "market_breadth_daily_universe_date_idx";--> statement-breakpoint
ALTER TABLE "institutional_13f_holdings" ADD CONSTRAINT "institutional_13f_holdings_value_unit_valid" CHECK ("reported_value_unit" in ('USD', 'THOUSANDS_USD')) NOT VALID;--> statement-breakpoint
ALTER TABLE "institutional_effective_holdings" ADD CONSTRAINT "institutional_effective_holdings_value_unit_valid" CHECK ("reported_value_unit" in ('USD', 'THOUSANDS_USD')) NOT VALID;--> statement-breakpoint
CREATE INDEX "ai_reports_body_purge_idx" ON "ai_reports" USING btree ("finished_at") WHERE input_snapshot_encrypted is not null and status not in ('queued', 'running');--> statement-breakpoint
