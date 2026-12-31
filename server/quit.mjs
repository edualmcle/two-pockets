// Stops the running server so the next start uses the new version.
await fetch(`http://localhost:${process.env.TWO_POCKETS_PORT ?? 4747}/two-pockets/api/quit`, { method: 'POST', headers: { 'X-Two-Pockets': '1' }, body: '{}' }).catch(() => {})
console.log('Done. Open Two Pockets again to use the new version.')
