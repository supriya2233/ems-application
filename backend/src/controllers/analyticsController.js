import { can } from '../services/permissions.js'
import Employee from '../models/Employee.js'
import Offboarding from '../models/Offboarding.js'
import Leave from '../models/Leave.js'
import { attendanceCounts, payrollTotals } from '../services/analyticsQueries.js'
import Task from '../models/Task.js'
import { LEAVE_TYPES, fromDayKey, startOfToday, todayKey } from '../services/leaveRules.js'
import { getSettings } from '../services/settingsService.js'
import {
  attendanceByMonthFromCounts,
  attendanceSummaryFromCounts,
  attritionRate,
  averageTenure,
  countBy,
  headcountTrend,
  leaveByMonth,
  leavingDates,
  monthRange,
  payrollByMonthFromTotals,
  tasksByDepartment,
} from '../services/analyticsRules.js'

export const PERIODS = [3, 6, 12]
const ATTENDANCE_STATUSES = ['Present', 'WFH', 'Late', 'Absent', 'On Leave']
const EMPLOYMENT_TYPES = ['Full-time', 'Part-time', 'Contract', 'Intern']

/*
 * GET /api/analytics?months=12
 * Everything the Analytics page shows, for the last N months.
 */
export const getAnalytics = async (req, res) => {
  const months = PERIODS.includes(Number(req.query.months)) ? Number(req.query.months) : 12
  const today = startOfToday()
  const range = monthRange(today, months)
  const from = fromDayKey(range[0].startKey)
  const to = fromDayKey(range.at(-1).endKey)

  // Only the fields the charts use; attendance and payroll are
  // counted by the database (services/analyticsQueries.js).
  const [employees, offboardings, leaves, attendance, payrollTotalsByMonth, tasks, settings] = await Promise.all([
    Employee.find({}, { employeeId: 1, status: 1, department: 1, employmentType: 1, joiningDate: 1, updatedAt: 1 }).lean(),
    Offboarding.find({}, { employeeId: 1, status: 1, lastWorkingDay: 1 }).lean(),
    Leave.find({ status: 'Approved', from: { $lte: to }, to: { $gte: from } }, { status: 1, type: 1, from: 1, to: 1 }).lean(),
    attendanceCounts(from, to),
    payrollTotals(range.map((month) => month.long)),
    Task.find({}, { department: 1, status: 1, dueDate: 1 }).lean(),
    getSettings(),
  ])

  const left = leavingDates(employees, offboardings)
  const trend = headcountTrend(employees, left, range)
  const current = employees.filter((person) => person.status !== 'Inactive')
  const leave = leaveByMonth(leaves, range, settings, LEAVE_TYPES)
  const payroll = payrollByMonthFromTotals(payrollTotalsByMonth, range)
  const lastPaid = [...payroll].reverse().find((item) => item.net > 0) || null
  // Salary totals are for roles with payroll access only.
  const showPayroll = can(req.user, 'payroll.read')

  res.status(200).json({
    success: true,
    data: {
      period: { months, from: range[0].startKey, to: range.at(-1).endKey, today: todayKey() },
      summary: {
        headcount: current.length,
        active: employees.filter((person) => person.status === 'Active').length,
        onboarding: employees.filter((person) => person.status === 'Onboarding').length,
        hires: trend.reduce((sum, item) => sum + item.hires, 0),
        exits: trend.reduce((sum, item) => sum + item.exits, 0),
        attritionRate: attritionRate(trend),
        averageTenureYears: averageTenure(employees, todayKey()),
        leaveDays: leave.reduce((sum, item) => sum + item.total, 0),
        attendanceRate: attendanceSummaryFromCounts(attendance, ATTENDANCE_STATUSES).rate,
        lastPayroll: showPayroll && lastPaid ? { month: lastPaid.month, label: lastPaid.label, net: lastPaid.net, people: lastPaid.people } : null,
      },
      headcount: trend,
      departments: countBy(current, 'department'),
      employmentTypes: countBy(current, 'employmentType', EMPLOYMENT_TYPES),
      leave: { types: LEAVE_TYPES, months: leave },
      attendance: {
        ...attendanceSummaryFromCounts(attendance, ATTENDANCE_STATUSES),
        months: attendanceByMonthFromCounts(attendance, range),
      },
      payroll: showPayroll ? payroll : null,
      tasks: tasksByDepartment(tasks, todayKey()),
    },
  })
}
