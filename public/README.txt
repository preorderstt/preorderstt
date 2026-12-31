# Pre Orders website starter

## Included
- Responsive single-page website with Pre Orders branding.
- Live TT$ order calculator and customer quotation.
- Customer registration/login demo.
- Customer order submission and order list.
- Business-owner dashboard for order/payment status and tracking updates.
- Manual payment workflow placeholder.

## Important: demo vs production
This starter uses browser localStorage. It is useful for previewing and testing the user experience, but it is NOT production-ready for real customer accounts or orders:
- Accounts and orders are stored only in the browser/device where they were created.
- Passwords are not securely hashed.
- The demo admin role is not provisioned or protected by a server.
- No payment is collected or verified automatically.
Do not use real customer personal information or passwords in this demo.

Before accepting real customers, connect a hosted backend such as Supabase or Firebase:
1. Enable secure email/password authentication.
2. Create database tables/collections for profiles, orders, order_items, and order_updates.
3. Enforce row-level security so customers can see only their own orders and only the owner/admin can manage all orders.
4. Store admin permissions server-side; never trust a role stored in browser storage.
5. Store payment confirmation and courier updates in the database.
6. Configure backups, privacy notice, terms, refund policy, and secure access.

## Preview locally
Open `index.html` in a modern browser. For a local web server, run:
`python -m http.server 8000`
Then visit `http://localhost:8000`.

## Publish a preview with Netlify
1. Go to https://app.netlify.com/drop
2. Sign in or create an account.
3. Drag the entire `pre_orders_website` folder (or unzip the supplied ZIP and drag that folder) onto the Netlify Drop page.
4. Netlify will provide a temporary public URL.
5. Test on a phone and desktop.
6. Add a custom domain later in Netlify's Domain management settings.

This publishes the demo only. It does not turn localStorage into a shared database. Complete the secure backend steps before launch.

## Demo owner dashboard login
Email: owner@preorders.local
Password: PreOrdersDemo2026!

This is a public demo credential stored in client-side code and is NOT secure. Anyone with the demo site can access the demo owner dashboard. Do not use it for real customer or business data. Replace it with server-managed admin authentication before production.


Latest update: mobile responsive white/black design, no customer account/login controls, and customer quotation form that prepares a WhatsApp message for the Pre Orders contact. Customers must review and tap Send in WhatsApp. This front-end WhatsApp request does not save orders to Supabase.

Contact icons and the invoice logo are stored in the assets/ folder. Keep this folder alongside index.html when publishing.


PACKAGE-WEIGHT ESTIMATOR — CLOUDFLARE PAGES SETUP
=================================================

The website includes an “I don't know my package weight” option. Customers can
paste a product URL; the website calls /api/estimate-weight. The Cloudflare
Pages Function uses Gemini with Google's built-in Google Search grounding,
extracts explicitly cited weight values for the matching product, converts
ounces/kg/grams to pounds, and calculates the arithmetic average. The website
shows the estimate, the Google search queries and the cited sources.

ONE-TIME CONFIGURATION REQUIRED
-------------------------------
1. Create a Gemini API key in Google AI Studio:
   https://aistudio.google.com/app/apikey
2. In Cloudflare, open the Pages project for preorderstt.com.
3. Go to Settings > Variables and Secrets (or Environment variables).
4. Add a production secret:
      GEMINI_API_KEY = your Gemini API key
   Do not put the key in index.html or expose it to customers.
5. Deploy this project with the included functions/api/estimate-weight.js file
   at the project root alongside index.html. Cloudflare Pages automatically
   maps it to POST /api/estimate-weight.
6. Test with a product link. If Google Search cannot verify matching weight
   sources, the website asks the customer to enter the weight manually.

Gemini API usage may be subject to quotas and charges. Set usage limits/budget
controls in Google AI Studio / Google Cloud. Google Search results can refer to
a different product variant or may show item weight rather than packed parcel
weight. The displayed average is therefore an estimate, not a measured weight.
Customers should verify it before purchase.

The older Google Custom Search JSON API is not used. Google has closed it to
new customers and announced its discontinuation on January 1, 2027.

WEBSITE CHANGES IN THIS PACKAGE
-------------------------------
- Removed the 8% service-fee tier. For item prices up to US$150, the TT$25
  minimum fee applies; 6% applies above US$150 through US$300; 4% applies
  above US$300. The TT$25 minimum still applies to all orders.
- Added the customer “I don't know my package weight” option and product-link
  field, plus a Google result average display.
- Added package weight and Total US$ (item + US domestic shipping) to the
  generated quotation invoice and WhatsApp message.


COMBINED INTERNET + PHOTO WEIGHT ESTIMATOR

The calculator now uses a two-stage process:
1. Customers paste one product URL per line. The website calls
   /api/estimate-weight, a Cloudflare Pages Function that uses Gemini with
   Google's built-in Google Search grounding to look for published weights.
   Exact-product weights are preferred. If none are available, the function
   can use cited weights from comparable products and clearly labels these as
   estimates.
2. If a link has no reliable online result, the matching uploaded photo is
   sent to /api/estimate-weight-photo. Customers should upload one photo per
   product link, in the same order. Gemini 2.5 Flash provides a cautious visual
   estimate. If no product links are supplied, all uploaded photos are estimated.
3. The calculator adds the individual results into one combined weight and
   records whether each result came from an online source or AI photo backup.

Cloudflare Pages setup:
- Keep functions/ at the project root, alongside public/ (not inside public/).
- Keep both functions/api/estimate-weight.js and
  functions/api/estimate-weight-photo.js in the deployment.
- Add GEMINI_API_KEY as a Cloudflare Pages Production secret.
- Redeploy the project after changing files or secrets.

Important limitations:
- Online results are only as reliable as the public product listings found.
  Similar-product averages are not verified weights for the exact item.
- Photos cannot reveal actual weight, hidden contents or shipping packaging.
  Photo results are approximate planning estimates only.
- Add packaging weight where appropriate and confirm the final measured
  package weight before freight billing.
- Google/Gemini API usage may be subject to quotas and charges. Monitor usage
  and configure limits in the Google AI account.


CUSTOMER WEIGHT ESTIMATOR OPTIONS
Customers can use product links only, photos only, or both. Links are checked online first. If a link has no reliable published weight and a matching photo is supplied, AI photo estimation is used for that item. If photos are supplied without links, AI estimates each photo. Photos should follow the same order as links when both are supplied. Extra photos after the links are treated as additional items. Estimates are approximate and must be confirmed against the actual shipping weight.
