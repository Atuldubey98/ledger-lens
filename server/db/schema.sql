DROP TABLE IF EXISTS transactions;
DROP TABLE IF EXISTS onboarding_applications;
DROP TABLE IF EXISTS customers;
DROP TABLE IF EXISTS branches;

CREATE TABLE branches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  region TEXT NOT NULL CHECK (region IN ('North', 'South', 'East', 'West')),
  city TEXT NOT NULL
);

CREATE TABLE customers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  segment TEXT NOT NULL CHECK (segment IN ('Retail', 'SME', 'Corporate')),
  branch_id INTEGER NOT NULL,
  joined_at TEXT NOT NULL,
  FOREIGN KEY (branch_id) REFERENCES branches (id)
);

CREATE TABLE onboarding_applications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER NOT NULL,
  branch_id INTEGER NOT NULL,
  segment TEXT NOT NULL CHECK (segment IN ('Retail', 'SME', 'Corporate')),
  status TEXT NOT NULL CHECK (status IN ('Approved', 'Rejected', 'Pending')),
  submitted_at TEXT NOT NULL,
  FOREIGN KEY (customer_id) REFERENCES customers (id),
  FOREIGN KEY (branch_id) REFERENCES branches (id)
);

CREATE TABLE transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER NOT NULL,
  branch_id INTEGER NOT NULL,
  amount REAL NOT NULL CHECK (amount > 0),
  type TEXT NOT NULL CHECK (type IN ('Credit', 'Debit')),
  category TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (customer_id) REFERENCES customers (id),
  FOREIGN KEY (branch_id) REFERENCES branches (id)
);

CREATE INDEX idx_customers_segment ON customers (segment);
CREATE INDEX idx_customers_branch ON customers (branch_id);
CREATE INDEX idx_onboarding_submitted_at ON onboarding_applications (submitted_at);
CREATE INDEX idx_onboarding_branch_status ON onboarding_applications (branch_id, status);
CREATE INDEX idx_onboarding_segment ON onboarding_applications (segment);
CREATE INDEX idx_transactions_customer ON transactions (customer_id);
CREATE INDEX idx_transactions_branch ON transactions (branch_id);
CREATE INDEX idx_transactions_created_at ON transactions (created_at);
CREATE INDEX idx_transactions_type ON transactions (type);
