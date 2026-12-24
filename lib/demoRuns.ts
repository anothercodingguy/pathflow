/**
 * The seven built-in sample runs. This file is the only place they are defined.
 *
 * Pages and API routes read them from here, never from the database, so editing
 * this file and deploying is enough to change the demo everywhere.
 * prisma/seed.ts copies them into the database only because shares, evaluations
 * and investigations need a row to point at.
 *
 * Each run lists its steps. Everything that can be added up (tokens, cost,
 * duration, tool calls, depth) is calculated from those steps, so a run's
 * totals always match what its steps show. Ages are in hours before "now", so
 * the demo never looks out of date.
 */

/** Standard USD price per 1M tokens, from the providers' pricing pages on 2026-12-24. */
const MODELS = {
  'claude-sonnet-5-6': { family: 'Claude Sonnet 5.6', provider: 'anthropic', inputPrice: 2, outputPrice: 10 },
  'gpt-6.2-sol': { family: 'GPT-6.2 Sol', provider: 'openai', inputPrice: 2, outputPrice: 10 },
} as const;

type ModelId = keyof typeof MODELS;

const AGENTS = {
  'agent-code': {
    name: 'CodeRefactor Agent',
    framework: 'Custom',
    model: 'claude-sonnet-5-6',
    description: 'Reads code, writes patches and checks them against the test suite.',
  },
  'agent-research': {
    name: 'ResearchAgent',
    framework: 'LangChain',
    model: 'claude-sonnet-5-6',
    description: 'Searches several sources and writes up what it finds.',
  },
  'agent-browser': {
    name: 'AutoBrowser Runner',
    framework: 'CrewAI',
    model: 'gpt-6.2-sol',
    description: 'Drives a headless browser through multi-step web tasks.',
  },
  'agent-support': {
    name: 'SupportTicket Agent',
    framework: 'LangChain',
    model: 'gpt-6.2-sol',
    description: 'Classifies tickets, looks up records and drafts replies.',
  },
} as const satisfies Record<string, { name: string; framework: string; model: ModelId; description: string }>;

type AgentId = keyof typeof AGENTS;

interface DemoStep {
  name: string;
  type: 'llm' | 'tool' | 'retrieval' | 'chain';
  ms: number;
  /** 1-based number of the parent step. Leave out for the first step. */
  parent?: number;
  /** Model steps only: [tokens read, tokens written]. */
  tokens?: [number, number];
  /** Steps marked parallel that sit next to each other run at the same time. */
  parallel?: boolean;
  retries?: number;
  error?: { type: string; message: string; tag?: string; summary?: string };
  input?: unknown;
  output?: unknown;
}

interface DemoRun {
  id: string;
  agent: AgentId;
  ageHours: number;
  title: string;
  description: string;
  status: 'completed' | 'failed';
  project: string;
  env: 'production' | 'staging';
  version: string;
  qualityScore: number;
  input: unknown;
  output?: unknown;
  error?: { type: string; message: string };
  steps: DemoStep[];
}

const RUNS: DemoRun[] = [
  // A clean run: nothing for the detectors to report.
  {
    id: 'path-1',
    agent: 'agent-code',
    ageHours: 2,
    title: 'Resolved Pytest async timeout bug in 12s',
    description: 'Found that a shared async fixture and the test ran on different event loops, patched the fixture and re-ran the tests in a sandbox.',
    status: 'completed',
    project: 'code-refactor',
    env: 'production',
    version: 'v1.4',
    qualityScore: 87,
    input: { prompt: 'Fix pytest timeout error in async handler test_auth_flow()', target: 'tests/test_auth.py' },
    output: { result: 'Fixture and tests now share one event loop. All 14 tests passing.', patch_file: 'tests/conftest.py' },
    steps: [
      {
        name: 'Prompt Ingestion & AST Parsing',
        type: 'chain',
        ms: 180,
        input: { prompt: 'Fix pytest timeout error in async handler test_auth_flow()', target: 'tests/test_auth.py' },
        output: { functions: ['test_auth_flow'], fixtures: ['auth_client'], imports: ['pytest', 'pytest_asyncio'] },
      },
      {
        name: 'Docs Search: pytest-asyncio',
        type: 'tool',
        ms: 620,
        parent: 1,
        input: { query: 'pytest-asyncio session fixture attached to a different loop' },
        output: { results: [{ title: 'pytest-asyncio documentation', url: 'https://pytest-asyncio.readthedocs.io/' }] },
      },
      {
        name: 'Event Loop Analysis',
        type: 'llm',
        ms: 2400,
        parent: 2,
        tokens: [3900, 210],
        input: { system: 'Find why this async test hangs', files: ['tests/test_auth.py', 'tests/conftest.py'] },
        output: { analysis: 'auth_client is a session-scoped fixture, so it runs on the session event loop. test_auth_flow runs on its own function loop and waits on a connection that belongs to the other one.' },
      },
      {
        name: 'Memory Recall: Similar Fixes',
        type: 'retrieval',
        ms: 240,
        parent: 3,
        input: { query: 'async fixture event loop fixes in this repository', top_k: 3 },
        output: { matches: [{ id: 'mem_42', score: 0.88, content: 'test_api.py hung for the same reason. Fixed by giving the fixture and the test the same loop_scope.' }] },
      },
      {
        name: 'Patch Generator',
        type: 'llm',
        ms: 4100,
        parent: 4,
        tokens: [5600, 380],
        input: { system: 'Write the smallest patch that fixes the cause', context: ['event loop analysis', 'mem_42'] },
        output: { patch: 'diff --git a/tests/conftest.py b/tests/conftest.py\n-@pytest_asyncio.fixture(scope="session")\n+@pytest_asyncio.fixture(scope="session", loop_scope="session")\n async def auth_client():\n\ndiff --git a/tests/test_auth.py b/tests/test_auth.py\n-@pytest.mark.asyncio\n+@pytest.mark.asyncio(loop_scope="session")\n async def test_auth_flow(auth_client):' },
      },
      {
        name: 'Sandbox Test Run',
        type: 'tool',
        ms: 4200,
        parent: 5,
        input: { command: 'pytest tests/test_auth.py -v --timeout=30' },
        output: { passed: 14, failed: 0, duration_s: 3.9 },
      },
      {
        name: 'Final Diff & Summary',
        type: 'chain',
        ms: 660,
        parent: 6,
        input: { patch: 'tests/conftest.py, tests/test_auth.py', tests: '14 passed' },
        output: { files_changed: 2, insertions: 2, deletions: 2 },
      },
    ],
  },

  // A clean multi-step browser run.
  {
    id: 'path-2',
    agent: 'agent-browser',
    ageHours: 6,
    title: 'Autonomous E-Commerce Checkout Pipeline',
    description: 'Opened a product page, filled the checkout form in a headless browser and paid with a Stripe test card.',
    status: 'completed',
    project: 'browser-automation',
    env: 'production',
    version: 'v2.1',
    qualityScore: 92,
    input: { task: 'Purchase item SKU-4821 with express shipping', user_profile: 'test_user_01' },
    output: { order_id: 'ORD-98421', status: 'confirmed', total: '$49.99' },
    steps: [
      {
        name: 'User Intent Parser',
        type: 'llm',
        ms: 900,
        tokens: [1150, 85],
        input: { task: 'Purchase item SKU-4821 with express shipping' },
        output: { sku: 'SKU-4821', quantity: 1, shipping: 'express' },
      },
      {
        name: 'Playwright: Add Item to Cart',
        type: 'tool',
        ms: 5400,
        parent: 1,
        input: { steps: ['goto /products/SKU-4821', 'click "Add to cart"', 'goto /checkout'] },
        output: { url: '/checkout', cart_total: '$49.99', dom_nodes: 1184 },
      },
      {
        name: 'Checkout Form Planner',
        type: 'llm',
        ms: 3100,
        parent: 2,
        tokens: [9800, 260],
        input: { system: 'Map the shipping profile to the form fields', dom: 'checkout form, 11 fields' },
        output: { fields: { '#name': 'Test User', '#zip': '94107', '#shipping': 'express' } },
      },
      {
        name: 'Playwright: Fill Checkout Form',
        type: 'tool',
        ms: 4700,
        parent: 3,
        input: { fields: 11 },
        output: { filled: 11, validation_errors: 0 },
      },
      {
        name: 'Stripe Test Payment',
        type: 'tool',
        ms: 1650,
        parent: 4,
        input: { amount: 4999, currency: 'usd', mode: 'test' },
        output: { status: 'succeeded', livemode: false },
      },
      {
        name: 'Confirmation Receipt Generator',
        type: 'llm',
        ms: 1450,
        parent: 5,
        tokens: [1900, 120],
        input: { order_id: 'ORD-98421', total: '$49.99' },
        output: { message: 'Order ORD-98421 is confirmed. SKU-4821 ships express, total $49.99.' },
      },
    ],
  },

  // The main failure example: a search loop that ends in a rate limit.
  {
    id: 'path-3',
    agent: 'agent-research',
    ageHours: 9,
    title: 'Deep Research: Market Analysis Breakdown',
    description: 'Kept searching after it already had enough results, hit a rate limit on the fifth search and failed.',
    status: 'failed',
    project: 'deep-research',
    env: 'staging',
    version: 'v1.5',
    qualityScore: 31,
    input: { query: 'Market analysis of AI agent observability tools', depth: 'deep', sources: ['arxiv', 'web'] },
    error: { type: 'TOOL_RATE_LIMIT', message: 'RateLimitError: 429 Too Many Requests from the search API after 3 retries' },
    steps: [
      {
        name: 'Research Planner',
        type: 'llm',
        ms: 2400,
        tokens: [1900, 240],
        input: { system: 'Plan the research', query: 'Market analysis of AI agent observability tools' },
        output: { plan: ['Search arXiv', 'Compare competitors', 'Find market size', 'Write the summary'] },
      },
      {
        name: 'WebSearch: ArXiv Papers',
        type: 'tool',
        ms: 1200,
        parent: 1,
        input: { query: 'LLM agent observability tracing arxiv' },
        output: { results: 12, kept: 5 },
      },
      {
        name: 'Next-Step Decision #1',
        type: 'llm',
        ms: 1900,
        parent: 1,
        tokens: [14200, 90],
        input: { question: 'Is there enough to write the summary?', context: 'plan, 5 papers' },
        output: { enough: false, next: 'Compare competitors' },
      },
      {
        name: 'WebSearch: Competitor Analysis',
        type: 'tool',
        ms: 1800,
        parent: 1,
        input: { query: 'LangSmith Langfuse Arize Phoenix comparison' },
        output: { results: 8, competitors: ['LangSmith', 'Langfuse', 'Arize Phoenix'] },
      },
      {
        name: 'Next-Step Decision #2',
        type: 'llm',
        ms: 2200,
        parent: 1,
        tokens: [24800, 95],
        input: { question: 'Is there enough to write the summary?', context: 'plan, 5 papers, 8 comparisons' },
        output: { enough: false, next: 'Find market size' },
      },
      {
        name: 'WebSearch: Market Size Data',
        type: 'tool',
        ms: 2100,
        parent: 1,
        input: { query: 'AI observability market size and growth' },
        output: { results: 9, note: 'Estimates differ widely between sources' },
      },
      {
        name: 'Next-Step Decision #3',
        type: 'llm',
        ms: 2600,
        parent: 1,
        tokens: [36500, 90],
        input: { question: 'Is there enough to write the summary?', context: 'plan, 5 papers, 8 comparisons, 9 market reports' },
        output: { enough: false, next: 'Check pricing' },
      },
      {
        name: 'WebSearch: Pricing Models',
        type: 'tool',
        ms: 3200,
        parent: 1,
        input: { query: 'LangSmith pricing vs Langfuse pricing' },
        output: { results: 0, note: 'Every page found was already returned by the competitor search' },
      },
      {
        name: 'WebSearch: Final Synthesis Attempt',
        type: 'tool',
        ms: 22600,
        parent: 1,
        retries: 3,
        input: { query: 'AI agent debugging tools detailed comparison' },
        output: { error: 'RateLimitError: 429 Too Many Requests' },
        error: {
          type: 'RATE_LIMIT',
          message: 'RateLimitError: 429 Too Many Requests from the search API',
          tag: 'API_RATE_LIMIT',
          summary: 'The search API returned 429 on the fifth search. The planner had enough results after the third search but kept going.',
        },
      },
    ],
  },

  // A tool that fails once and recovers on retry.
  {
    id: 'path-4',
    agent: 'agent-support',
    ageHours: 27,
    title: 'Customer Ticket #8842 Resolution',
    description: 'Resolved a double charge. The first database lookup timed out and the retry on the primary host worked.',
    status: 'completed',
    project: 'support-automation',
    env: 'production',
    version: 'v3.0',
    qualityScore: 78,
    input: { ticket_id: 'TKT-8842', subject: 'Double charged for subscription', customer: 'user_29401' },
    output: { resolution: 'Refund issued for duplicate charge. Customer notified via email.', refund_amount: '$14.99' },
    steps: [
      {
        name: 'Ticket Classification',
        type: 'llm',
        ms: 720,
        tokens: [640, 35],
        input: { ticket: 'I was charged twice for my monthly subscription', categories: ['billing', 'technical', 'account', 'other'] },
        output: { category: 'billing', sub_category: 'duplicate_charge', confidence: 0.96 },
      },
      {
        name: 'Database: Billing Records Lookup',
        type: 'tool',
        ms: 5200,
        parent: 1,
        input: { query: "SELECT id, amount, created_at FROM charges WHERE user_id = 'user_29401' AND created_at > NOW() - INTERVAL '30 days'", host: 'billing-db-replica.internal' },
        output: { error: 'ConnectionTimeoutError: billing-db-replica.internal:5432' },
        error: {
          type: 'CONNECTION_TIMEOUT',
          message: 'Connection timed out after 5000ms to billing-db-replica.internal:5432',
          tag: 'DB_TIMEOUT',
          summary: 'The replica did not answer within 5 seconds. The agent retried on the primary host.',
        },
      },
      {
        name: 'Database: Billing Records Lookup (Retry)',
        type: 'tool',
        ms: 340,
        parent: 1,
        retries: 1,
        input: { query: "SELECT id, amount, created_at FROM charges WHERE user_id = 'user_29401' AND created_at > NOW() - INTERVAL '30 days'", host: 'billing-db-primary.internal' },
        output: { charges: [{ id: 'chg_001', amount: 14.99 }, { id: 'chg_002', amount: 14.99 }], seconds_apart: 41 },
      },
      {
        name: 'Resolution Generator',
        type: 'llm',
        ms: 1820,
        parent: 3,
        tokens: [2300, 140],
        input: { charges: 'chg_001 and chg_002, $14.99 each, 41 seconds apart', policy: 'auto_refund_for_duplicates' },
        output: { action: 'issue_refund', charge: 'chg_002', amount: 14.99, message: 'You were charged twice for the same month. We have refunded the second charge of $14.99.' },
      },
      {
        name: 'Email Notification',
        type: 'tool',
        ms: 460,
        parent: 4,
        input: { template: 'refund_issued', to: 'user_29401' },
        output: { status: 'sent' },
      },
    ],
  },

  // The expensive run: large prompts, so cost, token and slow-step rules fire.
  {
    id: 'path-5',
    agent: 'agent-research',
    ageHours: 51,
    title: 'Full Codebase Security Audit',
    description: 'Security review of 48 source files: dependency scan, three code reviews by the model and a remediation plan.',
    status: 'completed',
    project: 'security-audit',
    env: 'production',
    version: 'v1.2',
    qualityScore: 94,
    input: { repository: 'acme-corp/payments-api', scope: 'full', severity_threshold: 'medium' },
    output: { vulnerabilities_found: 7, critical: 2, high: 3, medium: 2, remediation_plan: 'Generated' },
    steps: [
      {
        name: 'Repository Structure Scanner',
        type: 'tool',
        ms: 3200,
        input: { repository: 'acme-corp/payments-api', include: ['src/**'] },
        output: { files: 48, lines: 9120 },
      },
      {
        name: 'Dependency Vulnerability Check',
        type: 'tool',
        ms: 8400,
        parent: 1,
        input: { lockfile: 'package-lock.json' },
        output: { packages: 312, vulnerable: 1, severity: 'high' },
      },
      {
        name: 'LLM: Auth Flow Analysis',
        type: 'llm',
        ms: 18200,
        parent: 1,
        tokens: [62000, 2300],
        input: { system: 'Review authentication and session handling', files: 17 },
        output: { findings: 3, critical: 1, high: 1, medium: 1, top: 'Password reset tokens never expire' },
      },
      {
        name: 'LLM: SQL Injection Scanner',
        type: 'llm',
        ms: 14800,
        parent: 1,
        tokens: [58000, 1900],
        input: { system: 'Find queries built from user input', files: 16 },
        output: { findings: 2, critical: 1, high: 1, top: 'Search filter is joined into the SQL string' },
      },
      {
        name: 'LLM: Secret Exposure Scan',
        type: 'llm',
        ms: 12400,
        parent: 1,
        tokens: [54000, 1500],
        input: { system: 'Find keys, tokens and passwords in code and logs', files: 15 },
        output: { findings: 1, medium: 1, top: 'Request logger prints the Authorization header' },
      },
      {
        name: 'Remediation Plan Generator',
        type: 'llm',
        ms: 24600,
        parent: 5,
        tokens: [48000, 3400],
        input: { findings: 7, order_by: 'severity' },
        output: { fixes: 7, first: 'Expire password reset tokens after 15 minutes' },
      },
      {
        name: 'Report Formatter',
        type: 'chain',
        ms: 1600,
        parent: 6,
        input: { format: 'markdown' },
        output: { file: 'security-report.md', sections: 9 },
      },
    ],
  },

  // Three lookups at the same time, then one decision.
  {
    id: 'path-6',
    agent: 'agent-support',
    ageHours: 74,
    title: 'Insurance Claim Multi-Source Verification',
    description: 'Checked the accident report, the policy and the damage estimate at the same time, then made one decision.',
    status: 'completed',
    project: 'insurance-claims',
    env: 'production',
    version: 'v2.0',
    qualityScore: 89,
    input: { claim_id: 'CLM-29401', type: 'auto_collision' },
    output: { verified: true, approved_amount: '$4,200', confidence: 0.91 },
    steps: [
      {
        name: 'Claim Analysis Planner',
        type: 'llm',
        ms: 950,
        tokens: [900, 70],
        input: { claim_id: 'CLM-29401', type: 'auto_collision' },
        output: { checks: ['accident report', 'policy', 'damage estimate'] },
      },
      {
        name: 'Records Search: Accident Report',
        type: 'tool',
        ms: 1400,
        parent: 1,
        parallel: true,
        input: { claim_id: 'CLM-29401' },
        output: { report: 'RPT-5517', at_fault: 'other driver' },
      },
      {
        name: 'Database: Policy Lookup',
        type: 'tool',
        ms: 280,
        parent: 1,
        parallel: true,
        input: { claim_id: 'CLM-29401' },
        output: { policy: 'POL-7730', active: true, collision_limit: 25000, deductible: 500 },
      },
      {
        name: 'Calculator: Damage Assessment',
        type: 'tool',
        ms: 120,
        parent: 1,
        parallel: true,
        input: { parts: 2950, labour: 1750, deductible: 500 },
        output: { total: 4200 },
      },
      {
        name: 'LLM: Final Synthesis & Decision',
        type: 'llm',
        ms: 3050,
        parent: 1,
        tokens: [5200, 310],
        input: { report: 'RPT-5517', policy: 'POL-7730', estimate: 4200 },
        output: { verified: true, approved_amount: 4200, reason: 'The policy covers collisions and the report matches the claim.' },
      },
    ],
  },

  // Three failed attempts at one tool, then the failure spreads.
  {
    id: 'path-7',
    agent: 'agent-code',
    ageHours: 99,
    title: 'Microservice Migration Planner',
    description: 'Could not reach the schema registry. Three attempts timed out and the run failed.',
    status: 'failed',
    project: 'code-refactor',
    env: 'staging',
    version: 'v1.6',
    qualityScore: 22,
    input: { task: 'Plan migration of user-service from monolith to microservice', repo: 'acme/backend' },
    error: { type: 'MAX_RETRIES', message: 'MaxRetriesExceededError: schema-registry did not respond after 3 attempts' },
    steps: [
      {
        name: 'Codebase Analyzer',
        type: 'llm',
        ms: 6400,
        tokens: [31000, 640],
        input: { system: 'List what user-service depends on', files: 22 },
        output: { modules: 6, needs: ['database schema for users, sessions'] },
      },
      {
        name: 'Database Schema Fetch (Attempt 1)',
        type: 'tool',
        ms: 8000,
        parent: 1,
        input: { host: 'schema-registry', tables: ['users', 'sessions'] },
        error: { type: 'CONNECTION_TIMEOUT', message: 'Connection to schema-registry timed out after 8000ms' },
      },
      {
        name: 'Database Schema Fetch (Attempt 2)',
        type: 'tool',
        ms: 8000,
        parent: 1,
        retries: 1,
        input: { host: 'schema-registry', tables: ['users', 'sessions'] },
        error: { type: 'CONNECTION_TIMEOUT', message: 'Connection to schema-registry timed out after 8000ms' },
      },
      {
        name: 'Database Schema Fetch (Attempt 3)',
        type: 'tool',
        ms: 8000,
        parent: 1,
        retries: 2,
        input: { host: 'schema-registry', tables: ['users', 'sessions'] },
        error: { type: 'CONNECTION_TIMEOUT', message: 'Connection to schema-registry timed out after 8000ms, no attempts left' },
      },
      {
        name: 'Error Handler',
        type: 'chain',
        ms: 150,
        parent: 4,
        input: { failed_step: 'Database Schema Fetch' },
        error: { type: 'ERROR_PROPAGATION', message: 'schema-registry is unavailable, so the migration cannot be planned' },
      },
    ],
  },
];

const stepId = (n: number) => `span_${String(n).padStart(2, '0')}`;
const json = (value: unknown) => (value === undefined ? null : JSON.stringify(value, null, 2));
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
/** Costs are fractions of a cent; drop floating point noise. */
const usd = (value: number) => Math.round(value * 1e6) / 1e6;

/** How long the run took: steps add up, except neighbours that ran in parallel. */
function wallClock(steps: DemoStep[]): number {
  let total = 0;
  let group = 0;
  for (const step of steps) {
    if (step.parallel) {
      group = Math.max(group, step.ms);
    } else {
      total += group + step.ms;
      group = 0;
    }
  }
  return total + group;
}

function build(run: DemoRun, now: number) {
  const agent = AGENTS[run.agent];
  const model = MODELS[agent.model];
  const createdAt = new Date(now - run.ageHours * 3_600_000);

  const depths: number[] = [];
  const spans = run.steps.map((step, i) => {
    depths.push(step.parent ? depths[step.parent - 1] + 1 : 1);
    const [inputTokens, outputTokens] = step.tokens ?? [0, 0];
    return {
      id: `${run.id}_${stepId(i + 1)}`,
      spanId: stepId(i + 1),
      parentSpanId: step.parent ? stepId(step.parent) : null,
      name: step.name,
      type: step.type,
      status: step.error ? 'FAILED' : 'SUCCESS',
      latencyMs: step.ms,
      tokens: inputTokens + outputTokens,
      inputTokens,
      outputTokens,
      cost: usd((inputTokens * model.inputPrice + outputTokens * model.outputPrice) / 1e6),
      model: step.tokens ? agent.model : null,
      provider: step.tokens ? model.provider : null,
      rawInput: json(step.input),
      rawOutput: json(step.output),
      retryCount: step.retries ?? 0,
      errorType: step.error?.type ?? null,
      errorMessage: step.error?.message ?? null,
      diagnosticTag: step.error?.tag ?? null,
      diagnosticSummary: step.error?.summary ?? null,
      // One millisecond apart, so ordering by createdAt keeps the steps in order
      createdAt: new Date(createdAt.getTime() + i),
    };
  });

  const wallClockMs = wallClock(run.steps);
  const totalTokens = sum(spans.map((s) => s.tokens));

  return {
    id: run.id,
    agentId: run.agent,
    title: run.title,
    description: run.description,
    status: run.status,
    modelFamily: model.family,
    project: run.project,
    env: run.env,
    version: run.version,
    qualityScore: run.qualityScore,
    input: json(run.input),
    output: json(run.output),
    error: run.error?.message ?? null,
    errorType: run.error?.type ?? null,
    wallClockMs,
    totalTokens,
    promptTokens: sum(spans.map((s) => s.inputTokens)),
    completionTokens: sum(spans.map((s) => s.outputTokens)),
    totalCostUsd: usd(sum(spans.map((s) => s.cost))),
    actionVelocityTps: Math.round((totalTokens / (wallClockMs / 1000)) * 10) / 10,
    totalToolCalls: run.steps.filter((s) => s.type === 'tool' || s.type === 'retrieval').length,
    dagDepth: Math.max(...depths),
    isDemo: true as const,
    createdAt,
    agent: { id: run.agent, name: agent.name, framework: agent.framework },
    spans,
  };
}

/** A sample run in the same shape Prisma returns with `include: { agent, spans }`. */
export type DemoRunRow = ReturnType<typeof build>;

/** Every sample run, newest first. */
export function getDemoRuns(): DemoRunRow[] {
  const now = Date.now();
  return RUNS.map((run) => build(run, now));
}

export function getDemoRun(id: string): DemoRunRow | undefined {
  const run = RUNS.find((r) => r.id === id);
  return run && build(run, Date.now());
}

/**
 * Swap a stored sample run's content for the current definition, keeping the
 * columns only the database has (owner, share token). Other runs pass through.
 */
export function withDemoContent<T extends { id: string; isDemo: boolean }>(run: T): T {
  const demo = run.isDemo ? getDemoRun(run.id) : undefined;
  return demo ? { ...run, ...demo } : run;
}

/** The sample agents in the shape Prisma returns, without their runs. */
export function getDemoAgents() {
  return (Object.keys(AGENTS) as AgentId[]).map((id) => {
    const { model, ...agent } = AGENTS[id];
    return { id, ...agent, modelFamily: MODELS[model].family };
  });
}

export const DEMO_RUN_IDS: string[] = RUNS.map((r) => r.id);
export const DEMO_AGENT_IDS: string[] = Object.keys(AGENTS);
