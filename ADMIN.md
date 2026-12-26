# JUSTPERFECT studio admin

These instructions cover the integration for commit 6957d55. Keep the existing public media, thumbnails, portraits and site configuration. This guide supersedes the old static setup notes in README.md.

## Try it locally

Use Node.js 22.13+ or 24 and npm. Open the project root in VS Code. Run the following commands in PowerShell after applying the patch.

```powershell
npm ci
npm test
npm run build
npm run demo
```

For the browser regression suite, install Chromium once with `npx playwright install chromium`, then run `npm run test:browser` after building. This suite uses disposable MongoDB and intercepted Cloudinary uploads. It never sends files to the real Cloudinary account.

The first test or demo run downloads a MongoDB binary. The preview starts on loopback and prints its local address and temporary login in your terminal. Open the printed /admin URL. Sign in, make one video a draft, refresh the public site in another tab and check the gallery count. Publish it again. Try the category filters, featured reel order and an enquiry under Contact. Stop the preview with Ctrl+C. Its data disappears. This mode disables real Cloudinary uploads and uses a separate, disposable database.

## Connect the persistent version

1. Create a dedicated database and application user in MongoDB Atlas. Grant read/write access just to that database and configure network access for your development machine and the deployment. Use a connection URI that includes the database name.
2. In the project root, copy .env.example to .env.local if the latter does not exist. If it already exists, add only the missing settings. Keep secrets on your device. Never send them in chat or commit them. Use a dedicated Cloudinary environment for the studio.
3. Fill in MONGODB_URI, CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET. Leave JWT_SECRET blank for setup to generate a random value. Never add a VITE_ prefix. If the URI contains special characters in a credential, percent-encode them.
4. Run `npm run admin:setup` locally. Enter your email and a unique password in the terminal. The script stores a bcrypt hash. Run it again with a different email for the second editor. To reset a password enter the existing email and confirm RESET. Resetting revokes that account’s sessions.
5. Run `npm run dev`, then open /admin on the URL printed by Vite. Use localhost or 127.0.0.1 for HTTP development. The first connection seeds the database from the existing manifest once. Restart Vite after changing environment variables.
6. Test a small H.264 MP4 with a custom poster. Save as draft, check the public site, publish and refresh. Verify the video plays on a phone. Use a separate test database and media account for staging. A Cloudinary connection is necessary for new uploads. Metadata, ordering and inbox actions can run with just the database and session secret.

## Vercel handoff

Use the existing Vite project root, including api/studio.js, server/ and vercel.json. Building only the static dist folder leaves out the backend. Set all five private values in the Vercel project environment for the chosen deployment. Keep preview credentials separate from production and check that the hosting plan allows commercial use. Use a preview deployment before production. Test a hard reload on /admin/videos, signed-out access, login, sign-out, media uploads and enquiry receipt. No deployment is performed by the patch.

## Operating notes

- /admin/dashboard, /admin/videos, /admin/reel, /admin/categories, /admin/enquiries and /admin/settings use the same protected API. The public navigation omits admin links. A login form can still be reached by anyone who knows the URL. All provisioned editors have full admin rights.
- Existing videos continue to use /media and /posters. Changes to titles, visibility, thumbnails, contacts and ordering take effect on the next public page load. Once MongoDB is seeded, use the dashboard to manage the catalog. An unavailable database shows a retry message so a hidden film cannot reappear from a stale snapshot.
- New uploads go directly to Cloudinary using a server signature. Use browser-compatible MP4 up to 100 MB and JPG, PNG or WebP images up to 10 MB. Optimize footage before uploading. When no custom poster is supplied, a Cloudinary video frame provides the thumbnail.
- Drafts and removed entries leave the public listings. URLs for original public media can still work. Removal, replacement and cancelled saves may leave files in storage. Review unused assets separately before any permanent cleanup. Keep private footage out of this public portfolio.
- The inbox records only explicit Send to studio submissions. Copy, WhatsApp, email and Prepare enquiry send no data to the inbox. Remove personal details when no longer needed. Inbox deletion requires confirmation and is permanent.
- Sessions expire after eight hours. A maximum of five active sessions per account is kept. Login and enquiry requests are rate limited. Concurrent edits use a revision check. Refresh after a conflict and reapply your edit.
- Tests use a temporary MongoDB and simulated Cloudinary responses. They do not call your production services. Keep production secrets out of test fixtures.
