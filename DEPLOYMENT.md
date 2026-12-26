# KESBETS — Backend & Nginx Deployment Guide

Production deployment for **kesbets.com** (frontend), **admin.kesbets.com** (admin panel) and **api.kesbets.com** (Node/Express API).

---

## 0. Architecture

```
                         ┌──────────────────────────────────────────┐
   Browser ── HTTPS ───▶ │  Nginx  (TLS termination, static + proxy) │
                         └───────────────┬──────────────┬───────────┘
                                         │              │
              kesbets.com / www ─────────┘              │ api.kesbets.com
              admin.kesbets.com ──────────────────────┐ │
              (static files from /var/www)            │ │
                                                      ▼ ▼
                                        ┌────────────────────────────┐
                                        │ Node Express 127.0.0.1:4093 │  PM2: kesbets-api
                                        └─────────────┬──────────────┘
                                                      │
                            ┌─────────────────────────┼─────────────────────────┐
                            ▼                         ▼                         ▼
                     MongoDB Atlas              MegaPay API              Telegram bots
                     (db: kesbets)              (webhooks)               (deposit / bet)
```

| Component | Domain | Served by | Path on server |
|-----------|--------|-----------|----------------|
| Player frontend | `kesbets.com`, `www.kesbets.com` | Nginx static | `/var/www/kesbets` |
| Admin panel | `admin.kesbets.com` | Nginx static (or Vercel) | `/var/www/kesbets-admin` |
| API | `api.kesbets.com` | Nginx → Node `:4093` | `/opt/kesbets/backend` |

> The frontend/admin call the API by absolute URL `https://api.kesbets.com/api`, so the API must be on its own hostname (or adjust `API_URL` in `frontend/app.js`, `frontend/auth.html`, `admin/index.html`).

---

## 1. Prerequisites

- A fresh **Ubuntu 22.04 / 24.04 LTS** VPS (2 vCPU, 2 GB RAM minimum).
- A domain at your registrar/DNS provider (Cloudflare, Namecheap, etc.).
- MongoDB Atlas cluster (already configured in `.env`) or a local MongoDB.
- Node.js 20 LTS, PM2, Nginx, Certbot.
- Ports **22, 80, 443** open.

### DNS records (create before SSL)

| Type | Name | Value | TTL |
|------|------|-------|-----|
| A | `@` (kesbets.com) | `<SERVER_IP>` | 300 |
| A | `www` | `<SERVER_IP>` | 300 |
| A | `api` | `<SERVER_IP>` | 300 |
| A | `admin` | `<SERVER_IP>` | 300 |

If the admin panel stays on Vercel instead, point `admin` with `CNAME` to `cname.vercel-dns.com` and skip the admin Nginx server block.

Verify propagation:

```bash
dig +short kesbets.com
dig +short api.kesbets.com
```

---

## 2. Server bootstrap

```bash
# as root / sudo user
apt update && apt upgrade -y
apt install -y curl git ufw nginx certbot python3-certbot-nginx
timedatectl set-timezone Africa/Nairobi

# firewall
ufw allow OpenSSH
ufw allow 'Nginx Full'
ufw --force enable
```

### Install Node.js 20 + PM2

```bash
curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
apt install -y nodejs
node -v            # v20.x
npm -v
npm install -g pm2
```

### Create service user & directories

```bash
adduser --disabled-password --gecos "" kesbets
mkdir -p /opt/kesbets/backend
mkdir -p /var/www/kesbets /var/www/kesbets-admin
mkdir -p /var/log/kesbets
chown -R kesbets:kesbets /opt/kesbets /var/log/kesbets
chown -R www-data:www-data /var/www/kesbets /var/www/kesbets-admin
```

---

## 3. Deploy the backend

> **Cloned from GitHub?** The repo `multicoder599/kesbets` holds the API only (`server.js`, `package.json`, `nginx/`, this guide). If you cloned it to `/home/newuser/kesbets`, use that path anywhere below that says `/opt/kesbets/backend`, and start it with `pm2 start server.js --name kesbets`.
> The `frontend/` and `admin/` folders are **not** in the repo — upload them separately (see §4).

From your Windows machine (run in the project root, adjust the host):

```powershell
# optional: clean package first
Remove-Item .\backend\node_modules -Recurse -Force -ErrorAction SilentlyContinue

scp -r .\backend\* kesbets@<SERVER_IP>:/opt/kesbets/backend/
# .env is included; make sure it arrived (hidden dotfile is matched by *)
```

On the server:

```bash
cd /opt/kesbets/backend
sudo -u kesbets npm ci --omit=dev        # or: npm install --omit=dev
chmod 600 .env

# log dir owned by app user
sudo chown -R kesbets:kesbets /var/log/kesbets
```

### `.env` production values

```dotenv
PORT=4093
APP_URL=https://api.kesbets.com
NODE_ENV=production

MONGO_URI=mongodb+srv://<user>:<pass>@<cluster>/kesbets?retryWrites=true&w=majority

JWT_SECRET=<64-char-random-string>
ADMIN_PASS=<strong-admin-password>

# Telegram
TELEGRAM_BET_BOT_TOKEN=...
TELEGRAM_BET_CHAT_ID=...
TELEGRAM_DEPOSIT_BOT_TOKEN=...
TELEGRAM_DEPOSIT_CHAT_ID=...

# MegaPay
MEGAPAY_API_KEY_LOW=...
MEGAPAY_API_KEY_HIGH=...

# Crypto pay addresses
BTC_ADDRESS=...
LTC_ADDRESS=...
USDT_ADDRESS=...
USDC_ADDRESS=...
SOLANA_ADDRESS=...

# Optional odds provider
ODDS_API_KEY=...
PARLAY_API_KEY=...
```

Generate a fresh secret:

```bash
openssl rand -hex 32
```

> **Database name:** the URI now points at database `kesbets`.
> To keep the old `chezacrush` data, either leave the URI on `/chezacrush`, or copy collections:
> ```bash
> mongodump  --uri="$OLD_URI" --db chezacrush --archive=/tmp/kesbets.archive
> mongorestore --uri="$NEW_URI" --archive=/tmp/kesbets.archive --nsFrom='chezacrush.*' --nsTo='kesbets.*'
> ```
> If Atlas, also whitelist the server IP (or `0.0.0.0/0`) in Network Access.

### Start with PM2

```bash
cd /opt/kesbets/backend
sudo -u kesbets pm2 start ecosystem.config.js --env production
sudo -u kesbets pm2 save
sudo env PATH=$PATH:/usr/bin pm2 startup systemd -u kesbets --hp /home/kesbets
```

Check:

```bash
pm2 status
pm2 logs kesbets-api --lines 50
curl -s http://127.0.0.1:4093/api/health
# {"ok":true,"db":"up",...}
```

---

## 4. Deploy the frontend + admin

On the server side, copy the static folders. From Windows:

```powershell
scp -r .\frontend\* kesbets@<SERVER_IP>:/tmp/kesbets-frontend/
scp    .\admin\index.html .\admin\favicon.svg kesbets@<SERVER_IP>:/tmp/kesbets-admin/
```

Then:

```bash
sudo rsync -a --delete /tmp/kesbets-frontend/ /var/www/kesbets/
sudo rsync -a --delete /tmp/kesbets-admin/    /var/www/kesbets-admin/
sudo chown -R www-data:www-data /var/www/kesbets /var/www/kesbets-admin

# smoke test files present
ls -1 /var/www/kesbets | head
```

Expected frontend files: `index.html`, `auth.html`, `profile.html`, `mybets.html`, `app.js`, `favicon.svg`, `*.png`.

---

## 5. Nginx configuration

The ready-to-use config is in this repo:

```
backend/nginx/kesbets.conf
```

Install it:

```bash
sudo cp /opt/kesbets/backend/nginx/kesbets.conf /etc/nginx/sites-available/kesbets.conf
sudo ln -sf /etc/nginx/sites-available/kesbets.conf /etc/nginx/sites-enabled/kesbets.conf
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
```

Key points in the file:

- `upstream kesbets_backend { server 127.0.0.1:4093; }` must match `PORT` in `.env`.
- Static site root `/var/www/kesbets`, admin root `/var/www/kesbets-admin`.
- `client_max_body_size 10m` for JSON/proof payloads.
- API rate limit `30 r/s` (burst 60); admin `15 r/s` (burst 30). The app itself adds 200 req / 15 min per IP.
- TLS cert path `/etc/letsencrypt/live/kesbets.com/`.

### SSL with Certbot (certificate covers all four names)

```bash
sudo systemctl stop nginx
sudo certbot certonly --standalone \
  -d kesbets.com -d www.kesbets.com \
  -d api.kesbets.com -d admin.kesbets.com \
  --agree-tos -m admin@kesbets.com --no-eff-email
sudo systemctl start nginx
sudo nginx -t && sudo systemctl reload nginx
```

Renewal is automatic via the certbot systemd timer. Confirm:

```bash
sudo systemctl status certbot.timer
sudo certbot renew --dry-run
```

> If you prefer `certbot --nginx`, run it after `nginx -t` passes on the HTTP-only variant; it rewrites the file by adding its own 443 blocks. The provided file already contains 443 blocks, so the `certonly --standalone` flow above is the cleanest first-time path.

---

## 6. Payment gateway & Telegram wiring

### MegaPay

In the MegaPay dashboard set both callback URLs (they point at the API hostname):

```
LOW  key : https://api.kesbets.com/api/megapay/webhook
HIGH key : https://api.kesbets.com/api/megapay/webhook-high
```

`APP_URL=https://api.kesbets.com` in `.env` makes the backend send the correct callback too.
Webhook URLs must be publicly reachable (Nginx 443 → Node), no Cloudflare "under attack" challenge on `/api/*`.

### Telegram

Create/keep the two bots and put tokens + chat IDs in `.env`:

- **Bet bot** → receives `NEW BET PLACED`.
- **Deposit bot** → receives `SUCCESSFUL DEPOSIT`, manual deposits, withdrawals.

After any `.env` change:

```bash
sudo -u kesbets pm2 restart kesbets-api --update-env
```

---

## 7. CORS

`server.js` already allows:

```
https://kesbets.com
https://www.kesbets.com
https://admin.kesbets.com
https://kesbetsadmin.vercel.app
https://kesbetsadmin.web.app
http://localhost:5173
http://localhost:3000
```

If you add another hostname, add it to **both** CORS blocks at the top of `server.js` and redeploy.

---

## 8. Health checks & monitoring

```bash
curl -s https://api.kesbets.com/api/health
pm2 status
pm2 monit
sudo tail -f /var/log/kesbets/api-err.log
```

- Point UptimeRobot / BetterStack at `https://api.kesbets.com/api/health` (expect 200, `"db":"up"`).
- PM2 restarts on crash; `max_memory_restart` 512 MB.
- Enable log rotation:

```bash
pm2 install pm2-logrotate
pm2 set pm2-logrotate:max_size 50M
pm2 set pm2-logrotate:retain 14
```

---

## 9. Release / update procedure

```powershell
# Windows -> server
scp -r .\backend\*     kesbets@<IP>:/tmp/backend-new/
scp -r .\frontend\*    kesbets@<IP>:/tmp/frontend-new/
```

```bash
# backend
cd /opt/kesbets/backend
sudo -u kesbets npm ci --omit=dev
sudo -u kesbets pm2 restart kesbets-api --update-env

# static
sudo rsync -a --delete /tmp/frontend-new/ /var/www/kesbets/
sudo chown -R www-data:www-data /var/www/kesbets
sudo nginx -t && sudo systemctl reload nginx
```

Recommended: keep the previous static build (`/var/www/kesbets.prev`) and a DB backup before each release.

---

## 10. Rollback

```bash
# code rollback
cd /opt/kesbets/backend
git checkout <previous-tag>        # if deployed from git
sudo -u kesbets npm ci --omit=dev
sudo -u kesbets pm2 restart kesbets-api

# static rollback
sudo rsync -a --delete /var/www/kesbets.prev/ /var/www/kesbets/
```

---

## 11. Security checklist

- [ ] `.env` is `600`, owned by `kesbets`, **never** served by Nginx.
- [ ] `JWT_SECRET` rotated from the starter value.
- [ ] `ADMIN_PASS` is strong and changed.
- [ ] MongoDB Atlas IP allowlist limited to the server IP.
- [ ] MegaPay keys are the live keys, not sandbox.
- [ ] `ufw` enabled; only 22/80/443 open.
- [ ] Admin panel optionally behind `auth_basic` (see commented block in `kesbets.conf`).
- [ ] Certbot renewal dry-run passes.
- [ ] PM2 log rotation installed.
- [ ] Daily `mongodump` backup to object storage.

---

## 12. Troubleshooting

| Symptom | Check |
|---------|-------|
| `502 Bad Gateway` on `/api` | `pm2 status`; is the app on `:4093`? `curl 127.0.0.1:4093/api/health`; `sudo tail -f /var/log/kesbets/api-err.log` |
| `CORS` error in browser console | hostname missing from the two `origin` arrays in `server.js`; restart PM2 |
| `413 Request Entity Too Large` | raise `client_max_body_size` in `kesbets.conf` |
| `net::ERR_CERT_COMMON_NAME_INVALID` | cert lacks the hostname; re-issue with all `-d` names; check DNS |
| Frontend loads but no matches | API hostname wrong in `app.js` / `auth.html` / `admin/index.html`; check `/api/health` |
| Mongo timeouts | Atlas IP allowlist, `MONGO_URI` password encoding (`@` → `%40`), cluster status |
| MegaPay callback not crediting | callback URL and `APP_URL`; webhook must return quickly (no auth on it) |
| `nginx -t` fails on `http2` | older Nginx: replace `http2 on;` with `listen 443 ssl http2;` |
| Admin shows stale UI | hard refresh; `index.html` is `no-cache`, assets cached 1h |

---

## 13. Files added by this deployment

```
backend/
├── DEPLOYMENT.md              ← this guide
├── ecosystem.config.js        ← PM2 process definition
└── nginx/
    └── kesbets.conf           ← Nginx vhost (sites-available)
```

Copy the whole `backend/` folder to `/opt/kesbets/backend`; Nginx file goes to `/etc/nginx/sites-available/kesbets.conf`.
