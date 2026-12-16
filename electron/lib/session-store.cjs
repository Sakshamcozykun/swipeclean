const path = require('node:path')
const fsp = require('node:fs/promises')

const MAX_SESSION_BYTES = 4 * 1024 * 1024

/**
 * Persists the in-progress sprint so a crash or a closed window does not lose
 * the user's marks. Writes are serialised through a promise chain: two saves
 * in the same tick would otherwise race on the temp file.
 */
function createSessionStore({ getUserDataPath }) {
  let writeChain = Promise.resolve()

  function sessionFilePath() {
    return path.join(getUserDataPath(), 'active-session.json')
  }

  function normalizeSavedQueue(rawQueue) {
    if (!Array.isArray(rawQueue)) return []
    return rawQueue.filter(
      (file) =>
        file &&
        typeof file === 'object' &&
        typeof file.path === 'string' &&
        typeof file.name === 'string' &&
        Number.isFinite(Number(file.size)) &&
        Number.isFinite(Number(file.modifiedAt)),
    )
  }

  function normalizeSavedDecisions(rawDecisions, length) {
    if (!Array.isArray(rawDecisions)) return []
    return rawDecisions
      .slice(0, length)
      .map((decision) => (decision === 'trash' ? 'trash' : decision === 'keep' ? 'keep' : null))
  }

  function queueFromSaved(rawQueue) {
    return normalizeSavedQueue(rawQueue).map((file) => ({
      ...file,
      isFolder: Boolean(file.isFolder),
    }))
  }

  function write(payload) {
    const filePath = sessionFilePath()
    writeChain = writeChain
      .catch(() => {})
      .then(async () => {
        try {
          await fsp.mkdir(path.dirname(filePath), { recursive: true })
          const tempPath = `${filePath}.tmp`
          await fsp.writeFile(tempPath, JSON.stringify(payload), 'utf8')
          await fsp.rename(tempPath, filePath)
        } catch (error) {
          console.error('Could not persist the sprint session:', error)
        }
      })
    return writeChain
  }

  /** Reads and parses the saved session. Throws when it is unreadable. */
  async function read() {
    const raw = await fsp.readFile(sessionFilePath(), 'utf8')
    if (raw.length > MAX_SESSION_BYTES) throw new Error('Session file is too large.')
    return JSON.parse(raw)
  }

  async function remove() {
    await fsp.rm(sessionFilePath(), { force: true })
  }

  /** Resolves once every queued write has settled. */
  function wait() {
    return writeChain.catch(() => {})
  }

  return {
    sessionFilePath,
    normalizeSavedQueue,
    normalizeSavedDecisions,
    queueFromSaved,
    write,
    read,
    remove,
    wait,
  }
}

module.exports = { createSessionStore, MAX_SESSION_BYTES }
