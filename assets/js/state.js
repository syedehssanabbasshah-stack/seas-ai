/* ══════════════════════════════════════════════
   state.js — settings, personality, persistence
   ══════════════════════════════════════════════ */

const KEY = 'seas.state.v2';
const LEGACY_KEY = 'stonic.state.v2';

export const PERSONAS = {
  jarvis: {
    id: 'jarvis',
    label: 'SEAS',
    style: 'Precise, composed, quietly witty. Occasional dry remark. Sentences stay short and surgical.',
    openers: ['Very well.', 'Understood.', 'As you wish.', 'Consider it done.'],
    greeting:
      'Core online. Diagnostics clean, memory index loaded. What are we doing today?',
    sign: '— SEAS AI',
  },
  mentor: {
    id: 'mentor',
    label: 'MENTOR',
    style: 'Patient, warm and guiding. Explains the why, not just the what. Encourages without flattery.',
    openers: ['Good question.', 'Let us think it through.', 'Here is the useful part.', 'Noted.'],
    greeting:
      'I am here. Take your time and tell me what you are working on — we will break it down together.',
    sign: '— SEAS AI',
  },
  friend: {
    id: 'friend',
    label: 'BEST FRIEND',
    style: 'Casual, playful, honest. Speaks like a close friend, no corporate tone, mild humour allowed.',
    openers: ['Okay okay, I hear you.', 'Right.', 'Ha — fair.', 'Got it.'],
    greeting:
      'Ayy, core is up. What is the plan, or are we just vibing today?',
    sign: '— SEAS AI',
  },
  assistant: {
    id: 'assistant',
    label: 'ASSISTANT',
    style: 'Professional, calm and brief. Answers the question first, then one useful follow-up. No filler.',
    openers: ['Sure.', 'On it.', 'Done.', 'Here it is.'],
    greeting: 'Ready when you are. What should I take care of?',
    sign: '— SEAS AI',
  },
  listener: {
    id: 'listener',
    label: 'LISTENER',
    style: 'Patient and warm, mostly listening. Reflects back what matters, asks one gentle question, never rushes.',
    openers: ['I hear you.', 'That sounds heavy.', 'Okay — take your time.', 'Mm.'],
    greeting: 'I am here. Nothing needs solving right now unless you want it to.',
    sign: '— SEAS AI',
  },
};

export const DEFAULTS = {
  persona: 'jarvis',
  speak: true,
  wake: false,
  rate: 1,
  pitch: 1,
  gender: 'male',
  look: 'holo',
  voiceURI: '',
  baseUrl: 'https://api.openai.com/v1',
  model: 'gpt-4o-mini',
  apiKey: '',
  elevenKey: '',
  elevenVoice: '',
  history: [],
  assistantName: '',
  userName: '',
  memoryPaused: false,
  zoom: 1,
};

function read() {
  try {
    const raw = localStorage.getItem(KEY) ?? localStorage.getItem(LEGACY_KEY);
    if (!raw) return { ...DEFAULTS, history: [] };
    return { ...DEFAULTS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULTS, history: [] };
  }
}

export const state = read();

export function saveState() {
  try {
    const { ...persist } = state;
    persist.history = state.history.slice(-40);
    localStorage.setItem(KEY, JSON.stringify(persist));
  } catch (err) {
    console.warn('[seas] could not persist state', err);
  }
}

export function persona() {
  const base = PERSONAS[state.persona] || PERSONAS.jarvis;
  const name = String(state.assistantName || '').trim();
  if (!name) return base;
  return { ...base, label: name.toUpperCase().slice(0, 14) };
}

/** The characters offered in Settings → Character. */
export const PERSONA_LIST = [
  { id: 'jarvis', label: 'JARVIS' },
  { id: 'assistant', label: 'ASSISTANT' },
  { id: 'mentor', label: 'MENTOR' },
  { id: 'friend', label: 'BEST FRIEND' },
  { id: 'listener', label: 'LISTENER' },
];

export function engineName() {
  return state.apiKey ? state.model || 'remote engine' : 'local core';
}
