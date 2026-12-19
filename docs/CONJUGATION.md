# Conjugation layer — design plan

Status: phase 0 and phase 1 are implemented (registry, index, due points, Japanese
polite ます). Phases 2 onward are planned. This document is the contract for the
implementation; `docs/BACKLOG.md` tracks the remaining work and `docs/DESIGN.md`
links here.

## 1. Goal

A sentence may use the correct inflected form of a word the learner knows, once
the grammar point that form belongs to has been taught. The vocabulary card stays
the dictionary form.

```
vocab card: 書く            (lemma, SRS item, never changes)
grammar card: ます           (the polite point, with its own explanation)
sentence card: 手紙を書きます。 (surface forms, after ます is met)
```

The same rule must work for every language: Japanese 書く → 書きます, Korean
먹다 → 먹어요, Spanish hablar → hablo, German machen → macht. Chinese and
Cantonese have no inflection; they opt out and behave exactly as today.

## 2. Why the current build cannot do it

`unseenParts` / `wordKnown` (`srv/deck/context.ts`) compare a sentence token to
the exact card backs in `known`. `書きます` is not `書く`, so the token is
treated as a new word and the sentence is dropped. The planner learns this and
falls back to dictionary forms, which is why Japanese sentences read like
`そこ行く？`. The only fold today is Korean particle allomorphs (`particleAlias`),
a special case inside `wordKnown`.

## 3. The rule, stated once

1. A **lexeme** is a vocabulary card's `back` (dictionary form).
2. A **point** is a grammar card's `back` (e.g. `ます`), introduced and learned
   like any word.
3. An **inflection** turns a lexeme into a surface form and belongs to exactly
   one point.
4. A sentence token is credited only when **both** its lexeme and its point are
   in `known`. Missing either one makes the token an unknown word, and the card
   is dropped — never stored unchecked.
5. Nothing inflects automatically without a point. There is no "free" grammar.
6. The layer is deterministic and pure. The model may propose a sentence, but it
   cannot decide whether a form is allowed.

## 4. Architecture

Four pieces, one shared by every path.

### 4.1 Language modules

```ts
interface InflectionModule {
  lang: string
  points: InflectionPoint[]
  classOf(lexeme: string): WordClass | undefined
  conjugate(lexeme: string, pointId: string): Inflected | undefined
  readingOf(lexeme: string, pointId: string): string | undefined
}
```

`classOf` says what a dictionary form is: Japanese verb (godan / ichidan /
suru / kuru) or adjective; Spanish -ar / -er / -ir or irregular; Korean verb or
adjective. Unknown classes return `undefined` and the word never inflects.

`conjugate` returns the surface form (and, where the language needs it, its
reading). An irregular is an entry inside the module, not a special case in the
generic code. A module with no points is the opt-out; the layer is inert.

### 4.2 Forward conjugation, not reverse parsing

The layer never tries to guess what `書きます` came from. It **conjugates the
words the learner already knows** and indexes the results:

```
for each known lexeme with a class:
  for each point whose prerequisites are met and that is already learned:
    surface = conjugate(lexeme, point)
    index[surface].push({ lexeme, point })
```

This solves the hard cases generically: ir/u ambiguity in Japanese, irregular
Korean ㅂ/ㄷ/르 verbs, Spanish stem changes. A form that the module did not
produce is simply not in the index, so it stays an unknown word.

The index is built once per known set and cached in a `WeakMap` keyed by the
`ReadonlySet` itself (`srv/deck/inflection/index.ts`). A deck batch, an audit
scan or a chat save pays O(verbs × points) once, not per token.

### 4.3 The fold

`knownWord(lang, token, index)`:

1. exact card back in `known` → known (today's behaviour);
2. Korean particle allomorphs move into the module's index as ordinary forms;
3. token in the inflection index → known;
4. current run segmentation stays as the fallback for languages without
   spaces (Chinese) and for cards whose tokens are phrases.

`unseenParts`, `wordKnown`, `pruneDistractors` and `leapsAhead` gain a
`targetLang` argument. `unseenParts` is called from the build, audit, chat and
example paths; all of them build the same index.

### 4.4 Points and prerequisites

```ts
interface InflectionPoint {
  id: string              // 'ja.polite'
  lang: string
  token: string           // 'ます' — the grammar card's back and the known key
  label: string           // 'Polite verb ending: ます / ません / ました'
  explanations: string    // what the planner must teach
  forms: string[]         // ['ます', 'ません', 'ました', 'ませんでした']
  requires: Requirement[] // predicates over the known set
}
```

`Requirement` is data, not code branches in the planner:

- `word('です')` — a specific word is known;
- `point('ja.polite')` — earlier point is learned;
- `class('verb')` — at least one known lexeme has this class;
- `count('verb', 3)` — enough verbs to make the point useful.

Eligibility is computed from `known` alone. No model, no config, no key.

## 5. Curriculum: when a point makes sense

A point becomes **due** when every requirement is met and the point's token is
not yet in `known`. Due points are computed at the start of each batch, growth
and repair pass.

Japanese, first pass:

| point | token | requires | forms |
| --- | --- | --- | --- |
| polite | ます | one known verb | ます, ません, ました, ませんでした |
| te-form | て | polite | て, で |
| plain past | た | polite | た, だ |
| plain negative | ない | polite, te-form | ない, なかった |
| potential | られる / える | plain negative | られる, える |
| passive / causative | られる / させる | potential | … |

Korean: 해요체 (`해요`), past (`했어요`), future (`-(으)ㄹ 거예요`), honorific
(`-(으)시-`), then irregular classes.

Spanish: present -ar / -er / -ir, then ser/estar/ir/tener, then stem changes,
then preterite, imperfect, future. Each tense is one point; each class is one
point where the forms differ enough to teach separately.

German, French, Italian, Portuguese, Russian: same shape, module by module.
Chinese and Cantonese: no module, no points; aspect particles stay ordinary
grammar cards exactly as today.

The table is ordered; a point cannot be due before its `requires` are met, so
the deck never asks for ませんでした before ます.

## 6. Generation flow

### 6.1 Planning

`PlanRequest` gains `pointsDue: PointBrief[]` and `formsMet: string[]` (the
surface forms the learner may now use, grouped by point). `planPrompt` tells the
planner:

- write the due point's grammar card first, with the same explanation rules as
  any grammar card;
- after that card in the same batch, sentences may use its forms;
- never use a form whose point is not met;
- vocab cards stay dictionary forms.

The prompt gives one worked example per language, like the existing
`JAPANESE_EXAMPLE`: known 書く + due ます → grammar card ます and sentence
手紙を書きます。

### 6.2 Acceptance and persistence

`acceptPlanned` already keeps grammar cards whose `back` is not a requested
word. A due point is therefore not in `requested`; its intro card is kept by the
existing non-vocab branch. `persistStep` already treats a grammar `intro` card as
an introduction: it takes a step and joins `known`.

Two changes:

- a due point that arrives without a card is logged and retried on the next
  batch, never replaced by an invented vocab card (`persistDropped` must not
  fabricate a card for a point token);
- the sentence checks run after the point card has been processed, in card
  order, so a sentence that uses ます is accepted only when its point card came
  first. If the planner puts the sentence first, the deterministic fold drops
  it — the prompt is an optimisation, not the guarantee.

### 6.3 Existing decks

Due points are computed from the deck's `known` set, not from the word cursor.
A deck built before this feature gets ます on its next growth, without shifting
or re-serving words. A deck whose sentences predate the point keeps them until
`scripts/sweep-cards.ts` audits it or `scripts/rebuild-sentences.ts` regenerates
it. Both use the same fold.

### 6.4 Other creation paths

- **Chat cards** (`saveChatCard`): run `exampleFails` with the deck's known set
  and the same index before saving. Today chat cards skip the n+1 gate and rely
  on the reviewer; this closes that gap.
- **Grammar examples** (`verifiedSentence`): already call `exampleFails`.
- **Retry-missing / reinforce / auto-grow**: all go through `persistCards`.
- **Audit** (`scanDeck`): reports "uses the ます form before ます is learned".
- **Sweep** (`sweepDeck`): same check; a rewrite that introduces an unmet form
  is rejected, and an existing card that cannot be fixed is dropped.

## 7. Readings and display

For Japanese, a token's kana is derived from the lexeme reading plus the ending:

```
書く (かく) + ます → 書きます (かきます)
食べる (たべる) + ます → 食べます (たべます)
来る (くる) + ます → 来ます (きます)   irregular, from the module table
```

`conjugate` returns the reading with the surface form, so `applyJapaneseReading`
can build a sentence reading from tokens exactly as it does today. If the module
cannot derive one, the model's reading on the card is kept; if there is none,
the reading is left out (never invented). Furigana uses the existing
`text/furigana.ts`; pitch accent stays limited to vocab cards.

Languages without a reading script are unchanged.

## 8. Exercises and grading

Nothing in the drills changes. `payload.tokens` stay surface forms, so the
sentence-build bank contains `書きます`, and joining tokens still equals `back`.
Grammar cards keep their cloze/prompt/options contract. The only change is that
the card must have passed the inflection-aware n+1 gate before it is stored.

## 9. What is generic vs per language

Generic (`srv/deck/inflection/*`):

- point and form types;
- the forward index and the `WeakMap` cache;
- the `knownWord` fold and the n+1/audit/sweep/chat wiring;
- due-point computation and prompt rendering;
- the requirement predicates.

Per language (one module each):

- word classes and `classOf`;
- conjugation rules and irregular tables;
- point order, labels, explanations and prerequisites;
- readings, only where the script needs them.

No generic code contains a Japanese or Spanish branch. Adding a language is
adding a module; removing a module returns that language to today's behaviour
with no data migration.

## 10. Failure modes and invariants

- **Unknown form** → not in the index → unknown word → card dropped.
- **Known lexeme, unknown point** → not in the index → dropped, with the reason
  "needs ます".
- **Ambiguous lexeme** (e.g. two known verbs conjugate to the same form) → both
  entries are valid; the card's gloss and reviewer decide the meaning, and n+1
  is satisfied either way.
- **Point card after the sentence** → sentence dropped; never stored.
- **Model writes a form its module cannot produce** → dropped.
- **No module for the language** → exact current behaviour.
- **No key / model down** → the deterministic layer still runs; it never
  depends on an LLM.
- **Existing cards are never rewritten automatically.** Only the explicit audit
  or sweep touches them.

## 11. Testing

- **Round-trip per language**: for every curated lexeme and every point,
  `conjugate(lexeme, point)` is credited by the index and nothing else is.
- **Irregular tables**: Japanese する / 来る / 行く / いい; Korean ㅂ, ㄷ, 르, ㅎ,
  하다; Spanish ser / estar / ir / tener and one stem-changing verb per class.
- **Negative tests**: a form whose point is not in `known` is unknown; a form
  from an unknown lexeme is unknown; a language with no module is unchanged.
- **Build integration**: a sentence with 書きます is dropped before ます and kept
  after it; the reading is かきます; the drill offers and grades the tokens.
- **Path coverage**: build, retry, grammar examples, chat save, audit, sweep.
- **Regression**: the full `bun run verify` suite, including every existing
  Japanese and Korean test, must stay green at each phase.

## 12. Rollout

0. **Refactor, no behaviour change.** Done: the registry and index, the
   `targetLang` threading, and the Korean particle aliases as a module.
1. **Japanese ます.** Done: module, point, prompt line, due injection, readings
   and tests. `scripts/rebuild-sentences.ts` copies a newly generated point card
   into the real deck before the sentences that need it.
2. **Japanese ません / ました / ませんでした.** Either the same point with more
   forms or one point per form; decide from the grammar cards the planner writes.
3. **Japanese て / た / ない, then adjectives.**
4. **Korean 해요체, past, future, honorific; irregular classes.**
5. **Spanish present classes, then irregulars, then past tenses.**
6. **German, French, Italian, Portuguese, Russian**, one module at a time.
7. **Chinese/Cantonese** stay opt-out; no change.

Each phase is additive and language-scoped, so a failure in one module never
changes another language's cards.

## 13. Open decisions

1. One grammar card per paradigm (ます covering ません/ました) or one per form.
   The current grammar-card schema blanks one word, which favours one card per
   form; the first pass may teach the paradigm on one card and split later.
2. Whether a due point should consume a "new word" slot in the daily budget. The
   plan says no: it is grammar, not vocabulary, and `newPerDay` keeps counting
   vocab cards. The step counter still advances, so lessons stay ordered.
3. How many verbs must be known before a point is due. One is enough to show the
   form; three makes the pattern feel like a pattern. Start with one and tune.
4. Whether to store the point id on the sentence card (`payload.forms`) for
   auditability, or keep inferring it. The plan infers it; add the field only if
   audits need to show which forms a card uses.