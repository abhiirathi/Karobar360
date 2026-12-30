# Marketplace

Two places, one stock:

- **`www.sankhyaos.co.in/marketplace`** is for customers: every company's stone together, without the companies' names. It has the look of the SankhyaOS dashboard: a rail on the left, a live stock board, Udaipur green (`app/marketplace/market.css`). It opens in a new tab, and the installed app leaves it to the browser (`scope` in `app/manifest.ts`). Pages: Today, Slabs, Blocks, Yards, Project planner, My board, Get quotes, a page for each stone, and My company (`/marketplace/manage`) for the seller.
- **`<address>.sankhyaos.co.in`** is one company's own site, e.g. `shyamstones.sankhyaos.co.in`: its name, its stock, its contact, its own board of picked stones. No other company is on it.

A stone's page also has slab picking, room view, book-match preview, visit booking and "is this lot enough".

## Suppliers are not named

On `/marketplace` a buyer never learns whose stone it is. They see "Supplier K7QF", the city and the stone, and write through the enquiry form; the company gets the buyer's name and number and answers.

- `lib/market/mask.ts` decides what goes out. Each firm's page has a code (`s_` and eight characters, made from the server secret in `codeOf`) that takes the place of its address in links, photo addresses, live figures and enquiries. A line, alias or name typed by the seller that holds a phone, a link or the company's name is left out.
- `loadMarket`, `loadOffer` and `loadSlabs` give masked data. `loadYard` and `loadListing` give the whole page: never send what they return to a marketplace page.
- `/marketplace/<code>` lists that supplier's stock. `/marketplace/<address>` still leads to the company's own site, which keeps its name and contact, because the company shares that link itself.
- /admin → Marketplace says which company each number is. `tests/marketmask.test.ts` fails if a name, phone, address or link gets through. A name painted into a photo cannot be caught.

## Search

`lib/market/search.ts`: words are looked for as typed; only when nothing in stock has them, a word one or two letters away is used, and the page says so ("carara" shows Carrara). Lot numbers and real words such as "black" are never changed.

## A site for each company

The dashboard's Marketplace button opens `/marketplace/open?firm=<id>`, which goes straight to the site of the firm it was pressed in. The first time, the address is made from the firm's name (`ensureSlug`: "Shyam Stone Gallery" gets `shyamstonegallery`). My page can change it; the last five addresses keep leading to the new one (`old` in the address book).

- A company with one business has one page. In a group each firm has its own (`lib/market/firm.ts`): its name, address and phone, only its stock, its own rules (`settings.firms[].market`; a single business uses `settings.market`). With no firm picked, the distribution's page opens.
- Slabs are sold from distribution. While a business has that step, a lot still at the unit is not on its page until it is sent on, or put on show by hand.
- The company sees its page before buyers do, with a bar on top that only it sees: the sq ft in its SankhyaOS stock, split into free, reserved, at the unit and hidden, and the switch **Show this page to buyers**.
- The pages live in `app/store/[yard]`, with the parts in `components/market/store`. `next.config.ts` sends each company's host there, and the rest of the website (`/stone`, `/marketplace`, …) back to www. `lib/market/site.ts` reads and writes the addresses. In links, use `useWhere` and `useStoneHref` (`components/market/where.tsx`): the same card is used in both places.
- On a computer without the domain: `shyamstonegallery.localhost:3000`. On a `vercel.app` address: `/store/<address>`.

### Who is signed in there

Signing in happens on www only, and that cookie never reaches a company's site. The owner gets a **pass** on the way (`/marketplace/pass` on www, then `/pass` on the company's address): signed, for that one address, for two hours. It shows the owner's bar and works the publish switch (`/api/market/publish`), nothing else. When it runs out the page fetches another by itself, if the person is still signed in on www.

### The domain (done on 23 December 2026)

1. GoDaddy DNS for sankhyaos.co.in: CNAME `*` → `cname.vercel-dns.com`, and NS `_acme-challenge` → `ns1.vercel-dns.com` and `ns2.vercel-dns.com`, so that Vercel can renew the certificate. Keep all three. The nameservers stay with GoDaddy.
2. Vercel → the project → Domains: `*.sankhyaos.co.in`. A new company needs nothing here.

## Being on the marketplace is optional

Settings → Marketplace has two switches for each firm, and each saves at once:

- **List on the SankhyaOS marketplace** (`market.listed`; unset counts as yes, so pages opened before this switch stayed listed). Off: the stock leaves every list, search, requirement match, sitemap and link by supplier number. The company's own site, its stock and its past enquiries stay. A photo already kept by the CDN can still open by its exact address for up to a day.
- **Own page for buyers** (`market.on`). The marketplace needs it, so closing it takes the stock off the marketplace too. Opening it here does not list the stock.

A page its company switched off (`market.on === false`), or that /admin took down, looks off to its own team too: `components/market/store/ClosedPage.tsx` says what buyers get and offers a preview. A page never opened yet is drawn, so it can be checked first. While /admin has a company taken down, its switches are locked.

My page has the first switch as well, and the bar on the company's own site says which it is. `inMarket`, `withMarket` and `withPage` in `lib/market/firm.ts` are the rules; `tests/marketlisting.test.ts` checks them on every route.

## Preview

Open to everyone since 25 December 2026: `MARKET_PUBLIC` in `lib/market/open.ts` is `true`. Set it to `false` to close it again: then only the logins in `lib/server/marketgate.ts` (and `K360_MARKET_PREVIEW`) can open it, and nothing on the website links to it.

Companies' own sites open to anyone with the address but stay out of search engines (`app/store/layout.tsx`), so that searching a lot number does not lead from a numbered supplier to its name.

## Prices

Hidden until the company shows them. My page has the rule: slabs, blocks, and per sq ft, per slab or both. Stock and prices can show or hide one lot or block, or give it another price. `publicPrice` in `lib/market/project.ts` is the only place a price leaves by; it never reads a cost.

## How stock stays live

There is no copy of the stock. Every listing is worked out from the company's own `lots`, `blocks` and reservations when someone looks (`lib/market/project.ts`), so a sale, a reservation or a new lot is on the marketplace at once.

- The server keeps a company's records for 4 seconds (`STOCK_TTL` in `lib/server/market.ts`), and a save on the same server clears that.
- Open pages ask `/api/market/live` every 8 seconds and roll the numbers to the new ones. A company's own page asks every 3 seconds, so a sale shows there in one to three seconds.
- New stones, photos and names appear without a reload: the answer carries a mark for each stone (`markOf`), and the page is drawn again when one differs (`useFollow`). A stone that sells turns grey, says Sold out, and leaves after six seconds.
- Pen drives with the Combo version update the marketplace each time they sync with the web account.

## What is public

Only the fields in `Listing` and `Yard` (`lib/market/types.ts`). Costs, suppliers, customers, racks, invoices and notes never leave the server; `tests/market.test.ts` checks this. Add a public field there on purpose, never by spreading a record.

A company is listed when all of these hold:

1. it has an address in the address book: data section `mktBook` of the shared demo account, `{ yards: { <slug>: { org, firm } }, hidden: { <org>: <when> }, old: { <slug>: { org, firm, at } } }`. It is not in `k_config`: the live `k_admin_config_set` ignores a key it does not know, without an error
2. its page is on: `market.on` in that firm's page settings, and it has not opted out: `market.listed` is not `false`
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
