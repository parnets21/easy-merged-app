// src/config/modulesHr.js
// HR modules (same endpoints as the web HR pages).
import {
  TONE, fmtDate, inr, idOf, nm, num, badge, opts, EMP_LOOKUP,
} from './moduleKit';

const isoToday = () => new Date().toISOString().slice(0, 10);

const employees = {
  id: 'employees', title: 'Employees', icon: 'account-tie-outline', perm: 'employees',
  list: { path: () => '/employees', search: 'search' },
  titleOf: (e) => e.name, subtitleOf: (e) => [e.emp_code, e.designation, e.department, e.mobile].filter(Boolean).join(' · '),
  badgeOf: (e) => ({ text: e.is_active === false ? 'Inactive' : (e.employment_status || 'Active'), color: e.is_active === false ? TONE.bad : TONE.good }),
  detailPath: (u, it) => `/employees/${it._id}`,
  detailMap: (d) => (d.employee ? { ...d.employee } : d),
  fields: [
    { key: 'name', label: 'Employee Name', required: true },
    { key: 'mobile', label: 'Mobile', keyboard: 'phone-pad', pattern: /^\d{10}$/, patternMessage: 'Mobile must be 10 digits' },
    { key: 'email', label: 'Email', keyboard: 'email-address', type: 'email' },
    { key: 'department', label: 'Department', type: 'lookup', lookup: { path: '/employee-master/departments', label: (d) => d.name, valueKey: 'name' } },
    { key: 'designation', label: 'Designation', type: 'lookup', lookup: { path: '/employee-master/designations', label: (d) => d.name, sub: (d) => d.department || '', valueKey: 'name' } },
    { key: 'branch', label: 'Branch' },
    { key: 'join_date', label: 'Joining Date', type: 'date' },
    { key: 'salary', label: 'Monthly Gross Salary (₹)', type: 'number' },
    { key: 'gender', label: 'Gender', type: 'select', options: opts('Male', 'Female', 'Other') },
    { key: 'dob', label: 'Date of Birth', type: 'date' },
    { key: 'pan', label: 'PAN', upper: true },
    { key: 'address', label: 'Address' },
    { key: 'is_active', label: 'Active', type: 'boolean', editOnly: true, default: true },
  ],
  create: { path: () => '/employees' },
  update: { method: 'PUT', path: (u, it) => `/employees/${it._id}` },
  remove: { path: (u, it) => `/employees/${it._id}` },
  detailLinks: [
    { label: 'Employee Documents', screen: 'EmployeeDocuments', params: (it) => ({ employeeId: it._id }) },
  ],
};

const departments = {
  id: 'departments', title: 'Departments', icon: 'domain', perm: 'employee_master',
  list: { path: () => '/employee-master/departments' },
  titleOf: (d) => d.name, subtitleOf: (d) => d.description || d.code || '',
  badgeOf: (d) => (d.is_active === false ? { text: 'Inactive', color: TONE.bad } : null),
  fields: [{ key: 'name', label: 'Department Name', required: true }, { key: 'description', label: 'Description' }],
  create: { path: () => '/employee-master/departments' },
  update: { method: 'PUT', path: (u, it) => `/employee-master/departments/${it._id}` },
  remove: { path: (u, it) => `/employee-master/departments/${it._id}` },
};

const designations = {
  id: 'designations', title: 'Designations', icon: 'badge-account-horizontal-outline', perm: 'employee_master',
  list: { path: () => '/employee-master/designations' },
  titleOf: (d) => d.name, subtitleOf: (d) => [typeof d.department_id === 'object' && d.department_id ? d.department_id.name : d.department, d.description].filter(Boolean).join(' · '),
  badgeOf: (d) => (d.is_active === false ? { text: 'Inactive', color: TONE.bad } : null),
  fields: [
    { key: 'name', label: 'Designation', required: true },
    // The API (and the web) identify the department by id (department_id) and answer with it populated.
    { key: 'department_id', label: 'Department', type: 'lookup', required: true, lookup: { path: '/employee-master/departments', label: (d) => d.name } },
    { key: 'description', label: 'Description' },
  ],
  create: { path: () => '/employee-master/designations' },
  update: { method: 'PUT', path: (u, it) => `/employee-master/designations/${it._id}` },
  remove: { path: (u, it) => `/employee-master/designations/${it._id}` },
};

const attendance = {
  id: 'attendance', title: 'Attendance', icon: 'calendar-clock-outline', perm: 'employees',
  list: { path: () => '/employees/attendance/list', defaultParams: () => ({ date: isoToday() }) },
  statuses: ['Present', 'Absent', 'Late', 'Half Day', 'On Leave', 'Holiday', 'Week Off'],
  titleOf: (a) => nm(a.employee_id) || a.employee_name || 'Employee',
  subtitleOf: (a) => [fmtDate(a.date), a.check_in && `In ${a.check_in}`, a.check_out && `Out ${a.check_out}`, a.work_hours].filter(Boolean).join(' · '),
  badgeOf: badge('status'),
  fields: [
    { key: 'employee_id', label: 'Employee', type: 'lookup', required: true, lookup: EMP_LOOKUP },
    { key: 'date', label: 'Date', type: 'date', required: true, default: 'today' },
    { key: 'status', label: 'Status', type: 'select', required: true, options: opts('Present', 'Absent', 'Late', 'Half Day', 'On Leave', 'Holiday', 'Week Off'), default: 'Present' },
    { key: 'check_in', label: 'Check-in (HH:MM)', pattern: /^([01]\d|2[0-3]):[0-5]\d$/, patternMessage: 'Use 24-hour HH:MM' },
    { key: 'check_out', label: 'Check-out (HH:MM)', pattern: /^([01]\d|2[0-3]):[0-5]\d$/, patternMessage: 'Use 24-hour HH:MM' },
    { key: 'notes', label: 'Notes' },
  ],
  validate: (v) => (v.date > isoToday() ? { date: 'Cannot mark attendance for a future date.' } : {}),
  create: { path: () => '/employees/attendance/mark' }, createLabel: 'Mark Attendance', noDetail: true,
};

const leaves = {
  id: 'leaves', title: 'Leave Management', icon: 'beach', perm: 'leave',
  list: { path: () => '/employees/leave' },
  statuses: ['Pending', 'Approved', 'Rejected', 'Cancelled'],
  titleOf: (l) => nm(l.employee_id) || l.employee_name || 'Employee',
  subtitleOf: (l) => [nm(l.leave_type_id), `${fmtDate(l.from_date)} → ${fmtDate(l.to_date)}`, `${l.days || 0} day(s)`].filter(Boolean).join(' · '),
  badgeOf: badge('status'),
  fields: [
    { key: 'employee_id', label: 'Employee', type: 'lookup', required: true, lookup: EMP_LOOKUP },
    { key: 'leave_type_id', label: 'Leave Type', type: 'lookup', required: true, lookup: { path: '/employees/leave/types', label: (t) => t.name, sub: (t) => (t.unlimited ? 'Unlimited' : `${t.days_per_year || 0} days / year`) } },
    { key: 'from_date', label: 'From Date', type: 'date', required: true, default: 'today' },
    { key: 'to_date', label: 'To Date', type: 'date', required: true, default: 'today' },
    { key: 'half_day', label: 'Half Day', type: 'boolean' },
    { key: 'reason', label: 'Reason', type: 'multiline' },
  ],
  validate: (v) => (v.from_date && v.to_date && v.to_date < v.from_date ? { to_date: 'To date cannot be before from date.' } : {}),
  create: { path: () => '/employees/leave' }, createLabel: 'Apply Leave', noDetail: true,
  actions: [
    { label: 'Approve', perm: 'approve', method: 'PATCH', path: (u, it) => `/employees/leave/${it._id}/decision`, when: (it) => it.status === 'Pending', prompt: { label: 'Note (optional)' }, body: (it, input) => ({ decision: 'Approved', note: input || '' }) },
    { label: 'Reject', perm: 'approve', danger: true, method: 'PATCH', path: (u, it) => `/employees/leave/${it._id}/decision`, when: (it) => it.status === 'Pending', prompt: { label: 'Reason', required: true }, body: (it, input) => ({ decision: 'Rejected', note: input }) },
    { label: 'Cancel Leave', perm: 'cancel', danger: true, method: 'PATCH', path: (u, it) => `/employees/leave/${it._id}/cancel`, when: (it) => ['Pending', 'Approved'].includes(it.status) },
  ],
};

const leaveTypes = {
  id: 'leaveTypes', title: 'Leave Types', icon: 'shape-outline', perm: 'leave',
  list: { path: () => '/employees/leave/types' },
  titleOf: (t) => `${t.name}${t.code ? ` (${t.code})` : ''}`, subtitleOf: (t) => `${t.unlimited ? 'Unlimited' : `${t.days_per_year || 0} days/year`} · ${t.is_paid === false ? 'Unpaid' : 'Paid'}`,
  badgeOf: (t) => (t.is_active === false ? { text: 'Inactive', color: TONE.bad } : null),
  fields: [
    { key: 'name', label: 'Leave Type', required: true },
    { key: 'code', label: 'Short Code (CL, SL, EL)', upper: true },
    { key: 'days_per_year', label: 'Days per Year', type: 'number' },
    { key: 'carry_forward', label: 'Carry Forward', type: 'boolean' },
    { key: 'max_carry_forward', label: 'Max Carry Forward Days', type: 'number', showWhen: (v) => !!v.carry_forward },
    { key: 'is_paid', label: 'Paid Leave', type: 'boolean', default: true },
    { key: 'unlimited', label: 'Unlimited (no balance check)', type: 'boolean' },
  ],
  create: { path: () => '/employees/leave/types' }, noDetail: true,
  update: { method: 'PUT', path: (u, it) => `/employees/leave/types/${it._id}` },
  remove: { path: (u, it) => `/employees/leave/types/${it._id}` },
};

const exits = {
  id: 'exits', title: 'Exit Management', icon: 'exit-run', perm: 'exit_mgmt',
  list: { path: () => '/employees/exits', statusParam: 'stage' },
  statuses: ['Resigned', 'Notice', 'Cleared', 'Settled'],
  titleOf: (x) => nm(x.employee_id) || x.employee_name || 'Employee',
  subtitleOf: (x) => [x.type, fmtDate(x.resignation_date), x.last_working_day ? `LWD ${fmtDate(x.last_working_day)}` : ''].filter(Boolean).join(' · '),
  badgeOf: badge('stage'),
  detailPath: (u, it) => `/employees/exits/${it._id}`,
  fields: [
    { key: 'employee_id', label: 'Employee', type: 'lookup', required: true, lookup: EMP_LOOKUP },
    { key: 'type', label: 'Type', type: 'select', required: true, options: opts('Resignation', 'Termination'), default: 'Resignation' },
    { key: 'resignation_date', label: 'Resignation / Notice Date', type: 'date', required: true, default: 'today' },
    { key: 'notice_days', label: 'Notice Days', type: 'number' },
    { key: 'last_working_day', label: 'Last Working Day', type: 'date' },
    { key: 'reason', label: 'Reason', type: 'multiline' },
  ],
  create: { path: () => '/employees/exits' }, createLabel: 'Initiate Exit',
  update: { method: 'PATCH', path: (u, it) => `/employees/exits/${it._id}`, when: (it) => it.stage !== 'Settled' },
  editModule: 'exitEdit',
  actions: [
    { label: 'Settle Full & Final', perm: 'approve', method: 'POST', path: (u, it) => `/employees/exits/${it._id}/settle`, when: (it) => it.stage !== 'Settled', prompt: { label: 'Payment reference (optional)' }, body: (it, input) => ({ payment_reference: input || '' }) },
    { label: 'Withdraw Exit', perm: 'edit', danger: true, method: 'DELETE', path: (u, it) => `/employees/exits/${it._id}`, when: (it) => it.stage !== 'Settled' },
  ],
};

// edit form for an exit (employee / type cannot change after initiation)
const exitEdit = {
  id: 'exitEdit', title: 'Exit', formTitle: 'Exit', perm: 'exit_mgmt', list: exits.list, titleOf: exits.titleOf, detailModule: 'exits',
  fields: [
    { key: 'reason', label: 'Reason', type: 'multiline' },
    { key: 'exit_interview_notes', label: 'Exit Interview Notes', type: 'multiline' },
    { key: 'notice_days', label: 'Notice Days', type: 'number' },
    { key: 'last_working_day', label: 'Last Working Day', type: 'date' },
    { key: 'leave_encashment_days', label: 'Leave Encashment Days', type: 'number' },
    { key: 'other_earnings', label: 'Other Earnings (₹)', type: 'number' },
    { key: 'other_recoveries', label: 'Other Recoveries (₹)', type: 'number' },
  ],
  create: { path: () => '/employees/exits' },
  update: { method: 'PATCH', path: (u, it) => `/employees/exits/${it._id}` },
};

const onboarding = {
  id: 'onboarding', title: 'Onboarding', icon: 'account-plus-outline', perm: 'onboarding',
  list: { path: () => '/employees/onboarding' },
  titleOf: (o) => nm(o.employee_id) || o.employee_name || 'Employee',
  subtitleOf: (o) => (o.progress != null ? `${o.progress}% complete` : fmtDate(o.created_at)),
  badgeOf: (o) => (o.stage ? { text: o.stage, color: o.stage === 'Complete' || o.stage === 'Completed' ? TONE.good : TONE.warn } : null),
  fields: [{ key: 'employee_id', label: 'Employee', type: 'lookup', required: true, lookup: EMP_LOOKUP }],
  transform: (p) => p,
  create: { path: () => '/employees/onboarding' }, createLabel: 'Start Onboarding', noDetail: true,
  remove: { path: (u, it) => `/employees/onboarding/${idOf(it.employee_id)}` },
  detailLinks: [{ label: 'Open Checklist', screen: 'OnboardingDetail', params: (it) => ({ employeeId: idOf(it.employee_id), name: nm(it.employee_id) }) }],
};

// ── My Space ────────────────────────────────────────────────────────────────
const myLeave = {
  id: 'myLeave', title: 'My Leave', icon: 'beach', perm: 'employees',
  list: { path: () => '/staff/my-leave' },
  titleOf: (l) => nm(l.leave_type_id) || l.leave_type || 'Leave', subtitleOf: (l) => `${fmtDate(l.from_date)} → ${fmtDate(l.to_date)} · ${l.days || 0} day(s)`,
  badgeOf: badge('status'),
  fields: [
    { key: 'leave_type_id', label: 'Leave Type', type: 'lookup', required: true, lookup: { path: '/employees/leave/types', label: (t) => t.name } },
    { key: 'from_date', label: 'From Date', type: 'date', required: true, default: 'today' },
    { key: 'to_date', label: 'To Date', type: 'date', required: true, default: 'today' },
    { key: 'half_day', label: 'Half Day', type: 'boolean' },
    { key: 'reason', label: 'Reason', type: 'multiline' },
  ],
  validate: (v) => (v.from_date && v.to_date && v.to_date < v.from_date ? { to_date: 'To date cannot be before from date.' } : {}),
  create: { path: () => '/staff/my-leave' }, createLabel: 'Apply Leave', noDetail: true,
  actions: [{ label: 'Cancel Leave', perm: 'view', danger: true, method: 'PATCH', path: (u, it) => `/staff/my-leave/${it._id}/cancel`, when: (it) => ['Pending', 'Approved'].includes(it.status) }],
};
const myAttendance = {
  id: 'myAttendance', title: 'My Attendance', icon: 'calendar-account-outline', perm: 'employees', readOnly: true,
  list: { path: () => '/staff/my-attendance', defaultParams: () => ({ month: new Date().getMonth() + 1, year: new Date().getFullYear() }) },
  titleOf: (a) => fmtDate(a.date), subtitleOf: (a) => [a.check_in && `In ${a.check_in}`, a.check_out && `Out ${a.check_out}`].filter(Boolean).join(' · '), badgeOf: badge('status'),
};
const myPayslips = {
  id: 'myPayslips', title: 'My Payslips', icon: 'cash-check', perm: 'employees', readOnly: true,
  list: { path: () => '/staff/my-salary' },
  titleOf: (s) => `${String(s.month).padStart(2, '0')}/${s.year}`,
  subtitleOf: (s) => [s.net_salary != null ? `Net ${inr(s.net_salary)}` : '', s.paid_days != null ? `${s.paid_days} paid days` : ''].filter(Boolean).join(' · '),
  badgeOf: badge('status'),
};

export const HR_MODULES = {
  employees, departments, designations, attendance, leaves, leaveTypes, exits, exitEdit, onboarding, myLeave, myAttendance, myPayslips,
};
export { num };
