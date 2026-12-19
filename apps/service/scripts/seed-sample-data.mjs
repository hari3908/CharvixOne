const apiBase = new URL(process.env.CHARVIX_API_BASE_URL ?? 'http://127.0.0.1:3000');
if (!['localhost', '127.0.0.1', '::1'].includes(apiBase.hostname)) {
  throw new Error('Sample data can only be seeded through a local API server.');
}
if (process.env.NODE_ENV === 'production') {
  throw new Error('The local sample-data seeder cannot run in production.');
}

const email = (process.env.CHARVIX_DEMO_EMAIL ?? 'demo@charvix.one').trim().toLowerCase();
const password = process.env.CHARVIX_DEMO_PASSWORD ?? 'CharvixDemo!2026';
const workspaceName = 'Charvix Sample Workspace';
const marker = 'CHARVIX-SAMPLE';
let cookie;

async function request(path, { method = 'GET', body, headers = {} } = {}) {
  const response = await fetch(new URL(path, apiBase), {
    method,
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(cookie ? { Cookie: cookie } : {}),
      ...headers,
    },
    body: body === undefined
      ? undefined
      : headers['Content-Type'] === 'text/csv' && typeof body === 'string'
        ? body
        : JSON.stringify(body),
  });
  const text = await response.text();
  let payload = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      throw new Error(`The API returned an unreadable response for ${method} ${path}.`);
    }
  }
  if (!response.ok) {
    const message = payload && typeof payload.error === 'string'
      ? payload.error
      : `Request failed with HTTP ${response.status}: ${method} ${path}`;
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }
  return payload;
}

function saveSession(response) {
  const setCookie = response.headers.get('set-cookie');
  if (!setCookie) throw new Error('Authentication succeeded but the API did not set a session cookie.');
  cookie = setCookie.split(';', 1)[0];
}

async function authenticate() {
  try {
    const response = await fetch(new URL('/v1/auth/login', apiBase), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    if (response.ok) {
      saveSession(response);
      console.log(`Signed in as ${email}.`);
      return;
    }
    if (response.status !== 401) {
      const payload = await response.json().catch(() => null);
      throw new Error(payload?.error ?? `Login failed with HTTP ${response.status}.`);
    }
  } catch (error) {
    if (error instanceof TypeError) {
      throw new Error(`Cannot reach the local API at ${apiBase.origin}. Start the service and retry.`);
    }
    throw error;
  }

  const response = await fetch(new URL('/v1/auth/register', apiBase), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw new Error(
      payload?.error ??
      `Could not create or sign in to ${email}. Set CHARVIX_DEMO_EMAIL and CHARVIX_DEMO_PASSWORD to valid local credentials.`,
    );
  }
  saveSession(response);
  console.log(`Created the local demo login ${email}.`);
}

async function ensureCollection(path, predicate, createBody) {
  const rows = await request(path);
  const existing = rows.find(predicate);
  if (existing) return existing;
  return request(path, { method: 'POST', body: createBody });
}

function accountByCode(accounts, code) {
  const account = accounts.find((row) => row.code === code && row.active);
  if (!account) throw new Error(`The workspace chart is missing active account ${code}.`);
  return account;
}

function localDate(date = new Date()) {
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 10);
}

function plusDays(dateString, days) {
  const date = new Date(`${dateString}T12:00:00`);
  date.setDate(date.getDate() + days);
  return localDate(date);
}

await authenticate();

let companies = await request('/v1/companies');
let company = companies.find((row) => row.name === workspaceName);
if (!company) {
  company = await request('/v1/companies', {
    method: 'POST',
    body: {
      companyName: workspaceName,
      branchName: 'Main office',
      currencyCode: 'USD',
      financialYearStart: `${new Date().getFullYear()}-01-01`,
    },
  });
  console.log(`Created workspace ${workspaceName}.`);
}

const companyPath = `/v1/companies/${company.id}`;
await request(`${companyPath}/accounts/initialize`, { method: 'POST', body: {} });
let accounts = await request(`${companyPath}/accounts`);
let recoverableTax = accounts.find((row) => row.code === '1150');
if (!recoverableTax) {
  recoverableTax = await request(`${companyPath}/accounts`, {
    method: 'POST',
    body: {
      code: '1150',
      name: 'Recoverable tax',
      accountType: 'ASSET',
      cashBank: false,
    },
  });
  accounts = await request(`${companyPath}/accounts`);
}

const bankGl = accountByCode(accounts, '1010');
const revenue = accountByCode(accounts, '4000');
const inventoryGl = accountByCode(accounts, '1200');
const cogs = accountByCode(accounts, '5000');
const taxPayable = accountByCode(accounts, '2100');
recoverableTax = accountByCode(accounts, '1150');
async function ensureAccount(code, name, accountType) {
  const existing = accounts.find((row) => row.code === code && row.active);
  if (existing) return existing;
  const created = await request(`${companyPath}/accounts`, {
    method: 'POST',
    body: { code, name, accountType, cashBank: false },
  });
  accounts = await request(`${companyPath}/accounts`);
  return accounts.find((row) => row.id === created.id) ?? created;
}

const accumulatedDepreciation = await ensureAccount('1590', 'Accumulated depreciation', 'ASSET');
const depreciationExpense = await ensureAccount('6310', 'Depreciation expense', 'EXPENSE');
const wagesPayable = await ensureAccount('2300', 'Wages payable', 'LIABILITY');
const payrollDeductionsPayable = await ensureAccount('2310', 'Payroll deductions payable', 'LIABILITY');
const today = localDate();
const dueDate = plusDays(today, 30);

const customer = await ensureCollection(
  `${companyPath}/customers`,
  (row) => row.name === 'Charvix Sample Customer',
  {
    name: 'Charvix Sample Customer',
    email: 'sample.customer@charvix.local',
    phone: '555-0101',
    billingAddress: '100 Example Street',
  },
);
const supplier = await ensureCollection(
  `${companyPath}/suppliers`,
  (row) => row.name === 'Charvix Sample Supplier',
  {
    name: 'Charvix Sample Supplier',
    email: 'sample.supplier@charvix.local',
    phone: '555-0102',
    billingAddress: '200 Example Avenue',
  },
);

let taxCodes = await request(`${companyPath}/tax-codes`);
let salesTax = taxCodes.find((row) => row.code === 'SAMPLE-SALES');
if (!salesTax) {
  salesTax = await request(`${companyPath}/tax-codes`, {
    method: 'POST',
    body: {
      code: 'SAMPLE-SALES',
      name: 'Sample sales tax 5%',
      scope: 'SALES',
      rate: 5,
      accountId: taxPayable.id,
    },
  });
}
let purchaseTax = taxCodes.find((row) => row.code === 'SAMPLE-PURCHASE');
if (!purchaseTax) {
  purchaseTax = await request(`${companyPath}/tax-codes`, {
    method: 'POST',
    body: {
      code: 'SAMPLE-PURCHASE',
      name: 'Sample purchase tax 5%',
      scope: 'PURCHASE',
      rate: 5,
      accountId: recoverableTax.id,
    },
  });
}

const warehouse = await ensureCollection(
  `${companyPath}/warehouses`,
  (row) => row.code === 'SAMPLE-MAIN',
  { code: 'SAMPLE-MAIN', name: 'Sample main warehouse' },
);
const remoteWarehouse = await ensureCollection(
  `${companyPath}/warehouses`,
  (row) => row.code === 'SAMPLE-REMOTE',
  { code: 'SAMPLE-REMOTE', name: 'Sample remote warehouse' },
);
const inventoryItemsPath = `${companyPath}/inventory/items`;
const item = await ensureCollection(
  inventoryItemsPath,
  (row) => row.sku === 'SAMPLE-001',
  {
    sku: 'SAMPLE-001',
    name: 'Sample desk lamp',
    unitOfMeasure: 'each',
    revenueAccountId: revenue.id,
    inventoryAccountId: inventoryGl.id,
    cogsAccountId: cogs.id,
  },
);

const purchaseOrderMarker = `${marker}-PO`;
await ensureCollection(
  `${companyPath}/purchase-orders`,
  (row) => row.notes === purchaseOrderMarker,
  {
    supplierId: supplier.id,
    orderedOn: today,
    expectedOn: dueDate,
    notes: purchaseOrderMarker,
    lines: [{
      expenseAccountId: cogs.id,
      description: 'Sample desk lamp',
      quantity: 10,
      unitPrice: 15,
    }],
  },
);

const billReference = `${marker}-BILL`;
let bills = await request(`${companyPath}/purchase-bills`);
let bill = bills.find((row) => row.supplierReference === billReference);
let newBill = false;
if (!bill) {
  bill = await request(`${companyPath}/purchase-bills`, {
    method: 'POST',
    body: {
      supplierId: supplier.id,
      issueDate: today,
      dueDate,
      supplierReference: billReference,
      notes: 'Sample stock replenishment',
      lines: [{
        expenseAccountId: inventoryGl.id,
        description: 'Sample desk lamp',
        quantity: 10,
        unitPrice: 15,
        taxCodeId: purchaseTax.id,
        inventoryItemId: item.id,
        warehouseId: warehouse.id,
      }],
    },
  });
  newBill = true;
}

const purchaseReturnReason = `${marker} supplier return`;
const purchaseReturns = await request(`${companyPath}/purchase-returns`);
if (!purchaseReturns.some((row) => row.billId === bill.id && row.reason === purchaseReturnReason)) {
  await request(`${companyPath}/purchase-bills/${bill.id}/returns`, {
    method: 'POST',
    body: {
      returnedOn: today,
      reason: purchaseReturnReason,
      amount: 15,
      inventoryReturnLines: [{
        inventoryItemId: item.id,
        warehouseId: warehouse.id,
        quantity: 1,
      }],
    },
  });
}

const salesQuoteMarker = `${marker} consulting and supplies quote`;
const quotes = await request(`${companyPath}/quotes`);
if (!quotes.some((row) => row.customerId === customer.id)) {
  await request(`${companyPath}/quotes`, {
    method: 'POST',
    body: {
      customerId: customer.id,
      issuedOn: today,
      expiresOn: dueDate,
      notes: salesQuoteMarker,
      lines: [{
        revenueAccountId: revenue.id,
        description: 'Sample lamp installation',
        quantity: 1,
        unitPrice: 45,
        taxCodeId: salesTax.id,
      }],
    },
  });
}

const recurringName = `${marker} monthly maintenance`;
const recurringInvoices = await request(`${companyPath}/recurring-invoices`);
if (!recurringInvoices.some((row) => row.name === recurringName)) {
  await request(`${companyPath}/recurring-invoices`, {
    method: 'POST',
    body: {
      customerId: customer.id,
      name: recurringName,
      nextIssueOn: dueDate,
      intervalMonths: 1,
      dueDays: 30,
      lines: [{
        revenueAccountId: revenue.id,
        description: 'Sample monthly maintenance',
        quantity: 1,
        unitPrice: 25,
        taxCodeId: salesTax.id,
      }],
    },
  });
}

let invoices = await request(`${companyPath}/invoices`);
let invoice = invoices.find((row) => row.customerId === customer.id);
let newInvoice = false;
if (!invoice) {
  invoice = await request(`${companyPath}/invoices`, {
    method: 'POST',
    body: {
      customerId: customer.id,
      issueDate: today,
      dueDate,
      notes: `${marker} inventory sale`,
      lines: [{
        revenueAccountId: revenue.id,
        description: 'Sample desk lamp',
        quantity: 4,
        unitPrice: 25,
        taxCodeId: salesTax.id,
        inventoryItemId: item.id,
        warehouseId: warehouse.id,
      }],
    },
  });
  newInvoice = true;
}

const receiptsPath = `${companyPath}/invoices/${invoice.id}/receipts`;
const receipts = await request(receiptsPath);
if (!receipts.length && Number(invoice.balanceDue) > 0) {
  await request(receiptsPath, {
    method: 'POST',
    body: {
      cashAccountId: bankGl.id,
      receivedOn: today,
      amount: Math.min(50, Number(invoice.balanceDue)),
    },
  });
}

if (newInvoice) {
  await request(`${companyPath}/invoices/${invoice.id}/credit-notes`, {
    method: 'POST',
    body: {
      issuedOn: today,
      reason: `${marker} customer return`,
      revenueAccountId: revenue.id,
      amount: 10,
      inventoryReturnLines: [{
        inventoryItemId: item.id,
        warehouseId: warehouse.id,
        quantity: 1,
      }],
    },
  });
} else {
  const journals = await request(`${companyPath}/journals`);
  const alreadyCredited = journals.some((row) =>
    typeof row.description === 'string' &&
    row.description.includes(`for ${invoice.invoiceNumber}`) &&
    row.description.startsWith('Credit note '));
  if (!alreadyCredited && newBill) {
    console.log('Existing sample invoice found; customer return was left unchanged to avoid duplicate credits.');
  }
}

const paymentRows = await request(`${companyPath}/reports/payables`);
const payable = paymentRows.find((row) => row.id === bill.id);
const returnedAmount = 15;
const expectedBeforePayment = Math.max(0, Number(bill.total) - returnedAmount);
if (payable && payable.balanceDue > 40 && payable.balanceDue >= expectedBeforePayment - 0.01) {
  await request(`${companyPath}/purchase-bills/${bill.id}/payments`, {
    method: 'POST',
    body: {
      cashAccountId: bankGl.id,
      paidOn: today,
      amount: 40,
    },
  });
}

const bankAccountsPath = `${companyPath}/bank-accounts`;
const bankAccounts = await request(bankAccountsPath);
let bankAccount = bankAccounts.find((row) => row.accountId === bankGl.id);
if (!bankAccount) {
  bankAccount = await request(bankAccountsPath, {
    method: 'POST',
    body: {
      accountId: bankGl.id,
      displayName: 'Sample operating bank',
      accountLastFour: '0101',
    },
  });
}

const statementPath = `${companyPath}/bank-accounts/${bankAccount.id}/statement-lines`;
const statementLines = await request(statementPath);
const statementSeeds = [
  { reference: `${marker}-DEPOSIT`, description: 'Sample customer receipt', amount: 50 },
  { reference: `${marker}-PAYMENT`, description: 'Sample supplier payment', amount: -40 },
];
for (const line of statementSeeds) {
  if (!statementLines.some((row) => row.reference === line.reference)) {
    await request(statementPath, {
      method: 'POST',
      body: { transactionDate: today, ...line },
    });
  }
}

const transferPath = `${companyPath}/inventory/transfers`;
const transferRows = await request(transferPath);
if (!transferRows.some((row) => row.notes === `${marker} warehouse transfer`)) {
  const balances = await request(`${companyPath}/inventory/stock`);
  const source = balances.find((row) => row.itemId === item.id && row.warehouseId === warehouse.id);
  if (source && source.quantityOnHand >= 2) {
    await request(transferPath, {
      method: 'POST',
      body: {
        inventoryItemId: item.id,
        sourceWarehouseId: warehouse.id,
        targetWarehouseId: remoteWarehouse.id,
        quantity: 2,
        transferDate: today,
        notes: `${marker} warehouse transfer`,
      },
    });
  }
}

const adjustmentPath = `${companyPath}/inventory/adjustments`;
const adjustmentRows = await request(adjustmentPath);
if (!adjustmentRows.some((row) => row.reason === `${marker} cycle count`)) {
  const balances = await request(`${companyPath}/inventory/stock`);
  const source = balances.find((row) => row.itemId === item.id && row.warehouseId === warehouse.id);
  if (source && source.quantityOnHand > 0.25) {
    await request(adjustmentPath, {
      method: 'POST',
      body: {
        inventoryItemId: item.id,
        warehouseId: warehouse.id,
        countedQuantity: Number((source.quantityOnHand - 0.25).toFixed(4)),
        offsetAccountId: cogs.id,
        adjustmentDate: today,
        reason: `${marker} cycle count`,
      },
    });
  }
}

const journals = await request(`${companyPath}/journals`);
if (!journals.some((row) => row.reference === `${marker}-JOURNAL`)) {
  await request(`${companyPath}/journals`, {
    method: 'POST',
    body: {
      reference: `${marker}-JOURNAL`,
      entryDate: today,
      description: 'Sample operating expense',
      lines: [
        { accountId: cogs.id, description: 'Sample operating expense', debit: 12, credit: 0 },
        { accountId: bankGl.id, description: 'Sample operating expense', debit: 0, credit: 12 },
      ],
    },
  });
}

const budgetPath = `${companyPath}/budgets`;
let budgets = await request(budgetPath);
const sampleBudgetName = `${marker} monthly plan`;
if (!budgets.some((budget) => budget.name === sampleBudgetName)) {
  await request(budgetPath, {
    method: 'POST',
    body: {
      name: sampleBudgetName,
      lines: [{
        accountId: cogs.id,
        periodStart: `${today.slice(0, 7)}-01`,
        amount: 300,
      }],
    },
  });
  budgets = await request(budgetPath);
}

const financialYear = await request(`${companyPath}/financial-year`);
const acquisitionCandidate = `${new Date(`${today}T12:00:00`).getFullYear()}-${String(
  Math.max(1, new Date(`${today}T12:00:00`).getMonth() - 1),
).padStart(2, '0')}-01`;
const assetAcquiredOn = acquisitionCandidate < financialYear.startsOn
  ? financialYear.startsOn
  : acquisitionCandidate;
const fixedAssetsPath = `${companyPath}/fixed-assets`;
let fixedAssets = await request(fixedAssetsPath);
const sampleAssetNumber = `${marker}-EQUIP`;
if (!fixedAssets.some((asset) => asset.assetNumber === sampleAssetNumber)) {
  await request(fixedAssetsPath, {
    method: 'POST',
    body: {
      assetNumber: sampleAssetNumber,
      name: 'Sample office equipment',
      acquiredOn: assetAcquiredOn,
      cost: 1800,
      residualValue: 100,
      usefulLifeMonths: 36,
      assetAccountId: accountByCode(accounts, '1500').id,
      accumulatedDepreciationAccountId: accumulatedDepreciation.id,
      depreciationExpenseAccountId: depreciationExpense.id,
      fundingAccountId: bankGl.id,
    },
  });
}
const depreciationThrough = `${today.slice(0, 7)}-01`;
await request(`${fixedAssetsPath}/depreciation/run`, {
  method: 'POST',
  body: { throughDate: depreciationThrough },
});
fixedAssets = await request(fixedAssetsPath);
const depreciationEntries = await request(`${fixedAssetsPath}/depreciation`);

const costCentresPath = `${companyPath}/cost-centres`;
const costCentre = await ensureCollection(
  costCentresPath,
  (row) => row.code === `${marker}-OPS`,
  { code: `${marker}-OPS`, name: 'Sample operations' },
);
const projectsPath = `${companyPath}/projects`;
const project = await ensureCollection(
  projectsPath,
  (row) => row.code === `${marker}-BUILD`,
  {
    code: `${marker}-BUILD`,
    name: 'Sample office upgrade',
    costCentreId: costCentre.id,
    startsOn: financialYear.startsOn,
    endsOn: financialYear.endsOn,
  },
);
const projectJournalReference = `${marker}-PROJECT-EXPENSE`;
if (!journals.some((row) => row.reference === projectJournalReference)) {
  await request(`${companyPath}/journals`, {
    method: 'POST',
    body: {
      reference: projectJournalReference,
      entryDate: today,
      description: 'Sample project expense allocation',
      lines: [
        {
          accountId: cogs.id,
          description: 'Project materials',
          debit: 45,
          credit: 0,
          projectId: project.id,
        },
        { accountId: bankGl.id, description: 'Project materials', debit: 0, credit: 45 },
      ],
    },
  });
}
const projectAllocationsPath = `${companyPath}/reports/project-accounting`;

const payrollPath = `${companyPath}/payroll`;
const payrollEmployee = await ensureCollection(
  `${payrollPath}/employees`,
  (row) => row.code === `${marker}-EMP`,
  {
    code: `${marker}-EMP`,
    name: 'Sample payroll employee',
    monthlyGrossPay: 3200,
    costCentreId: costCentre.id,
  },
);
let payrollRuns = await request(`${payrollPath}/runs`);
const samplePayrollReference = `${marker}-PAYROLL`;
if (!payrollRuns.some((run) => run.reference === samplePayrollReference)) {
  await request(`${payrollPath}/runs`, {
    method: 'POST',
    body: {
      reference: samplePayrollReference,
      runDate: today,
      payrollExpenseAccountId: accountByCode(accounts, '6100').id,
      withholdingLiabilityAccountId: payrollDeductionsPayable.id,
      wagesPayableAccountId: wagesPayable.id,
      lines: [{ employeeId: payrollEmployee.id, grossPay: 3200, deductions: 160 }],
    },
  });
  payrollRuns = await request(`${payrollPath}/runs`);
}

await request('/v1/personal/settings', {
  method: 'PUT',
  body: { currencyCode: company.currencyCode },
});
const personalAccount = await ensureCollection(
  '/v1/personal/accounts',
  (row) => row.name === `${marker} personal wallet`,
  { name: `${marker} personal wallet`, accountType: 'ASSET', openingBalance: 1200 },
);
let personalTransactions = await request('/v1/personal/transactions');
for (const sample of [
  { direction: 'INCOME', amount: 450, category: 'Income', description: `${marker} personal income` },
  { direction: 'EXPENSE', amount: 85, category: 'Groceries', description: `${marker} personal groceries` },
]) {
  if (!personalTransactions.some((row) => row.description === sample.description)) {
    await request('/v1/personal/transactions', {
      method: 'POST',
      body: { accountId: personalAccount.id, transactionDate: today, ...sample },
    });
    personalTransactions = await request('/v1/personal/transactions');
  }
}
const personalMonth = `${today.slice(0, 7)}-01`;
let personalBudgets = await request('/v1/personal/budgets');
if (!personalBudgets.some((row) => row.monthStart === personalMonth && row.category === `${marker} Groceries`)) {
  await request('/v1/personal/budgets', {
    method: 'POST',
    body: { monthStart: personalMonth, category: `${marker} Groceries`, limitAmount: 400 },
  });
  personalBudgets = await request('/v1/personal/budgets');
}
const personalGoals = await ensureCollection(
  '/v1/personal/goals',
  (row) => row.name === `${marker} Emergency fund`,
  { name: `${marker} Emergency fund`, targetAmount: 5000, savedAmount: 850, dueDate: `${new Date().getFullYear() + 1}-12-31` },
);
const personalRecurringTransactions = await ensureCollection(
  '/v1/personal/recurring-transactions',
  (row) => row.description === `${marker} personal subscription`,
  {
    accountId: personalAccount.id,
    startDate: plusDays(today, 5),
    direction: 'EXPENSE',
    amount: 24,
    category: `${marker} Subscriptions`,
    description: `${marker} personal subscription`,
    intervalMonths: 1,
  },
);
const personalReminders = await ensureCollection(
  '/v1/personal/reminders',
  (row) => row.title === `${marker} review monthly budget`,
  { title: `${marker} review monthly budget`, dueDate: plusDays(today, 7) },
);
const personalCards = await ensureCollection(
  '/v1/personal/cards',
  (row) => row.displayName === `${marker} personal card`,
  {
    displayName: `${marker} personal card`,
    issuer: 'Sample Bank',
    lastFour: '4242',
    creditLimit: 2500,
    statementDay: 15,
    paymentDueDay: 28,
  },
);
let personalLoans = await request('/v1/personal/loans');
let personalLoan = personalLoans.find((row) => row.name === `${marker} personal auto loan`);
if (!personalLoan) {
  personalLoan = await request('/v1/personal/loans', {
    method: 'POST',
    body: {
      name: `${marker} personal auto loan`,
      lender: 'Sample Credit Union',
      principal: 6000,
      annualInterestRate: 7.5,
      termMonths: 36,
      firstPaymentDate: plusDays(today, -30),
      proceedsAccountId: personalAccount.id,
    },
  });
}
if (personalLoan.paymentsMade === 0 && personalLoan.nextPaymentDate <= today) {
  await request(`/v1/personal/loans/${personalLoan.id}/payments`, {
    method: 'POST',
    body: { paymentAccountId: personalAccount.id },
  });
  personalLoans = await request('/v1/personal/loans');
}
const personalImportCsv = [
  'account_id,transaction_date,direction,amount,category,description',
  `${personalAccount.id},2026-01-15,EXPENSE,14.25,${marker} Imports,${marker} imported transaction`,
].join('\r\n');
await request('/v1/personal/transactions/imports', {
  method: 'POST',
  body: personalImportCsv,
  headers: { 'Content-Type': 'text/csv' },
});

const [
  finalAccounts,
  finalCustomers,
  finalSuppliers,
  finalInvoices,
  finalBills,
  finalTaxCodes,
  finalBankAccounts,
  finalStatementLines,
  finalPurchaseReturns,
  finalQuotes,
  finalRecurringInvoices,
  finalStock,
  finalMovements,
  finalTransfers,
  finalAdjustments,
  finalJournals,
  finalBudgets,
  finalFixedAssets,
  finalDepreciationEntries,
  finalCostCentres,
  finalProjects,
  finalProjectAllocations,
  finalEmployees,
  finalPayrollRuns,
  finalPersonalAccounts,
  finalPersonalTransactions,
  finalPersonalBudgets,
  finalPersonalGoals,
  finalPersonalRecurringTransactions,
  finalPersonalReminders,
  finalPersonalCards,
  finalPersonalLoans,
] = await Promise.all([
  request(`${companyPath}/accounts`),
  request(`${companyPath}/customers`),
  request(`${companyPath}/suppliers`),
  request(`${companyPath}/invoices`),
  request(`${companyPath}/purchase-bills`),
  request(`${companyPath}/tax-codes`),
  request(`${companyPath}/bank-accounts`),
  request(`${companyPath}/bank-accounts/${bankAccount.id}/statement-lines`),
  request(`${companyPath}/purchase-returns`),
  request(`${companyPath}/quotes`),
  request(`${companyPath}/recurring-invoices`),
  request(`${companyPath}/inventory/stock`),
  request(`${companyPath}/inventory/movements`),
  request(`${companyPath}/inventory/transfers`),
  request(`${companyPath}/inventory/adjustments`),
  request(`${companyPath}/journals`),
  request(budgetPath),
  request(fixedAssetsPath),
  request(`${fixedAssetsPath}/depreciation`),
  request(costCentresPath),
  request(projectsPath),
  request(projectAllocationsPath),
  request(`${payrollPath}/employees`),
  request(`${payrollPath}/runs`),
  request('/v1/personal/accounts'),
  request('/v1/personal/transactions'),
  request('/v1/personal/budgets'),
  request('/v1/personal/goals'),
  request('/v1/personal/recurring-transactions'),
  request('/v1/personal/reminders'),
  request('/v1/personal/cards'),
  request('/v1/personal/loans'),
]);

console.log(`Sample data is ready in ${workspaceName} (${company.currencyCode}).`);
console.log(
  `Workspace records: ${finalAccounts.length} accounts, ${finalCustomers.length} customers, ` +
  `${finalSuppliers.length} suppliers, ${finalInvoices.length} invoices, ${finalBills.length} bills, ` +
  `${finalQuotes.length} quotes, ${finalRecurringInvoices.length} recurring schedules, ` +
  `${finalTaxCodes.length} tax codes, ${finalPurchaseReturns.length} supplier returns, ` +
  `${finalBankAccounts.length} bank accounts, ${finalStatementLines.length} statement lines, ` +
  `${finalStock.length} warehouse balances, ${finalMovements.length} movements, ` +
  `${finalTransfers.length} transfers, ${finalAdjustments.length} adjustments, ` +
  `${finalJournals.length} posted journals, ${finalBudgets.length} budgets, ` +
  `${finalFixedAssets.length} fixed assets, ${finalDepreciationEntries.length} depreciation entries, ` +
  `${finalCostCentres.length} cost centres, ${finalProjects.length} projects, ` +
  `${finalProjectAllocations.length} allocated account groups, ${finalEmployees.length} employees, ` +
  `${finalPayrollRuns.length} payroll runs; personal workspace has ${finalPersonalAccounts.length} accounts, ` +
  `${finalPersonalTransactions.length} transactions, ${finalPersonalBudgets.length} budgets, ` +
  `${finalPersonalGoals.length} goals, ${finalPersonalRecurringTransactions.length} recurring transactions, ` +
  `${finalPersonalReminders.length} reminders, ${finalPersonalCards.length} cards, ` +
  `${finalPersonalLoans.length} loans.`,
);
console.log(`Local demo login: ${email} / ${password}`);
console.log('The seeder uses authenticated application endpoints and can be run again without duplicating marked records.');
