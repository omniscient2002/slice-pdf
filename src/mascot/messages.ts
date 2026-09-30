import type { MascotContext, MascotEvent, MascotMessageEntry } from './types'

function pageMessages(context: MascotContext): string[] {
  const path = String(context.path ?? '/')
  if (path === '/') return ['Look at you being productive.', 'Pick a tool. I believe in you.']
  if (path.startsWith('/merge')) return ['Stacking time.', 'Let’s glue some PDFs together.']
  if (path.startsWith('/split')) return ['Where should I cut?', 'One PDF in, several out.']
  if (path.startsWith('/compress')) return ['Putting this file on a diet.', 'Smaller is better.']
  if (path.startsWith('/pdf-converter') || path.includes('to-word') || path.includes('to-pdf') || path.includes('to-excel') || path.includes('to-jpg')) {
    return ['Format swap. My favourite.', 'Same content, new outfit.']
  }
  if (path.startsWith('/edit')) return ['Make it pretty.', 'Add something. I won’t judge.']
  if (path.startsWith('/sign')) return ['Sign here. Fancy.', 'Looking official.']
  if (path.startsWith('/protect')) return ['Secrets stay secrets.', 'Locking it down.']
  if (path.startsWith('/ocr') || path.startsWith('/batch-scan')) return ['Time to read the paper.', 'Scanning… and squinting.']
  if (path.startsWith('/repair')) return ['A little surgery, then.', 'Let’s fix this poor file.']
  if (path.startsWith('/watermark')) return ['Stamp it. Official.', 'Marking its territory.']
  if (path.startsWith('/guides')) return ['Reading? Respect.', 'Knowledge. Nice.']
  if (path.startsWith('/help')) return ['Finally, my moment.', 'Ask me anything. Well, almost.']
  if (path.startsWith('/about')) return ['So this is where the secrets live.']
  return ['Alright, let’s do this.', 'I’m here if you need me.']
}

/**
 * Central message registry. Add or tune copy here — no component changes needed.
 * Keep most messages to one short sentence.
 */
export const MASCOT_MESSAGES: MascotMessageEntry[] = [
  {
    event: 'FIRST_VISIT',
    emotion: 'welcoming',
    animation: 'wave',
    priority: 'high',
    messages: [
      'Hey! I’m Snip — your tiny guide. Everything runs right here in your browser.',
      'Tap me for a tip, or drag me somewhere out of the way.',
    ],
  },
  {
    event: 'RETURNING_VISIT',
    emotion: 'happy',
    animation: 'bounce',
    priority: 'medium',
    probability: 0.8,
    cooldownMs: 1000 * 60 * 60,
    messages: ['You’re back. I knew you’d miss me.', 'Good to see you again.'],
  },
  {
    event: 'APP_OPEN',
    emotion: 'idle',
    priority: 'low',
    probability: 0,
    messages: [],
  },
  {
    event: 'PAGE_ENTER',
    emotion: 'curious',
    animation: 'tilt',
    priority: 'medium',
    probability: 0.45,
    cooldownMs: 45000,
    messages: pageMessages,
  },
  {
    event: 'FILE_UPLOADED',
    emotion: 'happy',
    animation: 'bounce',
    priority: 'medium',
    probability: 0.7,
    cooldownMs: 12000,
    messages: (context) => {
      const pages = Number(context.pages) || 0
      const base = [
        'Alright, let’s see what we’ve got.',
        'Boom. Got it.',
        'That file didn’t stand a chance.',
        'Nice. Next?',
      ]
      if (pages > 1) return [`${pages} pages. Nice.`, ...base]
      return base
    },
  },
  {
    event: 'FILE_UPLOAD_FAILED',
    emotion: 'worried',
    animation: 'shake',
    priority: 'high',
    messages: ['That file didn’t make it. Try another?', 'Hmm, that one’s not readable.'],
  },
  {
    event: 'ACTION_STARTED',
    emotion: 'working',
    animation: 'breathe',
    priority: 'medium',
    probability: 0.5,
    cooldownMs: 15000,
    messages: ['Doing the nerdy stuff.', 'Crunching the numbers.', 'On it.'],
  },
  {
    event: 'ACTION_SUCCESS',
    emotion: 'celebrating',
    animation: 'jump',
    priority: 'high',
    probability: 0.85,
    cooldownMs: 9000,
    messages: ['Easy money.', 'That worked.', 'Tiny victory.', 'Smooth. Very smooth.'],
  },
  {
    event: 'ACTION_FAILED',
    emotion: 'worried',
    animation: 'shake',
    priority: 'high',
    messages: ['Hmm. That didn’t work.', 'Okay… tiny plot twist. Try again?'],
  },
  {
    event: 'FILE_PROCESSED',
    emotion: 'success',
    animation: 'bounce',
    priority: 'medium',
    probability: 0.6,
    cooldownMs: 12000,
    messages: ['Fresh out of the oven.', 'All done.'],
  },
  {
    event: 'FILE_DOWNLOADED',
    emotion: 'happy',
    animation: 'nod',
    priority: 'medium',
    probability: 0.6,
    cooldownMs: 12000,
    messages: ['Saved. Go forth.', 'Yours to keep.'],
  },
  {
    event: 'EMPTY_STATE',
    emotion: 'curious',
    animation: 'tilt',
    priority: 'low',
    probability: 0.35,
    cooldownMs: 60000,
    messages: [
      'Nothing here yet. Give me something to work with.',
      'Blank canvas. Dangerous.',
      'Well, this is awkwardly empty.',
    ],
  },
  {
    event: 'LONG_IDLE',
    emotion: 'sleepy',
    animation: 'none',
    priority: 'low',
    probability: 0.5,
    cooldownMs: 1000 * 60 * 5,
    messages: ['Still here. Just napping.', 'I’ll be here when you’re ready.'],
  },
  {
    event: 'ERROR_OCCURRED',
    emotion: 'worried',
    animation: 'shake',
    priority: 'high',
    messages: ['Hmm. That didn’t work.'],
  },
  {
    event: 'FEATURE_USED',
    emotion: 'curious',
    animation: 'tilt',
    priority: 'low',
    probability: 0.3,
    cooldownMs: 60000,
    messages: ['Ooh, trying new things.', 'I like where this is going.'],
  },
  {
    event: 'MILESTONE',
    emotion: 'celebrating',
    animation: 'jump',
    priority: 'high',
    messages: ['First one down. Dangerous.', 'A milestone. I’m a little proud.'],
  },
  {
    event: 'SETTINGS_CHANGED',
    emotion: 'happy',
    animation: 'nod',
    priority: 'low',
    probability: 0.5,
    cooldownMs: 30000,
    messages: ['Noted.', 'Consider it done.'],
  },
  {
    event: 'ONBOARDING_START',
    emotion: 'welcoming',
    animation: 'wave',
    priority: 'high',
    messages: ['Welcome! Let’s get you set up.'],
  },
  {
    event: 'ONBOARDING_STEP',
    emotion: 'encouraging',
    animation: 'nod',
    priority: 'high',
    messages: ['Yep, this is the important bit.', 'Look at you. Already becoming a pro.'],
  },
  {
    event: 'ONBOARDING_COMPLETE',
    emotion: 'celebrating',
    animation: 'jump',
    priority: 'high',
    messages: ['You’re ready. Go break things responsibly.'],
  },
  {
    event: 'CLICK_REACTION',
    emotion: 'surprised',
    animation: 'pulse',
    priority: 'high',
    messages: [],
  },
]

export const MESSAGE_BY_EVENT = new Map<MascotEvent, MascotMessageEntry>(
  MASCOT_MESSAGES.map((entry) => [entry.event, entry])
)

/**
 * Replies for repeated clicks on the character. The first few are genuinely
 * useful pointers, so a curious tap is rewarded with real information rather
 * than a gag. The tail turns playful once the user clearly is just playing.
 */
export const CLICK_REACTIONS = [
  'Everything runs in your browser — nothing is uploaded.',
  'Drag me anywhere you like.',
  'Flattened scan? OCR makes the text selectable.',
  'Missing a page? Repair can often bring it back.',
  'Oho. You found me.',
  'Again?',
  'Okay, okay. I live here.',
  'We’ve bonded. Moving on.',
]

/** Long-wait nudges, matched to mascotConfig.longWaitThresholdsMs. */
export const LONG_WAIT_MESSAGES = [
  'Still working on it…',
  'Okay, this one is making me work for it.',
  'Worth the wait. Probably.',
]
