// npm run report:decisions -- 24 [exclusive end as ISO timestamp]
// Same read-only database source as the admin traffic report. No raw event output.
import { createRequire } from 'node:module'
import { report } from './translator-report.mjs'
const hours = Number(process.argv[2] || 24)
const end = process.argv[3] ? Date.parse(process.argv[3]) : Date.now()
if (!Number.isFinite(hours) || hours <= 0 || hours > 48 || !Number.isFinite(end)) throw Error('Expected 0 < hours <= 48 and an optional ISO timestamp')
const from = end - Math.round(hours * 3600000)
const require = createRequire(import.meta.url)
require('@next/env').loadEnvConfig(process.cwd())
const admin = require('firebase-admin')
const env = process.env
const credential = admin.credential.cert({
  projectId: env.FIREBASE_ADMIN_PROJECT_ID, clientEmail: env.FIREBASE_ADMIN_CLIENT_EMAIL,
  privateKey: env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, '\n'),
})
const db = admin.initializeApp({credential}).firestore()
try {
  const events = []
  const query = db.collection('traffic_events').where('ts','>=',new Date(from)).where('ts','<',new Date(end))
    .orderBy('ts').select('ts','type','visitor','device','props').limit(2000)
  let cursor
  do {
    const page = await (cursor ? query.startAfter(cursor) : query).get()
    for (const doc of page.docs) {
      const row = doc.data()
      events.push({ type:row.type, visitor:row.visitor, device:row.device, props:row.props ?? {}, at:row.ts.toMillis() })
    }
    cursor = page.size === 2000 ? page.docs.at(-1) : null
  } while (cursor)
  console.log(JSON.stringify({from:new Date(from).toISOString(), until:new Date(end).toISOString(), ...report(events,end)},null,2))
} finally {
  await db.terminate()
}
