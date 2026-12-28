# Deploying ADAPT to Vercel

Everything needed for Vercel (`vercel.json`, `api/index.js`, `.vercelignore`, and `deploy-vercel.sh`) is already included in this project.

## Option A: One-Command CLI Deploy (Fastest)

Inside the `adapt-portal` folder:
```bash
./deploy-vercel.sh
```
*(Or run `npx vercel --prod` directly.)*

## Option B: Deploy from GitHub in the Vercel Dashboard

1. Push the `adapt-portal` folder to GitHub so `package.json`, `vercel.json`, and `api/index.js` are at the top level of your repository (or set **Root Directory** to `adapt-portal` in Vercel).
2. Import the repository at https://vercel.com/new — Vercel will automatically read `vercel.json`:
   - **Framework Preset:** `vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
3. *(Optional, for cross-device Cloud Firestore persistence)* In **Project Settings → Environment Variables**, add the `VITE_FIREBASE_*` keys from `.env.example`, then click **Deploy**.

## Verify Deployment
After deploy finishes, open:
- `https://<your-site>.vercel.app/api/health` → should return `{"ok":true,...}`
- `https://<your-site>.vercel.app/` → log in as **Sonali Mishra** (`Sonali Mishra` / `demo1234`) or student `1ZZ24CS001` (`demo1234`).
