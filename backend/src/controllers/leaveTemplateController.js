import LeaveTemplate from '../models/leaveTemplateSchema.js';
import LeaveTemplateAssignment from '../models/leaveTemplateAssignmentSchema.js';
import Employee from '../models/employeeSchema.js';
import Leave from '../models/leaveSchema.js';
import { getTemplateBalance } from '../utils/leaveTemplateUtils.js';
import { LEAVE_POLICY_TYPES, STANDARD_LEAVE_POLICY_CONFIG } from '../utils/leavePolicyRules.js';

const normalizeTemplatePolicy = (payload, current = {}) => {
  const policyType = payload.policyType ?? current.policyType ?? LEAVE_POLICY_TYPES.CUSTOM;
  if (!Object.values(LEAVE_POLICY_TYPES).includes(policyType)) {
    throw Object.assign(new Error('Invalid leave policy type.'), { statusCode: 400 });
  }
  const standard = STANDARD_LEAVE_POLICY_CONFIG[policyType];
  return {
    ...payload,
    policyType,
    ...(standard || {}),
    name: payload.name ?? current.name ?? standard?.name,
    description: payload.description || current.description || standard?.description || '',
  };
};

const parseTemplateDate = (value, fallback = null) => {
  if (value === undefined || value === null || value === '') {
    return fallback;
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  return parsed;
};

export const createLeaveTemplate = async (req, res) => {
  try {
    const normalized = normalizeTemplatePolicy(req.body);
    if (!normalized.name) {
      return res.status(400).json({ message: 'Template name is required.' });
    }
    if (
      normalized.policyType !== LEAVE_POLICY_TYPES.CUSTOM &&
      (await LeaveTemplate.exists({ policyType: normalized.policyType }))
    ) {
      return res
        .status(409)
        .json({ message: 'A template already exists for this standard leave policy.' });
    }

    const parsedEffectiveDate = parseTemplateDate(normalized.effectiveDate, new Date());
    if (!parsedEffectiveDate) {
      return res.status(400).json({ message: 'Effective date is invalid.' });
    }

    const template = await LeaveTemplate.create({
      ...normalized,
      autoAllocationCount: Number(normalized.autoAllocationCount || 0),
      carryForwardCount: Number(normalized.carryForwardCount || 0),
      effectiveDate: parsedEffectiveDate,
      autoApprove: normalized.autoApprove === undefined ? true : Boolean(normalized.autoApprove),
      requiresDocument: Boolean(normalized.requiresDocument),
    });

    return res.status(201).json({ message: 'Leave template created', template });
  } catch (error) {
    const status = error.statusCode || (error.code === 11000 ? 409 : 500);
    return res.status(status).json({
      message: status === 500 ? 'Error creating leave template' : error.message,
      error: status === 500 ? error.message : undefined,
    });
  }
};

export const getLeaveTemplates = async (req, res) => {
  try {
    const templates = await LeaveTemplate.find().sort({ createdAt: -1 });
    return res.status(200).json({ message: 'Leave templates fetched', templates });
  } catch (error) {
    return res
      .status(500)
      .json({ message: 'Error fetching leave templates', error: error.message });
  }
};

export const updateLeaveTemplate = async (req, res) => {
  try {
    const { templateId } = req.params;
    const existing = await LeaveTemplate.findById(templateId);
    if (!existing) return res.status(404).json({ message: 'Leave template not found' });

    const updates = normalizeTemplatePolicy(req.body, existing.toObject());
    if (
      updates.policyType !== existing.policyType &&
      (await Leave.exists({
        $or: [{ template: templateId }, { 'additionalTemplates.template': templateId }],
      }))
    ) {
      return res
        .status(409)
        .json({ message: 'A leave template with existing requests cannot change policy type.' });
    }
    if (
      updates.policyType !== LEAVE_POLICY_TYPES.CUSTOM &&
      (await LeaveTemplate.exists({ _id: { $ne: templateId }, policyType: updates.policyType }))
    ) {
      return res
        .status(409)
        .json({ message: 'A template already exists for this standard leave policy.' });
    }

    if (updates.effectiveDate !== undefined) {
      const parsedEffectiveDate = parseTemplateDate(updates.effectiveDate, null);
      if (!parsedEffectiveDate) {
        return res.status(400).json({ message: 'Effective date is invalid.' });
      }
      updates.effectiveDate = parsedEffectiveDate;
    }

    const template = await LeaveTemplate.findByIdAndUpdate(templateId, updates, {
      new: true,
      runValidators: true,
    });

    return res.status(200).json({ message: 'Leave template updated', template });
  } catch (error) {
    const status = error.statusCode || (error.code === 11000 ? 409 : 500);
    return res.status(status).json({
      message: status === 500 ? 'Error updating leave template' : error.message,
      error: status === 500 ? error.message : undefined,
    });
  }
};

export const deleteLeaveTemplate = async (req, res) => {
  try {
    const { templateId } = req.params;

    const template = await LeaveTemplate.findByIdAndDelete(templateId);
    if (!template) {
      return res.status(404).json({ message: 'Leave template not found' });
    }

    await LeaveTemplateAssignment.deleteMany({ template: templateId });

    return res.status(200).json({ message: 'Leave template deleted', template });
  } catch (error) {
    return res.status(500).json({ message: 'Error deleting leave template', error: error.message });
  }
};

export const assignLeaveTemplate = async (req, res) => {
  try {
    const { templateId, employeeIds } = req.body;

    if (!templateId || !Array.isArray(employeeIds) || employeeIds.length === 0) {
      return res.status(400).json({ message: 'Template and employee list are required.' });
    }

    const template = await LeaveTemplate.findById(templateId);
    if (!template) {
      return res.status(404).json({ message: 'Leave template not found' });
    }

    const employees = await Employee.find({ _id: { $in: employeeIds } }).select('_id');

    const assignments = await Promise.all(
      employees.map((employee) =>
        LeaveTemplateAssignment.findOneAndUpdate(
          { employee: employee._id, template: template._id },
          { assignedAt: new Date() },
          { new: true, upsert: true }
        )
      )
    );

    return res.status(200).json({ message: 'Template assigned', assignments });
  } catch (error) {
    return res.status(500).json({ message: 'Error assigning template', error: error.message });
  }
};

export const getEmployeesWithTemplate = async (req, res) => {
  try {
    const { page = 1, limit = 50 } = req.query;
    const skip = (Number(page) - 1) * Number(limit);

    const [employees, total] = await Promise.all([
      Employee.find({ employmentStatus: { $nin: ['relieved', 'deleting'] } })
        .select('_id name email employeeCode department role designation')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(Number(limit)),
      Employee.countDocuments({ employmentStatus: { $nin: ['relieved', 'deleting'] } }),
    ]);

    const assignments = await LeaveTemplateAssignment.find({
      employee: { $in: employees.map((emp) => emp._id) },
    }).populate('template', 'name');

    const assignmentMap = new Map();
    assignments.forEach((assignment) => {
      const empIdStr = String(assignment.employee?._id || assignment.employee);
      if (assignment.template?.name) {
        if (!assignmentMap.has(empIdStr)) {
          assignmentMap.set(empIdStr, []);
        }
        assignmentMap.get(empIdStr).push({
          _id: assignment.template._id,
          name: assignment.template.name,
        });
      }
    });

    const data = employees.map((emp) => {
      const templates = assignmentMap.get(String(emp._id)) || [];
      return {
        _id: emp._id,
        employeeCode: emp.employeeCode,
        name: emp.name,
        email: emp.email,
        role: emp.role,
        department: emp.department || '—',
        designation: emp.designation || '—',
        templates,
        templateAssigned: templates.length > 0 ? templates.map((t) => t.name).join(', ') : '—',
      };
    });

    return res.status(200).json({
      message: 'Employees fetched',
      employees: data,
      total,
      totalPages: Math.ceil(total / Number(limit)),
      currentPage: Number(page),
    });
  } catch (error) {
    return res.status(500).json({ message: 'Error fetching employees', error: error.message });
  }
};

export const getMyLeaveTemplate = async (req, res) => {
  try {
    const assignments = await LeaveTemplateAssignment.find({ employee: req.user._id }).populate(
      'template'
    );

    const results = [];
    for (const assignment of assignments) {
      if (assignment.template) {
        const balance = await getTemplateBalance({
          employeeId: req.user._id,
          template: assignment.template,
        });
        results.push({
          assignment: {
            _id: assignment._id,
            assignedAt: assignment.assignedAt,
          },
          template: assignment.template,
          balance,
        });
      }
    }

    return res.status(200).json({
      message: 'Leave templates fetched',
      templates: results,
    });
  } catch (error) {
    return res
      .status(500)
      .json({ message: 'Error fetching leave templates', error: error.message });
  }
};

export const getEmployeeLeaveTemplate = async (req, res) => {
  try {
    const { employeeId } = req.params;
    const { templateId } = req.query;

    if (!employeeId) {
      return res.status(400).json({ message: 'Employee ID is required.' });
    }

    if (templateId) {
      const assignment = await LeaveTemplateAssignment.findOne({
        employee: employeeId,
        template: templateId,
      }).populate('template');

      if (!assignment?.template) {
        return res.status(404).json({ message: 'No matching leave template assigned.' });
      }

      const balance = await getTemplateBalance({
        employeeId,
        template: assignment.template,
      });

      return res.status(200).json({
        message: 'Leave template fetched',
        assignment: {
          _id: assignment._id,
          assignedAt: assignment.assignedAt,
        },
        template: assignment.template,
        balance,
      });
    }

    const assignments = await LeaveTemplateAssignment.find({ employee: employeeId }).populate(
      'template'
    );

    const results = [];
    for (const assignment of assignments) {
      if (assignment.template) {
        const balance = await getTemplateBalance({
          employeeId,
          template: assignment.template,
        });
        results.push({
          assignment: {
            _id: assignment._id,
            assignedAt: assignment.assignedAt,
          },
          template: assignment.template,
          balance,
        });
      }
    }

    return res.status(200).json({
      message: 'Leave templates fetched',
      templates: results,
    });
  } catch (error) {
    return res
      .status(500)
      .json({ message: 'Error fetching leave templates', error: error.message });
  }
};

export const unassignLeaveTemplate = async (req, res) => {
  try {
    const { employeeId, templateId } = req.body;

    if (!employeeId || !templateId) {
      return res.status(400).json({ message: 'Employee ID and Template ID are required.' });
    }

    const assignment = await LeaveTemplateAssignment.findOneAndDelete({
      employee: employeeId,
      template: templateId,
    });

    if (!assignment) {
      return res.status(404).json({ message: 'Assignment not found' });
    }

    return res.status(200).json({ message: 'Template unassigned successfully' });
  } catch (error) {
    return res.status(500).json({ message: 'Error unassigning template', error: error.message });
  }
};
