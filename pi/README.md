# Running WearHouse on a Raspberry Pi

The Pi runs Postgres and the website. A Cloudflare Tunnel puts it on the internet, so no router ports are
opened and nobody sees your home IP address.

This assumes a Pi 5 with 64-bit Raspberry Pi OS based on Debian 13, a username of `pi`, and a domain that
uses Cloudflare. With another username, change every `pi` in the three service files in this folder.
Check what you have with `cat /etc/os-release`.

## 1. Programs

Debian 13 comes with Postgres 17, but its Node is older than the 22 this site needs, so Node comes from NodeSource:

```bash
sudo apt update && sudo apt full-upgrade -y
sudo apt install -y postgresql git curl python3-venv
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
psql --version     # has to be 17 or newer
node --version     # has to be 22 or newer
```

## 2. The site

```bash
cd ~
git clone https://github.com/LB-tech6/wearhouse.git
cd wearhouse
npm ci --omit=dev --prefix server
cp server/.env.example server/.env
chmod 600 server/.env
```

`chmod 600` means only your own user can read the passwords in it.

## 3. The database

**Restoring a backup.** Check it's the newest one first. Postgres here has to be the same version as the one that
made the backup, or newer (`psql --version` on both). Copy it to the Pi from the computer that has it:

```bash
scp wearhouse.dump pi@raspberrypi.local:~
```

Then on the Pi, in the `wearhouse` folder:

```bash
sudo -u postgres createdb wearhouse
sudo -u postgres pg_restore --no-owner --no-privileges --exit-on-error -d wearhouse < ~/wearhouse.dump
sudo -u postgres psql -d wearhouse < server/schema-price-date.sql
sudo -u postgres psql -d wearhouse < server/schema-roles.sql
```

`--no-owner --no-privileges` leaves out the old computer's logins, which don't exist here. The last two files
add what older backups don't have, and `schema-roles.sql` has to be last because it gives out the permissions.
With tens of millions of rows this can take a while.

If `pg_restore` stops with an error, delete the half-filled copy with `sudo -u postgres dropdb wearhouse` and
start this step again. Your backup file isn't touched.

Check that the prices are there:

```bash
sudo -u postgres psql -d wearhouse -c "SELECT newest FROM newest_price_date" -c "SELECT count(*) FROM current_skin_cheapest"
```

**Starting empty.** Follow step 2 in the [main README](../README.md#2-create-the-database) instead.

## 4. Passwords and settings

Both database logins start with placeholder passwords that anyone can read on GitHub. Change both:

```bash
sudo -u postgres psql -d wearhouse -c "\password wearhouse_web"
sudo -u postgres psql -d wearhouse -c "\password wearhouse_sync"
```

Then fill in `server/.env` (`nano server/.env`):

- `DATABASE_URL` - with the new `wearhouse_web` password. Leave `SYNC_DATABASE_URL` and `CS2CAP_API_KEY` empty
  unless the Pi will download prices.
- `STEAM_API_KEY` - from steamcommunity.com/dev/apikey
- `SESSION_SECRET` - a new random value
- `BASE_URL` - `https://` and your domain, with no `/` at the end
- `OWNER_STEAM_ID` and `ARMORY_DASHBOARD` - see step 7

## 5. Keep it running

```bash
sudo cp pi/wearhouse.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now wearhouse
systemctl status wearhouse
curl -I http://localhost:3001     # should say 200 OK
```

If it isn't running, `journalctl -u wearhouse -n 50` says why.

## 6. Put it on the internet

In the Cloudflare dashboard, create a tunnel and pick Debian and arm64. It gives you the commands that
install `cloudflared` and connect this Pi. They contain a secret token, so don't share them or save them in the repo.

Then add a public hostname to the tunnel: your domain, type `HTTP`, address `localhost:3001`.

Open the site on your phone with the wifi off, then sign in through Steam and out again. If Steam sends you to
the wrong place, `BASE_URL` doesn't match the address in the browser.

## 7. The private Armory page

Visitors to `/armory` see a description. The account in `OWNER_STEAM_ID` gets the model's own page, which comes
from a separate private repo.

Put a copy of that repo in `~/cs2-armory-model`. It's private, so the Pi needs its own read-only key: run
`ssh-keygen -t ed25519`, add the `.pub` file under the repo's Settings > Deploy keys, then clone it with the SSH
address. After that:

```bash
cd ~/cs2-armory-model
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python -m armory update      # about 15 minutes the first time
```

In `~/wearhouse/server/.env`:

```
OWNER_STEAM_ID=your 17-digit Steam ID
ARMORY_DASHBOARD=/home/pi/cs2-armory-model/dashboard/index.html
```

Run it every morning, and restart the site so it reads the new settings:

```bash
cd ~/wearhouse
sudo cp pi/armory-update.service pi/armory-update.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now armory-update.timer
sudo systemctl restart wearhouse
systemctl list-timers armory-update.timer     # shows when it runs next
```

Check it from a private browser window too. Signed out, `/armory` has to show the description.

## Updating the site

```bash
cd ~/wearhouse
git pull
npm ci --omit=dev --prefix server
sudo systemctl restart wearhouse
```

## When something's wrong

| Problem | Look at |
|---|---|
| The site is down | `journalctl -u wearhouse -n 50` |
| Cloudflare shows an error page | `systemctl status cloudflared` |
| The Armory page is old | `journalctl -u armory-update -n 50` |
| Start today's update again | `sudo systemctl start --no-block armory-update` |
| The disk is filling up | `df -h` |
