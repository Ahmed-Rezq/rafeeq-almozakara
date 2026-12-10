ALTER TABLE visitors ADD COLUMN fixed_code_name TEXT;
--> statement-breakpoint
ALTER TABLE visitors ADD COLUMN fixed_code_digest TEXT;
--> statement-breakpoint
CREATE UNIQUE INDEX visitors_fixed_code_digest ON visitors(fixed_code_digest);
