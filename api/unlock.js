import { handleUnlock, json } from '../server/auth.js'

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    json(res, 405, { error: 'method_not_allowed' })
    return
  }
  await handleUnlock(req, res)
}
