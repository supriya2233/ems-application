import { AsyncLocalStorage } from 'node:async_hooks'
import mongoose from 'mongoose'

/*
 * inTransaction(async () => { …several writes… })
 *
 * All-or-nothing saves for actions that write several records (a hire,
 * a CSV import, a salary change with its payslips, a leave decision
 * with its attendance, finishing an offboarding).
 *
 *  - On a replica set (MongoDB Atlas, or a local `mongod --replSet`) the
 *    writes run in one transaction: if anything fails, none of them stay.
 *    Mongoose attaches the transaction to every query inside the block,
 *    so the code inside needs no `session` arguments.
 *  - On a single plain `mongod` there are no transactions: the block runs
 *    as before, and the hand-written undo steps clean up a failure.
 *  - Either way, events published inside the block (activity log,
 *    notifications, emails, live updates) are held back and only sent
 *    once everything was saved. A failed action announces nothing.
 */

mongoose.set('transactionAsyncLocalStorage', true)

const held = new AsyncLocalStorage()
let supported = null

/* Called by publish() (services/events.js): true when the event was held back. */
export function holdEvent(event, send) {
  const queue = held.getStore()
  if (!queue) return false
  queue.push(() => send(event))
  return true
}

export async function transactionsSupported() {
  if (supported !== null) return supported
  try {
    const hello = await mongoose.connection.db.admin().command({ hello: 1 })
    supported = Boolean(hello.setName) || hello.msg === 'isdbgrid'
  } catch {
    supported = false
  }
  return supported
}

/* For tests: forget what was detected. */
export const resetTransactionSupport = () => {
  supported = null
}

export async function inTransaction(work) {
  // Already inside one: just run (the outer block commits and announces).
  if (held.getStore()) return work()

  const queue = []
  const run = () => held.run(queue, work)

  let result
  if (await transactionsSupported()) {
    await mongoose.connection.transaction(async () => {
      queue.length = 0 // a retried attempt starts with no held events
      result = await run()
    })
  } else {
    result = await run()
  }

  for (const send of queue) send()
  return result
}
