import { expect, test } from '@playwright/test'

/*
 * The 3-minute demo from the README, as a browser test. The steps run
 * in order on one freshly seeded demo company (playwright.config.js).
 */

const PASSWORD = 'ems-demo-2026' // the demo company's password (README)
const ADMIN = 'neha.kapoor@acme-demo.in'
const MANAGER = 'arjun.mehta@acme-demo.in'
const EMPLOYEE = 'priya.sharma@acme-demo.in'

test.describe.configure({ mode: 'serial' })

/* Any workspace page shows the sign-in form in its place when signed out. */
async function signIn(page, email, path = '/dashboard') {
  await page.goto(path)
  await page.getByLabel('Work email').fill(email)
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByRole('button', { name: /sign in/i }).click()
  // Signed in: the account button in the top bar shows their name.
  const name = email.split('@')[0].split('.').map((part) => part[0].toUpperCase() + part.slice(1)).join(' ')
  await expect(page.getByRole('button', { name: new RegExp(name, 'i') }).first()).toBeVisible({ timeout: 30_000 })
}

const PAGES = {
  Recruitment: '/recruitment',
  Onboarding: '/onboarding',
  Approvals: '/approvals',
  Payroll: '/payroll',
  Employees: '/employees',
  Offboarding: '/offboarding',
  Activity: '/activity',
}
const open = (page, name) => page.goto(PAGES[name])

let admin
test.beforeAll(async ({ browser }) => {
  admin = await browser.newPage()
  // Printing opens the system dialog: record the call instead.
  await admin.addInitScript(() => {
    window.__printed = 0
    window.print = () => { window.__printed += 1 }
  })
  await signIn(admin, ADMIN)
})

test('1. dashboard: needs your attention and today at a glance', async () => {
  await expect(admin.getByText(/needs your attention/i).first()).toBeVisible()
  await expect(admin.getByText(/today at a glance/i).first()).toBeVisible()
})

test('2. hire Riya Bose: employee and onboarding checklist in one save', async () => {
  await open(admin, 'Recruitment')
  const card = admin.locator('.pipeline-card', { hasText: 'Riya Bose' })
  await card.getByRole('button', { name: 'Hire', exact: true }).click()
  const dialog = admin.getByRole('dialog', { name: /hire riya bose/i })
  await dialog.getByRole('button', { name: /hire and start onboarding/i }).click()
  await expect(admin.getByText(/Riya Bose hired as EMP\d+/)).toBeVisible()

  await open(admin, 'Onboarding')
  await expect(admin.getByText('Riya Bose').first()).toBeVisible()
})

test('3. approve leave in one click; the live update reaches another window', async ({ browser }) => {
  // A manager watching the dashboard in a second window.
  const manager = await browser.newPage()
  await signIn(manager, MANAGER)

  await open(admin, 'Approvals')
  const card = admin.locator('.approval-card', { hasText: 'Ananya Rao' })
  await expect(card.getByText(/after approval: \d+ days? left/i)).toBeVisible()
  await card.getByRole('button', { name: /approve ananya rao/i }).click()
  // "Approve this request?": the app asks first.
  await admin.getByRole('dialog').getByRole('button', { name: 'Approve', exact: true }).click()
  await expect(admin.getByText(/approved ananya rao’s/i).first()).toBeVisible()
  await expect(admin.locator('.approval-card', { hasText: 'Ananya Rao' })).toHaveCount(0)

  // Without reloading, the manager's activity feed shows the approval.
  await expect(manager.getByText(/approved ananya rao/i).first()).toBeVisible({ timeout: 15_000 })
  await manager.close()
})

test('4. payroll: deductions explained, payslip prints, salary history with an upcoming raise', async () => {
  await open(admin, 'Payroll')
  // Last month: generated and processed by the seed.
  const now = new Date()
  const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1).toLocaleString('en-US', { month: 'long', year: 'numeric' })
  const select = admin.locator('#payroll-month')
  await expect(select.locator('option', { hasText: lastMonth })).toHaveCount(1)
  await select.selectOption({ label: lastMonth })
  await expect(admin.getByRole('row').filter({ hasText: 'Arjun Mehta' })).toBeVisible()
  await expect(admin.getByText(/unpaid leave/i).first()).toBeVisible()

  await admin.getByRole('row').filter({ hasText: 'Arjun Mehta' }).getByRole('button', { name: 'View' }).click()
  await admin.getByRole('button', { name: /print payslip/i }).click()
  await expect.poll(() => admin.evaluate(() => window.__printed)).toBeGreaterThan(0)
  await admin.keyboard.press('Escape')

  await open(admin, 'Employees')
  await admin.getByPlaceholder(/search name/i).fill('Rahul')
  await admin.getByRole('link', { name: /Rahul Verma/ }).first().click()
  await expect(admin).toHaveURL(/\/employees\/EMP\d+/)
  const salary = admin.locator('section', { has: admin.getByRole('heading', { name: /^salary/i }) })
  await expect(salary.getByText('Upcoming')).toBeVisible()
  await expect(salary.getByText('Current')).toBeVisible()
})

test('5. offboard Aditya Kulkarni: final pay, laptop back, then Inactive', async () => {
  await open(admin, 'Offboarding')
  const card = admin.getByRole('article', { name: /Aditya Kulkarni/ })
  const laptop = card.getByText(/^\s*Return .*\((AST\d+)\)/)
  await expect(laptop).toBeVisible()
  const assetId = (await laptop.textContent()).match(/AST\d+/)[0]

  // Tick every open item. Some ask first: the laptop's condition, the
  // final settlement, and finishing on the last tick.
  for (let guard = 0; guard < 10; guard += 1) {
    if ((await card.count()) === 0) break // finished: the card leaves the "Not finished" list
    const todo = card.locator('input[type="checkbox"]:not(:checked):not(:disabled)')
    const left = await todo.count()
    if (left === 0) break
    await todo.first().click()
    const dialog = admin.getByRole('dialog')
    const answer = dialog.getByRole('button', { name: /mark as returned|create settlement|finish offboarding/i })
    if (await answer.isVisible({ timeout: 1500 }).catch(() => false)) await answer.click()
    await expect.poll(async () => ((await card.count()) === 0 ? 0 : todo.count())).toBeLessThan(left)
  }

  await expect(admin.getByText(/Aditya Kulkarni.*inactive|offboarding finished|finished offboarding/i).first()).toBeVisible()

  // The laptop is back in stock.
  await admin.goto('/assets')
  await expect(admin.getByRole('row').filter({ hasText: assetId }).getByText('Available')).toBeVisible()
})

test('6. audit: the activity log tells the whole story', async () => {
  await open(admin, 'Activity')
  await admin.getByLabel('Search').fill('Aditya')
  await expect(admin.getByText(/finished offboarding aditya kulkarni/i).first()).toBeVisible()
})

test('7. an employee sees only their own space, including their salary', async ({ browser }) => {
  const employee = await browser.newPage()
  await signIn(employee, EMPLOYEE)
  await employee.goto('/me')
  await expect(employee.getByRole('heading', { name: /my salary/i })).toBeVisible()
  await expect(employee.getByRole('heading', { name: /my payslips/i })).toBeVisible()

  // Self-service: they keep their own contact details up to date.
  const details = employee.locator('section', { has: employee.getByRole('heading', { name: /my details/i }) })
  await details.getByRole('button', { name: 'Edit' }).click()
  const dialog = employee.getByRole('dialog', { name: /contact details/i })
  await dialog.getByLabel('Address').fill('14 Residency Road, Bengaluru')
  await dialog.getByRole('button', { name: /save details/i }).click()
  await expect(employee.getByText('Your contact details are saved')).toBeVisible()
  await expect(details.getByText('14 Residency Road, Bengaluru')).toBeVisible()
  // Payroll isn't theirs: the page sends them back to their own start page.
  await employee.goto('/payroll')
  await expect(employee).not.toHaveURL(/\/payroll$/)
  await employee.close()
})
