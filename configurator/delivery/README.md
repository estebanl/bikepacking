# Private gear requests

Rig Studio uses a standalone [Google Apps Script web app](https://developers.google.com/apps-script/guides/web) and [MailApp](https://developers.google.com/apps-script/reference/mail/mail-app). No forms subscription is required. The owner authorizes the script. Riders can submit without signing in. Google processes the request and the maintainer receives a plain-text email.

## Set up spam protection and delivery

Create a managed [Cloudflare Turnstile widget](https://developers.cloudflare.com/turnstile/get-started/widget-management/dashboard/) for `estebanl.github.io`. The widget also allows local development on `localhost` and `127.0.0.1`. The production handler accepts **only** `estebanl.github.io` and the `gear_request` action. Use a separate test backend for local live submissions. If Pages moves to a custom domain, update the widget and the exact hostname check together.

The widget site key is public. Store the secret only in Apps Script properties. Anyone with script edit access can read the properties, so keep this project private. [Siteverify](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/) receives the token and widget secret. Never include rider data in that call.

1. Sign in to the maintainer’s Google account and create a private standalone project at [Apps Script](https://script.google.com/). Replace the editor contents with [Code.gs](Code.gs). Keep editor access private.
2. In Project Settings, add the script property `RECIPIENT` with a single mailbox you control. Add a second property named `TURNSTILE_SECRET` containing the private widget secret. Check the address before enabling anonymous access. The client cannot override this destination. The optional rider email sets Reply-To. No automatic replies are sent.
3. Choose **Deploy → New deployment → Web app**. Execute as yourself and grant access to **Anyone**, including anonymous visitors. Review and authorize **Send email as you** and **Connect to an external service**. When upgrading an existing deployment, confirm both permissions are granted to the owner. If account policy disallows anonymous access, leave Pages in preview mode.
4. Copy only the deployment ID between `/s/` and `/exec` in the deployment URL. This public ID is bundled into the site. Never put the recipient or credentials in Vite variables.

## Enable and verify Pages

Set the GitHub Actions repository variables `RIG_STUDIO_GEAR_SCRIPT_ID` and `RIG_STUDIO_TURNSTILE_SITE_KEY` to the deployment ID and public widget site key respectively. Both are visible in the built JavaScript. Missing either leaves the form in preview mode.

After deployment from main, open the Pages site signed out on desktop and mobile. Use **Browse gear → Request gear**. Confirm the send button waits for verification. Send two synthetic requests with a sample URL, a distinctive variant and a known bike size. Leave email empty once and use a controlled reply address once. Use a fresh challenge each time. Check that reusing a spent verification token is rejected in a controlled test without logging the token.

Confirm both emails arrive in the intended mailbox. Check bike, size, variant, URL, notes and Reply-To. Confirm the rig link is unchanged. The app confirms only after the script reports a successful MailApp call. Receipt still requires an inbox check. Never paste request bodies, personal addresses or screenshots containing rider details into public issues.

To disable delivery, archive the deployment and remove the deployment ID variable, then rebuild Pages. Publish script changes by editing the existing deployment and selecting a new version.

## Limits and retries

A hidden field filters simple bots. The server checks every token before sending mail or acknowledging a duplicate ID. Missing settings and verification failures prevent delivery. The script serializes sends and allows up to five per minute and 40 per rolling day across all riders, subject to [Google’s account quotas](https://developers.google.com/apps-script/guides/services/quotas). The endpoint remains public. Requests can still consume Apps Script execution and URL Fetch quotas. Monitor usage and archive the deployment if necessary. Treat submitted links and reply addresses as untrusted.

The script stores only the recipient setting and up to 40 random request IDs with timestamps. Old IDs are dropped on subsequent successful writes. Unchanged retries reuse an ID for 24-hour duplicate protection. Editing or reopening starts a new request. A failure between sending and recording the ID can still cause duplicate mail.

## Regression checks

Run from `configurator/`. Browser tests mock the Turnstile widget and intercept Google requests before submitting synthetic data. The script tests use a mock mailbox.

```sh
npm test
VITE_GEAR_SCRIPT_ID=testonly VITE_TURNSTILE_SITE_KEY=mock npm run build
npm run review -- -g "request gear"
VITE_GEAR_SCRIPT_ID= npm run build
npm run review -- -g "request gear"
```
