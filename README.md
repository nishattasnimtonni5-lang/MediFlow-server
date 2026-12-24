This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Google Calendar OAuth

Google Calendar uses a separate OAuth client from Better Auth Google Sign-In.
Keep `GOOGLE_CALENDAR_CLIENT_SECRET` and `GOOGLE_TOKEN_ENCRYPTION_KEY` on the
backend only. The frontend receives Google's authorization code and state at
the schedule page, then posts them to the authenticated
`POST /api/v1/meet/exchange` endpoint. The backend validates the one-time state,
exchanges the code, and stores encrypted tokens; it never returns tokens to the
browser.

Set these backend variables (see `.env.example`):

- `GOOGLE_CALENDAR_CLIENT_ID` — the OAuth 2.0 **Web application** client ID
  (`...apps.googleusercontent.com`), not an API key
- `GOOGLE_CALENDAR_CLIENT_SECRET` — that client's secret (`GOCSPX-...`). A Google
  API key (`AIza...`) cannot authorize OAuth and will fail at token exchange
- `GOOGLE_CALENDAR_REDIRECT_URI`
- `GOOGLE_TOKEN_ENCRYPTION_KEY`

The OAuth flow does not use a Google API key anywhere; only the client ID and
client secret from the same OAuth 2.0 client are needed.

`GOOGLE_CALENDAR_REDIRECT_URI` must exactly match the frontend callback URL
registered for the Calendar OAuth client in Google Cloud Console:

- Local development: `http://localhost:3000/dashboard/operator/schedule`
- Production: `https://medi-flow-client.vercel.app/dashboard/operator/schedule`

Use the production URL matching the deployed frontend domain. Set the backend
redirect-URI variable separately for each environment, and set `CLIENT_URL` to
the frontend origin so API CORS allows the callback page. Enable the Google
Calendar API and request the `https://www.googleapis.com/auth/calendar.events`
scope. Do not change the Better Auth Google provider or expose Calendar
credentials/tokens through `NEXT_PUBLIC_*` variables.

### Publishing status and test users

`calendar.events` is a sensitive scope, so the OAuth consent screen starts in
**Testing** status. In that state Google refuses any account that is not listed
as a test user and shows `Error 403: access_denied` before the browser ever
returns to MediFlow, so nothing in this app can bypass it.

- **Local / demo:** add every Google account that will connect under Google
  Cloud Console → APIs & Services → OAuth consent screen → **Audience** →
  **Test users**. Test-user refresh tokens expire after 7 days, so Meet link
  creation starts failing with `invalid_grant` until the doctor reconnects.
- **Production:** open the same Audience page and click **Publish app**. Unverified
  apps then work for any Google account behind a "Google hasn't verified this
  app" warning (Advanced → Continue), capped at 100 users. Submit the app for
  verification (privacy policy, homepage, authorized domains, scope
  justification, demo video) to remove the warning and the cap.

Keep the OAuth client, the consent screen and `GOOGLE_CALENDAR_CLIENT_ID` in the
same Google Cloud project, and register both the local and production callback
URLs as authorized redirect URIs.

