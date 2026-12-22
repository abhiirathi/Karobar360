# WhatsApp in Sankhya OS

## What works without any setup

- **Invoice → Send on WhatsApp**: makes the invoice PDF. On a phone (and on Windows) it opens the share sheet, so the PDF and the message go straight into the customer's WhatsApp chat. Elsewhere it saves the PDF and opens the customer's chat with the message written out.
- **Ledgers → Customers → Remind**: opens the customer's chat with the open bills and the total.

Both go from the business's own WhatsApp, to the number saved for the customer (WhatsApp number, else phone). The messages follow the app's language (English or Hindi).

## The owner's 8 pm summary (needs the setup below)

Dashboard → **WhatsApp**: the owner saves their number, picks what to include (sales, money received and paid, customers to call, slab stock, production, blocks received, quarry, things to check) and English or Hindi. A preview shows today's message.

- Website and app: sent by the server every day at 8 pm India time (`vercel.json` → `/api/cron/whatsapp`).
- Pen drive: sent by the drive when it is open and online after 8 pm, once a day.

A business can only message a customer first through an approved **template**, so the summary is sent from a Sankhya OS number through the WhatsApp Business Cloud API.

### One-time setup (about 30 minutes, plus Meta's review)

1. **Meta Business account**: business.facebook.com → create one for Karobar360 Technologies LLP and verify the business (GST certificate or LLP documents).
2. **WhatsApp Business Platform**: developers.facebook.com → My apps → Create app → Business → add **WhatsApp**. Add a phone number that is **not** already on the WhatsApp app (a new SIM works) and verify it. This is the number owners will receive the summary from; name it "Sankhya OS".
3. **Template**: WhatsApp Manager → Message templates → Create, category **Utility**, name `sankhya_daily_summary`, once in **English (en)** and once in **Hindi (hi)**:
   - English body: `Your Sankhya OS summary for *{{1}}* on {{2}}: {{3}}. Change what you receive in the app under Dashboard → WhatsApp.`
   - Hindi body: `*{{1}}* का {{2}} का Sankhya OS सारांश: {{3}}। क्या मिले, यह ऐप में डैशबोर्ड → WhatsApp में बदलें।`
   - Sample values: `Shree Shyam Marbles`, `Mon, 14 Dec`, `Sales: ₹3.2 L from 4 invoices today  •  To collect: ₹8.1 L overdue from 3 customers`.
4. **Permanent token**: Business settings → Users → System users → Add (admin) → assign the app with full control → Generate token with `whatsapp_business_messaging` and `whatsapp_business_management`.
5. **Vercel → Settings → Environment Variables** (Production), then redeploy:
   - `WHATSAPP_TOKEN`: the system-user token
   - `WHATSAPP_PHONE_ID`: WhatsApp → API setup → Phone number ID
   - `WHATSAPP_TEMPLATE` (optional): if the template has another name
   - `CRON_SECRET` is already set for the email updates; the 8 pm job uses it too.
6. In the app, Dashboard → WhatsApp → **Send me one now** to check.

## Marketplace enquiry alerts (same setup, one more template)

Each enquiry or visit is sent to the numbers under Marketplace → My page → **When a buyer writes** (up to three; empty uses the page's WhatsApp). It uses the same number and token. In WhatsApp Manager → Message templates create, category **Utility**, name `sankhya_new_enquiry` (or set `WHATSAPP_LEAD_TEMPLATE`), in **English (en)** and **Hindi (hi)**:

- English body: `New enquiry for *{{1}}* on SankhyaOS. {{2}} {{3}}. Their number is {{4}}. Reply soon, buyers often ask more than one yard.`
- Hindi body: `SankhyaOS पर *{{1}}* के लिए नई पूछताछ। {{2}}: {{3}}। उनका नंबर {{4}} है। जल्दी जवाब दें, खरीदार अक्सर कई जगह पूछते हैं।`
- Sample values: `Shyam Stone Gallery`, `Ritu Mehta, Architect, Jaipur`, `wants to visit. Statuario L-101, 3 slabs, 94 sq ft. Wants to visit on Tue, 5 Jan, afternoon.`, `98290 12345`
- Button (optional): **Visit website**, text `Open enquiries`, `https://www.sankhyaos.co.in/marketplace/manage?t=leads`

The language is the one picked for the 8 pm summary. **Send me a test** on My page checks it. At most 60 alerts a day go out per company.

Meta charges per utility message sent to India (check the current rate in WhatsApp Manager → Pricing). Until the setup is done, "Send me one now" explains that sending is not switched on yet, and nothing is sent.
