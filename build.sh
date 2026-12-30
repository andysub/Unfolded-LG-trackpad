#!/usr/bin/env bash
# Builds the custom-integration archive for the Remote (driver.json at the root, code in bin/).
set -euo pipefail
cd "$(dirname "$0")"
VERSION=$(node -p "require('./driver.json').version")
rm -rf build && mkdir -p build/bin
npm install --omit=dev --no-audit --no-fund
cp -r src/* build/bin/
cp -r icons build/bin/icons
cp -r node_modules build/bin/
find build/bin/node_modules -type d -empty -delete
cp LICENSE build/bin/
cp driver.json lg-trackpad.png build/ && cp driver.json build/bin/
tar -czf "uc-intg-lg-trackpad-${VERSION}.tar.gz" -C build driver.json lg-trackpad.png bin
echo "Built uc-intg-lg-trackpad-${VERSION}.tar.gz"
