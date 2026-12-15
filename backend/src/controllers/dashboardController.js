import Employee from '../models/Employee.js'
import Department from '../models/Department.js'
import Task from '../models/Task.js'
import Leave from '../models/Leave.js'
import Onboarding from '../models/Onboarding.js'
import { getOverdueSteps } from '../services/onboardingService.js'
import Offboarding from '../models/Offboarding.js'
import { getDocumentAlerts } from '../services/documentService.js'
import { leavingSoon } from '../services/offboardingService.js'
import { dayKey, startOfToday } from '../services/leaveRules.js'
import { withLiveCounts } from '../services/departmentStats.js'

const DAY_MS = 24 * 60 * 60 * 1000

/*
 * "Today at a glance": who is off, who is about to join, who is
 * about to leave. Short lists (a few names each) for the dashboard.
 */
export async function getToday(now = new Date(), { joinWindowDays = 30, limit = 6 } = {}) {
  const today = startOfToday(now)
  const joinUntil = new Date(today.getTime() + joinWindowDays * DAY_MS)

  const [onLeave, joiners, leavers] = await Promise.all([
    Leave.find({ status: 'Approved', from: { $lte: today }, to: { $gte: today } })
      .sort({ to: 1 })
      .lean(),
    Employee.find({
      $or: [{ status: 'Onboarding' }, { joiningDate: { $gte: today, $lte: joinUntil } }],
    })
      .sort({ joiningDate: 1 })
      .limit(limit)
      .lean(),
    Offboarding.find({ status: { $ne: 'Completed' } })
      .sort({ lastWorkingDay: 1 })
      .limit(limit)
      .lean(),
  ])

  return {
    date: dayKey(today),
    onLeave: onLeave.map((leave) => ({
      _id: leave._id,
      employeeId: leave.employeeId,
      name: leave.employee,
      department: leave.department,
      type: leave.type,
      from: leave.from,
      to: leave.to,
    })),
    joiners: joiners.map((employee) => ({
      _id: employee._id,
      employeeId: employee.employeeId,
      name: employee.name,
      department: employee.department,
      role: employee.role,
      status: employee.status,
      joiningDate: employee.joiningDate,
    })),
    leavers: leavers.map((record) => ({
      _id: record._id,
      employeeId: record.employeeId,
      name: record.employeeName,
      department: record.department,
      reason: record.reason,
      lastWorkingDay: record.lastWorkingDay,
    })),
  }
}

export const getDashboard = async (req, res) => {
  // Everything the dashboard shows, in one request and in parallel
  // (the widgets used to fetch whole collections on their own).
  const [
    totalEmployees,
    activeEmployees,
    employeesOnLeave,
    onboardingEmployees,
    totalDepartments,
    taskGroups,
    pendingLeave,
    openOnboarding,
    overdueStepList,
    openOffboarding,
    leavingIn14Days,
    documentAlerts,
    today,
    overdueTasks,
    recentEmployees,
    departmentList,
  ] = await Promise.all([
    Employee.countDocuments(),
    Employee.countDocuments({ status: 'Active' }),
    Employee.countDocuments({ status: 'On Leave' }),
    // People still onboarding, and checklist steps past their due date
    Employee.countDocuments({ status: 'Onboarding' }),
    Department.countDocuments(),
    Task.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    // Leave requests waiting for approval
    Leave.countDocuments({ status: 'Pending' }),
    Onboarding.countDocuments({ status: { $ne: 'Completed' } }),
    getOverdueSteps(),
    // People leaving, and documents that need someone
    Offboarding.countDocuments({ status: { $ne: 'Completed' } }),
    leavingSoon(14),
    getDocumentAlerts(),
    getToday(),
    // Overdue = due before today and not completed. A task due today
    // isn't late yet (same rule as the Tasks page).
    Task.countDocuments({ dueDate: { $lt: startOfToday() }, status: { $ne: 'Completed' } }),
    // "Recent employees" widget: the newest five only.
    Employee.find({}, { employeeId: 1, name: 1, role: 1, department: 1, status: 1, joiningDate: 1, createdAt: 1 })
      .sort({ createdAt: -1 })
      .limit(5)
      .lean(),
    // "Departments" widget: names with live headcounts.
    Department.find().lean().then(withLiveCounts),
  ])

  const tasksBy = Object.fromEntries(taskGroups.map((group) => [group._id, group.count]))
  const totalTasks = taskGroups.reduce((sum, group) => sum + group.count, 0)
  const todoTasks = tasksBy['To Do'] || 0
  const inProgressTasks = tasksBy['In Progress'] || 0
  const pendingTasks = tasksBy.Pending || 0
  const completedTasks = tasksBy.Completed || 0
  const overdueSteps = overdueStepList.length

  res.status(200).json({
    success: true,
    data: {
      employees: {
        total: totalEmployees,
        active: activeEmployees,
        onLeave: employeesOnLeave,
      },

      departments: {
        total: totalDepartments,
        list: departmentList.map((department) => ({
          _id: department._id,
          name: department.name,
          employees: department.employees,
        })),
      },

      recentEmployees,

      leave: {
        pending: pendingLeave,
      },

      // Same items as the Approvals inbox, counted.
      approvals: {
        waiting:
          pendingLeave +
          overdueSteps +
          documentAlerts.expiry.length +
          documentAlerts.unverified.length,
      },

      today,

      onboarding: {
        employees: onboardingEmployees,
        open: openOnboarding,
        overdueSteps,
      },

      offboarding: {
        open: openOffboarding,
        leavingSoon: leavingIn14Days,
      },

      documents: {
        expired: documentAlerts.expiry.filter((item) => item.state === 'expired').length,
        expiring: documentAlerts.expiry.filter((item) => item.state === 'expiring').length,
        unverified: documentAlerts.unverified.length,
      },

      tasks: {
        total: totalTasks,
        todo: todoTasks,
        inProgress: inProgressTasks,
        pending: pendingTasks,
        completed: completedTasks,
        overdue: overdueTasks,
      },
    },
  })
}