# Admin order push notifications

Push notifications let subscribed admin phones receive new-order alerts while the site is closed. The production site must be served over HTTPS.

## Server setup

Generate a VAPID key pair once:

```sh
npx web-push generate-vapid-keys
```

Set these server-side environment variables in local development and the production host. Do not expose or commit the private key:

```text
VAPID_PUBLIC_KEY=<generated public key>
VAPID_PRIVATE_KEY=<generated private key>
VAPID_SUBJECT=mailto:<admin contact email>
```

Restart or redeploy the app after setting the environment variables.

## Enable a phone

1. Sign in to `/admin` on the phone and open the bell icon.
2. Tap **Enable on this phone** and allow notifications.
3. On Android, the browser may optionally offer to install the site as an app.
4. On iPhone (iOS 16.4 or newer), use Safari's **Share → Add to Home Screen**, open the installed app, then enable notifications from its bell menu.

Each phone must be enabled separately. The subscription stays active when the admin signs out, and can be removed from that phone using **Turn off on this phone**.
