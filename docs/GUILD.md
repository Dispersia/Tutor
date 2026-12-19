# Guild — design doc

> Status: **MVP built** (`DESIGN.md` §13.10). This turns the profession economy
> (`DESIGN.md` §13.5), the workshop plots, the collection log and the combat
> system into an idle guild-management RPG that is the *reward* for studying.
> It extends `DESIGN.md` §13.5 rather than replacing it: combat stays the same
> card-answering loop, now fought as a party boss battle.
>
> **Implementation notes:** The MVP list and the later layer are now built:
> six classes and all six signature triads are live; all ten room jobs are live
> (Reception, Quest Board, Bar, Dining Hall, Shop, Vault, Training Yard, Map
> Room, Trophy Hall, Boss Gate); six bosses/regions carry the ladder from Slime
> through Skeleton, Imp and Dragon, with trophies and first-kill uniques.
> **Map update:** rooms are no longer separate scoped pages or Carpentry shell
> items. One infinite pan/zoom guild map starts with a 3×3 Reception room (front door +
> receptionist desk); the player adds a labeled room outline anywhere, builds its
> interior floors and perimeter walls/doors (1 plank each), and selects a whole
> room to label, inspect or remove it. A room activates
> only when complete and door-linked to an active room; the main hall stays
> active beside unfinished rooms. The `/guild` screen is a map-first game HUD
> in the app's flat ink/seal theme, with selection-based map actions, inactive-room dimming and a missing checklist,
> custom designed controls instead of native inputs, and Guild as the center
> taskbar button. Still open from §15: automation staff buildings (Steward,
> Quartermaster, Scribe, Cartographer, Recruiter, Herald), guest
> visits/postcards, photo mode, design challenges, pets/garden and
> guild-vs-guild. Hero quests also pay a small gold bonus; resting at the Bar
> restores HP and clears recovery timers. The older 1v1 combat route remains
> available alongside the guild boss fights.

---

## 1. Vision

You own a guild. Studying and your profession rigs make the world's raw
materials and blueprints; inside the guild you build the hall, furnish rooms,
recruit up to three heroes, write quests for the locals or your own people, and
gear and talent them. Boss fights are the combat you already know — your party
takes old-school Final Fantasy turns, and **you answer a card for each turn to
make that hero's action land**.

Core loop:

```
 drills / rigs ──► materials, gold, blueprints
       ▲                    │
       │                    ▼
  (study: the only work)  GUILD HALL: build rooms, craft furniture, decorate
                           │
              ┌────────────┼─────────────┐
              ▼            ▼             ▼
          recruit 3     post quests   gear + talents
          heroes        (locals /     (inventory, affixes,
          (classes)      own parties)  enchants)
              │            │             │
              └────────────┴─────┬───────┘
                                 ▼
              boss fights (turn-based party combat;
              answer a card for each hero's turn)
                                 │
                    rare reagents, trophies, recipes
                                 ▼
                  better enchants, hall tiers, new regions
```

**Design rules**

- **Studying is the job; the guild is the pay.** Decorating, crafting, quests
  and recruiting never ask a card. The one place the guild asks is the boss
  fight, because combat **is** the card loop it is today — your answer makes
  the hero's next action go right.
- **Choices, not homework.** Talents are a short list you pick from once
  (Diablo 3 style), not a tree to optimise. Respec is free outside a fight.
- **Leave and come back.** Quests, rigs and hero recovery run on real time.
  Coming back is a haul, not a chore.
- **Never lose a hero.** Defeat costs time and loot, never a permanent loss.

---

## 2. Boundary — what study does, what the guild does

| Studying does | The guild does |
| --- | --- |
| Drills power rigs; rigs make materials and XP | Consumes materials, crafts gear/furniture, pays purses |
| Lesson completion and level-ups mail a **blueprint card** or **charter seal** | Unlocks recipes, rooms and hires |
| Daily commission can ask for a guild goal (one fight win, deliver a quest) | Rewards with coins, seals, a rare recipe |
| SRS keeps the deck alive | Boss fights drill review cards through the same SRS path as combat today; nothing else touches cards |

The guild only asks for cards in boss fights, where the card *is* the action.
Everything else — building, decorating, quests, gear, talents, shops — is
card-free. Studying is generous and passive: a normal rig run drops far more than the
guild can spend, so the guild never feels gated by a quiz. Blueprints arrive
from lessons, bosses, quests and hall tiers; only the *first* copies come from
study, duplicates are converted to gold.

---

## 3. The guild hall

The hall is the house idea made the game board: a dollhouse of rooms you can
design, where every room also has a job.

### 3.1 Rooms

| Room | Gameplay job | Unlock |
| --- | --- | --- |
| Great Hall | Fame capacity, guest visits, hall score | start |
| Quest Board | Quest slots (2 → 5), quest templates | start |
| Tavern | Recruit pool, hero roster, rest/recovery | start |
| Carpentry Workshop | Furniture and room construction | start |
| Kitchen | Party food/potions, feast buffs for quests | Hall tier 1 |
| Vault | Stash tabs, auto-sorting, material reservations | Hall tier 2 |
| Training Yard | Hero level cap, sparring (cosmetic XP trickle) | Hall tier 3 |
| Map Room | New quest regions, boss scouting, travel reduction | Hall tier 4 |
| Trophy Hall | Displays boss trophies, rare drops, pets | Hall tier 5 |
| Boss Gate | Boss ladder, contracts, weekly boss contract | Hall tier 6 |

Rooms are **built with Carpentry**: a room shell costs planks, bars and cloth,
paid from the bank, and its tier rises with Comfort rather than XP.

### 3.2 Carpentry

Carpentry becomes a real profession (Artisan group) feeding the hall:

- **Recipe chain:** logs → planks → furniture, fittings and room shells.
  Wood type (pine, oak, yew) changes the piece's look and a small Comfort bonus.
- **Quality rolls:** a craft can come out sturdy, fine or gilded — cosmetic
  variants plus a small stat (Comfort, capacity, durability). Enchanting can
  bind a boss reagent into a piece for a glow and a room effect.
- **Furniture is functional and decorative.** A table is Comfort; a long table
  raises quest slots; a training dummy adds a small passive hero XP trickle; a
  bookshelf displays lore and adds quest rumor chance.

### 3.3 Designing and decorating

The house-editor toy ships for the hall from day one:

- Grid or isometric room editor with layers: floor, wallpaper, rugs, furniture,
  wall decor, lighting. Rotate, flip, recolor with swatches, undo/redo, save
  layouts and room presets.
- A dollhouse floorplan view to cut doorways, add windows and expand.
- Light cozy constraints, never blocking: furniture must leave a walkable path
  from the door; fireplaces need a clear hearth; windows light nearby tiles.
- **Comfort → Charisma → Hall score**: matching sets, themes, lighting, plants
  and tidy layouts feed Comfort, which boosts quest yields, recruit quality and
  local fame. You decorate for beauty; the number is a gentle bonus, not a
  requirement.

### 3.4 Guests

- **NPC guests** wander walkable paths, admire rooms and leave comments,
  tips, recipes or a rumour of a boss. Each has a taste ("plant lover",
  "bookworm", "veteran") and a small cozy request ("show me a reading nook").
- **Guests can be other members** on the same server: visit their hall, leave a
  postcard, stick a doodle on their wall, sign the guestbook.
- **Pets and trophies** from the collection log and bosses live in the hall and
  wander or sit on your furniture.

---

## 4. Economy and materials

Three currencies with distinct jobs:

- **Gold** — soft currency. Earned by quests and selling surplus; spent on
  quest purses, recruiting, decor, respecs, small conveniences.
- **Materials** — the existing 59 profession items plus new Carpentry goods
  (planks, finish, fittings). Made by rigs; spent on furniture, rooms, gear
  and quest supplies.
- **Boss reagents** — hard currency. Drop only from bosses (cores, essences,
  scales, trophies); spent on high-tier enchants, legendary recipes, gilded
  furniture and Trophy Hall displays.

**Material flow**

```
Mining / Woodcutting / Fishing / Farming / Thieving
        │ raw goods
        ▼
Blacksmithing / Leatherworking / Tailoring / Jewelcrafting / Carpentry / Herblore / Cooking
        │ bars, armour, cloth, gems, planks, furniture, food, potions
        ├──► Hall rooms + decor            (Carpentry)
        ├──► Hero gear + enchants          (artisans + Enchanting)
        ├──► Quest supplies & buffs        (Kitchen / Herblore)
        └──► Boss attempts                 (consumables, contracts)
Boss drops ──► reagents ──► high enchants, legendary gear, gilded decor, trophies
```

Enchanting keeps its slot catalogue; its top tiers now require boss reagents
instead of only overworld drops, so the boss ladder is the only source of the
best gear.

---

## 5. Heroes

- The tavern offers a small recruit pool each day (3 offers) plus story
  recruits from rare quests. You keep up to **3 active heroes** on the roster;
  extras sit on the bench and can be swapped in at the tavern.
- A hero has a **class**, a look (portrait/palette from the game's art
  system), a short personality tag that colours quest/battle lines, a level,
  gear slots and a talent loadout.
- Heroes level from quests and boss clears, up to a cap raised by the Training
  Yard. Levelling scales stats and unlocks nothing new in the talent list —
  every talent is available on day one; that is the whole point of a short list.

### 5.1 Classes

Six classes at launch. Each has a role, a primary stat, a weapon style and two
tags that quests and bosses check.

| Class | Role | Stat | Weapon | Tags | Style |
| --- | --- | --- | --- | --- | --- |
| **Vanguard** | Tank / melee | Strength | sword & shield | Strength, Guard | Holds the line, shields, stuns |
| **Ranger** | Physical DPS | Agility | bow | Agility, Scouting | Crits, snares, fast on the road |
| **Mage** | Magic DPS | Intellect | staff | Intellect, Lore | Elemental bursts, freezes, barriers |
| **Rogue** | Utility DPS | Agility | daggers | Agility, Cunning | Poisons, ambush, extra loot |
| **Cleric** | Support | Intellect | mace | Lore, Faith | Heals, revives once, smites |
| **Bard** | Support | Intellect | lute | Charisma, Lore | Buffs, sleep, better quests/recruits |

### 5.2 Gear slots

Per hero, a compact paper doll: **weapon, off hand, head, chest, hands, feet,
trinket 1, trinket 2** (8 slots; the shared game's 14-slot paper doll stays for
the player's own outfit). Gear instances are unique with rolled affixes; worn
gear is never consumed by crafting, rigs or quests — only spare pieces are.

---

## 6. Talents — short lists, Diablo 3 style

No trees, no points, no unlock grind. Each class has a **short list of 4
active skills and 2 passives**. You pick **3 actives and 1 passive** and that is
your build. You can change the loadout freely at the tavern (or between boss
attempts); during a fight it is locked. Skills scale with the hero's level and
gear, so picking a build is a flavour choice, not a trap.

The skill bar is the whole list; the bottom row is the passive slot:

```
 Vanguard talents               pick 3 active   +   1 passive
 ┌───────────────┬───────────────┬───────────────┬───────────────┐
 │ Shield Bash   │ Cleave        │ Taunt         │ Iron Skin     │
 │ stun 1 turn  │ armour shred  │ draw blows    │ absorb shield │
 ├───────────────┴───────────────┴───────────────┴───────────────┤
 │ passives:  Bulwark (+armour)   •   Second Wind (heal once <30%) │
 └────────────────────────────────────────────────────────────────┘
```

**Active skills per class**

| Class | Actives |
| --- | --- |
| Vanguard | **Shield Bash** (damage + stun), **Cleave** (hit + armour shred), **Taunt** (draws the boss's next blow), **Iron Skin** (party shield) |
| Ranger | **Aimed Shot** (high crit), **Volley** (multi-hit), **Snare** (slows the boss's turn order), **Camouflage** (self evade) |
| Mage | **Fireball** (burst, weakness bonus), **Frost Nova** (freeze/delay), **Arcane Shield** (barrier), **Drain** (damage + restore MP) |
| Rogue | **Backstab** (bonus vs debuffed), **Poison Blade** (damage over time), **Smoke Bomb** (party evade), **Steal** (bonus gold/drops) |
| Cleric | **Heal** (best ally), **Smite** (holy damage), **Blessing** (attack/defence buff), **Revive** (once per fight, small HP) |
| Bard | **Inspiring Song** (haste + attack up), **Lullaby** (sleep/skip boss turn), **Healing Chorus** (party heal over time), **Sharp Note** (defence down) |

**Passives per class (pick 1)**

| Class | Passives |
| --- | --- |
| Vanguard | **Bulwark** (+armour, grows as HP drops) • **Second Wind** (heal once under 30% HP) |
| Ranger | **Keen Eye** (+crit) • **Pathfinder** (-20% quest travel time) |
| Mage | **Elemental Mastery** (+damage vs weakness) • **Mana Font** (skills cost less) |
| Rogue | **Treasure Sense** (+gold and drop rolls) • **Opportunist** (+damage vs debuffed) |
| Cleric | **Devotion** (+heal potency) • **Sanctuary** (party regen each round) |
| Bard | **Encore** (chance for an extra turn) • **Charisma** (+recruit quality, +fame from quests) |

**How the turn engine uses the skills** — deterministic and readable:

- When a hero's turn comes up, their loadout's policy picks the action: heal an
  ally under 50% (Cleric with Heal), revive a fallen ally (Revive), open with
  the buff, otherwise a ready skill or a basic attack. The card prompt then
  shows that hero's action ("Ranger: Aimed Shot"). **Answer it correctly and the
  action fires; a wrong answer or timeout fumbles the turn** (no effect, and the
  boss lands its blow / gains enrage, as today).
- Active skills have an MP cost and a 1–2 turn cooldown; basic attack builds 1
  Combo point, and class synergies (below) spend it on a party combo.
- Talents are pure data (`*.data.ts` tables) so adding a class is a new table
  row set, not code.

---

## 7. Class synergies

A party is **up to 3 distinct classes** (recruiting duplicates is allowed on
the bench but the fielded party is checked for synergy).

- **Triad** — three different classes trigger a named synergy for that
  combination. Six signature triads are defined at launch; any other distinct
  trio gets a generic **Guild Triad** (+8% all stats, +1 Combo point start).
- **Pair** — two different classes give a small pair bonus (e.g. Vanguard +
  Cleric = +10% healing received; Ranger + Rogue = +10% gold from quests).
- **Duplicates** — two of the same class give **Veteran Pair** (+armour), no
  triad, so mixing is always the stronger creative choice.

**Signature triads (launch examples)**

| Triad | Name | Effect |
| --- | --- | --- |
| Vanguard + Ranger + Mage | **Vanguard Expedition** | +15% travel speed, +10% rare drops |
| Vanguard + Cleric + Bard | **Hall's Chosen** | +20% healing, party revive once |
| Ranger + Rogue + Mage | **Shadow Arcanum** | +15% crit, bonus loot roll on quests |
| Vanguard + Rogue + Cleric | **Iron Covenant** | +15% armour, +15% boss reagent chance |
| Mage + Cleric + Bard | **Choir of Embers** | +20% elemental damage, +1 starting Combo |
| Ranger + Rogue + Bard | **Silver Tongues** | +25% quest purse/fame, faster scouting |

Combo attacks: with a triad active the party gets one **combo skill** built
from the classes (e.g. the Mage freezes, the Ranger shatters) — automatically
fired when Combo reaches 3, with a short animated name card.

---

## 8. Quests — the automation engine

Quests are how you turn time into goods and gold.

### 8.1 The board

- The Quest Board has **slots** (2 at start, up to 5 by room tier). Each slot
  holds one posted quest; completed quests free the slot.
- **You draft a quest** from a template the board offers: pick a **region**, an
  **objective**, a **difficulty**, a **duration** and a **gold purse**. Quest
  templates unlock with fame and Map Room tier.
- **Objective types:** *Gather* (deliver N of a material — the locals buy
  materials for you over time), *Hunt* (clear monsters in a region), *Escort*
  (fame-heavy, safer), *Explore* (maps, rumours, recruit names), *Craft*
  (deliver crafted goods), *Rescue* (recruit a specific class hero).
- **Requirements:** a set of class tags and a suggested level. A party that
  matches more tags has a higher success chance; unmatched parties can still
  go, with a penalty.

### 8.2 Locals versus your heroes

- **Locals** are the region's freelance adventurers. They take quests for the
  **purse** (gold). Once a local party accepts, the quest runs on its own and
  returns the objective's materials/goods to the vault after the duration —
  this is the "post gold for materials over time" faucet. Locals deliver
  reliably; that is the safe, idle path. Their availability depends on fame;
  too low a purse and nobody bites.
- **Your heroes** take a quest for free and bring back **bonus loot** on top of
  the objective: gear, recipes, gold, reagents, recruit names and story cards,
  scaled by their level, talents and the triad. A hero party is unavailable
  while out, and returns **tired** (a short recovery at the tavern unless
  rested with Kitchen food).
- **Success** is a seeded roll: `chance = f(party power, tags, gear, difficulty)`,
  capped at 95% for locals, 98% with matching tags for heroes. Failure yields
  partial objective progress and no bonus loot — never a dead hero.
- **Repeat quests** can be re-posted after completion; the Scribe automates
  re-posting a favourite.

### 8.3 Resolution

- Quests resolve at `ends_at`; a server pass settles them when the member
  reads the board or a notification opens (same closed-form, no-tick model as
  idler rigs, `DESIGN.md` §13.5.1).
- Every result returns a **story card**: a short seeded log of what happened
  ("Your Ranger trailed the caravan two days; the Bard talked the bandits out
  of the toll."), with the loot, gold and fame listed plainly.
- **Fame** grows from completed quests, guest visits and hall comfort; fame
  tiers unlock regions, quest templates, tavern offers and boss rumours.

### 8.4 Automation

Buildings and staff turn the board into an idle engine:

| Upgrade | Effect |
| --- | --- |
| **Steward** (Quest Board, tier 2) | Auto-collects completed quests and re-posts the last repeatable one |
| **Quartermaster** (Vault, tier 2) | Auto-buys food/potions for hero parties and quest supplies for purses |
| **Scribe** (Great Hall, tier 3) | Saves quest drafts as templates; one-tap re-post |
| **Cartographer** (Map Room, tier 3) | Reveals a region early; -10% travel time on that region's quests |
| **Recruiter** (Tavern, tier 4) | Refreshes a tavern offer daily; better odds for rare classes |
| **Herald** (Great Hall, tier 5) | Auto-announces a comfortable hall, raising guest rate and fame drip |

Automation is bought with gold, materials and a charter seal from study
milestones — a reward for studying that makes the guild need less attention.

---

## 9. Gear, inventory and enchants

- **Gear instances** (shared model): every dropped or crafted piece is its own
  row with rarity (common / uncommon / rare / epic / legendary), affixes rolled
  on drop, and a gear score. Two bronze swords can differ.
- **Slots:** per hero weapon, off hand, head, chest, hands, feet, trinket 1,
  trinket 2. Weapon tag restricts class (sword → Vanguard/Rogue, bow → Ranger,
  staff → Mage, mace → Cleric, lute → Bard).
- **Shared guild stash** in the Vault (tabs by slot/material/boss reagent) plus
  each hero's own bag. Salvage turns unwanted gear into materials; gear won
  from bosses carries a small chance to drop a unique set piece.
- **Enchants** use the existing slot catalogue and essences; the top tiers
  require boss reagents from the ladder, and applied enchants are per-piece
  (one per piece, replaceable) and visible in hero stats and in the battle log.
- **Consumables** are auto-used in fights: food heals at a threshold (per
  member setting), potions auto-drink at pull. Kitchen buffs add a pre-quest
  meal buff.

---

## 10. Boss fights — turn-based party combat driven by cards

**Combat is exclusively boss fights, and it is the combat the app has today.**
You still answer a review card to act: the card is the team's next move. What
changes is the wrapper — instead of one anonymous exchange, the fight is a
party of up to 3 heroes taking Final Fantasy-style turns against a boss. A
correct answer executes the acting hero's action; a miss or timeout fumbles it.
Practice, review cards, the review-first queue and SRS are untouched.

### 10.1 Preparation

Choose the party (1–3 heroes), their talents, gear, food and potions, a
**contract**, and a boss from the unlocked ladder. The party's HP carries
between fights and is restored by food and potions, exactly as combat works
today (auto-drunk potion at pull, auto-eaten food below the threshold). Hit
**Begin** to start the turns.

### 10.2 The battle

- **CTB turn order** (Final Fantasy X style): each combatant has a speed
  rating; the next 6 turns are shown in a bar at the top of the attack order.
  Haste/slow/snare shift the bar, and you always see who acts next. Hero turns
  ask a card; boss turns resolve automatically from the boss's small move list,
  chosen by phase and a roll.
- **A hero turn** shows the hero, their chosen action from the talent policy
  ("Ranger: Aimed Shot") and one review card from the fight queue (due cards
  first, worst/flagged misses preferred, never repeating a card until the
  queue wraps — the current `pickReviewCard` rules). **A correct answer fires
  that skill**; a wrong answer or timeout **fumbles the turn**: the action does
  not happen, and the boss's next blow lands with an enrage stack. Ten seconds
  per card, twenty for an utterance, as today. After each exchange a one-second
  reveal shows ✓/✗ and the answer, then the turn advances.
- **Stats:** HP, MP, Attack (Strength), Spell (Intellect), Defence (armour),
  Resist, Speed, Crit, Haste, Mastery, Lifesteal. Gear + class + level feed
  them through the shared gear maths. Weapon style drives which hero gets the
  weakness bonus.
- **Boss mechanics** stay and deepen: weakness style (+25% damage to the
  matching hero), **frenzy** at 50% HP, **contracts** (Standard / Greedy /
  Bare-knuckle), **enrage** stacks on a miss. Bosses add **phases** (50% / 25%
  HP): a telegraphed big move, a summoned add or a defensive form that asks for
  a skill the loadout may not have.
- **Combo bar:** each landed basic attack adds 1 Combo; when full and a triad
  is active the party fires its combo skill on the next landed hero turn. A
  small Limit-style bar makes the synergy visible.
- **Outcome:** boss HP reaches 0 → victory, drops and XP; party wiped → defeat,
  heroes return at 1 HP after a recovery timer, no permanent loss. Bosses reset
  between attempts; the cost is recovery time, consumed food/potions and
  time. Every exchange, right or wrong, is appended to the encounter history
  (`history_json`); the end screen renders the fight as a compact review list,
  as combat does today.
- **No server timers:** the fight is request-driven like today — each answered
  card is one grade request and one exchange. It works on a phone, one card at
  a time.

### 10.3 The ladder

- Bosses are regional and ordered: each region has a boss, and the ladder
  unlocks the next region from fame + a rumour quest. Six launch bosses reuse
  the existing roster's identity (Slime, Goblin, Wolf, Skeleton, Imp, Dragon)
  and add a mini-boss or two per region as "gatekeepers".
- Each boss has a **drop table** with a guaranteed first-kill unique, a rare
  reagent, a trophy for the Trophy Hall, and a chance at a recipe or pet.
- **Weekly boss contract:** a rotating boss with a modifier and a cosmetic or
  title reward; scoreboard of your own party's best turns-to-clear.
- **Boss scouting** from the Map Room shows weaknesses, phases and drops before
  you commit.

---

## 11. Progression & unlocks

- **Fame** (quests, guests, hall Comfort) gates regions, quest templates,
  tavern quality and rooms.
- **Hall tier** (Great Hall tier 1–6, raised by building and furnishing rooms)
  gates rooms, automation and decor sets.
- **Hero level** (quests and bosses, cap by Training Yard) scales stats; the
  talent list stays the same short list from day one.
- **Carpentry level** (crafting and drills) unlocks furniture, finishes and
  room shells; **Enchanting level** unlocks slots for boss reagents.
- **Charter seals** (one per study milestone: first path steps, lesson
  completions, daily goals) buy automation and a few signature hall pieces.

---

## 12. Return loop, notifications and the digest

- Rigs and quests run on real time; the app pushes one alert when a hero party
  is back, a local quest finished, or a key rig is low (`DESIGN.md` §13.5.2).
- Opening the app after time away shows the **Guild Digest**: quest stories
  and loot, hero recovery done, hall Comfort change, one suggested next action
  (e.g. "The Ranger is back — assign them to the Wolf Hunt").
- Auto-repeat, Steward and Herald mean the game runs while you do your drills;
  nothing punishes a skipped day (grace stays, `DESIGN.md` §13.9).

---

## 13. Collection, cosmetics and shared play

- **Trophy Hall** displays boss trophies, rare drops, pets and seasonal decor;
  the collection log (`game/collection.ts`) feeds achievements for both the
  player and the guild.
- **Photo mode** and postcards, weekly **hall design challenge** prompts and
  guest visits between server members (same guestbook/postcard idea as the
  house).
- **Hero banter:** short seeded lines per personality tag in quest and boss
  logs; a wandering hero visits the tavern after a rare local quest.
- No leaderboards by default; the weekly boss scoreboard is personal or opt-in
  among a server's members.

---

## 14. Integration with what exists

| Existing system | Change |
| --- | --- |
| Professions & rigs (`game/skills`, `game/idle.ts`) | Add **Carpentry**; rigs continue to feed materials and XP; housing goods join the item tables |
| Workshop (`game/workshop.ts`) | Grows into **guild hall rooms**; workshop buildings become room tiers or are folded into them |
| Combat (`game/combat.ts`, `routes/combat`) | Kept and extended: the same review-card-for-action loop becomes a CTB party fight against bosses; monsters, weaknesses, contracts, enrage, drops and reagents carry over |
| Gear (`game/gear.ts`, inventory) | Extended to per-hero slots, affixes and hero-bound pieces; shared stash reuses instances |
| Collection log (`game/collection.ts`) | Adds boss trophies, hero classes, recipes and hall decor sets |
| Quests / commissions (`engagement.ts`) | Commissions stay; guild quests are a new first-class system with the same daily-counter and event-bus wiring |
| Events (`bus`) | New events: `guild.room.built`, `quest.posted`, `quest.resolved`, `hero.recruited`, `hero.leveled`, `boss.defeated`, `fame.changed` |
| Push / notifications | Reuse existing push + local timer for quest and recovery alerts |
| Study paths & SRS | Unchanged; blueprints/seals are emitted on existing lesson/goal events |
| Blueprints / data tables | All content (`classes`, `talents`, `quests`, `bosses`, `recipes`, `rooms`, `decor`) lives in `*.data.ts` per `ARCHITECTURE.md` |

---

## 15. MVP vs later

**MVP (playable end to end)**

- Hall with 3 rooms (Great Hall, Quest Board, Tavern) and the room designer.
- Carpentry recipes: planks, 12 furniture pieces, 2 room shells.
- 3 classes (Vanguard, Ranger, Mage) with 4 actives + 2 passives each and pick
  3 + 1; 3 signature triads.
- Quest board: 2 slots, Gather / Hunt / Explore, locals and heroes, story cards,
  fame.
- Boss ladder with 3 bosses, card-driven CTB party fights (hero turns ask a
  card, boss turns auto-resolve), drops and basic affix gear.
- 1 boss reagent and 2 enchants; digest + quest push.

**Later**

- Remaining classes, triads and UIs; all 10 rooms and tiers; automation
  buildings; Kitchen/feasts; Vault tabs; Map Room scouting; Trophy Hall.
- Guest visits and postcards; photo mode; weekly boss contract; design
  challenges; pets; garden.
- Guild-vs-guild opt-in servers; seasonal cosmetics; more bosses and regions.

## 16. Open questions

- Should quest failure ever cost a hero's HP so recovery matters more, or stay
  purely time-based?
- Does auto-repeat make the board too passive, or is that the point once the
  Steward is built?
- Should hero level cap scale via Training Yard or via fame, to keep one gate
  per layer?
- How much of the old gear instance model can heroes share with the player
  without making drops feel diluted?
- On a miss, does the boss strike immediately off-turn (a "punish" hit) on top
  of the enrage stack, or does the turn just pass? The current combat lands a
  blow every exchange; the party version should test which feels fairer.
