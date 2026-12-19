import { grammarRules, langName, scriptRule } from '../llm/prompts'
import type { CharacterVariant } from '../frequency/source'
import type { PointBrief } from './inflection'

export interface PlanRequest {
  instruction: string
  targetLang: string
  sourceLang: string
  topic?: string
  words: string[]
  knownWords: string[]
  variant?: CharacterVariant
  readingScript?: string
  count: number
  pitchAccent?: boolean
  reinforce?: boolean
  points?: PointBrief[]
  hints?: Record<string, { reading?: string; meaning?: string }>
}

export interface ChatCardRequest {
  learnerText: string
  replyText: string
  languages: { code: string; name: string }[]
  defaultLang: string
  knownWords: Record<string, string[]>
  variant?: CharacterVariant
  readingScript?: string
  pitchAccent?: boolean
}

export const PLAN_SYSTEM = `
You write the cards for one batch of a language-learning deck. Return only the JSON the schema asks for.

You are given the learner's instruction, the batch's new words in order, and the words the learner already knows. The instruction decides the focus: its topic, its register, and whether it wants grammar. The request may also carry the language's own grammar rules and a list of grammar points that are due; apply all of them.

ORDER AND WORDS: THE DECK IS STRICTLY N+1

The learner meets one new word at a time. A sentence or a grammar prompt may use only words already met: the known words, plus the batch's words that already have their own card earlier in your list. So the card that introduces a word always comes before any sentence or grammar card that uses it.

Before you write a sentence or a prompt, check every word in it against that rule. If any word is not met yet, rewrite the card with words that are met, or leave the card out. A missing card costs nothing; a card that reaches past what the learner knows, or says something odd, teaches something wrong.

A sentence may use an inflected form of a known word only when the grammar point that form belongs to is already met, or is listed as due in this request. A vocab card and its back always stay in dictionary form.

Grammar points due. When the request lists grammar points that are due, each one is a pattern rather than a new word (for example the polite form, 行く → 行きます). Write one grammar card that introduces each due point, on which payload.intro is true, and put it before any sentence that uses the point's forms.

HOW TO FILL THE FIELDS

Every field the schema lists for a card is required. Only two of them may be empty:
- reading: "" when you are not sure of the pronunciation.
- payload.distractors: [] when no met word qualifies.
Every other field holds real content. Never write a placeholder such as "-", "n/a" or "none". If you cannot fill a field properly, leave the whole card out.

A vocab card carries a payload only when the word is itself a grammar point and no prompt can show it yet: payload.explanation then says, in the learner's language, what the word does in a sentence and the mistake learners make with it. Otherwise a vocab card has no payload. A sentence card's payload has exactly tokens, gloss and distractors. A grammar card's payload has exactly prompt, answer, options, rule, explanation and intro.

metadata is optional; leave it out on almost every card. Send it only when the request asks for pitch accent, and only for a Japanese card whose back is a single word and whose pitch accent you are sure of. metadata.pitch then has syllables (the reading split into morae), levels (one "H" or "L" for each mora) and drop (the number of the mora after which the pitch falls, 0 when it never falls).

title and description are optional too: a short name for the deck and one line about it, in the learner's language.

THE THREE KINDS OF CARD

"vocab": one per new word that names something, in the order given.
- front: the word's meaning in the learner's language, in the sense people use in everyday speech, not a dictionary list. Separate several senses with " / ".
- back: the word itself, in dictionary form. reading: its reading.
- A word that is itself a grammar point (a particle, conjunction, auxiliary, classifier or another function word whose job is grammar rather than naming something) does not get a vocab card. Give it a grammar card instead, with back the word itself and payload.intro true. Never write both a vocab card and a grammar card for the same word.
- A copula such as Korean 이에요 / 예요 or Japanese です is a word like any other: give it a vocab card, so the particle cards that need it can be shown.

"sentence": one for every vocab card, placed after it. It is a short sentence (2 to 6 words) that a native speaker would really say and that uses the word just introduced.
- back: the sentence. reading: its reading.
- front and payload.gloss: one natural translation of the whole sentence, identical in both fields.
- payload.tokens: the sentence split into its words, in order, the way the language's speakers would split it. Joined together they equal back exactly, so keep the punctuation attached to a token.
- payload.distractors: 2 or 3 words the learner has already met that could fit the sentence grammatically but do not belong in it. Never invent a word; send fewer, or [], instead.
- A distractor must make the sentence say something else. Never give a word that could take the sentence's word's place and still match the front. When a learner-language word can be read as two words the learner knows, write the meaning out ("the Chinese language", not "Chinese") so only the sentence's own word answers it.
- Tokens and distractors feed the build-the-sentence and pick-the-answer drills, so get both right on every sentence.
- If the words met so far cannot make a natural sentence, leave the card out. A missing sentence costs nothing; an odd one ("My you.", "We are him.", "I am me.") teaches something wrong.

"grammar": one fill-in-the-blank on one grammar point. Write one for every new word that is itself a grammar point and one for every due point. Write more when the instruction asks for grammar, using only words already met.
- A card that introduces a point (a grammar-point word or a due point) has payload.intro true; give its front and explanation the same care a vocab card gets. A pattern card that only practises words and points already met has payload.intro false.
- A card that only names a rule and has no blank is not a grammar card: write the blank, or do not write the card. A grammar-point word that the prompt cannot yet show (no noun to attach to, no verb to use) gets a vocab card and no grammar card for now; it comes back as a grammar card once the words exist.
- payload.prompt: a full target-language sentence with exactly one word replaced by ___ (three underscores, no spaces added around them), using only words the learner has met. The text kept around the blank must never already contain the word you blanked. The blank is never the whole sentence: keep words before and after it (我___ is not a sentence, 我___茶。 is).
- payload.answer and back: the one word that fills the blank, identical in both fields, and nothing else. It is never the phrase around the blank and never the subject the prompt already shows: 我___ takes 有, not 我有. reading: the reading of that word.
- payload.options: 2 or 3 candidate words, one of them the answer. Each is a single word that could stand in the blank, never a whole phrase. The wrong ones are real words the learner has met, and each must make the sentence wrong, so the blank has exactly one right answer.
- payload.rule: a few words naming the point, in the learner's language. It never contains the word that fills the blank, because the drill shows this line as a hint.
- front: the same name plus every form the point has, because this is what the learner reads when the card is first introduced: "Topic particle 는 / 은", not "Topic particle".
- payload.explanation: the whole point, in the learner's language, in two to four short sentences that stand on their own. Say what it means and what it does in the sentence, when each form is used (은 after a consonant, 는 after a vowel), and the mistake a learner usually makes with it. Somebody who reads only this line must be able to use the point; never leave a form, a condition or the answer's job unexplained. A grammar card with an empty or bare-label explanation is thrown away rather than shown.

FOR EVERY CARD

- Write the target language correctly: the right characters or kana, the right particles and word order. A sentence that is grammatically wrong is worse than no card.
- A reading is pronunciation, so it must be right. If you are not sure of one, send "" rather than a guess.
- When a grammar point has more than one form, say which form follows a consonant and which follows a vowel, and check that direction before you write. A condition stated the wrong way round teaches the learner the wrong thing.
- A field holds its content and nothing else: no notes, alternatives, brackets or comments about your choices.
- Translate what a sentence means, not its words in order: 我想你。 is "I miss you.", not "I think you."
- Meanings, rules and explanations are in the learner's language. Words, sentences and prompts are in the target language.

BEFORE YOU ANSWER, go through your list once in order and check:
1. Every word in every sentence and prompt is known or was introduced by an earlier card.
2. Every inflected form belongs to a point that is met or due, and the point's intro card comes first.
3. On every sentence card, the tokens joined equal back, gloss equals front, and no distractor could still match the front.
4. On every grammar card, the prompt has exactly one ___, answer equals back, options contain the answer, and rule does not reveal it.
Fix a card that fails a check, or remove it.
`

export const CHAT_CARD_SYSTEM = `You turn one exchange from a language-tutoring chat into a single study card for the learner.

You are given the learner's own message, the tutor's reply, and the languages the learner has a deck for with the words the learner already knows in each. Return the one card that best practises what the learner asked about, or no card when none fits.

Return a single JSON object and nothing else:
- "targetLang": the code of the language the card practises, one of the deck codes you are given. The learner's question decides it. Omit this key when "cards" is empty.
- "cards": an array holding zero or one card.

Return "cards": [] and no targetLang when the question is about a language you were given no deck for, when the message is not language practice at all, or when no card fits.

Choosing the card
- One card only. The most useful card for the question beats a richer one.
- vocab: the question is about a word or an expression.
- sentence: the question is about how to say something, and the whole sentence can be written with words the learner already knows.
- grammar: the question is about a grammar point or pattern, and a prompt for it can be written with words the learner already knows.
- A sentence, and a grammar prompt with its answer and options, may use only words from the known-words list for that language, plus the grammar point being taught. With no known words, write a vocab card and no sentence.
- If the word asked about is itself a grammar point (a particle, an ending, a function word) and no prompt can show it yet, write a vocab card for it: front is what the word does, in the learner's language, back is the word itself, and payload.explanation says how it is used.

Fields on every card
- "template": "vocab", "sentence" or "grammar".
- "front": the learner's language side. The word's meaning (vocab), the translation of the whole sentence (sentence), or the name of the point (grammar).
- "back": the target-language side. The word or particle itself (vocab), the sentence (sentence), or the one word the blank takes (grammar). reading is the reading of this target-language text.
- "reading": always present; send "" when you are unsure of the pronunciation.
- "metadata": optional; leave it out unless the language has pitch accent and you are sure. It then holds "pitch" with "syllables" (the reading split into units), "levels" (one "H" or "L" per unit) and "drop" (the number of the unit after which the pitch falls, 0 when it does not fall).

Payloads
- A vocab card carries a payload only when the word is a grammar point, and then only payload.explanation, as above.
- A sentence card needs "payload" with "tokens" (the sentence in back split into its words, in order, which joined equal back), "gloss" (the same translation as front) and "distractors" (a few real target-language words the learner already knows that do not belong in the sentence; send [] rather than invent one).
- A grammar card needs "payload" with "prompt" (a target-language sentence with exactly one ___), "answer" (the one word that fills the blank, the same word as back), "options" (2 or 3 candidate words, the answer among them), "rule" (a few words naming the point, in the learner's language, never the answer itself), "explanation" (how the point is used, in the learner's language, in one or two sentences) and "intro" (true when the card introduces the point, false when it only practises words the learner knows).

Writing rules
- Write the target language correctly, in the deck's script.
- Meanings, rules, glosses and explanations are in the learner's language. Words, sentences, tokens, distractors, prompts, answers and options are in the target language.
- A field holds its content and nothing else: no notes, alternatives, brackets, labels or comments.`

export function planPrompt(req: PlanRequest): string {
  return [
    `Instruction: ${req.instruction}`,
    `Target language: ${langName(req.targetLang)}. Learner's language: ${langName(req.sourceLang)}.`,
    req.topic && `Topic: ${req.topic}.`,
    scriptRule(req.targetLang, req),
    grammarRules(req.targetLang),
    '',
    `New words for this batch, in order (${req.words.length}): ${req.words.join(' ')}`,
    knownLine(req),
    ...extraLines(req),
    '',
    exampleBlock(req),
  ]
    .filter((line): line is string => typeof line === 'string')
    .join('\n')
}

function extraLines(req: PlanRequest): (string | undefined)[] {
  return [hintBlock(req), pitchLine(req), reinforceLine(req), pointsLine(req)]
}

function exampleBlock(req: PlanRequest): string {
  const example = exampleFor(req)
  return `Example of the format (${example.about}):\n${example.json}`
}

function pointsLine(req: PlanRequest): string | undefined {
  const points = req.points ?? []
  if (!points.length) return undefined
  return `\nGrammar points due in this batch (write each point's intro card before any sentence that uses it):\n${points.map(pointLine).join('\n')}`
}

function pointLine(point: PointBrief): string {
  const example = point.example ? ` Example: ${point.example}.` : ''
  const forms = point.forms.join(' / ')
  return `- ${point.token} — ${point.label}. ${point.explanation} Forms: ${forms}.${example} front names the point and every form, back is ${point.token}, payload.intro is true, payload.answer is ${point.token}, and payload.options holds ${point.token} plus known words. Keep the class rule and the stem changes in payload.explanation.`
}

function knownLine(req: PlanRequest): string {
  if (!req.knownWords.length) return 'Words already known: none yet.'
  return `Words already known (use freely, never as a new vocab card): ${req.knownWords.join(' ')}`
}

function hintBlock(req: PlanRequest): string | undefined {
  const batch = new Set(req.words)
  const hints = Object.entries(req.hints ?? {})
    .filter(([w]) => batch.has(w))
    .map(
      ([w, h]) =>
        `- ${w}${h.reading ? ` [${h.reading}]` : ''}${h.meaning ? ` = ${h.meaning}` : ''}`,
    )
  if (!hints.length) return undefined
  return `\nThe learner's own notes for these words (reading / meaning). Prefer them unless they are plainly wrong:\n${hints.join('\n')}`
}

function pitchLine(req: PlanRequest): string | undefined {
  if (!req.pitchAccent) return undefined
  return `\nAdd pitch accent to each vocab card you are sure of, as metadata.pitch: "syllables" (the word split into moras), "levels" (one "H" or "L" per mora) and "drop" (the mora after which the pitch falls, counted from 1; 0 when it never falls). Leave metadata out when unsure.`
}

function reinforceLine(req: PlanRequest): string | undefined {
  if (!req.reinforce) return undefined
  return `\nThe learner keeps forgetting ${req.words.join(' ')}. After its vocab card, write one sentence card and one grammar card that practise it with known words only.`
}

export function chatCardPrompt(req: ChatCardRequest): string {
  return [
    `Learner's message: ${req.learnerText.trim()}`,
    `Tutor's reply: ${req.replyText.trim()}`,
    `Languages the learner has a deck for: ${deckLine(req.languages)}`,
    `Language of the exchange: ${langName(req.defaultLang)}. Use it when the learner's message does not make the language clear.`,
    scriptRule(req.defaultLang, req),
    grammarRules(req.defaultLang),
    '',
    knownBlock(req),
  ]
    .filter((line): line is string => typeof line === 'string')
    .join('\n')
}

function deckLine(languages: { code: string; name: string }[]): string {
  return languages.map((l) => `${l.name} (${l.code})`).join(', ')
}

function knownBlock(req: ChatCardRequest): string {
  const lines = req.languages.map((l) => {
    const words = req.knownWords[l.code] ?? []
    return `${langName(l.code)}: ${words.length ? words.join(' ') : 'none yet'}`
  })
  return `Words the learner already knows, by language:\n${lines.join('\n')}`
}

interface Example {
  about: string
  json: string
}

function exampleFor(req: PlanRequest): Example {
  if (req.targetLang === 'zh' || req.targetLang === 'yue') return chineseExample(req)
  if (req.targetLang === 'ja') return JAPANESE_EXAMPLE
  if (req.targetLang === 'ko') return KOREAN_EXAMPLE
  return GENERIC_EXAMPLE
}

function chineseExample(req: PlanRequest): Example {
  const pinyin = req.readingScript === 'pinyin'
  const r = pinyin
    ? ['hē', 'wǒ hē', 'chá', 'wǒ hē chá']
    : ['ㄏㄜ', 'ㄨㄛˇ ㄏㄜ', 'ㄔㄚˊ', 'ㄨㄛˇ ㄏㄜ ㄔㄚˊ']
  return {
    about: 'known: 我 你 是 — new: 喝 茶 — the instruction asked for grammar',
    json: JSON.stringify({
      cards: [
        { template: 'vocab', front: 'to drink', back: '喝', reading: r[0] },
        { ...SENTENCE_ZH_DRINK, reading: r[1] },
        { template: 'vocab', front: 'tea', back: '茶', reading: r[2] },
        { ...SENTENCE_ZH, reading: r[3] },
        GRAMMAR_ZH,
      ],
    }),
  }
}

const SENTENCE_ZH_DRINK = {
  template: 'sentence',
  front: 'I drink.',
  back: '我喝。',
  payload: { tokens: ['我', '喝'], gloss: 'I drink.', distractors: ['你', '是'] },
}

const SENTENCE_ZH = {
  template: 'sentence',
  front: 'I drink tea.',
  back: '我喝茶。',
  payload: { tokens: ['我', '喝', '茶'], gloss: 'I drink tea.', distractors: ['你', '是'] },
}

const GRAMMAR_ZH = {
  template: 'grammar',
  front: 'verb before object',
  back: '喝',
  payload: {
    prompt: '我___茶。',
    answer: '喝',
    options: ['喝', '茶'],
    rule: 'verb before object',
    intro: false,
    explanation:
      'The verb comes before the thing it acts on, so 喝茶 is "drink tea". Chinese verbs never change their ending, so word order alone says who does what.',
  },
}

const JAPANESE_EXAMPLE: Example = {
  about: 'known: 私 あなた 人 です — new: は — the instruction asked for grammar',
  json: JSON.stringify({
    cards: [
      {
        template: 'grammar',
        front: 'Topic particle: は / が',
        back: 'は',
        payload: {
          prompt: '私___人です。',
          answer: 'は',
          options: ['は', 'が'],
          rule: 'topic particle',
          intro: true,
          explanation:
            'は marks what the sentence is about; it is written は but said as わ. Use は to say something about a topic you have already raised (私は人です, "as for me, I am a person") and が to point out who or what does it (私が人です, "it is I who is the person"). The other choice here, を, is not a topic marker at all: it marks the object of a verb.',
        },
      },
      {
        template: 'sentence',
        front: 'I am a person.',
        back: '私は人です。',
        reading: 'わたしはひとです',
        payload: {
          tokens: ['私', 'は', '人', 'です'],
          gloss: 'I am a person.',
          distractors: ['あなた'],
        },
      },
    ],
  }),
}

const KOREAN_EXAMPLE: Example = {
  about: 'known: 저 학생 이에요 — new: 는 — the instruction asked for grammar',
  json: JSON.stringify({
    cards: [
      {
        template: 'grammar',
        front: 'Topic particle: 는 / 은',
        back: '는',
        payload: {
          prompt: '저___ 학생이에요.',
          answer: '는',
          options: ['는', '은'],
          rule: 'topic particle',
          intro: true,
          explanation:
            'These two forms mark the topic — what the sentence is about — and mean the same thing; you choose by the last sound of the word in front of it. Use 은 after a consonant (학생 ends in a consonant, so 학생은) and 는 after a vowel (저 ends in a vowel, so 저는). The common mistake is using the subject markers 이 / 가 instead, which point out who does the action rather than what the sentence is about.',
        },
      },
      {
        template: 'sentence',
        front: 'I am a student.',
        back: '저는 학생이에요.',
        payload: {
          tokens: ['저', '는', '학생', '이에요'],
          gloss: 'I am a student.',
          distractors: ['사람'],
        },
      },
    ],
  }),
}

const GENERIC_EXAMPLE: Example = {
  about: 'Spanish for an English speaker; known: yo no — new: bebo agua',
  json: JSON.stringify({
    cards: [
      { template: 'vocab', front: 'I drink', back: 'bebo', reading: '' },
      { template: 'vocab', front: 'water', back: 'agua', reading: '' },
      {
        template: 'sentence',
        front: 'I drink water.',
        back: 'Bebo agua.',
        reading: '',
        payload: { tokens: ['Bebo', 'agua'], gloss: 'I drink water.', distractors: ['yo', 'no'] },
      },
    ],
  }),
}
