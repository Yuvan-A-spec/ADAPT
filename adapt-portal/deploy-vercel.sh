#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js (>= 22.13.0) is required."
  exit 1
fi

if [ ! -d node_modules ]; then
  echo "Installing dependencies..."
  npm install
fi

echo "Building ADAPT production bundle..."
npm run build

echo "Deploying ADAPT to Vercel (production)..."
npx --yes vercel --prod
