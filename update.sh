#!/usr/bin/env bash
set -euo pipefail

echo "1/4 Mengambil update terbaru dari GitHub..."
git pull

echo "2/4 Build ulang image dapur-fm..."
sudo docker build -t dapur-fm .

echo "3/4 Mengganti container lama..."
sudo docker rm -f dapur-fm || true
sudo docker run -d \
  --name dapur-fm \
  --restart unless-stopped \
  -p 3080:3000 \
  -e NODE_ENV=production \
  -e PORT=3000 \
  dapur-fm

echo "4/4 Mengecek kesehatan server..."
sleep 4
curl -sS http://localhost:3080/api/health; echo
echo "Selesai! Buka https://kasir.syadanis.my.id (hard refresh Ctrl+Shift+R)."
