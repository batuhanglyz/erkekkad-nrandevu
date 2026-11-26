#!/bin/bash
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "HATA: Node.js bulunamadı. https://nodejs.org adresinden kurun."
  exit 1
fi
node server.js
