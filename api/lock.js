import { handleLock, json } from '../server/auth.js'

export default function handler(req, res) {
  if (req.method !== 'POST') {
    json(res, 405, { error: 'method_not_allowed' })
    return
  }
  handleLock(req, res)
}
