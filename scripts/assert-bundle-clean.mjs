import fs from 'node:fs'
import path from 'node:path'

const dist = path.resolve('dist')
const leaks = [
  "Powell's Books",
  '57th Ave',
  'Annon',
  'Cameron',
  'Katie',
  '1aVHBplC1_renP-1SJLmqurNdSD_ZEp78',
  'West Linn',
  'Timberline',
  'Maintain Weight',
  'Monarch',
  '1% Home Maintenance',
  'Kid-proof Summer',
  'Ramit',
]

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    return entry.isDirectory() ? walk(full) : [full]
  })
}

const hits = []
for (const file of walk(dist)) {
  if (!/\.(js|css|html|svg|json|map)$/.test(file)) continue
  const text = fs.readFileSync(file, 'utf8')
  for (const leak of leaks) {
    if (text.includes(leak)) hits.push(`${path.relative(dist, file)} contains ${leak}`)
  }
}

if (hits.length) {
  console.error('Board data leaked into the public client build:')
  for (const hit of hits) console.error(`- ${hit}`)
  process.exit(1)
}

console.log('Public client build contains no Mission Control board data.')
