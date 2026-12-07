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
