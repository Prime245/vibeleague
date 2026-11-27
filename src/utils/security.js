const crypto = require('crypto');

/**
 * Built-in password hashing and JWT utility (NFR-02, NFR-06)
 * Uses bcryptjs/jsonwebtoken if installed in node_modules, or falls back seamlessly
 * to Node's native crypto (scrypt / PBKDF2 + HMAC-SHA256 JWT) so the project runs
 * even before npm install or offline.
 */
let bcrypt = null;
let jwt = null;

try {
  bcrypt = require('bcryptjs');
} catch (_) {
  bcrypt = null;
}

try {
  jwt = require('jsonwebtoken');
} catch (_) {
  jwt = null;
}

const JWT_SECRET = process.env.JWT_SECRET || 'vibeleague_bscs5b_jwt_super_secret_key_2026';

function hashPassword(plainPassword) {
  if (bcrypt) {
    return bcrypt.hashSync(plainPassword, 10);
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.pbkdf2Sync(plainPassword, salt, 10000, 64, 'sha512').toString('hex');
  return `pbkdf2$${salt}$${derived}`;
}

function verifyPassword(plainPassword, storedHash) {
  if (!storedHash) return false;
  if (storedHash.startsWith('pbkdf2$')) {
    const [, salt, originalHash] = storedHash.split('$');
    const derived = crypto.pbkdf2Sync(plainPassword, salt, 10000, 64, 'sha512').toString('hex');
    return crypto.timingSafeEqual(Buffer.from(originalHash, 'hex'), Buffer.from(derived, 'hex'));
  }
  if (bcrypt) {
    return bcrypt.compareSync(plainPassword, storedHash);
  }
  return false;
}

function base64UrlEncode(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(input) {
  let str = input.replace(/-/g, '+').replace(/_/g, '/');
  while (str.length % 4) str += '=';
  return Buffer.from(str, 'base64').toString('utf8');
}

function signToken(payload) {
  if (jwt) {
    return jwt.sign(payload, JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '7d' });
  }
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const exp = Math.floor(Date.now() / 1000) + 7 * 24 * 3600;
  const body = base64UrlEncode(JSON.stringify({ ...payload, exp }));
  const signature = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`${header}.${body}`)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
  return `${header}.${body}.${signature}`;
}

function verifyToken(token) {
  if (jwt) {
    return jwt.verify(token, JWT_SECRET);
  }
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('Invalid JWT format');
  const [header, body, signature] = parts;
  const expectedSig = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`${header}.${body}`)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
  if (signature !== expectedSig) throw new Error('Invalid JWT signature');
  const decoded = JSON.parse(base64UrlDecode(body));
  if (decoded.exp && decoded.exp < Math.floor(Date.now() / 1000)) {
    throw new Error('JWT token expired');
  }
  return decoded;
}

function generateId() {
  return crypto.randomUUID();
}

module.exports = {
  hashPassword,
  verifyPassword,
  signToken,
  verifyToken,
  generateId
};
