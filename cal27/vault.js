// Scrambles what this device keeps, with a key made from the passcode. Nothing here knows the page.
export const ROUNDS = 600000; // makes every guess slow
export const SHORTEST = 12;

const bytes = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
function text64(buffer) {
  const all = new Uint8Array(buffer);
  let text = '';
  for (let i = 0; i < all.length; i += 32768) text += String.fromCharCode(...all.subarray(i, i + 32768));
  return btoa(text);
}

export const newSalt = () => text64(crypto.getRandomValues(new Uint8Array(16)));

// Keyboards differ in how they write accents, so the same words must give the same key.
export async function lockKey(passcode, salt, rounds = ROUNDS) {
  const words = new TextEncoder().encode(passcode.normalize('NFKC'));
  const base = await crypto.subtle.importKey('raw', words, 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(salt), iterations: rounds },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function seal(key, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(text));
  return { iv: text64(iv), data: text64(data) };
}

// Throws when the key is wrong or the data was changed.
export async function unseal(key, { iv, data }) {
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(iv) }, key, bytes(data)));
}

const RUNS = ['abcdefghijklmnopqrstuvwxyz', '01234567890123456789', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
const COMMON = ['password', 'passcode', 'iloveyou', 'welcome', 'letmein', 'planner', 'ritik', '2027'];

// Says what is wrong with a new passcode, or nothing.
export function weakness(passcode) {
  if ([...passcode].length < SHORTEST) return `Use at least ${SHORTEST} characters. A short sentence is easy to remember.`;
  let rest = passcode.toLowerCase();
  for (const word of COMMON) rest = rest.replaceAll(word, '');
  for (const run of RUNS) {
    for (const line of [run, [...run].reverse().join('')]) {
      for (let n = line.length; n >= 4; n--) {
        for (let i = 0; i + n <= line.length; i++) rest = rest.replaceAll(line.slice(i, i + n), '');
      }
    }
  }
  return new Set(rest.replace(/\s/g, '')).size < 6 ? 'Too easy to guess. Mix a few unrelated words.' : '';
}
