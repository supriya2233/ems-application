/*
 * The big collections, counted by the database: the Analytics page
 * gets a few dozen totals instead of every attendance and payroll
 * record (a 1,000-person company marks about 250,000 attendance
 * days a year). Same shapes as countAttendance / totalPayroll in
 * analyticsRules.js, which the API tests compare against.
 */
import Attendance from '../models/Attendance.js'
import Payroll from '../models/Payroll.js'

/* [{ month: '2026-10', status: 'Present', count }] for dates in [from, to] */
export async function attendanceCounts(from, to) {
  const rows = await Attendance.aggregate([
    { $match: { date: { $gte: from, $lte: to } } },
    {
      $group: {
        _id: { month: { $dateToString: { format: '%Y-%m', date: '$date', timezone: 'UTC' } }, status: '$status' },
        count: { $sum: 1 },
      },
    },
  ])
  return rows.map((row) => ({ month: row._id.month, status: row._id.status, count: row.count }))
}

/* [{ month: 'October 2026', net, people }] for the given month labels */
export async function payrollTotals(monthLabels) {
  const rows = await Payroll.aggregate([
    { $match: { month: { $in: monthLabels } } },
    { $group: { _id: '$month', net: { $sum: '$net' }, people: { $addToSet: '$employeeId' } } },
  ])
  return rows.map((row) => ({ month: row._id, net: row.net, people: row.people.length }))
}
