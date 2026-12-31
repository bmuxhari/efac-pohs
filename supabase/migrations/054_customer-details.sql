-- Kaapi: a customer types their name and mobile number on the login page, then continues with Google.
-- Run once in Supabase > SQL Editor, after 053_google-login.sql. Running it again does no harm.
--
--   customers.contact_phone   the number the customer typed in, for the café to reach them. Empty: not asked yet.
-- Nobody has checked that the number is theirs, so it never logs anyone in and two customers may give the same one.
-- customers.phone stays as it is: the login number of customers from before the Google login.

begin;

alter table public.customers add column if not exists contact_phone text;
alter table public.customers drop constraint if exists customers_contact_phone_check;
alter table public.customers add constraint customers_contact_phone_check check (contact_phone is null or contact_phone ~ '^[6-9][0-9]{9}$');

commit;

notify pgrst, 'reload schema';

-- should say: ready
select case when count(*) = 1 then 'ready' else 'not finished: run this file again' end as customer_details
from information_schema.columns
where table_schema = 'public' and table_name = 'customers' and column_name = 'contact_phone';
