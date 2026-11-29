const { Counter } = require('./models');

const employeePrefix = {
  GENERAL_MANAGER: 'EMP-GM',
  MANAGER: 'EMP-MGR',
  DEPUTY_MANAGER: 'EMP-DM',
  SALES_EXECUTIVE: 'EMP-SE',
  TELECALLER: 'EMP-TC',
};

const positionPrefix = {
  GENERAL_MANAGER: 'POS-GM',
  MANAGER: 'POS-MGR',
  DEPUTY_MANAGER: 'POS-DM',
  SALES_EXECUTIVE: 'POS-SE',
  TELECALLER: 'POS-TC',
};

const DESIGNATION_LEVELS = {
  GENERAL_MANAGER: 1,
  MANAGER: 2,
  DEPUTY_MANAGER: 3,
  SALES_EXECUTIVE: 3,
  TELECALLER: 4,
};

async function nextId(key, prefix, pad = 4) {
  const c = await Counter.findOneAndUpdate(
    { _id: key },
    { $inc: { sequence: 1 } },
    { new: true, upsert: true }
  );
  return `${prefix}-${String(c.sequence).padStart(pad, '0')}`;
}

async function nextEmployeeId() {
  return nextId('AST-EMP', 'AST-EMP', 4);
}

async function nextPositionId() {
  return nextId('AST-POS', 'AST-POS', 4);
}

async function nextDivisionId() {
  return nextId('AST-DIV', 'AST-DIV', 4);
}

module.exports = {
  nextId,
  nextEmployeeId,
  nextPositionId,
  nextDivisionId,
  employeePrefix,
  positionPrefix,
  DESIGNATION_LEVELS,
};
