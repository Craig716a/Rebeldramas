# Cloudflare deployment setup

This branch prepares Rebel Dramas for Cloudflare Workers using OpenNext. The existing Neon database is reused; do not create a replacement database or run schema migrations as part of the hosting move.

## 1. Create a Hyperdrive connection to the existing Neon database

1. In Neon, open the existing Rebel Dramas project and select the same branch and database used by the current Vercel deployment.
2. Create a dedicated database role for Cloudflare (recommended) and keep its password private.
3. In Neon connection details, choose the direct PostgreSQL connection (not the Neon pooled connection) for that role.
4. In Cloudflare, open Workers & Pages → Hyperdrive and create a configuration using that Neon connection string.
5. Copy the Hyperdrive configuration ID. Do not paste the connection string or password into GitHub.

Cloudflare's Hyperdrive documentation specifically recommends a direct Neon connection and the `pg` driver. This repository already includes `pg` and uses Drizzle's node-postgres adapter.

## 2. Add the Hyperdrive binding

After creating Hyperdrive, add this property to the root `wrangler.jsonc` file, replacing the placeholder with the configuration ID:

```jsonc
"hyperdrive": [
  {
    "binding": "HYPERDRIVE",
    "id": "YOUR_HYPERDRIVE_CONFIGURATION_ID"
  }
]
```

Keep the existing `nodejs_compat` compatibility flag. The application reads `env.HYPERDRIVE.connectionString` through OpenNext on Cloudflare. Vercel continues to use its existing `DATABASE_URL` environment variable.

## 3. Configure the remaining Cloudflare environment variables

Add the same application environment variables currently required by the Vercel deployment to the Cloudflare Worker settings, including any secrets. Do not commit secrets to this repository. At minimum, verify the production values for the database-related and application signing/cron secrets before testing.

## 4. Build and test before changing DNS

Run:

```bash
pnpm install --frozen-lockfile
pnpm preview
```

Test the preview thoroughly: homepage, catalogue search/filtering, drama detail pages, episode playback, viewer session creation, likes/saves/follows, watch progress, rewards, VAST ads, and catalog refresh. Confirm the Cloudflare version reads and writes the existing Neon data.

## 5. Cron migration still needs to be completed

The current `vercel.json` schedules `/api/cron/sync-catalog` daily at 06:00 UTC. Cloudflare deployment does not automatically inherit Vercel cron schedules. Before switching production, add an equivalent Cloudflare Cron Trigger and a Worker scheduled handler that invokes the existing sync route securely. Keep the Vercel cron active until the Cloudflare version has been tested.

## Important

- Keep the Vercel deployment and `rebeldramas.com` DNS unchanged during testing.
- Do not run database migrations or overwrite Neon data for this hosting migration.
- Only switch DNS after the Cloudflare preview passes the checks above.


## Production deployment

The Cloudflare Worker production branch is `cloudflare-setup`. Changes committed to this branch should trigger the connected Cloudflare build and deployment.
