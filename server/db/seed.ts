import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

dotenv.config();

type Segment = 'Retail' | 'SME' | 'Corporate';
type Region = 'North' | 'South' | 'East' | 'West';
type Status = 'Approved' | 'Rejected' | 'Pending';
type TxType = 'Credit' | 'Debit';

interface BranchSeed {
  name: string;
  region: Region;
  city: string;
  rejectProb: number;
  pendingProb: number;
}

const BRANCHES: BranchSeed[] = [
  { name: 'Downtown HQ', region: 'North', city: 'New York', rejectProb: 0.11, pendingProb: 0.10 },
  { name: 'Midtown Plaza', region: 'North', city: 'Boston', rejectProb: 0.18, pendingProb: 0.12 },
  { name: 'Harbor District', region: 'East', city: 'Newark', rejectProb: 0.34, pendingProb: 0.11 },
  { name: 'Crossroads Branch', region: 'East', city: 'Philadelphia', rejectProb: 0.39, pendingProb: 0.09 },
  { name: 'Westgate Financial', region: 'West', city: 'San Francisco', rejectProb: 0.10, pendingProb: 0.13 },
  { name: 'Bayview Center', region: 'West', city: 'Seattle', rejectProb: 0.21, pendingProb: 0.12 },
  { name: 'Sunbelt Hub', region: 'South', city: 'Austin', rejectProb: 0.29, pendingProb: 0.11 },
  { name: 'Peachtree Tower', region: 'South', city: 'Atlanta', rejectProb: 0.16, pendingProb: 0.14 }
];

const RETAIL_FIRST = [
  'Olivia', 'Liam', 'Emma', 'Noah', 'Ava', 'Oliver', 'Sophia', 'Elijah',
  'Isabella', 'Lucas', 'Mia', 'Mason', 'Amelia', 'Logan', 'Harper', 'Ethan',
  'Evelyn', 'James', 'Charlotte', 'Benjamin', 'Nora', 'Henry', 'Chloe', 'Daniel'
];

const RETAIL_LAST = [
  'Patel', 'Kim', 'Carter', 'Rivera', 'Bennett', 'Hayes', 'Brooks', 'Nguyen',
  'Foster', 'Morgan', 'Reed', 'Price', 'Sanders', 'Cook', 'Bailey', 'Ward',
  'Diaz', 'Collins', 'Stewart', 'Morris', 'Rogers', 'Murphy', 'Bell', 'Cooper'
];

const SME_NAMES = [
  'Alder Creek Bakery', 'Harborview Logistics', 'Brightline Dental', 'Oakridge Hardware',
  'Summit Coffee Roasters', 'Civic Print Studio', 'Northstar Auto Care', 'Meridian Florist',
  'Bluefin Seafood Co', 'Keystone Electric', 'Redwood Apparel', 'Crestview Pharmacy',
  'Lakeside Fitness', 'Ironwood Carpentry', 'Clearwater Landscaping', 'Beacon Vet Clinic',
  'Silverline Couriers', 'Cedar Street Books', 'Pinehurst Catering', 'Westside Optics',
  'Cobalt Design Lab', 'Greenleaf Grocers', 'Riverbend Plumbing', 'Atlas Bike Works',
  'Sunridge Solar', 'Harbor Tech Repair', 'Maple Grove Nursery', 'Metro Dry Cleaners',
  'Eastpoint Bakery', 'Beacon Hill Advisory', 'Fairway Sporting Goods', 'Valley Packaging',
  'Foundry Fitness Club', 'Highland Glass Co', 'Stonebridge Cafe', 'Pacific Pet Supply'
];

const CORPORATE_NAMES = [
  'Vanguard Freight Holdings', 'Meridian Energy Group', 'Northbridge Pharma Corp',
  'Helios Semiconductor Inc', 'Pacific Steel Industries', 'Crestline Healthcare Systems',
  'Aegis Cloud Networks', 'Summit Aerospace Ltd', 'Veridian AgriCorp',
  'Continental Maritime SA', 'Keystone Data Centers', 'Beacon Retail Ventures',
  'Orion BioLabs Inc', 'Apex Infrastructure Partners', 'Solstice Renewable Power',
  'Redrock Mining Group', 'Silvergate Telecom', 'Horizon Foods Global'
];

const MONTHS = ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'];

const CATEGORIES_BY_SEGMENT: Record<Segment, string[]> = {
  Retail: ['POS Purchase', 'Card Settlement', 'Loan Repayment', 'Payroll', 'Merchant Deposit'],
  SME: ['Payroll', 'Wire Transfer', 'Merchant Deposit', 'Loan Repayment', 'POS Purchase'],
  Corporate: ['Wire Transfer', 'FX Settlement', 'Treasury Sweep', 'Payroll', 'Loan Repayment']
};

function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(rng: () => number, items: readonly T[]): T {
  return items[Math.floor(rng() * items.length)];
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function randomDateInMonth(rng: () => number, month: string): string {
  const day = 1 + Math.floor(rng() * 28);
  return `${month}-${pad2(day)}`;
}

function roundCurrency(value: number): number {
  return Math.round(value * 100) / 100;
}

export function seedDatabase(targetPath?: string): {
  dbPath: string;
  branches: number;
  customers: number;
  onboardingApplications: number;
  transactions: number;
} {
  const configured = targetPath ?? process.env.DB_PATH ?? './data/banking.db';
  const dbPath = path.isAbsolute(configured)
    ? configured
    : path.resolve(process.cwd(), configured);

  fs.mkdirSync(path.dirname(dbPath), { recursive: true });

  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const schemaPath = path.join(currentDir, 'schema.sql');
  const schemaSql = fs.readFileSync(schemaPath, 'utf8');

  const db = new Database(dbPath);
  db.pragma('foreign_keys = ON');
  db.exec(schemaSql);

  const rng = createRng(20261226);

  const insertBranch = db.prepare(
    'INSERT INTO branches (name, region, city) VALUES (?, ?, ?)'
  );
  const insertCustomer = db.prepare(
    'INSERT INTO customers (name, segment, branch_id, joined_at) VALUES (?, ?, ?, ?)'
  );
  const insertApp = db.prepare(
    'INSERT INTO onboarding_applications (customer_id, branch_id, segment, status, submitted_at) VALUES (?, ?, ?, ?, ?)'
  );
  const insertTx = db.prepare(
    'INSERT INTO transactions (customer_id, branch_id, amount, type, category, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  );

  interface CustomerRecord {
    id: number;
    name: string;
    segment: Segment;
    branchId: number;
  }

  const counts = {
    branches: 0,
    customers: 0,
    onboardingApplications: 0,
    transactions: 0
  };

  const runSeed = db.transaction(() => {
    const branchIds: number[] = [];
    for (const branch of BRANCHES) {
      const info = insertBranch.run(branch.name, branch.region, branch.city);
      branchIds.push(Number(info.lastInsertRowid));
      counts.branches += 1;
    }

    const customers: CustomerRecord[] = [];
    const usedNames = new Set<string>();

    for (let i = 0; i < 66; i += 1) {
      let name = `${pick(rng, RETAIL_FIRST)} ${pick(rng, RETAIL_LAST)}`;
      while (usedNames.has(name)) {
        name = `${pick(rng, RETAIL_FIRST)} ${pick(rng, RETAIL_LAST)}`;
      }
      usedNames.add(name);
      const branchId = branchIds[i % branchIds.length];
      const joinedAt = randomDateInMonth(rng, MONTHS[Math.floor(rng() * 4)]);
      const info = insertCustomer.run(name, 'Retail', branchId, joinedAt);
      customers.push({ id: Number(info.lastInsertRowid), name, segment: 'Retail', branchId });
      counts.customers += 1;
    }

    for (let i = 0; i < SME_NAMES.length; i += 1) {
      const name = SME_NAMES[i];
      const branchId = branchIds[(i + 2) % branchIds.length];
      const joinedAt = randomDateInMonth(rng, MONTHS[Math.floor(rng() * 5)]);
      const info = insertCustomer.run(name, 'SME', branchId, joinedAt);
      customers.push({ id: Number(info.lastInsertRowid), name, segment: 'SME', branchId });
      counts.customers += 1;
    }

    for (let i = 0; i < CORPORATE_NAMES.length; i += 1) {
      const name = CORPORATE_NAMES[i];
      const branchId = branchIds[i % branchIds.length];
      const joinedAt = randomDateInMonth(rng, MONTHS[Math.floor(rng() * 3)]);
      const info = insertCustomer.run(name, 'Corporate', branchId, joinedAt);
      customers.push({ id: Number(info.lastInsertRowid), name, segment: 'Corporate', branchId });
      counts.customers += 1;
    }

    const customersBySegment: Record<Segment, CustomerRecord[]> = {
      Retail: customers.filter((c) => c.segment === 'Retail'),
      SME: customers.filter((c) => c.segment === 'SME'),
      Corporate: customers.filter((c) => c.segment === 'Corporate')
    };

    const monthlySegmentTargets: Record<string, Record<Segment, number>> = {
      '2026-07': { Retail: 34, SME: 18, Corporate: 10 },
      '2026-08': { Retail: 39, SME: 22, Corporate: 11 },
      '2026-09': { Retail: 44, SME: 25, Corporate: 13 },
      '2026-10': { Retail: 49, SME: 27, Corporate: 15 },
      '2026-11': { Retail: 54, SME: 31, Corporate: 17 },
      '2026-12': { Retail: 61, SME: 35, Corporate: 21 }
    };

    for (const month of MONTHS) {
      const targets = monthlySegmentTargets[month];
      for (const segment of ['Retail', 'SME', 'Corporate'] as const) {
        for (let i = 0; i < targets[segment]; i += 1) {
          const customer = pick(rng, customersBySegment[segment]);
          const branchIndex = Math.floor(rng() * BRANCHES.length);
          const branchSeed = BRANCHES[branchIndex];
          const branchId = branchIds[branchIndex];
          const roll = rng();
          let status: Status = 'Approved';
          if (roll < branchSeed.rejectProb) {
            status = 'Rejected';
          } else if (roll < branchSeed.rejectProb + branchSeed.pendingProb) {
            status = 'Pending';
          }
          const submittedAt = randomDateInMonth(rng, month);
          insertApp.run(customer.id, branchId, segment, status, submittedAt);
          counts.onboardingApplications += 1;
        }
      }
    }

    const corpMultipliers = [3.1, 2.55, 2.15, 1.85, 1.6];

    for (const customer of customers) {
      const corpIndex =
        customer.segment === 'Corporate'
          ? customersBySegment.Corporate.findIndex((c) => c.id === customer.id)
          : -1;
      const multiplier = corpIndex >= 0 && corpIndex < corpMultipliers.length ? corpMultipliers[corpIndex] : 1;

      const txCount =
        customer.segment === 'Corporate'
          ? 24 + Math.floor(rng() * 8)
          : customer.segment === 'SME'
            ? 14 + Math.floor(rng() * 6)
            : 6 + Math.floor(rng() * 5);

      for (let i = 0; i < txCount; i += 1) {
        const month = pick(rng, MONTHS);
        const createdAt = randomDateInMonth(rng, month);
        const type: TxType = rng() < 0.56 ? 'Credit' : 'Debit';
        const category = pick(rng, CATEGORIES_BY_SEGMENT[customer.segment]);

        let rawAmount: number;
        if (customer.segment === 'Corporate') {
          rawAmount = (28000 + rng() * 145000) * multiplier;
        } else if (customer.segment === 'SME') {
          rawAmount = 2400 + rng() * 24000;
        } else {
          rawAmount = 65 + rng() * 2400;
        }

        const amount = roundCurrency(rawAmount);
        insertTx.run(customer.id, customer.branchId, amount, type, category, createdAt);
        counts.transactions += 1;
      }
    }
  });

  runSeed();
  db.close();

  return {
    dbPath,
    ...counts
  };
}

const isEntry =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isEntry) {
  const result = seedDatabase();
  console.log(
    `Seeded SQLite database at ${result.dbPath} (${result.branches} branches, ${result.customers} customers, ${result.onboardingApplications} onboarding applications, ${result.transactions} transactions)`
  );
}
