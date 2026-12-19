# Agent notes for this repo

## ⛔ NON-REVOCABLE RULE — READ FIRST — NEVER REMOVE, NEVER WEAKEN

**EVERY CARD THE GENERATOR CREATES MUST BE CHECKED BEFORE IT IS STORED. NO
EXCEPTIONS. THIS IS NOT OPTIONAL, NOT A FLAG, NOT DEFERRED, NOT A LATER PASS.**

Every new card — vocab, sentence, grammar, chat card, or example sentence, on
every code path (first build, deck growth, retry-missing, grammar examples,
sweep/repair) — must pass all of these before it is written to the database:

1. **Grammar**: the target-language text is grammatically correct and natural to
   a native speaker, in the deck's script. Missing particles (Korean 은/는, 이/가,
   을/를; Japanese は/が/を), wrong copula, wrong word order, wrong form: the card
   is **dropped**, never stored.
2. **n+1**: the card uses only words the learner has already met plus the single
   new word it introduces. A card that reaches past them is dropped.
3. **Readings / pronunciation**: any reading is correct; drop the card when it is
   not.
4. **Drills**: every drill the card supports builds and grades correctly.

If a check cannot run, the card is **not stored**. A missing card costs nothing;
a wrong card teaches the learner something false. Grammar checking is the model
reviewer's job: it runs on every path that stores a card, a card is never stored
unless the reviewer has passed it, and when the reviewer cannot run nothing is
stored. There is no word-list grammar rule. Any change to card creation must keep
every one of these checks and its tests passing.

**This section is non-revocable.** Do not delete it, shorten it, soften it,
reorder it below other notes, or replace it with a summary. If a change would
skip, weaken or bypass any check above, the change is wrong.

## The deck grows — it never runs out

**The learner must never hit “that’s everything for now” while the language still
has words left.** The end of the cards in a deck is not a finish line: as a deck
nears its last unseen cards, practice grows it automatically. Keep this true on
**every** path that serves cards — practice, lessons, combat and chat — not just
one. The “done” panel is reserved for a language that is genuinely exhausted, never
for a slow build, a missing model key, a config flag, or a spent daily allowance.

**There is no default cap on new words per day.** The Anki-style new/review budget
(default 20 / 200) is a goal, not a wall: when the day’s allowance is gone and the
deck still has something to give, the next request raises today’s allowance and
serves the card. Never add or restore a hard per-day new-word cap, and never let a
cap, a batch size or a scheduled build turn into an early “done”.

## Change every path, not one

A change to language handling or decks applies to **every** path that produces,
checks, stores or serves that kind of data — first build, deck growth,
retry-missing, grammar examples, sweep/repair, chat, and any API/CLI/web surface.
Do not fix or extend one path and leave the others behind. Do not fork shared
behavior into per-path copies. Extract the shared logic into one place and route
all paths through it. Only make a path-specific change when that path genuinely
needs different behavior, and when you do, say why in `docs/DESIGN.md`. If you
touch one path, audit and update the rest in the same change.

## Before a task is done

Run `bun run verify` (or `just ci`): format, lint, architecture rules, dead-code
findings (knip), typecheck (server + web) and tests. Layout and conventions are in
`docs/ARCHITECTURE.md`; the design is `docs/DESIGN.md`; open defects are
in `docs/BACKLOG.md` — remove an item there when you fix it.

## No comments in code

Do not write comments in source files (`.ts`, `.js`, `.svelte`, `.css`, `.html`):
no JSDoc, no header blocks, no inline notes, no `<!-- -->` in markup. They are
kept out to save context. Make code explain itself with names and small functions;
put design reasoning in `docs/DESIGN.md` and open defects in `docs/BACKLOG.md`.
The only exceptions are tool directives the code needs to build or lint:
`eslint-disable`, `@ts-expect-error`/`@ts-ignore`, `svelte-ignore` and
`prettier-ignore`. An empty `catch {}` is allowed without an explanatory comment.

## Update the launchd server after completing a task

tutor runs on this Mac as a per-user **launchd** agent, so code in the working
checkout is not live until that agent is restarted on a fresh build. **After every
change, redeploy:**

```sh
./deploy/deploy.sh        # or `just deploy` — same script
```

That script does `just package` (nix build -> `./result/bin/tutor`, base path
`/tutor`), reinstalls and restarts `dev.tutor.serve` onto the new binary, and
waits for `/api/health`. The manual equivalent is:

```sh
just package                                           # nix build -> ./result/bin/tutor (base path /tutor)
launchctl kickstart -k "gui/$(id -u)/dev.tutor.serve"  # restart onto the new binary
curl -s http://127.0.0.1:4318/api/health               # sanity check
```

- The live agent is `dev.tutor.serve` (from `deploy/launchd.plist.template`,
  installed at `~/Library/LaunchAgents/dev.tutor.serve.plist`). It runs
  `deploy/tutor-serve.sh`, which `exec`s `./result/bin/tutor` — hence the rebuild
  **and** the restart, not just a restart.
- `just service-install` does the whole thing in one shot: package, rewrite the
  plist, then `launchctl bootout` + `bootstrap`.
- It is served over HTTPS through the tailnet gateway (`tailscale serve /tutor` →
  `127.0.0.1:4318`), so the app must be built with its base path set to `/tutor` —
  that is what `just package` does. A build that serves at `/` (`just package-root`)
  loads a blank page through that proxy, because its assets resolve outside the
  mount. Logs are in `~/Library/Logs/tutor.log` and `tutor.err.log`.
- Only changes in this repo need this. `data/` and `models/` are runtime state and
  are never rebuilt, and docs-only changes can skip it.
- `nix build` sees the git tree, so `git add` new files before deploying —
  untracked files are silently left out of the build.
- The `/tutor` route itself is declarative: `routes.tutor.port = 4318` under
  `services.tailnetGateway` in `~/nixos/hosts/Aarons-Mac-Mini/default.nix` (the
  gateway daemon runs `tailscale serve`). Only the app comes from this checkout.

`deploy/README.md` also documents a declarative `nix-darwin` variant (the
`services.tutor` launchd module, deployed with `sudo darwin-rebuild switch
--flake /etc/nix-darwin`). Use one approach or the other, never both — they fight
over port 4318.
