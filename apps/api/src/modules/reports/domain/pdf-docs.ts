import type { Content, TDocumentDefinitions } from 'pdfmake/interfaces';

type MonthlyPdfInput = {
  month: string;
  generatedAt: string;
  summary: { spentTotal: string; expenseCount: number };
  budget: {
    totalAmount: string;
    spentTotal: string;
    remaining: string;
    utilizationPct: number | null;
    status: string;
  } | null;
  byCategory: Array<{ name: string; amount: string; percentage: number; count: number }>;
  byPayer: Array<{ memberId: string | null; amount: string; count: number }>;
};

type YearlyPdfInput = {
  year: number;
  generatedAt: string;
  isPartialYear: boolean;
  summary: {
    yearTotal: string;
    averagePerMonth: string;
    averageMonthCount: number;
    highestMonth: { month: string; amount: string } | null;
    lowestMonth: { month: string; amount: string } | null;
    changeVsPreviousYear: {
      previousYearTotal: string;
      change: string;
      changePct: number | null;
    } | null;
  };
  monthlySeries: Array<{
    month: string;
    spent: string;
    budgetTotal: string | null;
    overBudget: boolean;
  }>;
  categoryByMonth: Array<{
    name: string;
    yearTotal: string;
    percentage: number;
  }>;
  budgetDiscipline: {
    monthsOverBudget: string[];
    categoriesOftenOver: Array<{ name: string; monthsOver: number }>;
  };
  utilities: Array<{
    nickname: string;
    utilityType: string;
    yearTotal: string;
    averageBill: string;
    highestBill: string;
  }>;
  recurring: {
    totalMonthlyCommitment: string;
    confirmedThisYearTotal: string;
  };
  topExpenses: Array<{
    expenseDate: string;
    amount: string;
    description: string | null;
    categoryName: string | null;
  }>;
};

const MONEY = (v: string) => `Rs ${v}`;

function sectionTitle(text: string): Content {
  return { text, style: 'section', margin: [0, 16, 0, 8] };
}

function kvTable(rows: Array<[string, string]>): Content {
  return {
    table: {
      widths: ['*', 'auto'],
      body: rows.map(([k, v]) => [{ text: k, color: '#555555' }, { text: v, alignment: 'right' as const }]),
    },
    layout: 'lightHorizontalLines',
  };
}

function moneyCents(value: string): number {
  const [i = '0', f = '00'] = value.replace(/^-/, '').split('.');
  return Number(i) * 100 + Number((f + '00').slice(0, 2));
}

function fromMoneyCents(cents: number): string {
  const neg = cents < 0;
  const abs = Math.abs(cents);
  return `${neg ? '-' : ''}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

/** Top 12 categories by year total; remainder folded into Other (doc 11). */
export function topCategoriesForPdf(
  cats: Array<{ name: string; yearTotal: string; percentage: number }>,
  limit = 12,
): Array<{ name: string; yearTotal: string; percentage: number }> {
  const ranked = [...cats].sort((a, b) => moneyCents(b.yearTotal) - moneyCents(a.yearTotal));
  if (ranked.length <= limit) return ranked;
  const top = ranked.slice(0, limit);
  const rest = ranked.slice(limit);
  const otherCents = rest.reduce((sum, c) => sum + moneyCents(c.yearTotal), 0);
  const otherPct = Math.round(rest.reduce((s, c) => s + c.percentage, 0) * 10) / 10;
  return [...top, { name: 'Other', yearTotal: fromMoneyCents(otherCents), percentage: otherPct }];
}

export function monthlyReportDoc(data: MonthlyPdfInput): TDocumentDefinitions {
  const content: Content[] = [
    { text: 'GharManager', style: 'brand' },
    { text: `Monthly report · ${data.month}`, style: 'title' },
    {
      text: `Generated ${data.generatedAt.slice(0, 19).replace('T', ' ')} · amounts labelled Spent`,
      style: 'meta',
    },
    sectionTitle('Summary (Spent)'),
    kvTable([
      ['Total spent', MONEY(data.summary.spentTotal)],
      ['Expenses', String(data.summary.expenseCount)],
    ]),
  ];

  if (data.budget) {
    content.push(
      sectionTitle('Budget (Spent)'),
      kvTable([
        ['Budget total', MONEY(data.budget.totalAmount)],
        ['Spent', MONEY(data.budget.spentTotal)],
        ['Remaining', MONEY(data.budget.remaining)],
        [
          'Utilization',
          data.budget.utilizationPct != null
            ? `${data.budget.utilizationPct}% · ${data.budget.status}`
            : data.budget.status,
        ],
      ]),
    );
  } else {
    content.push({ text: 'No budget set for this month.', style: 'muted', margin: [0, 8, 0, 0] });
  }

  content.push(sectionTitle('By category (Spent)'));
  if (data.byCategory.length) {
    content.push({
      table: {
        headerRows: 1,
        widths: ['*', 'auto', 'auto', 'auto'],
        body: [
          [
            { text: 'Category', bold: true },
            { text: 'Amount', bold: true, alignment: 'right' as const },
            { text: 'Share', bold: true, alignment: 'right' as const },
            { text: 'Count', bold: true, alignment: 'right' as const },
          ],
          ...data.byCategory.map((c) => [
            c.name,
            { text: MONEY(c.amount), alignment: 'right' as const },
            { text: `${c.percentage}%`, alignment: 'right' as const },
            { text: String(c.count), alignment: 'right' as const },
          ]),
        ],
      },
      layout: 'lightHorizontalLines',
    } as Content);
  } else {
    content.push({ text: 'No spending this month.', style: 'muted' });
  }

  content.push(sectionTitle('By payer (Spent)'));
  if (data.byPayer.length) {
    content.push({
      table: {
        headerRows: 1,
        widths: ['*', 'auto', 'auto'],
        body: [
          [
            { text: 'Payer', bold: true },
            { text: 'Amount', bold: true, alignment: 'right' as const },
            { text: 'Count', bold: true, alignment: 'right' as const },
          ],
          ...data.byPayer.map((p) => [
            p.memberId ? `Member ${p.memberId.slice(0, 8)}` : 'Unassigned',
            { text: MONEY(p.amount), alignment: 'right' as const },
            { text: String(p.count), alignment: 'right' as const },
          ]),
        ],
      },
      layout: 'lightHorizontalLines',
    } as Content);
  }

  return {
    info: { title: `Monthly report ${data.month}`, author: 'GharManager' },
    defaultStyle: { font: 'Roboto', fontSize: 10 },
    styles: {
      brand: { fontSize: 11, color: '#666666', margin: [0, 0, 0, 4] },
      title: { fontSize: 18, bold: true, margin: [0, 0, 0, 4] },
      meta: { fontSize: 9, color: '#777777', margin: [0, 0, 0, 8] },
      section: { fontSize: 13, bold: true },
      muted: { color: '#777777', fontSize: 10 },
    },
    pageMargins: [40, 40, 40, 40],
    content,
  };
}

export function yearlyReportDoc(data: YearlyPdfInput): TDocumentDefinitions {
  const cats = topCategoriesForPdf(data.categoryByMonth, 12);
  const content: Content[] = [
    { text: 'GharManager', style: 'brand' },
    {
      text: `Yearly report · ${data.year}${data.isPartialYear ? ' (partial)' : ''}`,
      style: 'title',
    },
    {
      text: `Generated ${data.generatedAt.slice(0, 19).replace('T', ' ')} · amounts labelled Spent / Billed`,
      style: 'meta',
    },
    sectionTitle('Summary (Spent)'),
    kvTable([
      ['Year total', MONEY(data.summary.yearTotal)],
      [
        'Average per month',
        `${MONEY(data.summary.averagePerMonth)} (${data.summary.averageMonthCount} months)`,
      ],
      [
        'Highest month',
        data.summary.highestMonth
          ? `${data.summary.highestMonth.month} · ${MONEY(data.summary.highestMonth.amount)}`
          : '—',
      ],
      [
        'Lowest month',
        data.summary.lowestMonth
          ? `${data.summary.lowestMonth.month} · ${MONEY(data.summary.lowestMonth.amount)}`
          : '—',
      ],
      [
        'vs previous year',
        data.summary.changeVsPreviousYear
          ? `${MONEY(data.summary.changeVsPreviousYear.change)}${
              data.summary.changeVsPreviousYear.changePct != null
                ? ` (${data.summary.changeVsPreviousYear.changePct}%)`
                : ''
            }`
          : '—',
      ],
    ]),
    sectionTitle('Monthly series (Spent)'),
    {
      table: {
        headerRows: 1,
        widths: ['*', 'auto', 'auto', 'auto'],
        body: [
          [
            { text: 'Month', bold: true },
            { text: 'Spent', bold: true, alignment: 'right' as const },
            { text: 'Budget', bold: true, alignment: 'right' as const },
            { text: 'Over?', bold: true, alignment: 'right' as const },
          ],
          ...data.monthlySeries.map((m) => [
            m.month,
            { text: MONEY(m.spent), alignment: 'right' as const },
            { text: m.budgetTotal ? MONEY(m.budgetTotal) : '—', alignment: 'right' as const },
            { text: m.overBudget ? 'Yes' : '', alignment: 'right' as const },
          ]),
        ],
      },
      layout: 'lightHorizontalLines',
    } as Content,
    sectionTitle('Top categories (Spent)'),
  ];

  if (cats.length) {
    content.push({
      table: {
        headerRows: 1,
        widths: ['*', 'auto', 'auto'],
        body: [
          [
            { text: 'Category', bold: true },
            { text: 'Total', bold: true, alignment: 'right' as const },
            { text: 'Share', bold: true, alignment: 'right' as const },
          ],
          ...cats.map((c) => [
            c.name,
            { text: MONEY(c.yearTotal), alignment: 'right' as const },
            { text: `${c.percentage}%`, alignment: 'right' as const },
          ]),
        ],
      },
      layout: 'lightHorizontalLines',
    } as Content);
  }

  content.push(
    sectionTitle('Budget discipline'),
    {
      text: data.budgetDiscipline.monthsOverBudget.length
        ? `Months over budget: ${data.budgetDiscipline.monthsOverBudget.join(', ')}`
        : 'No months over total budget.',
      margin: [0, 0, 0, 6],
    },
  );
  if (data.budgetDiscipline.categoriesOftenOver.length) {
    content.push({
      ul: data.budgetDiscipline.categoriesOftenOver.map(
        (c) => `${c.name}: over limit in ${c.monthsOver} month(s)`,
      ),
    });
  }

  content.push(sectionTitle('Utilities (Billed)'));
  if (data.utilities.length) {
    content.push({
      table: {
        headerRows: 1,
        widths: ['*', 'auto', 'auto', 'auto'],
        body: [
          [
            { text: 'Account', bold: true },
            { text: 'Year total', bold: true, alignment: 'right' as const },
            { text: 'Average', bold: true, alignment: 'right' as const },
            { text: 'Highest', bold: true, alignment: 'right' as const },
          ],
          ...data.utilities.map((u) => [
            `${u.nickname} (${u.utilityType})`,
            { text: MONEY(u.yearTotal), alignment: 'right' as const },
            { text: MONEY(u.averageBill), alignment: 'right' as const },
            { text: MONEY(u.highestBill), alignment: 'right' as const },
          ]),
        ],
      },
      layout: 'lightHorizontalLines',
    } as Content);
  } else {
    content.push({ text: 'No utility bills this year.', style: 'muted' });
  }

  content.push(
    sectionTitle('Recurring'),
    kvTable([
      ['Monthly commitment', MONEY(data.recurring.totalMonthlyCommitment)],
      ['Confirmed this year', MONEY(data.recurring.confirmedThisYearTotal)],
    ]),
  );

  content.push(sectionTitle('Top expenses (Spent)'));
  if (data.topExpenses.length) {
    content.push({
      table: {
        headerRows: 1,
        widths: ['auto', '*', 'auto'],
        body: [
          [
            { text: 'Date', bold: true },
            { text: 'Description', bold: true },
            { text: 'Amount', bold: true, alignment: 'right' as const },
          ],
          ...data.topExpenses.map((e) => [
            e.expenseDate,
            e.description || e.categoryName || 'Expense',
            { text: MONEY(e.amount), alignment: 'right' as const },
          ]),
        ],
      },
      layout: 'lightHorizontalLines',
    } as Content);
  }

  return {
    info: { title: `Yearly report ${data.year}`, author: 'GharManager' },
    defaultStyle: { font: 'Roboto', fontSize: 9 },
    styles: {
      brand: { fontSize: 11, color: '#666666', margin: [0, 0, 0, 4] },
      title: { fontSize: 18, bold: true, margin: [0, 0, 0, 4] },
      meta: { fontSize: 9, color: '#777777', margin: [0, 0, 0, 8] },
      section: { fontSize: 12, bold: true },
      muted: { color: '#777777', fontSize: 9 },
    },
    pageMargins: [36, 36, 36, 36],
    pageBreakBefore: (currentNode) =>
      currentNode.style === 'section' &&
      typeof currentNode.text === 'string' &&
      (currentNode.text === 'Utilities (Billed)' || currentNode.text === 'Top expenses (Spent)'),
    content,
  };
}
