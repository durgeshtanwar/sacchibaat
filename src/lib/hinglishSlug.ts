const CONSONANTS: Record<string, string> = {
  'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'ng',
  'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'ny',
  'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n',
  'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
  'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm',
  'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v', 'श': 'sh',
  'ष': 'sh', 'स': 's', 'ह': 'h',
  'क़': 'q', 'ख़': 'kh', 'ग़': 'gh', 'ज़': 'z', 'ड़': 'd', 'ढ़': 'dh', 'फ़': 'f', 'य़': 'y',
  'ळ': 'l',
};

const VOWELS: Record<string, string> = {
  'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'ee', 'उ': 'u', 'ऊ': 'oo',
  'ऋ': 'ri', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au',
  'ऑ': 'o', 'ॲ': 'a',
};

const MATRAS: Record<string, string> = {
  'ा': 'a', 'ि': 'i', 'ी': 'ee', 'ु': 'u', 'ू': 'oo',
  'ृ': 'ri', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au',
  'ॉ': 'o', 'ॅ': 'e',
};

const DIGITS: Record<string, string> = {
  '०': '0', '१': '1', '२': '2', '३': '3', '४': '4',
  '५': '5', '६': '6', '७': '7', '८': '8', '९': '9',
};

const LABIAL_CONSONANTS = new Set(['प', 'फ', 'ब', 'भ', 'म']);

function transliterateWord(word: string): string {
  const chars = Array.from(word);
  let out = '';

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const next = chars[i + 1] || '';

    // Handle nukta two-codepoint sequences (base + \u093c)
    if (next === '\u093c') {
      const combined = ch + next;
      const mapped = CONSONANTS[combined] || CONSONANTS[ch];
      if (mapped) {
        out += mapped;
        i += 1;
        const afterNukta = chars[i + 1] || '';
        if (afterNukta === '्') {
          i += 1;
        } else if (MATRAS[afterNukta]) {
          out += MATRAS[afterNukta];
          i += 1;
        } else if (i < chars.length - 1 && (CONSONANTS[afterNukta] || VOWELS[afterNukta])) {
          out += 'a';
        }
        continue;
      }
    }

    if (DIGITS[ch]) {
      out += DIGITS[ch];
      continue;
    }

    if (VOWELS[ch]) {
      out += VOWELS[ch];
      continue;
    }

    if (CONSONANTS[ch]) {
      out += CONSONANTS[ch];
      if (next === '्') {
        i += 1;
      } else if (MATRAS[next]) {
        out += MATRAS[next];
        i += 1;
      } else if (i < chars.length - 1 && (CONSONANTS[next] || next === 'ं' || next === 'ँ')) {
        out += 'a';
      }
      continue;
    }

    if (MATRAS[ch]) {
      out += MATRAS[ch];
      continue;
    }

    if (ch === 'ं' || ch === 'ँ') {
      out += LABIAL_CONSONANTS.has(next) ? 'm' : 'n';
      continue;
    }

    if (ch === 'ः') {
      out += 'h';
      continue;
    }

    if (ch === '्' || ch === '\u093c' || ch === '।' || ch === '॥') {
      continue;
    }

    if (/[a-zA-Z0-9]/.test(ch)) {
      out += ch.toLowerCase();
    }
  }

  return out;
}

/** Convert Hindi (Devanagari) or mixed Hindi/English text into a clean Hinglish URL slug. */
export function toHinglishSlug(input: string, maxLen = 80): string {
  const words = String(input || '')
    .trim()
    .split(/[\s\-_/|,.;:!?'"“”‘’()[\]{}]+/)
    .filter(Boolean);

  const transliterated = words
    .map((w) => transliterateWord(w))
    .map((w) => w.replace(/[^a-z0-9]+/g, ''))
    .filter(Boolean)
    .join('-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, maxLen)
    .replace(/-$/g, '');

  return transliterated || `news-${Date.now()}`;
}
