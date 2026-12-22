import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const buildFiles = new Set([
  'eslint.config.mjs', 'next.config.ts', 'package-lock.json', 'package.json',
  'postcss.config.js', 'sentry.client.config.ts', 'sentry.server.config.ts',
  'tailwind.config.js', 'tsconfig.json', 'vercel.json',
])
const candidates = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], {
  cwd: root, encoding: 'utf8',
}).split('\0').filter(Boolean)
const files = [...new Set(candidates)].filter(file => {
  const runtimeFile = file.startsWith('src/') || file.startsWith('public/')
  if (!buildFiles.has(file) && !runtimeFile) return false
  if (file === 'src/i18n/README.md' || file.endsWith('.bak')) return false
  const path = resolve(root, file)
  return existsSync(path) && statSync(path).isFile()
}).sort()

for (const required of buildFiles) {
  if (!files.includes(required)) throw new Error(`Missing production build file: ${required}`)
}

if (process.argv.includes('--dry-run')) {
  console.log(JSON.stringify(files, null, 2))
  process.exit(0)
}

const tempRoot = realpathSync(tmpdir())
const staging = mkdtempSync(join(tempRoot, 'subtitlebot-production-'))
const scope = 'spdvprs-projects'

function vercel(args) {
  const result = spawnSync('npx', ['--yes', 'vercel@69.5.1', ...args], {
    // inspect --json includes every generated route and exceeds Node's default 1 MiB.
    maxBuffer: 32 * 1024 * 1024,
    cwd: args[0] === 'deploy' ? staging : root,
    encoding: 'utf8', stdio: ['inherit', 'pipe', 'inherit'], shell: process.platform === 'win32',
  })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(`Vercel ${args[0]} failed: ${result.stdout}`)
  return JSON.parse(result.stdout)
}

function activeDeployment() {
  return vercel(['inspect', 'https://www.subtitlebot.com', '--scope', scope, '--json']).id
}

try {
  for (const file of files) {
    const destination = join(staging, file)
    mkdirSync(dirname(destination), { recursive: true })
    copyFileSync(join(root, file), destination)
  }
  console.log(`Deploying ${files.length} source files to spdvprs-projects/subtitle.`)
  const previous = activeDeployment()
  const { deployment } = vercel(['deploy', '--prod', '--project', 'subtitle', '--scope', scope, '--yes', '--json'])
  if (deployment.readyState !== 'READY' || !/^dpl_[A-Za-z0-9]+$/.test(deployment.id)) {
    throw new Error('Production deployment is not ready')
  }
  const live = activeDeployment()
  if (live !== deployment.id) {
    if (live !== previous) throw new Error('Another deployment became active during this release')
    // A previous rollback can leave newly built production deployments staged.
    vercel(['promote', deployment.id, '--scope', scope, '--yes', '--json'])
    if (activeDeployment() !== deployment.id) throw new Error('Production domain has not switched to this deployment')
  }
  console.log(`Production ready: https://www.subtitlebot.com (${deployment.id})`)
} finally {
  const stagingPath = realpathSync(staging)
  const relativePath = relative(tempRoot, stagingPath)
  if (relativePath.startsWith('subtitlebot-production-') && !relativePath.includes(sep)) {
    try {
      rmSync(stagingPath, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
    } catch (error) {
      console.warn(`Could not clean temporary staging directory ${stagingPath}: ${error.message}`)
    }
  }
}
