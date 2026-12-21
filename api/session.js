import { handleSession, json } from '../server/auth.js'

export default function handler(req, res) {
  if (req.method !== 'GET') {
    json(res, 405, { error: 'method_not_allowed' })
    return
  }
  handleSession(req, res)
}
