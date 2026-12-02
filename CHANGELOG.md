# Changelog

Every commit bumps the version (see [Versioning](CONTRIBUTING.md#versioning)): patch for fixes, polish, art and docs; minor for anything new or a changed data or pack format. Upgrading is covered in [docs/UPGRADING.md](docs/UPGRADING.md).

## 0.29.4 - 2026-12-02

- Phone: lamp and crystal glows draw in one batch, so the map runs at 60 fps instead of 30

## 0.29.3 - 2026-12-02

- Phone: compact chat with a + tray, one-line toolbar, even padding, voice and endpoint rows, and a setting to hide the map hint

## 0.29.2 - 2026-12-02

- Phone: dialogs, forms, chat header, toasts and tap targets fit a narrow screen

## 0.29.1 - 2026-12-02

- Phone: the profile card and the button row stay inside the screen

## 0.29.0 - 2026-12-02

- The secretary (the companion) can suggest a hire: ask it to hire someone and the New agent form opens filled in with a name, a job and what they do; nothing is created until you press Create. Also fixes the office cat jumping across the room when its way to the bed was blocked.

## 0.28.6 - 2026-12-02

- The All hands row in the Party Hall shows as soon as anyone is in the vorld, so with no agents yet you can open the conversation you had with the companion; it was hidden until the first agent joined.

## 0.28.5 - 2026-12-02

- The whole reply is read aloud, not only its first paragraph (up to the length limit; a code block still ends the spoken part), and the voice prompt now asks for a few plain spoken sentences.

## 0.28.4 - 2026-12-02

- Talking out loud to a vorld with no crew yet works: the companion is the all-hands room until agents join, instead of the error "the crew has no agents yet".

## 0.28.3 - 2026-12-02

- In an office the companion is called the secretary in its panel, its settings and the new-agent note; the theme's own word is used, so a village still says companion.

## 0.28.2 - 2026-12-02

- The companion (the bee, or the secretary in an office) shows the same E prompt as the crew when you stand near it, and E opens its chat; before, it only answered within a few pixels and with no prompt, so a vorld with no crew seemed to have no one to talk to.

## 0.28.1 - 2026-12-02

- A menu next to the website box lists every agent found with its models; it stays automatic until you pick. An agent that is not signed in (an expired Claude Code login, say) is skipped for the next one, and a bad answer from an agent that ran is not retried elsewhere. The menu is compact and the row wraps on a narrow window.

## 0.28.0 - 2026-12-02

- Simpler setup. Reading a website and the quick thinking (who a spoken sentence is for, drafting a vorld from a link) now use the first agent already installed and signed in on this computer, in this order: Claude Code, Codex, Antigravity, OpenCode, then any other. Routing uses its fastest model and drafting its middle one. No key, no setting.
- Removed: Firecrawl, Tavily, SearXNG, Brave Search, the Gemini and OpenAI-compatible quick models, Gemini Decision 1, and the crew's `web_research` tool (the agents have their own web access). The built-in reader reads the site; the market step of start-from-a-link is gone.
- Voice is a setting for the whole computer, so it left the new-vorld form: it lives only in Settings > Voice, and both choices start off. With nothing set up, the app shows no microphone or voice button at all. OpenRouter is a choice for hearing and speaking.
- The website box on the new-vorld form is never locked: without an agent installed it says what to install when you press Read it.
- A failed Claude Code run now says why (for example an expired sign-in) instead of only an exit code.
- Two tests no longer time out on a slow first request.

## 0.27.2 - 2026-12-01

- A guide for running OpenVorld on a Linux server and using it from another computer: install, a systemd user service, an SSH tunnel or Tailscale to reach it, what differs remotely, and a safety checklist. Tests check, on a real server process, that it listens on loopback only and answers only to the host names it was told about.

## 0.27.1 - 2026-12-01

- README shows the office: a village and an office side by side, a party in each, and the new vorld form with the Village or Office choice. The screenshot script builds an office demo world (Launch Studio HQ) and points at parties by name now that every vorld has an all-hands room.

## 0.27.0 - 2026-12-01

- Sign in to Claude from a chat: when Claude Code is signed out, the error in the chat offers a button that runs Claude Code's own sign-in (your browser opens Anthropic's page; a pasted code is passed on) and shows when it is done. OpenVorld never sees a password or token.

## 0.26.0 - 2026-12-01

- Delete a vorld from Settings (type its name to confirm; your folders stay). Every member is told to say only what is true and to ask for what it needs. Safer serving: security headers and a strict content security policy on the app's page, static paths normalized, thread and party ids checked before they become file names. An "allow once" given during a turn is kept for the next one. On Antigravity, a hiccup that starts no conversation is retried, and the companion and a CTO think on the deep tier (Neon), the crew on Hydrogen. A Gemini preset for API brains.

## 0.25.0 - 2026-12-01

- Start from a link: give a website when founding a vorld and the form is filled with a draft (name, brief, brand colors and logo, a crew with jobs, objectives and first-day intros), read with the built-in reader, Firecrawl or Tavily, searched with SearXNG, Brave, Firecrawl or Tavily, and drafted by the quick model you pick. The vorld profile (website, slogan, mission, brief, brand voice, colors, logo) is editable in Settings and read by every member; an office wears its brand colors; the crew gets a web_research tool behind a net.fetch writ.

## 0.24.0 - 2026-12-01

- Talk out loud in a village or an office: hold Space or press the microphone, a name or standing next to someone picks who answers, the crew answers in their own voices and moves when asked; Gradium, an open-source speech server or the system voices

## 0.23.0 - 2026-12-01

- Voice and web: pick who hears you, who speaks for the crew, who reads and searches the web, and a quick model, from hosted or open-source choices, when founding a vorld or in Settings; and give one brain to the whole crew from Settings

## 0.22.0 - 2026-12-01

- Village or office: pick how a vorld looks when you found it. The office gives each member a desk, parties meet in the Meeting Room, a secretary waits at the reception; the vorld list shows each one's badge

## 0.21.1 - 2026-11-24

- Opening a vorld is much faster: the character sheet pages are cut from one decode with a quick encoder (about 5 s down to under 1 s) and ready at start-up, the sprite sheets download and decode side by side with createImageBitmap, and a loading screen shows instead of a black page

## 0.21.0 - 2026-11-24

- Write to a member while they work: Enter sends now and stops the current reply (what they had written stays in the chat), Ctrl+Enter or Cmd+Enter queues the message above the box. Queued messages run one after another and can each be edited, deleted or sent now; they work in party rooms too, and survive switching chats and reloading. Stop pauses the queue until you resume it.

## 0.20.0 - 2026-11-23

- Codex members can get a net.cli writ: their shell commands reach the internet (all sites, only for this time or session, only in a writable workbench); a command that cannot resolve a host asks for it, and a revoked writ takes a resumed session offline again
- Redrawn with Codex image generation: the back and back-right views of the grey-haired Journalist (agent_5). The nape was painted in the face's skin tone, so from behind it looked like a second face; the whole back of the head is hair now.
- The network request also fires when a script catches the failed lookup and exits 0 (it used to wait for a failing exit code).
- Answering several access requests in a row now tells the member about every one (granted and refused) since their last reply; before, only the last answer reached them, so a member kept saying it was blocked on a request you had already approved.
- `desktop:install` no longer hands the app the shell's `ANTHROPIC_*` / `CLAUDE_CODE_*` variables: installing from inside a Claude Code session gave every Claude Code member that session's proxy and model names and broke them.

## 0.19.5 - 2026-11-20

- Cover the active direct chat deletion guard and verify that deletion removes the log and uploads after the reply finishes.
- Keep the demo guide beside the chat so it leaves room for the composer in short windows.

## 0.19.4 - 2026-11-20

- Right-to-left text in chats and party rooms; chat tabs with delete (the chat's log and attachments are removed, a party's shared folder stays); a chat cannot be deleted while it is working or uploading

## 0.19.3 - 2026-11-20

- The member panel no longer shows the job description (more room for the chat); a new agent always keeps its own workbench, and the optional Initial folder you pick in the New agent dialog becomes an extra workbench its chats start on; a chat's workbench list no longer shows the agent's own workbench as a choice: None means only its own workbench, then the agent's folders, and Add folder adds one to the agent's folders

## 0.19.2 - 2026-11-20

- Removed the Looks like dropdown from onboarding and the companion's settings: it never changed the companion's art, only how it moves

## 0.19.1 - 2026-11-20

- Crew walking to you no longer cut through props, the Party Hall's pillar or house walls: the walking test now knows everything you bump into, so routes go around it

## 0.19.0 - 2026-11-20

- Parties get a shared folder (parties/<id>/shared) that is kept after the party: files the founder attaches, pictures from tools and files a member names in share are copied there, the room says who shared what and where, every member reads it with its own tools, and an Open folder button shows it

## 0.18.1 - 2026-11-20

- Chats no longer jump to the end while you read older messages: new messages follow you down only when you are near the end, and sending a message always goes to the end

## 0.18.0 - 2026-11-20

- Chats: a button in the chat header makes the member chat or party room wider (up to 70% of the screen); the choice is kept in this browser

## 0.17.0 - 2026-11-20

- Parties: @all (or @everyone, @team, @crew) in your message gives every member a turn, in party order; it completes in the composer and shows how many will answer; a writ in the middle keeps the others waiting

## 0.16.3 - 2026-11-20

- Pages with very large response headers (Google, YouTube) load in the crew browser: pages now load natively and redirects are checked inside Chrome, popups included

## 0.16.2 - 2026-11-20

- A crew member can close its own browser when it is done (new browser_close tool for every brain); it stays open if you are using the window

## 0.16.1 - 2026-11-20

- The in-app browser window sits on a real backdrop again (it had the wrong class, so it had no close button in reach), and the member panel can close a member's browser

## 0.16.0 - 2026-11-20

- The crew browser opens inside OpenVorld: expand a member's live preview, click, scroll and type in it, and sign in to a site without a separate Chrome window (your sign-in is saved for that member). A CAPTCHA or login wall now shows a "needs you" note on the balloon. Your window never loosens the member's own writs, and the browser keeps its honest OpenVorld/1 name

## 0.15.1 - 2026-11-19

- Windows: the crew browser tools reach Claude Code members again (its system prompt was passed as a multi-line argument, which cmd.exe cut off together with --allowedTools; it now comes from a temporary file), and Chrome or Edge are found per user and in any Program Files folder

## 0.15.0 - 2026-11-19

- Every brain can use the crew's tools: Antigravity, OpenCode and any command harness with mcp_args get the browser, secret_ask and recall over the bridge

## 0.14.4 - 2026-11-19

- The launch token is no longer passed to brain processes or the engine's run_command (only the per-turn bridge token reaches a brain)

## 0.14.3 - 2026-11-19

- Security: the tool bridge no longer gets the launch token (which opens the whole API and can be read by the brain from a config file, its arguments or its environment); it gets a token for one member's one turn that opens only that member's own tools and stops when the turn ends

## 0.14.2 - 2026-11-19

- Web demo on the current version, playing about 40% slower (one PACE setting); Mira's first note shows crew memory; the integration prompt button hides where there is nothing to copy

## 0.14.1 - 2026-11-19

- Copy integration prompt: one minimal button instead of showing the prompt, and the prompt now covers installing the AI's command-line tool (and what it needs) when it is missing

## 0.14.0 - 2026-11-19

- Brains on every platform: CLIs start through cross-spawn, so Windows .cmd shims (claude.cmd, codex.cmd ...) are found and run; a pack can point a known CLI to a full path; a generic command driver lets any other agent harness be a brain; and "Your AI isn't in the list?" gives a message to copy into your own AI so it adds itself

## 0.13.2 - 2026-11-19

- Deed, level and error toasts are readable again: their kind class no longer picks up the faded style of locked deeds (or the red error text)

## 0.13.1 - 2026-11-19

- Crew memory polish from a live run with Claude Code and Codex: recall reads as a search for every brain, and a search leaves out the chat that asks

## 0.13.0 - 2026-11-19

- Crew memory: each member keeps a notebook between chats (remember and forget in the ov block), a summary of every chat (the latest few start a new chat) and a recall tool to search and reread older chats; the founder reads, edits and removes it in the member's settings

## 0.12.2 - 2026-11-19

- Branch and pull request rules in CONTRIBUTING.md, plus a pull request template

## 0.12.1 - 2026-11-19

- Party chat tooltips ("Chat with {name}", and the leader's) come from the theme pack instead of hard-coded English

## 0.12.0 - 2026-11-19

- Open a crew member's own chat by clicking their portrait or name in a party chat; the party room keeps its chat, scroll and draft, and Escape or Close returns to it

## 0.11.12 - 2026-11-19

- Codex can write a folder granted by an fs.write writ when it is not the chat's working folder (the sandbox stayed read-only and the folder was dropped)

## 0.11.11 - 2026-11-17

- Fix the Copy button on code blocks in the desktop app, which denied the clipboard write; fall back to a selection copy where the Clipboard API is missing

## 0.11.10 - 2026-11-17

- Drop the removed quests from the package description

## 0.11.9 - 2026-11-17

- Keep About and Changelog open for clicks inside the dialog; dismiss only for clicks starting and ending on the backdrop

## 0.11.8 - 2026-11-17

- Add a Changelog tab to About, with current and previous release notes in the desktop menu and Settings.
- Keep the companion visible in a nearby clear spot, preferring the space above the founder.

## 0.11.7 - 2026-11-17

- Restore close-range interactions and original collisions; add a small stopped-following gap and prevent obstacle route searches from blocking animation

## 0.11.6 - 2026-11-17

- Fix folder picker cancellation, party gathering, mention suggestions, follower spacing, party navigation and update menu placement

## 0.11.5 - 2026-11-16

- Route party balloons to group room, add dismiss button, increase gathering spacing, and add browser screenshots

## 0.11.4 - 2026-11-16

- Describe OpenVorld as an open-source harness for AI agents in the README and package description

## 0.11.3 - 2026-11-16

- Sign and notarize the Mac desktop releases with the correct Developer ID identity selector.
- Keep four desktop downloads, with changelog and full-installer updates served through a separate feed; versions before 0.11 need one manual upgrade.
- Include the Canvas fallback for Macs without WebGL and the fix for agent CLIs that close their input early.

## 0.11.2 - 2026-11-16

- Handle agent CLIs that close their input pipe early, preserving their JSON responses and authentication errors instead of crashing with EPIPE.
- Fall back to Canvas rendering on Macs without WebGL, and verify that path in the Intel Mac release smoke test.

## 0.11.1 - 2026-11-16

- Allow slower CI Macs time to render the first world and retain smoke-test screenshots, renderer errors and GPU diagnostics when a packaged app fails.

## 0.11.0 - 2026-11-16

- Require Developer ID signing, notarization and Gatekeeper acceptance before publishing Mac apps.
- Keep releases to four desktop downloads and move architecture-specific update metadata to a separate feed; older versions need one manual upgrade.
- Download complete verified installers without public blockmaps and smoke test both packaged Mac architectures.

## 0.10.2 - 2026-11-16

- README: the web demo as a GIF at the top, and the one minute promo video.

## 0.10.1 - 2026-11-16

- Keep installer builds working when optional signing certificates are not configured
- Include automatic desktop update checks, release notes, and platform installers in this first updater-enabled release

## 0.10.0 - 2026-11-16

- Add desktop update checks, background downloads, release notes, and safe restart-to-install with installer fallback for unsigned Macs
- Publish Apple Silicon and Intel Mac installers, Windows and Linux builds, and architecture-specific update metadata together

## 0.9.2 - 2026-11-16

- Demo attract mode (play/?embed&attract) for the website's hero: the story plays itself silently on a loop, and tells the page when it is on screen and when it has finished

## 0.9.1 - 2026-11-16

- Demo embed mode (play/?embed) for the website's hero: smaller menus, the map leads, the chat opens on request, and balloons stay above the tips

## 0.9.0 - 2026-11-16

- Add a playable web demo, Surprise for Buzz: the real client with an in-browser scripted engine, built from data the real engine makes (npm run demo:build, output release/demo)
- Fix crew members stretching tall for a moment when they read, browse, bow or shrug: reactions now squash relative to their normal size and always end at it

## 0.8.2 - 2026-11-16

- The Send a test message explains the usual reason a banner does not show: macOS holds banners while the display is asleep (they wait in Notification Center) or a Focus mode mutes them

## 0.8.1 - 2026-11-16

- Serve large character sheets as small lossless pages and load portraits independently to avoid invisible characters on Windows
- Report artwork loading failures, verify packaged Windows portraits in the release workflow, and fix the development browser favicon path

## 0.8.0 - 2026-11-16

- Use the existing OpenVorld icon consistently across startup, Settings, About and the favicon, retaining the original native desktop icon
- Refresh the README with real demo screenshots and add a repeatable screenshot and branding check

## 0.7.1 - 2026-11-15

- The model-endpoint row in Settings lines up: the key box and the 'Forget key' button sit on one line next to the address, apart from the endpoint's own Remove

## 0.7.0 - 2026-11-16

- Add shared founder name and About me settings, with the main character kept fixed
- Return characters upright after work reactions and interrupted animations
- Enable isolated HTML and media previews in the desktop app and add desktop preview and profile smoke checks

## 0.6.2 - 2026-11-15

- Speech balloons (a call over, a line a character says) are drawn with the job balloons and stack above them, newest on top, each joined to its character, instead of hiding under the job balloon; a tall stack keeps the newest lines

## 0.6.1 - 2026-11-15

- The desktop workflow publishes a GitHub release for the version (tag v<version>, files named OpenVorld-<version>-<os>-<arch>, SHA256SUMS.txt, the changelog entry as notes) every time it is run; a pushed tag must match the version

## 0.6.0 - 2026-11-15

- API keys: paste the key itself in Settings (kept on this computer, never in the vorld file, a chat or an error) or name an environment variable; a key typed in the variable-name box is moved out and scrubbed from chats; + openai-compatible for any address

## 0.5.0 - 2026-11-15

- Images show in chat messages (links to pictures render under the paragraph); a link to a file outside the chat's folders offers 'Allow this file for this session'; Codex keeps its write access after a writ is granted (resumed sessions got no sandbox settings) and the pictures it generates land in the reply; file previews open from links

## 0.4.0 - 2026-11-15

- Agents can call and send home: summon, gather and send_home now work for agents on themselves and their party (also as call / back_to_work); the companion stays the admin who can reach the whole crew

## 0.3.3 - 2026-11-15

- Several balloons no longer pile on each other: they stack (compact, stemmed to their character, spilling under the group when there is no room above), and a balloon placed below a character sits under its feet instead of over it

## 0.3.2 - 2026-11-15

- Writs live in each agent's settings (expandable, revocable per agent); Send a test now says what happened and the chime is louder; toasts show above dialogs

## 0.3.1 - 2026-11-15

- Fix a chat that switched brains: a session is resumed only by the brain it came from, a lost session starts fresh with the conversation so far (no more 'no rollout found'), and an error is no longer shown twice

## 0.3.0 - 2026-11-15

The version line starts again at 0.3.0 (OpenVorld is not at 1.0 yet).

- **Updating is safe.** Vorld data now has its own format number (`schema` in vorld.yaml). Older vorlds are brought up to date at start-up after their vorld.yaml was copied to `<vorld>/backups/`; a vorld saved by a newer OpenVorld is never opened or changed. vorld.yaml and grants.yaml are written atomically. Custom character sheets made for the old four directions and three frames still work.
- **Eight-direction characters** with a four-frame walk cycle (legs and arms move) and a wing-flap cycle for Buzz, redrawn with Codex image generation; sharper world, building and avatar art.
- **Parties, houses, vaults and workbenches**: named groups chatting in one shared room; a private house and vault per member; several workbenches per member, chosen per chat under the message box.
- **Notifications**: members walk over and ask for access in a balloon over their head; a chime when someone needs you, desktop notifications while the window is in the background, a title badge, and a silent crew otherwise.
- **Desktop app** for macOS, Windows and Linux (`npm run desktop`), with the same local engine.
- UI polish: Lexend headings, roomier settings, icon buttons, a follow/dismiss button, a clearer Brain list.
