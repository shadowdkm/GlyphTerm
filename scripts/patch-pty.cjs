/**
 * Patches @homebridge/node-pty-prebuilt-multiarch so its ConPTY console-list
 * agent can't crash. Under Electron's GUI process the agent's
 * `getConsoleProcessList()` throws "AttachConsole failed", killing the forked
 * agent and spamming stderr on every PTY kill (and destabilizing the dev
 * server). We wrap it in try/catch and fall back to the shell PID — exactly
 * what node-pty's own 5s timeout fallback does — so behavior is unchanged.
 *
 * Idempotent. Run automatically before dev/build (see package.json pre-scripts);
 * safe to run when the package isn't installed yet.
 */
const fs = require('fs')
const path = require('path')

const file = path.join(
  __dirname,
  '..',
  'node_modules',
  '@homebridge',
  'node-pty-prebuilt-multiarch',
  'lib',
  'conpty_console_list_agent.js'
)

const ORIGINAL = 'var consoleProcessList = getConsoleProcessList(shellPid);'
const PATCHED =
  '/* GLYPHTERM_PATCHED */ var consoleProcessList = [shellPid]; ' +
  'try { consoleProcessList = getConsoleProcessList(shellPid); } catch (e) {}'

try {
  let src = fs.readFileSync(file, 'utf8')
  if (src.includes('GLYPHTERM_PATCHED')) return
  if (!src.includes(ORIGINAL)) {
    console.warn('patch-pty: target line not found; skipping (node-pty may have changed)')
    return
  }
  fs.writeFileSync(file, src.replace(ORIGINAL, PATCHED))
  console.log('patch-pty: hardened conpty_console_list_agent.js against AttachConsole crash')
} catch (err) {
  // Package not installed yet, or unreadable — nothing to do.
  if (err && err.code !== 'ENOENT') console.warn('patch-pty:', err.message)
}
