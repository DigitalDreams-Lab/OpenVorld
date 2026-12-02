<p align="center">
  <img src="desktop/assets/icon.svg" width="88" height="88" alt="OpenVorld icon" />
</p>

<h1 align="center">OpenVorld</h1>

<p align="center">
  <strong>Every project is a vorld.</strong><br />
  An open-source harness for your AI agents, shown as a living RPG world: your projects, your crew, and the work you do together.
</p>

<p align="center">
  <a href="#start">Get started</a> ·
  <a href="https://github.com/DigitalDreams-Lab/OpenVorld/releases">Desktop releases</a> ·
  <a href="docs/DESKTOP.md">Desktop guide</a> ·
  <a href="CONTRIBUTING.md">Contribute</a>
</p>

<p align="center">
  <a href="https://openvorld.com/play/"><img src="docs/images/demo.gif" width="720" alt="The OpenVorld web demo: Mira, Sage and Jules plan a surprise party for Buzz at the Party Hall, browse the web, ask before they save a file, and celebrate." /></a>
</p>

<p align="center"><sub>The web demo, <em>Surprise for Buzz</em>, at 2x speed. <a href="https://openvorld.com/play/">Play it in your browser</a>, no download needed.</sub></p>

## Make the work visible

OpenVorld gives a project a place and its agents a presence. Your crew has names, roles, houses, and workbenches. They join you when there is work to do, show their activity above their heads, and stay nearby until dismissed. You are the founder: set the direction, form the parties, and approve the access they need.

Use a vorld for a software project, a company, a content studio, or an activity you want help running. The files remain real files. The world helps you see who is doing what.

**A village or an office.** When you found a vorld you pick how it looks. In a **village**, each member lives in a house around the plaza and parties meet at the Party Hall. In an **office**, each member works at a desk, parties meet around the table in the Meeting Room, a secretary waits at the reception and the crew takes breaks in the lounge. Both run the same crew, chats, parties and writs; the vorld list shows each one's badge.

<p align="center">
  <img src="docs/images/village.png" width="49%" alt="A village: Mira works at the market stall with a task balloon over her head, Jules and Sage wait in the plaza by the Party Hall, and Mira's house stands by the road." />
  <img src="docs/images/office.png" width="49%" alt="An office: Mira and Jules work at their desks with task balloons, Theo takes a coffee at the lounge, the secretary waits at the reception, and the lobby wall shows the vorld's logo, slogan and website in its brand colors." />
</p>

- **Start from a link (optional).** Give the website of your business or project when you found a vorld: it is read, and the form is filled with a draft (name, brief, brand colors and logo, and a crew with jobs and objectives) for you to change before you create it. Nothing to set up: OpenVorld reads the site itself, and the draft is written by the first agent you already have signed in (Claude Code, then Codex, Antigravity, OpenCode).
- **Assemble a crew.** Give each member a role, a personality, and a brain. Talk to them individually or bring them into a party.
- **Work together in parties.** Give a group a goal. Members share a conversation, hand work to teammates with `@mentions`, answer all together when you write `@all`, share files through a folder of their own, and gather around you.
- **Talk out loud.** Hold Space (or press the microphone) and speak, in a village or an office. A name, or standing next to someone, sends it to that member; otherwise the whole crew hears it in the *All hands* room and the right member answers in their own voice. "Come here", "let's meet", "take a break" and "back to work" move the crew. Voice is off until you pick who hears you and who speaks in *Settings > Voice* (Gradium, OpenRouter, an open-source server such as Speaches or Kokoro, or this computer's own voices); until then the app shows no microphone at all.
- **Follow the work.** Read task balloons, inspect tool activity, and watch a member's browser preview when they use the web.
- **Keep the decisions.** A writ is an approval for access: a folder, a command, or a site. Members ask when they need more.
- **Earn progress.** Finished work earns XP, levels, and deeds. Your profile adds your name and background while your founder character stays unique.

## Watch the one minute tour

<p align="center">
  <a href="https://openvorld.com/media/openvorld-promo.mp4"><img src="docs/images/promo-video.jpg" width="720" alt="Watch the one minute OpenVorld tour, with sound" /></a>
</p>

## One room. Several minds.

A party keeps the conversation and its handoffs in one place. Every reply belongs to a named member, and requests for access appear alongside the work.

<p align="center">
  <img src="docs/images/party.png" width="49%" alt="The Launch crew sharing a release-planning conversation, with the village visible behind the party chat." />
  <img src="docs/images/office-party.png" width="49%" alt="A morning standup in the office: Mira, Jules, Theo and Sage each answer in the party chat, and Sage waits for the founder's OK before anything is sent." />
</p>

## See what your crew makes

Open HTML reports, images, Markdown, tables, and other supported files directly from a message. HTML previews are isolated from the app; PDFs, audio, and video use the browser's supported renderers.

![An HTML launch brief opened directly from the party conversation in OpenVorld.](docs/images/preview.png)

## Bring your own brain. Keep your own files.

Use installed agent tools such as **Claude Code** or **Codex**, or connect an **OpenAI-compatible API** such as OpenRouter, OpenAI, Ollama, or LM Studio. Using another agent? Press **Copy integration prompt** and paste it into your agent: it adds itself. Each crew member can use a different provider. A member with no brain uses a short scripted reply, so you can explore before connecting a model. If Claude Code is signed out, the chat shows **Sign in to Claude**: it runs Claude Code's own sign-in (your browser opens Anthropic's page), so OpenVorld never sees a password or token.

Your vorld has one shared project folder and private workbenches for each member. Each member also has a private house and vault for credentials and saved sign-ins, and a memory that carries what matters from one chat to the next. Browser work uses a separate member profile and requires Chrome or Edge.

Worlds and history live locally as YAML, JSON, and JSONL. There is no OpenVorld account or hosted backend. Connected model providers and websites receive the requests you choose to send them.

## Start

Requires **Node.js 20+** and npm. The desktop shell supports **macOS, Windows, and Linux**; installer details are in the [desktop guide](docs/DESKTOP.md).

```bash
git clone https://github.com/DigitalDreams-Lab/OpenVorld.git
cd OpenVorld
npm install
npm run desktop
```

Prefer the browser? Run `npm run dev` and open the local address it prints.

Want it on a Linux server that you use from a laptop or phone? The engine stays on `127.0.0.1` and you reach it through an SSH tunnel or a private network such as Tailscale, never an open port: see [running it remotely](docs/REMOTE.md).

On macOS, build and install your own desktop copy with `npm run desktop:install`. For packaged builds, see the [releases page](https://github.com/DigitalDreams-Lab/OpenVorld/releases).

![The OpenVorld startup screen, with its gold V icon and two demo vorlds: Launch Studio HQ with an Office badge and Launch Studio with a Village badge.](docs/images/startup.png)

### Your first vorld

1. Create a vorld, pick a village or an office, and choose a project folder. Start with a Software, Content, Business, or Blank template.
2. Give your crew their brains in each member's settings.
3. Form a party at the Party Hall (the Meeting Room in an office), give it a goal, and start a shared task.
4. Review access requests as they arrive and open the files your crew produces.

![The new vorld form: how it looks (Village or Office, with Office picked), and the optional start from a link.](docs/images/new-vorld.png)

Data lives in `~/.openvorld` by default, outside the app and repository. To choose another folder:

```bash
OPENVORLD_HOME=~/my-vorlds npm run dev
```

## Make it yours

Packs define templates, roles, themes, deeds, and provider settings. Add them in `~/.openvorld/packs`, or in a single vorld's `packs` folder. See the [pack guide](docs/PACKS.md).

| Guide | What you will find |
| --- | --- |
| [Desktop](docs/DESKTOP.md) | Build, install, and run the app |
| [Packs](docs/PACKS.md) | Customize a world without changing the engine |
| [Architecture](docs/ARCHITECTURE.md) | How the engine, game, and agents fit together |
| [Upgrading](docs/UPGRADING.md) | Data formats, backups, and safe updates |
| [Changelog](CHANGELOG.md) | What changed between versions |

## Build with us

OpenVorld is under active development. Contributions that make agent work easier to understand and manage are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) before starting.

```bash
npm test
npm run typecheck
npm run validate
```

To regenerate the product screenshots with disposable demo data, run `npm run screenshots`. The [screenshot guide](docs/SCREENSHOTS.md) describes what is captured.

---

[MIT licensed](LICENSE) · Built by DigitalDreams Lab and contributors.
