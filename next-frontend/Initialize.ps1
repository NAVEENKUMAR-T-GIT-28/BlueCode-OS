$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
function Check($Step) { if ($LASTEXITCODE -ne 0) { throw "$Step failed: $LASTEXITCODE" } }
if (Test-Path .git) { throw 'Expected a fresh repository directory.' }
if ([int](node -p "process.versions.node.split('.')[0]") -lt 22) { throw 'Node 22 or newer required.' }
function Stable($Name) {
    $v = npm view "$Name@latest" version --json | ConvertFrom-Json
    Check "Registry $Name"
    if ($v -notmatch '^\d+\.\d+\.\d+$') { throw "Nonstable version: $Name $v" }
    return $v
}
$n = Stable 'next'; $r = Stable 'react'; $d = Stable 'react-dom'; $t = Stable 'tailwindcss'; $p = Stable '@tailwindcss/postcss'
if ($r -ne $d -or $t -notmatch '^4\.' -or $p -notmatch '^4\.') { throw 'Unexpected framework compatibility; inspect versions.' }
npm view "next@$n" engines peerDependencies --json
Check 'Next metadata'
npm install --save-exact "next@$n" "react@$r" "react-dom@$d"
Check 'Framework install'
npm install --save-dev --save-exact "tailwindcss@$t" "@tailwindcss/postcss@$p"
Check 'CSS install'
npm test
Check 'Tests'
npm run build
Check 'Build'
npm audit
Check 'Audit'
git init -b main
Check 'Git init'
git add -- .
Check 'Git add'
git diff --cached --check
Check 'Git diff'
git commit -m "NX-01: establish passive Next.js foundation and design tokens"
Check 'Git commit'
git log -1 --oneline
git status --short
