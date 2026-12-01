# Run OpenVorld on a Linux machine and use it remotely

OpenVorld can run on a Linux server (a home machine, a mini PC, a VPS) while you open it from a laptop or phone. This guide shows the safe ways to do that. The short version:

- Run the engine as a normal user, listening on `127.0.0.1` only. It never listens on another address.
- Reach it through an **SSH tunnel** or a **private network such as Tailscale**. Do not open its port to the internet.

## Why it must stay private

Every call to the engine carries a launch token, and the engine hands that token to whoever loads its page. The token opens the whole API, **including approving writs**. Anyone who can load the page can give themselves access to folders and commands, and use the brains and keys saved on that machine. Treat access to OpenVorld like a shell on the server.

So what protects it has to be real authentication in front of it: an SSH key, or devices on your private network. A password box on an open port is not enough. The engine also refuses any request whose `Host` header is not `localhost:PORT` or `127.0.0.1:PORT`, unless you list another name in `OV_DEV_HOSTS`. Only list names that your tunnel or private network uses.

## 1. Install on the server

You need Node.js 20 or newer, git, and a normal user to run it (not root: Chrome refuses to start sandboxed as root).

```bash
git clone https://github.com/DigitalDreams-Lab/OpenVorld.git ~/openvorld
cd ~/openvorld
npm ci
npm run build
```

`npm ci` also downloads Electron, which the server does not use. After building you can remove it and the other build tools:

```bash
npm prune --omit=dev
```

Install what your crew needs, as the same user:

- **A brain.** Claude Code, Codex or another agent CLI, signed in. For Claude Code, the **Sign in to Claude** button in a chat works without a screen: it shows a link to open on your own computer and a box for the code. Or add an OpenAI-compatible endpoint in Settings.
- **Chrome or Chromium**, if the crew should browse the web. OpenVorld finds `google-chrome`, `chromium` and Edge in the usual places; set `OV_CHROME=/path/to/chrome` for another. The crew's browser runs headless, so no screen is needed.

Try it by hand first:

```bash
npm start
```

It prints `OpenVorld server on http://127.0.0.1:4317`. Stop it with Ctrl+C.

## 2. Keep it running (systemd)

A user service starts it at boot and restarts it if it stops. Create `~/.config/systemd/user/openvorld.service`:

```ini
[Unit]
Description=OpenVorld
After=network-online.target

[Service]
WorkingDirectory=%h/openvorld
ExecStart=/usr/bin/env node engine/server/index.mjs
Environment=OV_PORT=4317
Environment=OPENVORLD_HOME=%h/.openvorld
# Node and your agent CLIs have to be on this PATH. Add the folder of `which node` and `which claude`
# if they live somewhere else (nvm, volta, a custom npm prefix).
Environment=PATH=%h/.local/bin:/usr/local/bin:/usr/bin:/bin
Restart=on-failure
RestartSec=3
NoNewPrivileges=yes
PrivateTmp=yes

[Install]
WantedBy=default.target
```

Then:

```bash
systemctl --user daemon-reload
```
```bash
systemctl --user enable --now openvorld
```
```bash
loginctl enable-linger "$USER"
```

`enable-linger` keeps the service running when you are not logged in. Follow its log with:

```bash
journalctl --user -u openvorld -f
```

Your vorlds, chats, memory and saved keys live in `OPENVORLD_HOME` (`~/.openvorld` here). Back that folder up.

## 3. Reach it from your computer

### Option A: SSH tunnel (simplest, nothing exposed)

On your laptop:

```bash
ssh -N -L 4317:127.0.0.1:4317 you@your-server
```

Open `http://localhost:4317` in your browser. The local port must be the same as the server's (`4317`), because the engine checks the `Host` header. To use another local port, say 5000, add `Environment=OV_DEV_HOSTS=localhost:5000` to the service and restart it.

To save typing, put this in `~/.ssh/config` on your laptop and run `ssh -N openvorld`:

```
Host openvorld
  HostName your-server
  User you
  LocalForward 4317 127.0.0.1:4317
```

The only way in is your SSH key. The microphone works, because `localhost` counts as a secure page.

### Option B: Tailscale (an HTTPS address for laptop and phone)

[Tailscale](https://tailscale.com) puts your devices on a private network. On the server, add your machine's tailnet name to the service so the engine accepts it:

```ini
Environment=OV_DEV_HOSTS=your-server.your-tailnet.ts.net
```

Restart the service, then publish the port **inside your tailnet**:

```bash
systemctl --user restart openvorld
```
```bash
tailscale serve --bg 4317
```

Open `https://your-server.your-tailnet.ts.net` on any device signed in to your tailnet. HTTPS means the microphone works there too.

- Use `tailscale serve`. **Never `tailscale funnel`**: that puts the page on the public internet.
- Everyone on your tailnet can reach it and get the token. Limit it to your own devices with [Tailscale access rules](https://tailscale.com/kb/1018/acls) if the tailnet is shared.
- If the page answers `403 host not allowed`, the name in `OV_DEV_HOSTS` does not match the host the proxy sends. Check with `curl -i https://your-server.your-tailnet.ts.net/`.

### Not recommended: a public address

Do not publish the port with a plain reverse proxy and a password. If you must, put it behind an identity-aware proxy that checks who you are before anything reaches OpenVorld, over HTTPS, and keep the engine on `127.0.0.1`. Never bind it to `0.0.0.0` and never set `OV_DEV_HOSTS` to something broad.

## What works the same, and what differs

| | Remote |
| --- | --- |
| Village, office, chats, parties, writs, files | Work the same in the browser. |
| Folder picker | The built-in picker shows the server's folders. |
| Project folders and workbenches | Live on the server. |
| Talking out loud | Needs `localhost` (the tunnel) or HTTPS (Tailscale), so the browser may use the microphone. Voice services work as usual. |
| The crew's browser | Headless Chrome on the server; the live frames stream to your page. |
| Signing in to sites for the crew (signed-in browsing) | Needs a window on the server's screen. Use VNC or X forwarding, or skip it on a headless machine. |
| "Open folder" buttons | They open on the server, where nobody sees them. |
| The desktop app | Not needed. The browser is the client. |

## Keep it safe

- Run it as an ordinary user that owns only what the crew should reach. Do not run it as root.
- Use a machine of your own or a dedicated Linux user. Any other local user can reach `127.0.0.1` and read the token.
- Reach it only over SSH or a private network.
- Leave `OV_BROWSER_ALLOW_PRIVATE` unset, so the crew's browser stays away from your network.
- Keep your agent CLIs and Chrome up to date. Review writs as you would grant someone a shell.

## Update

```bash
cd ~/openvorld && git pull && npm ci && npm run build
```
```bash
systemctl --user restart openvorld
```

Restarting stops any crew member who is working, so do it between tasks. Your vorlds are not touched by an update.

## Troubleshooting

| You see | Why and what to do |
| --- | --- |
| `host not allowed` (403) | The address you opened is not `localhost:PORT`. Use the same port in the tunnel, or list the name in `OV_DEV_HOSTS`. |
| The page loads but nothing responds after a restart | Reload the page: a restarted server issues a new token. |
| The microphone is blocked | The page is not secure. Use the SSH tunnel (`localhost`) or Tailscale HTTPS, not `http://server-ip`. |
| "Browsing needs Google Chrome or Microsoft Edge" | Install Chromium, or set `OV_CHROME` to its path. |
| A brain says its CLI is missing | The service's `PATH` does not include it. Add the folder to the `PATH` line and restart. |
| `journalctl` shows nothing after logout | Run `loginctl enable-linger "$USER"`. |
