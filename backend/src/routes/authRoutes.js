import express from 'express'

import { allow, requireAuth } from '../middleware/auth.js'
import {
  changePassword,
  getStatus,
  getUsers,
  me,
  postUser,
  putPreferences,
  putUser,
  setup,
  signIn,
  signOut,
} from '../controllers/authController.js'

/* /api/auth: status, setup and login work without a session. */
export const authRouter = express.Router()

authRouter.get('/status', getStatus)
authRouter.post('/setup', setup)
authRouter.post('/login', signIn)
authRouter.post('/logout', signOut)
authRouter.get('/me', requireAuth, me)
authRouter.put('/password', requireAuth, changePassword)
authRouter.put('/preferences', requireAuth, putPreferences)

/* /api/users: logins and roles (admins only). */
export const userRouter = express.Router()

userRouter.get('/', allow('users.manage'), getUsers)
userRouter.post('/', allow('users.manage'), postUser)
userRouter.put('/:id', allow('users.manage'), putUser)
