# Production deployments

SubtitleBot production is deployed directly from the local application source with the Vercel CLI. The target is `spdvprs-projects/subtitle` (`www.subtitlebot.com`). Local source can include production changes that are still uncommitted in Git.

After the requested checks pass and a production deployment is authorized, run `node scripts/deploy-production.mjs`. The script stages the current `src`, `public`, and build configuration files in a temporary directory, uses `vercel deploy --prod` with the production project, and checks that the public domain serves the new deployment. It also completes promotion if a previous rollback left the build staged. Run the same script for every production release. `node scripts/deploy-production.mjs --dry-run` lists the deployment inputs.

GitHub pushes currently create Vercel previews. Use the CLI workflow for the actual production release. Verify that Vercel reports the new production deployment as ready and check the affected live features, including the admin Finance route when applicable.
