# Marketplace

A site of its own at `/marketplace`, in the look of the SankhyaOS dashboard: a rail on the left, a live stock board, Udaipur green (`app/marketplace/market.css`). It opens in a new tab from the sidebar, and the installed app leaves it to the browser (`scope` in `app/manifest.ts`). Only the stock behind it is shared.

Pages: Today, Slabs, Blocks, Yards, Project planner, My board, Get quotes, and My company (`/marketplace/manage`) for the seller. A stone's page also has slab picking, room view, book-match preview, visit booking and "is this lot enough".

## Preview

`MARKET_PUBLIC` in `lib/market/open.ts` is `false`: only the logins in `lib/server/marketgate.ts` (and `K360_MARKET_PREVIEW`) can open it. Every page and API checks. Nothing on the website links to it. Set it to `true` to open it to everyone.

## Prices

Hidden until the company shows them. My page has the rule: slabs, blocks, and per sq ft, per slab or both. Stock and prices can show or hide one lot or block, or give it another price. `publicPrice` in `lib/market/project.ts` is the only place a price leaves by; it never reads a cost.

## How stock stays live

There is no copy of the stock. Every listing is worked out from the company's own `lots`, `blocks` and reservations when someone looks (`lib/market/project.ts`), so a sale, a reservation or a new lot is on the marketplace at once.

- The server keeps a company's records for 4 seconds (`STOCK_TTL` in `lib/server/market.ts`), and a save on the same server clears that.
- Open pages ask `/api/market/live` every 8 seconds and roll the numbers to the new ones.
- Pen drives with the Combo version update the marketplace each time they sync with the web account.

## What is public

Only the fields in `Listing` and `Yard` (`lib/market/types.ts`). Costs, suppliers, customers, racks, invoices and notes never leave the server; `tests/market.test.ts` checks this. Add a public field there on purpose, never by spreading a record.

A company is listed when all of these hold:

1. it claimed an address: `k_config` key `market:<slug>` = its company id
2. its page is on: `settings.market.on`
3. its account is not locked, and /admin has not taken it down (`mkthide:<company id>`)

## Where things are kept

No new tables. `settings.market` (page and rules), `lots[].market` and `blocks[].market` (choices for one item), and two sections of the company's data written only by the server: `mktLeads` (enquiries) and `mktStats` (visits per day, last 90 days). Each enquiry is also saved with the other requests, so it shows in /admin → Requests.

## Sample company

`/marketplace/sample-yard` shows the shared demo account's stock, always marked as a sample. Only stones known by name and our own pictures are shown from it, because anyone with the demo login can type there. It leaves the lists once 12 real listings are up. If there is no demo account to read, the demo's starting stock is shown and the page does not say it is live.

## Pictures

`public/market/stones` (drawn stones) and `public/market/rooms` (rendered rooms) were made for this site. A room is three pictures: the light, the reflections and a mask of where the stone is; `components/market/Room.tsx` lays the chosen stone on it in the browser. They are left out of the pen drive build.
