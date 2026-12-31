const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

function secureAvailable(storage) {
  if (!storage.isEncryptionAvailable()) return false;
  try { return typeof storage.getSelectedStorageBackend !== "function" || storage.getSelectedStorageBackend() !== "basic_text"; }
  catch { return process.platform !== "linux"; }
}
function credentialPath(dir) { return path.join(dir, "openai-connection.json"); }
function validKey(key) { return typeof key === "string" && /^sk-[A-Za-z0-9_-]{16,500}$/.test(key.trim()); }
function saveConnection(dir, storage, key, autoReview = false) {
  if (!validKey(key) || !secureAvailable(storage)) throw new Error("A valid OpenAI project key and OS secure storage are required.");
  writeConfig(dir, { enabled: true, autoModel: "gpt-6.3-astra", encrypted: storage.encryptString(key.trim()).toString("base64"), autoSince: autoReview === true ? new Date().toISOString() : "" });
}
function disableConnection(dir) { writeConfig(dir, { enabled: false }); }
function writeConfig(dir, data) {
  fs.mkdirSync(dir, { recursive: true });
  const target = credentialPath(dir), temp = target + "." + crypto.randomUUID() + ".tmp";
  try {
    fs.writeFileSync(temp, JSON.stringify(data), { mode: 0o600 });
    fs.renameSync(temp, target);
  } finally { fs.rmSync(temp, { force: true }); }
}
function connectionEnv(dir, storage) {
  try {
    const data = JSON.parse(fs.readFileSync(credentialPath(dir), "utf8"));
    if (data.enabled === true && typeof data.encrypted === "string" && secureAvailable(storage)) {
      const key = storage.decryptString(Buffer.from(data.encrypted, "base64"));
      if (validKey(key)) return { FORTIFIED_AI_ENABLED: "true", OPENAI_API_KEY: key.trim(), FORTIFIED_AI_AUTO_SINCE: data.autoModel === "gpt-6.3-astra" && typeof data.autoSince === "string" ? data.autoSince : "" };
    }
    return { FORTIFIED_AI_ENABLED: "false", OPENAI_API_KEY: "", FORTIFIED_AI_AUTO_SINCE: "" };
  } catch (error) {
    if (error?.code === "ENOENT") return {};
    return { FORTIFIED_AI_ENABLED: "false", OPENAI_API_KEY: "", FORTIFIED_AI_AUTO_SINCE: "" };
  }
}
module.exports = { secureAvailable, validKey, saveConnection, disableConnection, connectionEnv };
