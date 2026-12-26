// Explicit one-time setup only. Never print the tenant key.
import { existsSync, writeFileSync } from 'node:fs'
import { sandbox } from './core/common.js'
if (existsSync('.env') || process.env.TMS_KEY)
  throw Error('Existing .env or key detected. No tenant was created.')
const response = await fetch(sandbox + '/v1/sandbox/tenants', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ name: process.argv[2] || 'Dellivery NDR pilot' }),
  signal: AbortSignal.timeout(30000),
  redirect: 'error',
})
if (!response.ok)
  throw Error(
    'Sandbox provisioning returned HTTP ' +
      response.status +
      '. Replay mode is still available.',
  )
const data = await response.json()
const key = data.api_key || data.key || data.token || data.data?.api_key
if (typeof key !== 'string' || !/^[A-Za-z0-9_.=-]+$/.test(key))
  throw Error('Unexpected key response. Check the sandbox contract.')
writeFileSync('.env', 'TMS_KEY=' + key + '\n', { mode: 0o600, flag: 'wx' })
console.log(
  'Saved sandbox access in .env. Start with node --env-file=.env server.mjs',
)
