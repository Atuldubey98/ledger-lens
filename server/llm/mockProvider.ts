import type { LLMPlanResult, LLMProvider } from './types.js';

function extractLimit(text: string, fallback: number): number {
  const match = text.match(/\btop\s+(\d{1,2})\b/i);
  if (!match) {
    return fallback;
  }
  const value = Number.parseInt(match[1], 10);
  return Number.isFinite(value) && value >= 1 && value <= 50 ? value : fallback;
}

export class MockLLMProvider implements LLMProvider {
  public readonly name = 'mock';

  public async generateQueryPlan(question: string): Promise<LLMPlanResult> {
    const q = question.trim().toLowerCase();

    if (
      (q.includes('onboard') || q.includes('application')) &&
      (q.includes('month') || q.includes('trend') || q.includes('over time')) &&
      q.includes('segment')
    ) {
      const wantsBar = q.includes('bar');
      return {
        status: 'ok',
        provider: this.name,
        plan: {
          intent: 'monthly_onboarding_by_segment',
          table: 'onboarding_applications',
          joins: [],
          metrics: [
            {
              agg: 'COUNT',
              table: 'onboarding_applications',
              column: 'id',
              alias: 'application_count',
              label: 'Applications',
              format: 'integer'
            }
          ],
          groupBy: [
            {
              table: 'onboarding_applications',
              column: 'submitted_at',
              alias: 'month',
              bucket: 'month',
              label: 'Month'
            },
            {
              table: 'onboarding_applications',
              column: 'segment',
              alias: 'segment',
              label: 'Segment'
            }
          ],
          filters: [],
          orderBy: [{ field: 'month', direction: 'ASC' }],
          limit: 60,
          visualizationType: wantsBar ? 'bar' : 'line',
          secondaryView: 'kpi',
          title: 'Monthly Onboarding Applications by Segment',
          description: 'Application volume trend across Retail, SME, and Corporate segments.',
          pivot: true
        }
      };
    }

    if (q.includes('rejection') || (q.includes('reject') && q.includes('branch'))) {
      return {
        status: 'ok',
        provider: this.name,
        plan: {
          intent: 'branch_rejection_rates',
          table: 'onboarding_applications',
          joins: [{ table: 'branches', type: 'INNER' }],
          metrics: [
            {
              agg: 'REJECTION_RATE',
              table: 'onboarding_applications',
              column: 'status',
              alias: 'rejection_rate',
              label: 'Rejection Rate (%)',
              format: 'percent'
            },
            {
              agg: 'COUNT',
              table: 'onboarding_applications',
              column: 'id',
              alias: 'total_applications',
              label: 'Total Applications',
              format: 'integer'
            },
            {
              agg: 'APPROVAL_RATE',
              table: 'onboarding_applications',
              column: 'status',
              alias: 'approval_rate',
              label: 'Approval Rate (%)',
              format: 'percent'
            }
          ],
          groupBy: [
            {
              table: 'branches',
              column: 'name',
              alias: 'branch_name',
              label: 'Branch'
            }
          ],
          filters: [],
          orderBy: [{ field: 'rejection_rate', direction: 'DESC' }],
          limit: 20,
          visualizationType: 'bar',
          secondaryView: 'table',
          title: 'Branch Onboarding Rejection Rates',
          description: 'Branches ranked from highest to lowest onboarding rejection rate.',
          pivot: false
        }
      };
    }

    if (
      q.includes('customer') &&
      (q.includes('top') || q.includes('highest') || q.includes('largest') || q.includes('best')) &&
      (q.includes('transaction') || q.includes('value') || q.includes('volume') || q.includes('spend'))
    ) {
      const limit = extractLimit(q, 5);
      return {
        status: 'ok',
        provider: this.name,
        plan: {
          intent: 'top_customers_by_value',
          table: 'transactions',
          joins: [{ table: 'customers', type: 'INNER' }],
          metrics: [
            {
              agg: 'SUM',
              table: 'transactions',
              column: 'amount',
              alias: 'total_value',
              label: 'Total Transaction Value',
              format: 'currency'
            },
            {
              agg: 'COUNT',
              table: 'transactions',
              column: 'id',
              alias: 'transaction_count',
              label: 'Transactions',
              format: 'integer'
            },
            {
              agg: 'AVG',
              table: 'transactions',
              column: 'amount',
              alias: 'avg_transaction',
              label: 'Avg Transaction',
              format: 'currency'
            }
          ],
          groupBy: [
            {
              table: 'customers',
              column: 'name',
              alias: 'customer_name',
              label: 'Customer'
            },
            {
              table: 'customers',
              column: 'segment',
              alias: 'segment',
              label: 'Segment'
            }
          ],
          filters: [],
          orderBy: [{ field: 'total_value', direction: 'DESC' }],
          limit,
          visualizationType: 'table',
          secondaryView: 'kpi',
          title: `Top ${limit} Customers by Transaction Value`,
          description: `Highest-value banking accounts ranked by total settled transaction amount.`,
          pivot: false
        }
      };
    }

    if (
      q.includes('customer') &&
      (q.includes('segment') || q.includes('share') || q.includes('distribution') || q.includes('breakdown') || q.includes('pie'))
    ) {
      return {
        status: 'ok',
        provider: this.name,
        plan: {
          intent: 'customer_share_by_segment',
          table: 'customers',
          joins: [],
          metrics: [
            {
              agg: 'COUNT',
              table: 'customers',
              column: 'id',
              alias: 'customer_count',
              label: 'Customers',
              format: 'integer'
            }
          ],
          groupBy: [
            {
              table: 'customers',
              column: 'segment',
              alias: 'segment',
              label: 'Segment'
            }
          ],
          filters: [],
          orderBy: [{ field: 'customer_count', direction: 'DESC' }],
          limit: 10,
          visualizationType: 'pie',
          secondaryView: 'kpi',
          title: 'Share of Customers by Segment',
          description: 'Customer distribution across Retail, SME, and Corporate segments.',
          pivot: false
        }
      };
    }

    if (
      q.includes('transaction') &&
      q.includes('month') &&
      (q.includes('type') || q.includes('credit') || q.includes('debit'))
    ) {
      return {
        status: 'ok',
        provider: this.name,
        plan: {
          intent: 'monthly_transactions_by_type',
          table: 'transactions',
          joins: [],
          metrics: [
            {
              agg: 'SUM',
              table: 'transactions',
              column: 'amount',
              alias: 'total_amount',
              label: 'Transaction Volume',
              format: 'currency'
            }
          ],
          groupBy: [
            {
              table: 'transactions',
              column: 'created_at',
              alias: 'month',
              bucket: 'month',
              label: 'Month'
            },
            {
              table: 'transactions',
              column: 'type',
              alias: 'type',
              label: 'Type'
            }
          ],
          filters: [],
          orderBy: [{ field: 'month', direction: 'ASC' }],
          limit: 60,
          visualizationType: 'line',
          secondaryView: 'none',
          title: 'Monthly Transaction Volume by Type',
          description: 'Credit vs Debit transaction volume across the last six months.',
          pivot: true
        }
      };
    }

    if (q.includes('transaction') && q.includes('category')) {
      return {
        status: 'ok',
        provider: this.name,
        plan: {
          intent: 'transactions_by_category',
          table: 'transactions',
          joins: [],
          metrics: [
            {
              agg: 'SUM',
              table: 'transactions',
              column: 'amount',
              alias: 'total_amount',
              label: 'Total Volume',
              format: 'currency'
            },
            {
              agg: 'COUNT',
              table: 'transactions',
              column: 'id',
              alias: 'tx_count',
              label: 'Transactions',
              format: 'integer'
            }
          ],
          groupBy: [
            {
              table: 'transactions',
              column: 'category',
              alias: 'category',
              label: 'Category'
            }
          ],
          filters: [],
          orderBy: [{ field: 'total_amount', direction: 'DESC' }],
          limit: 15,
          visualizationType: 'bar',
          secondaryView: 'table',
          title: 'Transaction Volume by Category',
          description: 'Total transaction value grouped by payment category.',
          pivot: false
        }
      };
    }

    if (q.includes('pending') && (q.includes('branch') || q.includes('onboard') || q.includes('application'))) {
      return {
        status: 'ok',
        provider: this.name,
        plan: {
          intent: 'pending_applications_by_branch',
          table: 'onboarding_applications',
          joins: [{ table: 'branches', type: 'INNER' }],
          metrics: [
            {
              agg: 'COUNT',
              table: 'onboarding_applications',
              column: 'id',
              alias: 'pending_count',
              label: 'Pending Applications',
              format: 'integer'
            }
          ],
          groupBy: [
            {
              table: 'branches',
              column: 'name',
              alias: 'branch_name',
              label: 'Branch'
            }
          ],
          filters: [
            {
              table: 'onboarding_applications',
              column: 'status',
              operator: '=',
              value: 'Pending'
            }
          ],
          orderBy: [{ field: 'pending_count', direction: 'DESC' }],
          limit: 20,
          visualizationType: 'bar',
          secondaryView: 'table',
          title: 'Pending Onboarding Applications by Branch',
          description: 'Backlog of pending applications currently awaiting branch decision.',
          pivot: false
        }
      };
    }

    if ((q.includes('onboard') || q.includes('application')) && q.includes('status')) {
      return {
        status: 'ok',
        provider: this.name,
        plan: {
          intent: 'onboarding_by_status',
          table: 'onboarding_applications',
          joins: [],
          metrics: [
            {
              agg: 'COUNT',
              table: 'onboarding_applications',
              column: 'id',
              alias: 'application_count',
              label: 'Applications',
              format: 'integer'
            }
          ],
          groupBy: [
            {
              table: 'onboarding_applications',
              column: 'status',
              alias: 'status',
              label: 'Status'
            }
          ],
          filters: [],
          orderBy: [{ field: 'application_count', direction: 'DESC' }],
          limit: 10,
          visualizationType: 'pie',
          secondaryView: 'kpi',
          title: 'Onboarding Applications by Status',
          description: 'Breakdown of approved, rejected, and pending applications.',
          pivot: false
        }
      };
    }

    if (q.includes('customer') && (q.includes('region') || q.includes('branch'))) {
      const groupCol = q.includes('region') ? 'region' : 'name';
      return {
        status: 'ok',
        provider: this.name,
        plan: {
          intent: q.includes('region') ? 'customers_by_region' : 'customers_by_branch',
          table: 'customers',
          joins: [{ table: 'branches', type: 'INNER' }],
          metrics: [
            {
              agg: 'COUNT',
              table: 'customers',
              column: 'id',
              alias: 'customer_count',
              label: 'Customers',
              format: 'integer'
            }
          ],
          groupBy: [
            {
              table: 'branches',
              column: groupCol,
              alias: groupCol === 'region' ? 'region' : 'branch_name',
              label: groupCol === 'region' ? 'Region' : 'Branch'
            }
          ],
          filters: [],
          orderBy: [{ field: 'customer_count', direction: 'DESC' }],
          limit: 20,
          visualizationType: 'bar',
          secondaryView: 'none',
          title: groupCol === 'region' ? 'Customers by Region' : 'Customers by Branch',
          description: 'Active banking customer counts across locations.',
          pivot: false
        }
      };
    }

    if (q.includes('average') && q.includes('transaction') && q.includes('segment')) {
      return {
        status: 'ok',
        provider: this.name,
        plan: {
          intent: 'avg_transaction_by_segment',
          table: 'transactions',
          joins: [{ table: 'customers', type: 'INNER' }],
          metrics: [
            {
              agg: 'AVG',
              table: 'transactions',
              column: 'amount',
              alias: 'avg_amount',
              label: 'Average Transaction',
              format: 'currency'
            },
            {
              agg: 'SUM',
              table: 'transactions',
              column: 'amount',
              alias: 'total_amount',
              label: 'Total Volume',
              format: 'currency'
            }
          ],
          groupBy: [
            {
              table: 'customers',
              column: 'segment',
              alias: 'segment',
              label: 'Segment'
            }
          ],
          filters: [],
          orderBy: [{ field: 'avg_amount', direction: 'DESC' }],
          limit: 10,
          visualizationType: 'bar',
          secondaryView: 'table',
          title: 'Average Transaction Value by Segment',
          description: 'Comparison of mean transaction sizes across Retail, SME, and Corporate.',
          pivot: false
        }
      };
    }

    if (
      q.includes('summary') ||
      q.includes('overview') ||
      q.includes('kpi') ||
      (q.includes('total') && q.includes('transaction'))
    ) {
      return {
        status: 'ok',
        provider: this.name,
        plan: {
          intent: 'transaction_kpi_overview',
          table: 'transactions',
          joins: [],
          metrics: [
            {
              agg: 'SUM',
              table: 'transactions',
              column: 'amount',
              alias: 'total_volume',
              label: 'Total Volume',
              format: 'currency'
            },
            {
              agg: 'COUNT',
              table: 'transactions',
              column: 'id',
              alias: 'total_transactions',
              label: 'Total Transactions',
              format: 'integer'
            },
            {
              agg: 'AVG',
              table: 'transactions',
              column: 'amount',
              alias: 'avg_transaction',
              label: 'Average Ticket',
              format: 'currency'
            },
            {
              agg: 'MAX',
              table: 'transactions',
              column: 'amount',
              alias: 'largest_transaction',
              label: 'Largest Transaction',
              format: 'currency'
            }
          ],
          groupBy: [],
          filters: [],
          orderBy: [],
          limit: 1,
          visualizationType: 'kpi',
          secondaryView: 'none',
          title: 'Transaction Portfolio Overview',
          description: 'Key portfolio transaction metrics across all banking segments.',
          pivot: false
        }
      };
    }

    return {
      status: 'rejected',
      reason: 'off_topic',
      provider: this.name,
      message:
        'I could not map that question to our banking analytics tables (branches, customers, onboarding applications, and transactions). Try asking one of the suggested banking questions below.'
    };
  }
}
