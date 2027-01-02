# the_cafe-


## Testing on your computer

`npm run dev` opens the site at http://localhost:5180 with its own database on your computer. It never uses the live
database, whatever is in `.env`: orders, menu changes, staff and photos made there stay there.

- **Admin:** http://localhost:5180/admin.html, as `owner@kaapi.local` (or `manager@`, `cashier@`, `kitchen@`), password `kaapi-local-1`. Kitchen PIN: `1234`.
- **New SQL files** in `supabase/migrations` run on the local database the next time `npm run dev` starts. For the live one, still run them in the Supabase SQL Editor.
- **Run SQL locally:** `npm run local:sql -- "select * from orders"`, or give it a `.sql` file.
- **Start over:** stop `npm run dev`, then `npm run local:reset`.
- Emails aren't sent: invite and password links appear in the terminal. Nothing prints on the kitchen printers.

The data is in `data/local` (not in git). The code is in `server/local-db`; it stands in for the parts of Supabase this project
uses, and says so in the terminal if something new isn't covered.

**These still use the live database in `.env`:** `npm start`, `npm run preview`, `npm run kot-helper`, `npm run supabase:check`
and `npm run supabase:seed-menu`.
