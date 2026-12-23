# Marketplace

A site of its own at `/marketplace`, in the look of the SankhyaOS dashboard: a rail on the left, a live stock board, Udaipur green (`app/marketplace/market.css`). It opens in a new tab from the sidebar, and the installed app leaves it to the browser (`scope` in `app/manifest.ts`). Only the stock behind it is shared.

Pages: Today, Slabs, Blocks, Yards, Project planner, My board, Get quotes, and My company (`/marketplace/manage`) for the seller. A stone's page also has slab picking, room view, book-match preview, visit booking and "is this lot enough".

## A site for each company

The dashboard's Marketplace button opens `/marketplace/open?firm=<id>`, which goes straight to the page of the firm it was pressed in (Shyam Stone Gallery → `/marketplace/shyam-stone-gallery`). The first time, the address is made from the firm's name (`ensureSlug`). My page can change it.

- A company with one business has one page. In a group each firm has its own (`lib/market/firm.ts`): its name, address and phone, only its stock, its own rules (`settings.firms[].market`; a single business uses `settings.market`). With no firm picked, the distribution's page opens.
- Slabs are sold from distribution. While a business has that step, a lot still at the unit is not on its page until it is sent on, or put on show by hand.
- The company sees its page before buyers do, with a bar on top that only it sees: the sq ft in its SankhyaOS stock, split into free, reserved, at the unit and hidden, and the switch **Show this page to buyers**.
- The pages live in `app/marketplace/(store)/[yard]`, with the parts in `components/market/store`.

### shyam-stone-gallery.sankhyaos.co.in

`next.config.ts` already sends `<address>.sankhyaos.co.in` to that company's page. To switch it on:

1. GoDaddy → DNS for sankhyaos.co.in: add a CNAME record, name `*`, value `cname.vercel-dns.com`.
2. Vercel → the project → Settings → Domains: add each company's `<address>.sankhyaos.co.in`. (Vercel issues the certificate for each name. A single `*.sankhyaos.co.in` entry works only if the domain's nameservers are moved to Vercel.)

## Preview

`MARKET_PUBLIC` in `lib/market/open.ts` is `false`: only the logins in `lib/server/marketgate.ts` (and `K360_MARKET_PREVIEW`) can open it. Every page and API checks. Nothing on the website links to it. Set it to `true` to open it to everyone.

## Prices

Hidden until the company shows them. My page has the rule: slabs, blocks, and per sq ft, per slab or both. Stock and prices can show or hide one lot or block, or give it another price. `publicPrice` in `lib/market/project.ts` is the only place a price leaves by; it never reads a cost.

## How stock stays live

There is no copy of the stock. Every listing is worked out from the company's own `lots`, `blocks` and reservations when someone looks (`lib/market/project.ts`), so a sale, a reservation or a new lot is on the marketplace at once.

- The server keeps a company's records for 4 seconds (`STOCK_TTL` in `lib/server/market.ts`), and a save on the same server clears that.
- Open pages ask `/api/market/live` every 8 seconds and roll the numbers to the new ones. A company's own page asks every 3 seconds, and at once when its dashboard saves in another tab.
- New stones, photos and names appear without a reload: the answer carries a mark for each stone (`markOf`), and the page is drawn again when one differs (`useFollow`). A stone that sells turns grey, says Sold out, and leaves after six seconds.
- Pen drives with the Combo version update the marketplace each time they sync with the web account.

## What is public

Only the fields in `Listing` and `Yard` (`lib/market/types.ts`). Costs, suppliers, customers, racks, invoices and notes never leave the server; `tests/market.test.ts` checks this. Add a public field there on purpose, never by spreading a record.

A company is listed when all of these hold:

1. it has an address in the address book: data section `mktBook` of the shared demo account, `{ yards: { <slug>: { org, firm } }, hidden: { <org>: <when> } }`. It is not in `k_config`: the live `k_admin_config_set` ignores a key it does not know, without an error
2. its page is on: `market.on` in that firm's page settings
3. its account is not locked, and /admin has not taken it down (`hidden` in the same record)

## Where things are kept

No new tables. `settings.market` (page and rules), `lots[].market` and `blocks[].market` (choices for one item), and two sections of the company's data written only by the server: `mktLeads` (enquiries) and `mktStats` (visits per day, last 90 days). Each enquiry is also saved with the other requests, so it shows in /admin → Requests.

## Enquiries, alerts, quotations

An enquiry or a visit goes to the company's Enquiries (with the firm it was for), its email with a **Reply on WhatsApp** button, its WhatsApp once Meta is set up (`docs/WHATSAPP.md`), and as a pop-up on any device where **Alert on this device** is on and SankhyaOS is open.

**Make quotation** on an enquiry fills in the buyer, the slabs they picked and the price. It is kept in the new data section `quotes` (`lib/stone/quotes.ts`), listed under Sales → Quotations, sent as a PDF on WhatsApp, and moves no stock. **Make invoice** opens the normal invoice filled in from it, leaving out slabs that have gone since; saving that takes the stock off the page and marks the enquiry won.

## Sample company

`/marketplace/sample-yard` shows the shared demo account's stock, always marked as a sample. Only stones known by name and our own pictures are shown from it, because anyone with the demo login can type there. It leaves the lists once 12 real listings are up. If there is no demo account to read, the demo's starting stock is shown and the page does not say it is live.

## Pictures

`public/market/stones` (drawn stones) and `public/market/rooms` (rendered rooms) were made for this site. A room is three pictures: the light, the reflections and a mask of where the stone is; `components/market/Room.tsx` lays the chosen stone on it in the browser. They are left out of the pen drive build.
