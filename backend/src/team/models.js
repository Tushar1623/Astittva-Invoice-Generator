const mongoose = require('mongoose');
const { Schema } = mongoose;

const DESIGNATION_ENUM = [
  'GENERAL_MANAGER',
  'MANAGER',
  'DEPUTY_MANAGER',
  'SALES_EXECUTIVE',
  'TELECALLER',
];

const userSchema = new Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: {
      type: String,
      enum: ['ADMIN', ...DESIGNATION_ENUM],
      default: 'TELECALLER',
    },
    employee: { type: Schema.Types.ObjectId, ref: 'Employee', default: null },
    branch: { type: Schema.Types.ObjectId, ref: 'Branch', default: null },
    division: { type: Schema.Types.ObjectId, ref: 'Division', default: null },
    canViewSalary: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    lastLoginAt: Date,
  },
  { timestamps: true }
);

const branchSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    address: { type: String, default: '', trim: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

const divisionSchema = new Schema(
  {
    divisionId: { type: String, required: true, unique: true, index: true },
    divisionName: { type: String, required: true, trim: true },
    divisionCode: { type: String, required: true, uppercase: true, trim: true },
    branch: { type: Schema.Types.ObjectId, ref: 'Branch', required: true, index: true },
    generalManager: { type: Schema.Types.ObjectId, ref: 'Employee', default: null, index: true },
    description: { type: String, default: '', trim: true },
    status: { type: String, enum: ['ACTIVE', 'INACTIVE'], default: 'ACTIVE', index: true },
  },
  { timestamps: true, collection: 'divisions' }
);

divisionSchema.index({ branch: 1, divisionCode: 1 }, { unique: true });

const departmentSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    branch: { type: Schema.Types.ObjectId, ref: 'Branch', default: null },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

const designationSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    hierarchyLevel: { type: Number, required: true, min: 1 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

const employeeSchema = new Schema(
  {
    employeeId: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    mobile: { type: String, required: true, trim: true },
    gender: { type: String, enum: ['MALE', 'FEMALE', 'OTHER', ''], default: '' },
    photo: { type: String, default: null },
    address: { type: String, default: '' },
    designation: { type: String, enum: DESIGNATION_ENUM, required: true, index: true },
    branch: { type: Schema.Types.ObjectId, ref: 'Branch', required: true, index: true },
    generalManager: { type: Schema.Types.ObjectId, ref: 'Employee', default: null, index: true },
    division: { type: Schema.Types.ObjectId, ref: 'Division', default: null, index: true },
    department: { type: Schema.Types.ObjectId, ref: 'Department', default: null },
    position: { type: Schema.Types.ObjectId, ref: 'Position', default: null, index: true },
    reportingType: { type: String, enum: ['STANDARD', 'DIRECT_GM'], default: 'STANDARD' },
    reportingTo: { type: Schema.Types.ObjectId, ref: 'Employee', default: null, index: true },
    monthlySalary: { type: Number, default: 0, min: 0 },
    annualCTC: { type: Number, default: 0, min: 0 },
    salaryEffectiveDate: { type: Date, default: Date.now },
    salaryStatus: { type: String, enum: ['ACTIVE', 'INACTIVE'], default: 'ACTIVE' },
    dateOfJoining: { type: Date, default: Date.now, index: true },
    employmentType: {
      type: String,
      enum: ['FULL_TIME', 'PART_TIME', 'CONTRACT'],
      default: 'FULL_TIME',
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'INACTIVE', 'ON_LEAVE', 'RESIGNED', 'TERMINATED'],
      default: 'ACTIVE',
      index: true,
    },
    emergencyContact: { type: String, default: '' },
    previousExperience: { type: String, default: '' },
    notes: { type: String, default: '' },
    documentName: { type: String, default: '' },
  },
  { timestamps: true }
);

employeeSchema.pre('save', function (next) {
  if (this.reportingTo && this.reportingTo.equals && this.reportingTo.equals(this._id)) {
    return next(new Error('Employee cannot report to themselves'));
  }
  if (this.isModified('monthlySalary')) {
    this.annualCTC = (this.monthlySalary || 0) * 12;
  }
  next();
});

const positionSchema = new Schema(
  {
    positionId: { type: String, required: true, unique: true, index: true },
    positionName: { type: String, required: true, trim: true },
    designation: { type: String, enum: DESIGNATION_ENUM, required: true, index: true },
    branch: { type: Schema.Types.ObjectId, ref: 'Branch', required: true, index: true },
    generalManager: { type: Schema.Types.ObjectId, ref: 'Employee', default: null, index: true },
    division: { type: Schema.Types.ObjectId, ref: 'Division', default: null, index: true },
    department: { type: Schema.Types.ObjectId, ref: 'Department', default: null },
    reportingLevel: { type: Number, default: 1 },
    reportsToPosition: { type: Schema.Types.ObjectId, ref: 'Position', default: null },
    approvedHeadcount: { type: Number, default: 1, min: 1 },
    filledHeadcount: { type: Number, default: 0, min: 0 },
    assignedEmployee: { type: Schema.Types.ObjectId, ref: 'Employee', default: null },
    status: {
      type: String,
      enum: ['FILLED', 'VACANT', 'INACTIVE'],
      default: 'VACANT',
      index: true,
    },
  },
  { timestamps: true }
);

const historySchema = new Schema(
  {
    employee: { type: Schema.Types.ObjectId, ref: 'Employee', required: true, index: true },
    action: { type: String, required: true },
    before: Schema.Types.Mixed,
    after: Schema.Types.Mixed,
    effectiveAt: { type: Date, default: Date.now },
    effectiveFrom: { type: String, default: '' },
    reason: { type: String, default: '' },
    changedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    remarks: String,
    branch: { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
  },
  { timestamps: true, collection: 'employee_history' }
);

const positionHistorySchema = new Schema(
  {
    position: { type: Schema.Types.ObjectId, ref: 'Position', required: true, index: true },
    action: { type: String, required: true },
    before: Schema.Types.Mixed,
    after: Schema.Types.Mixed,
    effectiveFrom: { type: String, default: '' },
    changedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    remarks: { type: String, default: '' },
  },
  { timestamps: true, collection: 'position_history' }
);

const activitySchema = new Schema(
  {
    actor: { type: Schema.Types.ObjectId, ref: 'User' },
    action: String,
    entityType: String,
    entityId: Schema.Types.ObjectId,
    details: Schema.Types.Mixed,
  },
  { timestamps: true }
);

const counterSchema = new Schema({
  _id: String,
  sequence: { type: Number, default: 0 },
});

const salaryHistorySchema = new Schema(
  {
    employee: { type: Schema.Types.ObjectId, ref: 'Employee', required: true, index: true },
    previousMonthlySalary: { type: Number, default: 0 },
    newMonthlySalary: { type: Number, required: true, min: 0 },
    previousAnnualCTC: { type: Number, default: 0 },
    newAnnualCTC: { type: Number, required: true, min: 0 },
    effectiveDate: { type: Date, default: Date.now },
    reason: { type: String, default: '' },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, collection: 'salary_history' }
);

const schemas = {
  User: userSchema,
  Branch: branchSchema,
  Division: divisionSchema,
  Department: departmentSchema,
  Designation: designationSchema,
  Employee: employeeSchema,
  Position: positionSchema,
  EmployeeHistory: historySchema,
  PositionHistory: positionHistorySchema,
  SalaryHistory: salaryHistorySchema,
  ReportingHistory: historySchema.clone(),
  ActivityLog: activitySchema,
  Counter: counterSchema,
};

let teamConn = null;
let allModelsRegistered = false;

function getTeamConnection() {
  const teamDbName = process.env.TEAM_DB_NAME || 'astittva_team_management';
  if (!teamConn || mongoose.connection.readyState !== 1) {
    teamConn = mongoose.connection.useDb(teamDbName, { useCache: true });
  }
  if (!allModelsRegistered && mongoose.connection.readyState === 1) {
    for (const [name, schema] of Object.entries(schemas)) {
      if (!teamConn.models[name]) {
        teamConn.model(name, schema);
      }
    }
    allModelsRegistered = true;
  }
  return teamConn;
}

function createModelProxy(modelName) {
  function getTargetModel() {
    const conn = getTeamConnection();
    return conn.models[modelName] || conn.model(modelName, schemas[modelName]);
  }

  return new Proxy(function () {}, {
    construct(target, args) {
      const M = getTargetModel();
      return new M(...args);
    },
    get(target, prop) {
      const M = getTargetModel();
      const val = M[prop];
      return typeof val === 'function' ? val.bind(M) : val;
    },
    set(target, prop, value) {
      const M = getTargetModel();
      M[prop] = value;
      return true;
    },
  });
}

module.exports = {
  DESIGNATION_ENUM,
  User: createModelProxy('User'),
  Branch: createModelProxy('Branch'),
  Division: createModelProxy('Division'),
  Department: createModelProxy('Department'),
  Designation: createModelProxy('Designation'),
  Employee: createModelProxy('Employee'),
  Position: createModelProxy('Position'),
  EmployeeHistory: createModelProxy('EmployeeHistory'),
  PositionHistory: createModelProxy('PositionHistory'),
  SalaryHistory: createModelProxy('SalaryHistory'),
  ReportingHistory: createModelProxy('ReportingHistory'),
  ActivityLog: createModelProxy('ActivityLog'),
  Counter: createModelProxy('Counter'),
};
