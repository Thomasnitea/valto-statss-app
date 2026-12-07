// Versleuteld delen van de wedstrijddata met spelers.
// De tablet versleutelt de data met een teamcode en publiceert het resultaat als
// data/published.json; de spelerspagina (spelers.html) ontsleutelt het weer in de browser.
// Web Crypto: PBKDF2-SHA256 -> AES-GCM 256. Geen externe bibliotheek, werkt offline.

const SHARE_PBKDF2_ROUNDS = 200000;

function bytesToB64(bytes) {
  let s = '';
  const arr = new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i += 0x8000) {
    s += String.fromCharCode.apply(null, arr.subarray(i, i + 0x8000));
  }
  return btoa(s);
}

function b64ToBytes(b64) {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

async function shareDeriveKey(code, salt) {
  const enc = new TextEncoder();
  const material = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: SHARE_PBKDF2_ROUNDS, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

// ---- Inloggegevens: gebruikersnaam (spelersnaam) + persoonlijke code ----

// Zelfde schrijfwijze voor invoer en opslag: kleine letters, zonder accenten, spaties samengevoegd.
function normalizeUsername(name) {
  return String(name || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

// Naam van het pakketje in het gepubliceerde bestand: hash van de genormaliseerde gebruikersnaam.
async function usernameSlug(name) {
  const bytes = new TextEncoder().encode(`valto:${normalizeUsername(name)}`);
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(hash).map((b) => b.toString(16).padStart(2, '0')).join('');
}

const CODE_WORDS = [
  'appel', 'bal', 'beer', 'bloem', 'boom', 'brug', 'bus', 'dak', 'dolfijn', 'draak', 'eend', 'egel',
  'fiets', 'fluit', 'geit', 'gras', 'haas', 'hond', 'hout', 'ijs', 'inkt', 'jas', 'kaars', 'kameel',
  'kat', 'klok', 'koe', 'korf', 'kraan', 'kruik', 'kus', 'lamp', 'leeuw', 'lepel', 'lucht', 'maan',
  'mand', 'melk', 'mier', 'muis', 'naald', 'neus', 'noot', 'olie', 'oven', 'paard', 'park', 'pen',
  'pijl', 'pinda', 'plank', 'poes', 'raam', 'regen', 'riet', 'roos', 'schaap', 'schip', 'sneeuw', 'spin',
  'steen', 'stoel', 'tafel', 'tas', 'tent', 'tijger', 'toren', 'trein', 'uil', 'vis', 'vlag', 'vlinder',
  'vogel', 'vork', 'vuur', 'wolk', 'wortel', 'zand', 'zee', 'zon', 'zebra', 'zwaan', 'bijl', 'berg',
  'boot', 'brood', 'dorp', 'drop', 'duif', 'fles', 'gans', 'glas', 'hart', 'hek', 'hoed', 'iglo',
  'jurk', 'kaas', 'kers', 'kip', 'kist', 'koek', 'krab', 'laars', 'mes', 'mos', 'mug', 'nest',
  'oog', 'ooievaar', 'peer', 'pet', 'pot', 'rat', 'ring', 'rots', 'slak', 'sok', 'tak', 'tulp',
  'vaas', 'veer', 'wiel', 'wind', 'worm', 'zak', 'zeep', 'zij',
].slice(0, 128);

// Persoonlijke code: drie willekeurige woorden plus een getal, bijvoorbeeld "tijger-melk-bal-4821".
function generateCode() {
  const r = crypto.getRandomValues(new Uint8Array(3));
  const n = crypto.getRandomValues(new Uint16Array(1))[0] % 10000;
  const words = Array.from(r).map((b) => CODE_WORDS[b & 127]);
  return `${words.join('-')}-${String(n).padStart(4, '0')}`;
}

// Geeft { v, salt, iv, ct, publishedAt } terug (alle bytes base64).
async function encryptJson(obj, code) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await shareDeriveKey(code, salt);
  const plain = new TextEncoder().encode(JSON.stringify(obj));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain);
  return { v: 1, salt: bytesToB64(salt), iv: bytesToB64(iv), ct: bytesToB64(ct), publishedAt: new Date().toISOString() };
}

// Gooit een Error met message 'wrong-code' als de code niet klopt.
async function decryptJson(file, code) {
  if (!file || file.v !== 1) throw new Error('bad-file');
  const key = await shareDeriveKey(code, b64ToBytes(file.salt));
  let plain;
  try {
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64ToBytes(file.iv) }, key, b64ToBytes(file.ct));
  } catch (e) {
    throw new Error('wrong-code');
  }
  return JSON.parse(new TextDecoder().decode(plain));
}
