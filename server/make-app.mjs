// Creates "Two Pockets.app", a double-click launcher for macOS.
import { execFileSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const app = join(root, 'Two Pockets.app', 'Contents')
mkdirSync(join(app, 'MacOS'), { recursive: true })
mkdirSync(join(app, 'Resources'), { recursive: true })

writeFileSync(join(app, 'Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>Two Pockets</string>
<key>CFBundleIdentifier</key><string>io.github.two-pockets</string>
<key>CFBundleExecutable</key><string>two-pockets</string>
<key>CFBundleIconFile</key><string>icon</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>1.1</string>
<key>LSUIElement</key><true/>
<key>NSDocumentsFolderUsageDescription</key><string>Two Pockets keeps your data in its own folder in Documents.</string>
</dict></plist>
`)
const script = join(app, 'MacOS', 'two-pockets')
writeFileSync(script, `#!/bin/zsh
# Starts the local server if needed, then opens the app in the default browser.
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
root="\${0:A:h:h:h:h}"
url="http://localhost:${process.env.TWO_POCKETS_PORT ?? 4747}/two-pockets/"
up() { curl -sf -m 2 -H 'X-Two-Pockets: 1' "\${url}api/ping" | grep -q two-pockets }
alert() { osascript -e "display alert \\"$1\\" message \\"$2\\"" }
if ! up; then
  # The first read waits here until macOS has asked for access to the Documents folder.
  if ! cat "$root/server/server.mjs" > /dev/null 2>&1; then
    alert "Two Pockets needs access to its folder" "Open System Settings, Privacy & Security, Files & Folders, and turn on Documents for Two Pockets. Then open it again."
    exit 1
  fi
  mkdir -p "$root/data"
  cd "$root" && nohup node server/server.mjs >> "$root/data/server.log" 2>&1 &!
  for i in {1..40}; do up && break; sleep 0.25; done
fi
if up; then open "$url"
else alert "Two Pockets could not start" "Details are in data/server.log in the two-pockets folder."
fi
`)
chmodSync(script, 0o755)

const set = join(mkdtempSync(join(tmpdir(), 'icon-')), 'icon.iconset')
mkdirSync(set)
for (const s of [16, 32, 128, 256, 512])
  for (const x of [1, 2])
    execFileSync('sips', ['-s', 'format', 'png', '-z', String(s * x), String(s * x), join(root, 'public', 'icon-512.png'), '--out', join(set, `icon_${s}x${s}${x === 2 ? '@2x' : ''}.png`)], { stdio: 'ignore' })
execFileSync('iconutil', ['-c', 'icns', set, '-o', join(app, 'Resources', 'icon.icns')])
rmSync(dirname(set), { recursive: true })
// A local signature lets macOS remember the access you give it.
execFileSync('codesign', ['--force', '-s', '-', join(root, 'Two Pockets.app')], { stdio: 'ignore' })
console.log('Created "Two Pockets.app".')
