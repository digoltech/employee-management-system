import Employee from '../models/employeeSchema.js';
import EmployeeSequence from '../models/employeeSequenceSchema.js';
import bcrypt from 'bcrypt';
import { forfeitEmployeeCredits } from '../services/holidayCreditService.js';
import { sendOnboardingInvitationEmail } from '../services/emailService.js';
import mongoose from 'mongoose';

// Statuses that represent an employee leaving the company. When an employee
// transitions into one of these states (or is hard-deleted), all of their
// `available` floating holiday credits must be forfeited (Requirement 12).
const TERMINATED_STATUSES = ['terminated', 'inactive'];
const isTerminatedStatus = (status) => TERMINATED_STATUSES.includes(status);

// Wrap forfeitEmployeeCredits so a forfeit failure never rolls back the
// underlying employee mutation. The service is idempotent (safe to call again
// later), so logging-and-continuing is the correct behaviour here.
const safeForfeitEmployeeCredits = async (employeeId) => {
  try {
    await forfeitEmployeeCredits(employeeId);
  } catch (err) {
    console.error(
      'Failed to forfeit holiday credits for employee',
      employeeId?.toString?.() ?? employeeId,
      err
    );
  }
};

const PHONE_REGEX = /^[0-9]{10,15}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const AADHAR_REGEX = /^[0-9]{12}$/;
const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const PIN_REGEX = /^[0-9]{6}$/;
const ACCOUNT_REGEX = /^[0-9]{8,20}$/;
const NAME_REGEX = /^[A-Za-z][A-Za-z\s.'-]{1,99}$/;
const ALLOWED_ONBOARDING_STATUS = ['draft', 'onboarding_complete', 'payroll_ready', 'active'];
const ALLOWED_EMPLOYMENT_TYPES = ['Full Time', 'Part Time', 'Contract', 'Intern'];

const normalizeText = (value) =>
  value === undefined || value === null ? value : String(value).trim();

export const validateEmployeeFields = (payload, { isUpdate = false } = {}) => {
  const errors = [];
  const normalized = { ...payload };
  const has = (field) => payload[field] !== undefined;

  if (!isUpdate || has('name')) {
    const value = normalizeText(payload.name);
    if (!value) errors.push('Name is required');
    else if (!NAME_REGEX.test(value)) errors.push('Name format is invalid');
    normalized.name = value;
  }

  if (!isUpdate || has('email')) {
    const value = normalizeText(payload.email)?.toLowerCase();
    if (!value) errors.push('Email is required');
    else if (!EMAIL_REGEX.test(value)) errors.push('Email format is invalid');
    normalized.email = value;
  }

  if (!isUpdate || has('phoneNumber')) {
    const raw = normalizeText(payload.phoneNumber)?.replace(/[\s()-]/g, '');
    const value =
      isUpdate && /^\+?91\d{10}$/.test(raw || '')
        ? `+${raw.replace(/^\+/, '')}`
        : isUpdate && /^\d{10}$/.test(raw || '')
          ? `+91${raw}`
          : raw;
    if (!value) errors.push('Phone number is required');
    else if (!(isUpdate ? /^\+91\d{10}$/.test(value) : PHONE_REGEX.test(value)))
      errors.push('Phone number must be a 10-digit Indian number with +91');
    normalized.phoneNumber = value;
  }

  if (has('emergencyContactPhone')) {
    const raw = normalizeText(payload.emergencyContactPhone)?.replace(/[\s()-]/g, '');
    const value =
      isUpdate && /^\+?91\d{10}$/.test(raw || '')
        ? `+${raw.replace(/^\+/, '')}`
        : isUpdate && /^\d{10}$/.test(raw || '')
          ? `+91${raw}`
          : raw;
    if (value && !(isUpdate ? /^\+91\d{10}$/.test(value) : PHONE_REGEX.test(value))) {
      errors.push('Emergency contact phone must be a 10-digit Indian number with +91');
    }
    normalized.emergencyContactPhone = value || '';
  }

  if (has('aadharNumber')) {
    const value = normalizeText(payload.aadharNumber);
    if (value && !AADHAR_REGEX.test(value)) errors.push('Aadhar must be 12 digits');
    normalized.aadharNumber = value || '';
  }

  if (has('panNumber')) {
    const value = normalizeText(payload.panNumber)?.toUpperCase();
    if (value && !PAN_REGEX.test(value)) errors.push('PAN format is invalid');
    normalized.panNumber = value || '';
  }

  if (has('ifscCode')) {
    const value = normalizeText(payload.ifscCode)?.toUpperCase();
    if (value && !IFSC_REGEX.test(value)) errors.push('IFSC format is invalid');
    normalized.ifscCode = value || '';
  }

  if (has('pinCode')) {
    const value = normalizeText(payload.pinCode);
    if (value && !PIN_REGEX.test(value)) errors.push('Pin code must be 6 digits');
    normalized.pinCode = value || '';
  }

  if (has('bankAccountNumber')) {
    const value = normalizeText(payload.bankAccountNumber);
    if (value && !ACCOUNT_REGEX.test(value)) errors.push('Bank account number must be 8-20 digits');
    normalized.bankAccountNumber = value || '';
  }

  if (has('dateofBirth')) {
    const raw = normalizeText(payload.dateofBirth);
    if (raw) {
      const dob = new Date(raw);
      const now = new Date();
      now.setHours(0, 0, 0, 0);
      if (Number.isNaN(dob.getTime()) || dob >= now) {
        errors.push('Date of birth must be a valid past date');
      } else {
        normalized.dateofBirth = dob;
      }
    } else {
      normalized.dateofBirth = undefined;
    }
  }

  if (has('joinedDate')) {
    const raw = normalizeText(payload.joinedDate);
    if (raw) {
      const joined = new Date(raw);
      if (Number.isNaN(joined.getTime())) {
        errors.push('Joining date must be a valid date');
      } else {
        normalized.joinedDate = joined;
      }
    } else {
      normalized.joinedDate = undefined;
    }
  }

  if (has('employmentType')) {
    const value = normalizeText(payload.employmentType);
    if (value && !ALLOWED_EMPLOYMENT_TYPES.includes(value)) {
      errors.push('Employment type is invalid');
    }
    normalized.employmentType = value || '';
  }

  if (has('onboardingStatus')) {
    const value = normalizeText(payload.onboardingStatus);
    if (value && !ALLOWED_ONBOARDING_STATUS.includes(value)) {
      errors.push('Onboarding status is invalid');
    }
    normalized.onboardingStatus = value || 'draft';
  }

  [
    'department',
    'designation',
    'workLocation',
    'bankName',
    'branchName',
    'address',
    'state',
    'city',
    'district',
    'emergencyContactName',
  ].forEach((field) => {
    if (has(field)) normalized[field] = normalizeText(payload[field]) || '';
  });

  return { errors, normalized };
};

export const addEmployee = async (req, res) => {
  try {
    const {
      name,
      email,
      password,
      phoneNumber,
      department,
      designation,
      employmentType,
      workLocation,
      joinedDate,
      dateofBirth,
      aadharNumber,
      panNumber,
      bankName,
      branchName,
      bankAccountNumber,
      ifscCode,
      address,
      state,
      city,
      district,
      pinCode,
      emergencyContactName,
      emergencyContactPhone,
      onboardingStatus,
    } = req.body;

    if (!password) {
      return res.status(400).json({ message: 'Password is required' });
    }
    const { errors, normalized } = validateEmployeeFields(
      {
        name,
        email,
        phoneNumber,
        department,
        designation,
        employmentType,
        workLocation,
        joinedDate,
        dateofBirth,
        aadharNumber,
        panNumber,
        bankName,
        branchName,
        bankAccountNumber,
        ifscCode,
        address,
        state,
        city,
        district,
        pinCode,
        emergencyContactName,
        emergencyContactPhone,
        onboardingStatus,
      },
      { isUpdate: false }
    );
    if (errors.length) {
      return res.status(400).json({ message: errors[0], errors });
    }

    // Check if the employee already exists (by email, phone, PAN, Aadhar or bank account number)
    const duplicateChecks = [{ email: normalized.email }, { phoneNumber: normalized.phoneNumber }];
    if (normalized.panNumber) duplicateChecks.push({ panNumber: normalized.panNumber });
    if (normalized.aadharNumber) duplicateChecks.push({ aadharNumber: normalized.aadharNumber });
    if (normalized.bankAccountNumber)
      duplicateChecks.push({ bankAccountNumber: normalized.bankAccountNumber });

    const employeeExists = await Employee.findOne({
      $or: duplicateChecks,
    });

    if (employeeExists) {
      if (employeeExists.email === normalized.email) {
        return res.status(400).json({ message: 'Employee with this email already exists' });
      }
      if (employeeExists.phoneNumber === normalized.phoneNumber) {
        return res.status(400).json({ message: 'Employee with this phone number already exists' });
      }
      if (normalized.panNumber && employeeExists.panNumber === normalized.panNumber) {
        return res.status(400).json({ message: 'Employee with this PAN number already exists' });
      }
      if (normalized.aadharNumber && employeeExists.aadharNumber === normalized.aadharNumber) {
        return res.status(400).json({ message: 'Employee with this Aadhar number already exists' });
      }
      if (
        normalized.bankAccountNumber &&
        employeeExists.bankAccountNumber === normalized.bankAccountNumber
      ) {
        return res
          .status(400)
          .json({ message: 'Employee with this bank account number already exists' });
      }
      return res
        .status(400)
        .json({ message: 'Employee with this email or phone number already exists' });
    }

    // Hash the password using bcrypt with salt 10
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    const normalizedName = normalized.name.trim().replace(/\s+/g, ' ');
    const initials = normalizedName
      .split(' ')
      .filter(Boolean)
      .map((part) => part[0].toUpperCase())
      .join('')
      .slice(0, 3);
    const yearSuffix = new Date().getFullYear().toString().slice(-2);
    const sequenceDoc = await EmployeeSequence.findOneAndUpdate(
      { name: 'employee_code' },
      { $inc: { sequence: 1 } },
      { new: true, upsert: true }
    );
    const sequenceNumber = String(sequenceDoc.sequence).padStart(3, '0');
    const employeeCode = `${initials}${yearSuffix}${sequenceNumber}`;

    // Create a new employee
    const employee = new Employee({
      name: normalizedName,
      employeeCode,
      email: normalized.email,
      password: hashedPassword, // Store the hashed password
      phoneNumber: normalized.phoneNumber,
      department: normalized.department,
      designation: normalized.designation,
      employmentType: normalized.employmentType,
      workLocation: normalized.workLocation,
      joinedDate: normalized.joinedDate,
      dateofBirth: normalized.dateofBirth,
      aadharNumber: normalized.aadharNumber,
      panNumber: normalized.panNumber,
      bankName: normalized.bankName,
      branchName: normalized.branchName,
      bankAccountNumber: normalized.bankAccountNumber,
      ifscCode: normalized.ifscCode,
      address: normalized.address,
      state: normalized.state,
      city: normalized.city,
      district: normalized.district,
      pinCode: normalized.pinCode,
      emergencyContactName: normalized.emergencyContactName,
      emergencyContactPhone: normalized.emergencyContactPhone,
      onboardingStatus: normalized.onboardingStatus || 'draft',
    });
    console.log('New Employee Data:', employee);

    await employee.save();

    try {
      await sendOnboardingInvitationEmail(
        normalized.email,
        normalizedName,
        employeeCode,
        password,
        normalized.joinedDate
      );
      console.log('Onboarding email sent successfully to:', normalized.email);
    } catch (emailErr) {
      console.error('Failed to send onboarding invitation email:', emailErr);
    }

    return res.status(201).json({ message: 'Employee added successfully', employee });
  } catch (error) {
    return res.status(500).json({ message: 'Error adding employee', error: error.message });
  }
};

export const updateEmployee = async (req, res) => {
  try {
    if (!req.user || !req.params.id) {
      return res.status(401).json({ message: 'Unauthorized: Invalid or missing token' });
    }

    const updateFields = req.body;
    if (Object.keys(updateFields).length === 0) {
      return res.status(400).json({ message: 'No fields to update' });
    }

    const restrictedFields = [
      'otp',
      'otpExpires',
      'role',
      '_id',
      'isVerified',
      'createdAt',
      'salary',
      'employmentStatus',
      'isActive',
      'relievedDate',
      'reliefReason',
    ];
    const updates = Object.keys(updateFields).reduce((acc, field) => {
      if (!restrictedFields.includes(field)) {
        acc[field] = updateFields[field];
      }
      return acc;
    }, {});

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ message: 'No valid fields to update' });
    }

    const { errors, normalized } = validateEmployeeFields(updates, { isUpdate: true });
    if (errors.length) {
      return res.status(400).json({ message: errors[0], errors });
    }

    const duplicateChecks = [];
    if (normalized.email) duplicateChecks.push({ email: normalized.email });
    if (normalized.phoneNumber)
      duplicateChecks.push({
        phoneNumber: {
          $in: [
            normalized.phoneNumber,
            normalized.phoneNumber.slice(3),
            normalized.phoneNumber.slice(1),
          ],
        },
      });
    if (normalized.panNumber) duplicateChecks.push({ panNumber: normalized.panNumber });
    if (normalized.aadharNumber) duplicateChecks.push({ aadharNumber: normalized.aadharNumber });
    if (normalized.bankAccountNumber)
      duplicateChecks.push({ bankAccountNumber: normalized.bankAccountNumber });

    if (duplicateChecks.length) {
      const existingEmployee = await Employee.findOne({
        _id: { $ne: req.params.id },
        $or: duplicateChecks,
      });
      if (existingEmployee) {
        if (normalized.email && existingEmployee.email === normalized.email) {
          return res.status(400).json({ message: 'Employee with this email already exists' });
        }
        if (
          normalized.phoneNumber &&
          [
            normalized.phoneNumber,
            normalized.phoneNumber.slice(3),
            normalized.phoneNumber.slice(1),
          ].includes(existingEmployee.phoneNumber)
        ) {
          return res
            .status(400)
            .json({ message: 'Employee with this phone number already exists' });
        }
        if (normalized.panNumber && existingEmployee.panNumber === normalized.panNumber) {
          return res.status(400).json({ message: 'Employee with this PAN number already exists' });
        }
        if (normalized.aadharNumber && existingEmployee.aadharNumber === normalized.aadharNumber) {
          return res
            .status(400)
            .json({ message: 'Employee with this Aadhar number already exists' });
        }
        if (
          normalized.bankAccountNumber &&
          existingEmployee.bankAccountNumber === normalized.bankAccountNumber
        ) {
          return res
            .status(400)
            .json({ message: 'Employee with this bank account number already exists' });
        }
        return res
          .status(400)
          .json({ message: 'Another employee already uses one of these details' });
      }
    }

    // Capture previous onboardingStatus so we can detect a transition into
    // `terminated` / `inactive` and trigger the holiday-credit forfeit hook
    // exactly once per transition (Requirement 12.1).
    const previousEmployee = await Employee.findById(req.params.id).select(
      'onboardingStatus employmentStatus'
    );
    if (!previousEmployee) {
      return res.status(404).json({ message: 'Employee not found' });
    }
    if (
      previousEmployee.employmentStatus === 'relieved' ||
      previousEmployee.employmentStatus === 'deleting'
    ) {
      return res.status(403).json({ message: 'Past employee records cannot be edited' });
    }
    const previousStatus = previousEmployee.onboardingStatus;

    const updatedEmployee = await Employee.findByIdAndUpdate(
      req.params.id, // Use the employee ID from params
      { $set: normalized },
      { new: true, runValidators: true }
    ).select('-isVerified -otp -otpExpires -createdAt -updatedAt -role -password');

    if (!updatedEmployee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    // Forfeit available holiday credits only on the boundary transition
    // (non-terminated -> terminated/inactive). Re-saving an already-terminated
    // employee must not re-fire the hook.
    if (
      isTerminatedStatus(updatedEmployee.onboardingStatus) &&
      !isTerminatedStatus(previousStatus)
    ) {
      await safeForfeitEmployeeCredits(updatedEmployee._id);
    }

    res.status(200).json({
      message: 'Employee data updated successfully',
      employee: updatedEmployee,
    });
  } catch (err) {
    if (err.code === 11000) {
      const field = Object.keys(err.keyPattern || {})[0] || 'detail';
      return res.status(409).json({ message: `Another employee already uses this ${field}` });
    }
    if (err.name === 'ValidationError' || err.name === 'CastError') {
      return res.status(400).json({ message: err.message });
    }
    res.status(500).json({ message: 'Error updating employee data', error: err.message });
  }
};

// Delete an employee by ID

export const deleteEmployee = async (req, res) => {
  try {
    const { id } = req.params;

    if (!id) {
      return res.status(400).json({ message: 'Bad Request: No employee ID provided' });
    }

    const employee = await Employee.findByIdAndUpdate(
      id,
      { employmentStatus: 'deleting', isActive: false },
      { new: true }
    );
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }
    setImmediate(() => purgeEmployeeData(employee._id));
    return res.status(202).json({ message: 'Employee deletion started in the background' });
  } catch (error) {
    return res.status(500).json({ message: 'Error deleting employee', error: error.message });
  }
};

// Delete an employee by employeeCode
export const deleteEmployeeByCode = async (req, res) => {
  try {
    const { employeeCode } = req.params;

    if (!employeeCode) {
      return res.status(400).json({ message: 'Bad Request: No employee code provided' });
    }

    const normalizedCode = employeeCode.trim().toUpperCase();
    const employee = await Employee.findOneAndUpdate(
      { employeeCode: normalizedCode },
      { employmentStatus: 'deleting', isActive: false },
      { new: true }
    );
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }
    setImmediate(() => purgeEmployeeData(employee._id));
    return res.status(202).json({ message: 'Employee deletion started in the background' });
  } catch (error) {
    return res.status(500).json({ message: 'Error deleting employee', error: error.message });
  }
};

// Keep the employee until all dependent records are removed. A failed purge can
// be retried through either delete endpoint without losing the employee ID.
const purgeEmployeeData = async (employeeId) => {
  try {
    const { deleteEmployeePhotos } = await import('../services/attendanceEvidenceService.js');
    await deleteEmployeePhotos(employeeId);
    const collection = (name) => mongoose.connection.db.collection(name);
    const payrollIds = await collection('payrolls')
      .find({ employee: employeeId }, { projection: { _id: 1 } })
      .toArray();
    if (payrollIds.length) {
      await collection('payrollhistories').deleteMany({
        payroll: { $in: payrollIds.map((payroll) => payroll._id) },
      });
    }
    const names = [
      'attendances',
      'checkinsessions',
      'dailyreports',
      'extraallowances',
      'holidaycredits',
      'latecheckins',
      'leaves',
      'payrolls',
      'salaries',
      'loanadvances',
      'selectedholidays',
      'leavetemplateassignments',
      'templateassignments',
    ];
    for (const name of names) {
      await collection(name).deleteMany({ employee: employeeId });
    }
    const tasks = await collection('tasks')
      .find({ assignedTo: employeeId }, { projection: { _id: 1 } })
      .toArray();
    if (tasks.length) {
      await collection('taskcomments').deleteMany({ task: { $in: tasks.map((task) => task._id) } });
    }
    await collection('taskcomments').deleteMany({ author: employeeId });
    await collection('tasks').deleteMany({ assignedTo: employeeId });
    await collection('tasks').updateMany(
      { assignedEmployeeIds: employeeId },
      { $pull: { assignedEmployeeIds: employeeId } }
    );
    await Employee.findByIdAndDelete(employeeId);
  } catch (error) {
    console.error('Employee background deletion failed:', employeeId, error);
  }
};

export const resumePendingEmployeeDeletions = async () => {
  const pending = await Employee.find({ employmentStatus: 'deleting' }).select('_id').lean();
  for (const employee of pending) setImmediate(() => purgeEmployeeData(employee._id));
};

export const relieveEmployee = async (req, res) => {
  try {
    const { reliefDate, reason = '' } = req.body;
    const parsed = /^\d{4}-\d{2}-\d{2}$/.test(reliefDate || '')
      ? new Date(`${reliefDate}T00:00:00.000Z`)
      : null;
    if (
      !parsed ||
      Number.isNaN(parsed.getTime()) ||
      parsed.toISOString().slice(0, 10) !== reliefDate
    ) {
      return res.status(400).json({ message: 'A valid relief date is required' });
    }
    const employee = await Employee.findOneAndUpdate(
      { _id: req.params.id, employmentStatus: { $nin: ['relieved', 'deleting'] } },
      {
        employmentStatus: 'relieved',
        isActive: false,
        relievedDate: parsed,
        reliefReason: String(reason).trim().slice(0, 2000),
      },
      { new: true }
    ).select('-password -otp -otpExpires');
    if (!employee) return res.status(404).json({ message: 'Active employee not found' });
    await safeForfeitEmployeeCredits(employee._id);
    return res.status(200).json({ message: 'Employee relieved', employee });
  } catch (error) {
    return res.status(500).json({ message: 'Error relieving employee', error: error.message });
  }
};

// Get All Employees
export const getAllEmployees = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip = (page - 1) * limit;

    // Fetch employees with pagination
    const filter =
      req.query.status === 'past'
        ? { employmentStatus: 'relieved' }
        : { employmentStatus: { $nin: ['relieved', 'deleting'] } };
    const employees = await Employee.find(filter)
      .skip(skip)
      .limit(limit)
      .sort({ createdAt: -1 })
      .select('-password -otp -otpExpires -isVerified -updatedAt -__v -salary')
      .lean();

    // Get total count of employees for pagination meta
    const totalEmployees = await Employee.countDocuments(filter);

    res.status(200).json({
      message: 'Employee list fetched successfully',
      pagination: {
        currentPage: page,
        totalPages: Math.ceil(totalEmployees / limit),
        totalEmployees,
        limit,
      },
      employees,
    });
  } catch (err) {
    res.status(500).json({ message: 'Error fetching employee list', error: err.message });
  }
};

// Get my profile employee
export const getMyProfile = async (req, res) => {
  try {
    const { _id } = req.user;

    if (!req.user || !req.user._id) {
      return res.status(401).json({ message: 'Unauthorized: Invalid or missing token' });
    }

    const employee = await Employee.findOne({
      _id,
      employmentStatus: { $nin: ['relieved', 'deleting'] },
    }).select('-password -isVerified -otp -otpExpires -createdAt -updatedAt -__v -salary');

    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    res.status(200).json({ message: 'Employee profile fetched successfully', employee });
  } catch (err) {
    res.status(500).json({ message: 'Error fetching employee profile', error: err.message });
  }
};

// Find employee by id, phoneNumber, name or email
export const getEmployee = async (req, res) => {
  try {
    const { id, email, phoneNumber, name } = req.query;

    // Validate query parameters
    if (!id && !email && !phoneNumber && !name) {
      return res.status(400).json({
        message: 'Please provide at least one of the following: id, email, phoneNumber, or name',
      });
    }

    // Construct a dynamic query object
    const query = {
      $or: [
        id ? { _id: id } : null,
        email ? { email } : null,
        phoneNumber ? { phoneNumber } : null,
        name ? { name: { $regex: name, $options: 'i' } } : null, // Partial case-insensitive match for name
      ].filter(Boolean), // Remove null values
    };

    // Find employee
    query.employmentStatus =
      req.user.role === 'admin' && req.query.includePast === '1'
        ? 'relieved'
        : { $nin: ['relieved', 'deleting'] };
    const employee = await Employee.findOne(query).select('-password -otp -otpExpires');

    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    res.status(200).json({ message: 'Employee fetched successfully', employee });
  } catch (err) {
    res.status(500).json({ message: 'Error fetching employee', error: err.message });
  }
};

// api to add predefined checkin time for employee
export const addPredefinedCheckInTime = async (req, res) => {
  try {
    const { id } = req.params;
    if (!id) {
      return res.status(401).json({ message: 'Unauthorized: INo employee id' });
    }

    const employee = await Employee.findById(id);
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    employee.predefinedCheckInTime = req.body.predefinedCheckInTime;
    await employee.save();

    res.status(200).json({ message: 'Predefined check-in time added successfully', employee });
  } catch (err) {
    res.status(500).json({ message: 'Error adding predefined check-in time', error: err.message });
  }
};

export const addEmployeeDocument = async (req, res) => {
  try {
    const { id } = req.params;
    const { title, type = 'other', fileName = '', mimeType = '', fileData } = req.body;

    if (!id) {
      return res.status(400).json({ message: 'Employee id is required' });
    }

    if (!title || !fileData) {
      return res.status(400).json({ message: 'Document title and file data are required' });
    }

    const employee = await Employee.findById(id);
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    employee.documents.push({
      title,
      type,
      fileName,
      mimeType,
      fileData,
      uploadedAt: new Date(),
    });

    await employee.save();

    return res.status(201).json({
      message: 'Document uploaded successfully',
      documents: employee.documents,
    });
  } catch (error) {
    return res.status(500).json({ message: 'Error uploading document', error: error.message });
  }
};

export const deleteEmployeeDocument = async (req, res) => {
  try {
    const { id, documentId } = req.params;

    const employee = await Employee.findById(id);
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    employee.documents = employee.documents.filter((doc) => doc._id.toString() !== documentId);
    await employee.save();

    return res.status(200).json({
      message: 'Document deleted successfully',
      documents: employee.documents,
    });
  } catch (error) {
    return res.status(500).json({ message: 'Error deleting document', error: error.message });
  }
};
