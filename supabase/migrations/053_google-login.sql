-- Kaapi: customers log in with their Google account instead of a mobile number.
-- Run once in Supabase > SQL Editor, after 052_day-summary-print.sql and BEFORE the new site goes live. Running it again
-- does no harm, and the site that is live now keeps working after it.
--
--   customers.google_id   Google's own number for the account. It never changes, even if the email does, so this is the login.
--   customers.email       the account's email, shown in the admin and on the customer's profile.
--   customers.phone       no longer required: Google doesn't give us a number. Customers from before keep theirs.
-- Who can see customers doesn't change: owners and managers only (001).

begin;

alter table public.customers add column if not exists google_id text unique;
alter table public.customers add column if not exists email text;
alter table public.customers alter column phone drop not null;

alter table public.customers drop constraint if exists customers_has_login;
alter table public.customers add constraint customers_has_login check (phone is not null or google_id is not null);

commit;

notify pgrst, 'reload schema';

-- should say: ready
select case when count(*) = 2 then 'ready' else 'not finished: run this file again' end as google_login
from information_schema.columns
where table_schema = 'public' and table_name = 'customers' and column_name in ('google_id', 'email');
