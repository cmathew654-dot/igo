// Detached e2e runner: build, then Playwright. Output streams live to qa/out/e2e.log; qa/out/e2e.done gets the exit status.
// Launch: powershell -NoProfile -Command "(Start-Process node -ArgumentList 'qa/run-e2e.mjs' -WorkingDirectory 'C:\Users\Cyril\Projects\igo' -WindowStyle Hidden -PassThru).Id"
// Extra args pass through to playwright test (e.g. node qa/run-e2e.mjs --project=desktop).
import { spawn, spawnSync } from 'node:child_process'
import { appendFileSync, closeSync, mkdirSync, openSync, rmSync, writeFileSync } from 'node:fs'
import { preview } from 'vite'

const OUT = 'qa/out'
const LOG = `${OUT}/e2e.log`
mkdirSync(OUT, { recursive: true })
rmSync(`${OUT}/e2e.done`, { force: true })
writeFileSync(LOG, `e2e run ${new Date().toISOString()}\n`)

const logFd = (cmd) => {
  appendFileSync(LOG, `\n$ ${cmd}\n`)
  return openSync(LOG, 'a')
}

let fd = logFd('pnpm build')
let status = spawnSync('pnpm build', { shell: true, stdio: ['ignore', fd, fd] }).status ?? 1
closeSync(fd)

if (status === 0) {
  // Vite 8's CLI refuses a second preview of this project while Cyril's 5199 server runs, so serve in-process
  // as qa/shot.mjs does; Playwright's webServer reuses it (reuseExistingServer outside CI). Async spawn keeps it serving.
  const server = await preview({ preview: { port: 4317, strictPort: true }, logLevel: 'error' })
  const cmd = `pnpm exec playwright test ${process.argv.slice(2).join(' ')}`.trim()
  fd = logFd(cmd)
  status = await new Promise((done) => spawn(cmd, { shell: true, stdio: ['ignore', fd, fd] }).on('exit', (c) => done(c ?? 1)))
  closeSync(fd)
  await server.close()
}
appendFileSync(LOG, `\nexit ${status}\n`)
writeFileSync(`${OUT}/e2e.done`, String(status))
process.exit(status)
