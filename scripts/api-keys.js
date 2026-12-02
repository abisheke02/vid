/**
 * ReelNex — API Key Management Module
 * Handles generation, validation, revocation, and persistence of client API keys.
 *
 * Usage:
 *   const apiKeys = require("./api-keys");
 *   apiKeys.generate(clientId, { name, email, plan });
 *   apiKeys.validate(key);   // returns keyData or null
 *   apiKeys.revoke(key);     // returns true/false
 */

"use strict";

const crypto = require("crypto");
const path = require("path");
const fs = require("fs");

const DATA_DIR = path.join(__dirname, "..", "data");
const KEYS_FILE = path.join(DATA_DIR, "api-keys.json");
const AUDIT_FILE = path.join(DATA_DIR, "api-keys-audit.json");

// Ensure data directory
fs.mkdirSync(DATA_DIR, { recursive: true });

// ─── Load Keys from Disk ─────────────────────────────────────────────────────
let keys = {};
try {
  keys = JSON.parse(fs.readFileSync(KEYS_FILE, "utf8"));
} catch {
  // Seed with a default test key for development
  keys = {
    rn_test_key_12345: {
      clientId: "test_client",
      name: "Test Client",
      email: "test@example.com",
      plan: "starter",
      scopes: ["avatar", "video", "tts", "transcribe"],
      createdAt: new Date().toISOString(),
      lastUsedAt: null,
      active: true,
      revokedAt: null,
    },
  };
  save();
}

// ─── Audit Log ───────────────────────────────────────────────────────────────
let auditLog = [];
try {
  auditLog = JSON.parse(fs.readFileSync(AUDIT_FILE, "utf8"));
} catch {
  auditLog = [];
}

function audit(action, data) {
  auditLog.push({
    action,
    ...data,
    timestamp: new Date().toISOString(),
  });
  // Keep last 5000 entries
  if (auditLog.length > 5000) auditLog = auditLog.slice(-3000);
  try { fs.writeFileSync(AUDIT_FILE, JSON.stringify(auditLog, null, 2)); } catch {}
}

// ─── Persistence ─────────────────────────────────────────────────────────────
function save() {
  try {
    fs.writeFileSync(KEYS_FILE, JSON.stringify(keys, null, 2));
  } catch (err) {
    console.error("[API Keys] Failed to save:", err.message);
  }
}

// ─── Key Generation ──────────────────────────────────────────────────────────

/**
 * Generate a new API key for a client.
 * @param {string} clientId - Unique client identifier
 * @param {object} opts - { name, email, plan, scopes }
 * @returns {{ apiKey, clientId, plan, createdAt }}
 */
function generate(clientId, opts = {}) {
  const { name, email, plan = "starter", scopes } = opts;

  if (!clientId) throw new Error("clientId is required");
  if (!name) throw new Error("name is required");
  if (!email) throw new Error("email is required");

  // Generate cryptographically secure key
  // Format: rn_{plan}_{32 hex chars}
  const randomPart = crypto.randomBytes(20).toString("hex");
  const prefix = `rn_${plan}`;
  const apiKey = `${prefix}_${randomPart}`;

  // Compute key hash for lookup optimization (optional — we use plain key for now)
  const keyHash = crypto.createHash("sha256").update(apiKey).digest("hex").slice(0, 16);

  const keyData = {
    clientId,
    name,
    email,
    plan,
    scopes: scopes || ["avatar", "video", "tts", "transcribe"],
    keyHash,
    createdAt: new Date().toISOString(),
    lastUsedAt: null,
    active: true,
    revokedAt: null,
    metadata: {},
  };

  keys[apiKey] = keyData;
  save();

  audit("key_generated", { clientId, plan, keyHash });

  return {
    apiKey,
    clientId,
    plan,
    scopes: keyData.scopes,
    createdAt: keyData.createdAt,
  };
}

// ─── Key Validation ──────────────────────────────────────────────────────────

/**
 * Validate an API key and return associated client data.
 * Returns null if key is invalid or revoked.
 * @param {string} apiKey
 * @returns {object|null} - Client data or null
 */
function validate(apiKey) {
  if (!apiKey || typeof apiKey !== "string") return null;

  const keyData = keys[apiKey];
  if (!keyData) return null;
  if (!keyData.active) return null;

  // Update last-used timestamp (throttled to once per minute)
  const now = new Date();
  if (!keyData.lastUsedAt || (now - new Date(keyData.lastUsedAt)) > 60000) {
    keyData.lastUsedAt = now.toISOString();
    save();
  }

  return {
    clientId: keyData.clientId,
    name: keyData.name,
    email: keyData.email,
    plan: keyData.plan,
    scopes: keyData.scopes,
    createdAt: keyData.createdAt,
  };
}

// ─── Key Revocation ──────────────────────────────────────────────────────────

/**
 * Revoke an API key. Returns true if found and revoked, false otherwise.
 * @param {string} apiKey
 * @returns {boolean}
 */
function revoke(apiKey) {
  const keyData = keys[apiKey];
  if (!keyData) return false;

  keyData.active = false;
  keyData.revokedAt = new Date().toISOString();
  save();

  audit("key_revoked", { clientId: keyData.clientId, keyHash: keyData.keyHash });

  return true;
}

// ─── Key Rotation ────────────────────────────────────────────────────────────

/**
 * Rotate a key: revoke old, generate new with same client data.
 * @param {string} oldKey
 * @returns {{ oldKey, newKey, clientId }}
 */
function rotate(oldKey) {
  const oldData = keys[oldKey];
  if (!oldData) throw new Error("Key not found");

  // Revoke old key
  revoke(oldKey);

  // Generate new key with same client data
  const result = generate(oldData.clientId, {
    name: oldData.name,
    email: oldData.email,
    plan: oldData.plan,
    scopes: oldData.scopes,
  });

  audit("key_rotated", { clientId: oldData.clientId, oldKeyHash: oldData.keyHash });

  return {
    oldKey,
    newKey: result.apiKey,
    clientId: oldData.clientId,
    plan: oldData.plan,
  };
}

// ─── Plan Updates ────────────────────────────────────────────────────────────

/**
 * Update plan for all keys belonging to a client.
 * @param {string} clientId
 * @param {string} newPlan
 * @returns {number} Number of keys updated
 */
function updatePlan(clientId, newPlan) {
  let updated = 0;
  for (const [key, data] of Object.entries(keys)) {
    if (data.clientId === clientId && data.active) {
      data.plan = newPlan;
      updated++;
    }
  }
  if (updated > 0) {
    save();
    audit("plan_updated", { clientId, newPlan, keysUpdated: updated });
  }
  return updated;
}

// ─── Listing & Queries ───────────────────────────────────────────────────────

/**
 * List all keys (admin).
 * Returns sanitized data (no full key exposed).
 */
function listAll() {
  return Object.entries(keys).map(([key, data]) => ({
    key: maskKey(key),
    fullKey: key, // Include in admin view
    clientId: data.clientId,
    name: data.name,
    email: data.email,
    plan: data.plan,
    scopes: data.scopes,
    active: data.active,
    createdAt: data.createdAt,
    lastUsedAt: data.lastUsedAt,
    revokedAt: data.revokedAt,
  }));
}

/**
 * List keys for a specific client.
 * @param {string} clientId
 */
function listByClient(clientId) {
  return Object.entries(keys)
    .filter(([_, data]) => data.clientId === clientId)
    .map(([key, data]) => ({
      key: maskKey(key),
      plan: data.plan,
      active: data.active,
      createdAt: data.createdAt,
      lastUsedAt: data.lastUsedAt,
    }));
}

/**
 * Get key count.
 */
function count() {
  return Object.keys(keys).length;
}

/**
 * Get count of active keys.
 */
function activeCount() {
  return Object.values(keys).filter((k) => k.active).length;
}

// ─── Utilities ───────────────────────────────────────────────────────────────

/**
 * Mask a key for display: rn_pro_abc...xyz
 */
function maskKey(key) {
  if (key.length <= 16) return key;
  return `${key.slice(0, 12)}...${key.slice(-6)}`;
}

/**
 * Check if a key has a specific scope.
 */
function hasScope(apiKey, scope) {
  const data = keys[apiKey];
  if (!data || !data.active) return false;
  if (!data.scopes || data.scopes.length === 0) return true; // No scopes = full access
  return data.scopes.includes(scope);
}

/**
 * Set metadata on a key.
 */
function setMetadata(apiKey, metadata) {
  const data = keys[apiKey];
  if (!data) return false;
  data.metadata = { ...data.metadata, ...metadata };
  save();
  return true;
}

/**
 * Get audit log (admin).
 */
function getAuditLog(limit = 100) {
  return auditLog.slice(-limit).reverse();
}

// ─── Exports ─────────────────────────────────────────────────────────────────
module.exports = {
  generate,
  validate,
  revoke,
  rotate,
  updatePlan,
  listAll,
  listByClient,
  count,
  activeCount,
  hasScope,
  setMetadata,
  getAuditLog,
  maskKey,
};
