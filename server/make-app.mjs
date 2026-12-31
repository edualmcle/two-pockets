// Creates "Two Pockets.app" for macOS.
// It has to be a real app program (an AppleScript applet), not a shell script in an app folder:
// macOS would then ask about /bin/zsh, and access given to Two Pockets would have no effect.
// It stays open while the server runs, so the server keeps using the access given to the app.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = fileURLToPath(import.meta.url)
const root = join(dirname(here), '..')
const app = join(root, 'Two Pockets.app')
const res = join(app, 'Contents', 'Resources')
const port = process.env.TWO_POCKETS_PORT ?? 4747
const version = createHash('sha256').update(readFileSync(here)).update(String(port)).digest('hex')
// Rebuilding changes the signature, and macOS would ask for access again. Only do it when needed.
if (existsSync(join(res, 'version')) && readFileSync(join(res, 'version'), 'utf8') === version) {
  console.log('"Two Pockets.app" is up to date.')
  process.exit(0)
}

const tmp = mkdtempSync(join(tmpdir(), 'two-pockets-'))
const run = (cmd, ...args) => execFileSync(cmd, args, { stdio: ['ignore', 'ignore', 'pipe'] })

writeFileSync(join(tmp, 'app.applescript'), `
on openTwoPockets()
	set me_ to POSIX path of (path to me)
	set root to do shell script "dirname " & quoted form of me_
	try
		do shell script "cat " & quoted form of (root & "/server/server.mjs") & " > /dev/null"
	on error
		display alert "Two Pockets needs access to its folder" message "Open System Settings, Privacy & Security, Files & Folders, and turn on Documents for Two Pockets. Then open it again."
		quit
		return
	end try
	try
		do shell script "/bin/zsh " & quoted form of (me_ & "Contents/Resources/start.sh") & " " & quoted form of root
	on error
		display alert "Two Pockets could not start" message "Details are in data/server.log in the two-pockets folder."
		quit
	end try
end openTwoPockets

on run
	openTwoPockets()
end run

on reopen
	openTwoPockets()
end reopen

on idle
	return 3600
end idle

on quit
	try
		do shell script "curl -s -m 3 -X POST -H 'X-Two-Pockets: 1' -d '{}' http://localhost:${port}/two-pockets/api/quit"
	end try
	continue quit
end quit
`)
rmSync(app, { recursive: true, force: true })
run('osacompile', '-s', '-o', app, join(tmp, 'app.applescript'))

writeFileSync(join(res, 'start.sh'), `# Starts the local server if needed, then opens the app in the default browser.
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
url="http://localhost:${port}/two-pockets/"
up() { curl -sf -m 2 -H 'X-Two-Pockets: 1' "\${url}api/ping" | grep -q two-pockets }
if ! up; then
  mkdir -p "$1/data" && cd "$1" || exit 1
  nohup node server/server.mjs < /dev/null >> "$1/data/server.log" 2>&1 &!
  for i in {1..60}; do up && break; sleep 0.25; done
fi
up && open "$url"
`)
writeFileSync(join(res, 'version'), version)

const set = join(tmp, 'icon.iconset')
mkdirSync(set)
for (const s of [16, 32, 128, 256, 512])
  for (const x of [1, 2])
    run('sips', '-s', 'format', 'png', '-z', String(s * x), String(s * x), join(root, 'public', 'icon-512.png'), '--out', join(set, `icon_${s}x${s}${x === 2 ? '@2x' : ''}.png`))
run('iconutil', '-c', 'icns', set, '-o', join(res, 'icon.icns'))

const plist = join(app, 'Contents', 'Info.plist')
const put = (key, value) => run('plutil', '-replace', key, '-string', value, plist)
put('CFBundleName', 'Two Pockets')
put('CFBundleIdentifier', 'io.github.two-pockets.mac')
put('CFBundleIconFile', 'icon')
put('CFBundleShortVersionString', '1.2')
put('NSDocumentsFolderUsageDescription', 'Two Pockets keeps your data in its own folder in Documents.')
// The applet's own icon would win over ours.
try { run('plutil', '-remove', 'CFBundleIconName', plist) } catch {}
rmSync(join(res, 'Assets.car'), { force: true })
rmSync(join(res, 'applet.icns'), { force: true })
run('codesign', '--force', '-s', '-', app)
rmSync(tmp, { recursive: true })
console.log('Created "Two Pockets.app".')
