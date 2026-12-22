/*
 * Creates an admin login, or resets an existing login to admin with
 * a new password. For servers without a browser at hand, and for
 * "the only admin forgot their password".
 *
 *   EMS_ADMIN_PASSWORD='a long password' npm run create-admin -- --email you@company.com --name "Your Name"
 *
 * The password comes from the environment, not the command line, so
 * it doesn't end up in the shell history or the process list.
 * Uses MONGO_URI from backend/.env, like the server.
 */
import dotenv from 'dotenv'
import mongoose from 'mongoose'

import User from '../src/models/User.js'
import { hashPassword, isEmail, normalizeEmail, passwordProblem } from '../src/services/authRules.js'

dotenv.config()

function argument(name) {
  const index = process.argv.indexOf(`--${name}`)
  return index === -1 ? '' : String(process.argv[index + 1] ?? '')
}

function fail(message) {
  console.error(message)
  process.exit(1)
}

const email = normalizeEmail(argument('email'))
const name = argument('name').trim()
const password = process.env.EMS_ADMIN_PASSWORD || ''

if (!isEmail(email)) fail('Give the admin’s email: --email you@company.com')
const problem = passwordProblem(password, { email })
if (problem) fail(`${problem}. Set it in EMS_ADMIN_PASSWORD.`)

const uri = process.env.MONGO_URI
if (!uri) fail('MONGO_URI is not set (backend/.env)')

await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 })

try {
  const existing = await User.findOne({ email }).lean()
  const passwordHash = await hashPassword(password)

  if (existing) {
    // tokenVersion +1 signs the account out everywhere.
    await User.updateOne(
      { _id: existing._id },
      { $set: { role: 'admin', active: true, passwordHash, ...(name && { name }) }, $inc: { tokenVersion: 1 } },
    )
    console.log(`Updated ${email}: admin, switched on, new password.`)
  } else {
    if (!name) fail('Give a name for the new admin: --name "Your Name"')
    await User.create({ name, email, role: 'admin', passwordHash })
    console.log(`Created the admin ${name} <${email}>.`)
  }
} finally {
  await mongoose.disconnect()
}
