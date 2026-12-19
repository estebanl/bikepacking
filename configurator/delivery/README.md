# Private gear requests

Rig Studio uses a standalone [Google Apps Script web app](https://developers.google.com/apps-script/guides/web) and [MailApp](https://developers.google.com/apps-script/reference/mail/mail-app). No forms subscription is required. The owner authorizes the script. Riders can submit without signing in. Google processes the request and the maintainer receives a plain-text email.

## Set up the mailbox

1. Sign in to the maintainer’s Google account and create a private standalone project at [Apps Script](https://script.google.com/). Replace the editor contents with [Code.gs](Code.gs). Keep editor access private.
2. In Project Settings, add the script property `RECIPIENT` with a single mailbox you control. Check the address before enabling anonymous access. The client cannot override this destination. The optional rider email sets Reply-To. No automatic replies are sent.
3. Choose **Deploy → New deployment → Web app**. Execute as yourself and grant access to **Anyone**, including anonymous visitors. Review and authorize the mail permission. If account policy disallows anonymous access, leave Pages in preview mode.
4. Copy only the deployment ID between `/s/` and `/exec` in the deployment URL. This public ID is bundled into the site. Never put the recipient or credentials in Vite variables.

## Verify before enabling Pages

From `configurator/`, run `VITE_GEAR_SCRIPT_ID=YOUR_DEPLOYMENT_ID npm run dev`. In a signed-out browser, send two synthetic requests from **Browse gear → Request gear**, one on desktop and one on mobile. Use a sample product URL, a distinctive variant and a known bike size. Leave email empty once and use a controlled reply address once.

Confirm both emails arrive in the intended mailbox. Check bike, size, variant, URL, notes and Reply-To. Confirm the rig link is unchanged. The app confirms only after the script reports a successful MailApp call. Receipt still requires an inbox check. Never paste request bodies, personal addresses or screenshots containing rider details into public issues.

Set the GitHub Actions repository variable `RIG_STUDIO_GEAR_SCRIPT_ID` to the verified deployment ID and run **Deploy GitHub Pages** from main. Repeat the signed-out check on Pages. To disable delivery, archive the deployment and remove the variable, then rebuild Pages. Publish script changes by editing the existing deployment and selecting a new version.

## Limits and retries

A hidden field filters simple bots. The script serializes sends and allows up to five per minute and 40 per rolling day across all riders, subject to [Google’s account quotas](https://developers.google.com/apps-script/guides/services/quotas). Anyone can call the endpoint and exhaust this allowance. Treat submitted links and reply addresses as untrusted.

The script stores only the recipient setting and up to 40 random request IDs with timestamps. Old IDs are dropped on subsequent successful writes. Unchanged retries reuse an ID for 24-hour duplicate protection. Editing or reopening starts a new request. A failure between sending and recording the ID can still cause duplicate mail.

## Regression checks

Run from `configurator/`. Browser tests intercept Google requests before submitting synthetic data. The script tests use a mock mailbox.

```sh
npm test
VITE_GEAR_SCRIPT_ID=testonly npm run build
npm run review -- -g "request gear"
VITE_GEAR_SCRIPT_ID= npm run build
npm run review -- -g "request gear"
```
