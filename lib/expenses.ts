import { todayDateKey } from "@/lib/tasks";

export const EXPENSE_CATEGORIES = [
  "Food",
  "Transport",
  "Shopping",
  "Bills",
  "Health",
  "Entertainment",
  "Transfer",
  "Salary",
  "Other",
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
export type ExpenseSource = "manual" | "hdfc" | "gpay" | "import";
export type ExpenseKind = "debit" | "credit";

export type Expense = {
  id: string;
  amount: number;
  merchant: string;
  category: ExpenseCategory;
  /** `YYYY-MM-DD` */
  date: string;
  source: ExpenseSource;
  kind: ExpenseKind;
  note?: string | null;
  refId?: string | null;
  createdAt: string;
};

export type ExpenseDraft = Omit<Expense, "id" | "createdAt">;

export type ExpenseSettings = {
  monthlyBudget: number | null;
  monthlySalary: number | null;
  salaryAccountDigits: string | null;
  strictAccountFilter: boolean;
};

const EXPENSE_CATEGORY_RULES: Record<ExpenseCategory, RegExp> = {
  Food: /\b(swiggy|zomato|blinkit|zepto|instamart|bigbasket|eatsure|dominos|pizza|burger|kfc|mcdonald|starbucks|cafe|coffee|tea|chai|restaurant|dining|bakery|lunch|dinner|breakfast|snacks|food|biryani)\b/i,
  Transport:
    /\b(uber|ola|rapido|metro|irctc|redbus|indigo|airindia|vistara|makemytrip|petrol|diesel|fuel|hpcl|bpcl|iocl|shell|fastag|parking|toll|auto|cab|flight|train|bus|ticket)\b/i,
  Shopping:
    /\b(amazon|flipkart|myntra|ajio|nykaa|meesho|croma|reliance|dmart|ikea|decathlon|apple|zara|hm|uniqlo|mall|store|clothes|shoes|electronics)\b/i,
  Bills:
    /\b(airtel|jio|vi|vodafone|bsnl|bescom|tata power|adani|electricity|water bill|gas|indane|bharatgas|broadband|wifi|fiber|rent|maintenance|emi|loan|insurance|lic|recharge|dth|tax|gst)\b/i,
  Health:
    /\b(apollo|pharmeasy|1mg|netmeds|medplus|pharmacy|medical|hospital|clinic|doctor|dentist|lab|diagnostics|thyrocare|health|medicine|gym)\b/i,
  Entertainment:
    /\b(bookmyshow|pvr|inox|netflix|spotify|prime|hotstar|disney|youtube|apple music|sony|zee5|steam|playstation|movie|concert|game)\b/i,
  Transfer: /\b(transfer|neft|imps|rtgs|sent to|paid to|received from)\b/i,
  Salary: /\b(salary|payroll|stipend)\b/i,
  Other: /$^/,
};

const MONTHS: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

export function isValidExpenseDateKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

export function normalizeAccountDigits(raw: unknown): string | null {
  if (typeof raw !== "string" && typeof raw !== "number") return null;
  const digits = String(raw).replace(/\D/g, "");
  if (digits.length < 3) return null;
  return digits.slice(-6);
}

/**
 * Extracts trailing account/card digits mentioned in Indian bank SMS alerts
 * (e.g. `A/C *1234`, `A/c XX1234`, `Card **5678`, `ending 1234`).
 */
export function extractAccountDigits(text: string): string | null {
  const patterns = [
    /\b(?:a\/c|ac|acct|account)\s*(?:no\.?)?\s*[*xX]{0,8}(\d{3,6})\b/i,
    /\b(?:card|ending(?:\s+with)?)\s*[*xX]{0,8}(\d{3,6})\b/i,
    /\b[*xX]{2,8}(\d{3,6})\b/,
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (m?.[1]) return m[1];
  }
  return null;
}

/**
 * Checks whether an SMS/notification belongs to the configured Salary Account.
 * - If `salaryDigits` is null/empty, all SMS pass.
 * - If the SMS explicitly mentions different account digits (e.g. `*9999`), returns false.
 * - If no account digits appear in the SMS, passes only when `strict` is false.
 */
export function matchesSalaryAccount(
  text: string,
  salaryDigits: string | null | undefined,
  strict = false,
): boolean {
  const target = normalizeAccountDigits(salaryDigits);
  if (!target) return true;

  const found = extractAccountDigits(text);
  if (found) {
    return found === target || found.endsWith(target) || target.endsWith(found);
  }

  return !strict;
}

export function formatInr(amount: number): string {
  return `₹${amount.toLocaleString("en-IN", {
    maximumFractionDigits: 2,
  })}`;
}

export function inferExpenseCategory(text: string): ExpenseCategory {
  for (const category of EXPENSE_CATEGORIES) {
    if (category === "Other") continue;
    if (EXPENSE_CATEGORY_RULES[category].test(text)) {
      return category;
    }
  }
  if (/@(ok\w+|ybl|ibl|axl|icici|hdfcbank|sbi|paytm)\b/i.test(text)) {
    return "Transfer";
  }
  return "Other";
}

function parseBankDate(text: string, now = new Date()): string {
  const iso = text.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (iso && isValidExpenseDateKey(iso[1])) return iso[1];

  const dmyWord = text.match(/\b(\d{1,2})[-/\s]([a-z]{3})[-/\s](\d{2,4})\b/i);
  if (dmyWord) {
    const day = Number(dmyWord[1]);
    const month = MONTHS[dmyWord[2].toLowerCase()];
    let year = Number(dmyWord[3]);
    if (year < 100) year += 2000;
    if (month !== undefined && day >= 1 && day <= 31) {
      const candidate = todayDateKey(new Date(year, month, day));
      if (isValidExpenseDateKey(candidate)) return candidate;
    }
  }

  const dmyNum = text.match(/\b(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})\b/);
  if (dmyNum) {
    const day = Number(dmyNum[1]);
    const month = Number(dmyNum[2]) - 1;
    let year = Number(dmyNum[3]);
    if (year < 100) year += 2000;
    if (month >= 0 && month <= 11 && day >= 1 && day <= 31) {
      const candidate = todayDateKey(new Date(year, month, day));
      if (isValidExpenseDateKey(candidate)) return candidate;
    }
  }

  if (/\byesterday\b/i.test(text)) {
    return todayDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  }

  return todayDateKey(now);
}

function extractAmount(text: string): { amount: number; matched: string } | null {
  const currencyFirst = text.match(
    /(?:₹|rs\.?|inr)\s*(\d{1,3}(?:,\d{2,3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/i,
  );
  if (currencyFirst) {
    const val = Number(currencyFirst[1].replace(/,/g, ""));
    if (Number.isFinite(val) && val > 0 && val <= 10_000_000) {
      return { amount: Math.round(val * 100) / 100, matched: currencyFirst[0] };
    }
  }

  const currencyAfter = text.match(
    /(\d{1,3}(?:,\d{2,3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\s*(?:₹|rs\.?|inr)\b/i,
  );
  if (currencyAfter) {
    const val = Number(currencyAfter[1].replace(/,/g, ""));
    if (Number.isFinite(val) && val > 0 && val <= 10_000_000) {
      return { amount: Math.round(val * 100) / 100, matched: currencyAfter[0] };
    }
  }

  const verbNumber = text.match(
    /^(?:expense|spent|paid|debited|credited|received|pay)\s*[:\-]?\s*(\d+(?:\.\d{1,2})?)\b/i,
  );
  if (verbNumber) {
    const val = Number(verbNumber[1]);
    if (Number.isFinite(val) && val > 0 && val <= 10_000_000) {
      return { amount: Math.round(val * 100) / 100, matched: verbNumber[0] };
    }
  }

  const leadingNumber = text.match(/^(\d+(?:\.\d{1,2})?)\s+([a-z][a-z0-9\s.&'-]{1,40})$/i);
  if (
    leadingNumber &&
    !/\b(kg|kgs|lbs?|steps?|min|mins|minutes?|hrs?|hours?|days?|am|pm|x\d+)\b/i.test(
      leadingNumber[2],
    )
  ) {
    const val = Number(leadingNumber[1]);
    if (Number.isFinite(val) && val > 0 && val <= 10_000_000) {
      return { amount: Math.round(val * 100) / 100, matched: leadingNumber[1] };
    }
  }

  return null;
}

function cleanMerchantName(rawMerchant: string): string {
  const cleaned = rawMerchant
    .replace(/^(?:vpa\s+)?([a-z0-9._-]+)@[a-z0-9.-]+/i, "$1")
    .replace(/\b(?:using google pay|via google pay|via gpay|via upi|on hdfc.*)\b/gi, "")
    .replace(/[._-]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();

  if (!cleaned) return "Expense";
  return cleaned
    .split(" ")
    .slice(0, 4)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}

function extractMerchant(text: string, amountToken: string): string {
  const vpaMatch = text.match(/\bto\s+vpa\s+([^\s]+)(?:\s+on\b|\s+ref\b|[.]|$)/i);
  if (vpaMatch) return cleanMerchantName(vpaMatch[1]);

  const atToMatch = text.match(
    /\b(?:at|to|from)\s+([a-z0-9*._@&-]+(?:\s+[a-z0-9._@&-]+){0,3}?)(?=\s+(?:on|via|using|ref|upi|for|avl|bal)\b|[.,]|$)/i,
  );
  if (
    atToMatch &&
    !/^(?:hdfc|a\/c|account|bank|card|vpa|\*+\d+|x+\d+)$/i.test(atToMatch[1].trim())
  ) {
    return cleanMerchantName(atToMatch[1]);
  }

  const stripped = text
    .replace(amountToken, " ")
    .replace(
      /\b(hdfc bank|hdfc|google pay|gpay|upi|a\/c|account|card|xx?\d+|debited|credited|spent|paid|sent|received|from|to|at|on|via|using|expense|yesterday|today)\b/gi,
      " ",
    )
    .replace(/\b\d{1,2}[-/]\d{1,2}[-/]\d{2,4}\b/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();

  return cleanMerchantName(stripped || "Expense");
}

function extractRefId(text: string): string | undefined {
  const refMatch = text.match(
    /\b(?:upi\s+ref(?:\s+no)?|ref(?:\s+no)?|utr|txn(?:\s+id)?)\s*(?:is|:|#)?\s*([a-z0-9]{8,24})\b/i,
  );
  return refMatch ? refMatch[1] : undefined;
}

/**
 * Parses an HDFC Bank SMS alert, Google Pay notification, or short INR expense
 * string (e.g. `"₹450 swiggy"`, `"Rs.240 debited from HDFC to VPA zomato@okicici"`).
 */
export function parseExpenseText(
  input: string,
  options?: { now?: Date; fallbackSource?: ExpenseSource },
): ExpenseDraft | null {
  const raw = input.trim();
  if (!raw) return null;

  const now = options?.now ?? new Date();

  const hasBankSignal =
    /\b(hdfc|gpay|google pay|phonepe|paytm|vpa|debited|credited|upi ref|spent on|paid\s+₹|sent rs)\b/i.test(
      raw,
    );
  const hasCurrencyOrVerb =
    /(?:₹|rs\.?|inr)/i.test(raw) ||
    /^(?:expense|spent|paid|debited|credited|received)\b/i.test(raw) ||
    /^\d+(?:\.\d{1,2})?\s+[a-z]/i.test(raw);

  if (!hasBankSignal && !hasCurrencyOrVerb) return null;

  const amountInfo = extractAmount(raw);
  if (!amountInfo) return null;

  const kind: ExpenseKind = /\b(credited|received|refund|cashback|salary)\b/i.test(raw)
    ? "credit"
    : "debit";

  const source: ExpenseSource = /\bhdfc\b/i.test(raw)
    ? "hdfc"
    : /\b(google pay|gpay)\b/i.test(raw) || /@ok[a-z]+\b/i.test(raw)
      ? "gpay"
      : options?.fallbackSource ?? "manual";

  const date = parseBankDate(raw, now);
  const merchant = extractMerchant(raw, amountInfo.matched);
  const category = inferExpenseCategory(`${merchant} ${raw}`);
  const refId =
    extractRefId(raw) ??
    (hasBankSignal
      ? `auto:${date}:${kind}:${amountInfo.amount}:${merchant.toLowerCase()}`
      : undefined);

  return {
    amount: amountInfo.amount,
    merchant,
    category,
    date,
    source,
    kind,
    note: hasBankSignal ? raw.slice(0, 220) : "",
    refId,
  };
}

export function summarizeExpenses(
  expenses: Expense[],
  settingsOrBudget: Partial<ExpenseSettings> | number | null,
  now = new Date(),
) {
  const settings: ExpenseSettings =
    typeof settingsOrBudget === "number" || settingsOrBudget === null
      ? {
          monthlyBudget: settingsOrBudget,
          monthlySalary: null,
          salaryAccountDigits: null,
          strictAccountFilter: false,
        }
      : {
          monthlyBudget: settingsOrBudget?.monthlyBudget ?? null,
          monthlySalary: settingsOrBudget?.monthlySalary ?? null,
          salaryAccountDigits: settingsOrBudget?.salaryAccountDigits ?? null,
          strictAccountFilter: Boolean(settingsOrBudget?.strictAccountFilter),
        };

  const todayKey = todayDateKey(now);
  const monthKey = todayKey.slice(0, 7);

  let todaySpend = 0;
  let monthSpend = 0;
  let monthSalaryCredits = 0;
  let monthRefunds = 0;
  const catMap = new Map<ExpenseCategory, number>();

  for (const exp of expenses) {
    const amt = Math.max(0, Number(exp.amount) || 0);
    if (exp.date === todayKey && exp.kind === "debit") {
      todaySpend += amt;
    }
    if (exp.date.startsWith(monthKey)) {
      if (exp.kind === "credit") {
        if (exp.category === "Salary") monthSalaryCredits += amt;
        else monthRefunds += amt;
      } else {
        monthSpend += amt;
        catMap.set(exp.category, (catMap.get(exp.category) ?? 0) + amt);
      }
    }
  }

  const byCategory = [...catMap.entries()]
    .map(([category, total]) => ({ category, total: Math.round(total * 100) / 100 }))
    .sort((a, b) => b.total - a.total);

  const hasMonthlySalary =
    typeof settings.monthlySalary === "number" && settings.monthlySalary > 0;
  const hasSalaryCredits = monthSalaryCredits > 0 || monthRefunds > 0;

  const salaryTotal = hasMonthlySalary
    ? Math.round(((settings.monthlySalary ?? 0) + monthRefunds) * 100) / 100
    : hasSalaryCredits
      ? Math.round((monthSalaryCredits + monthRefunds) * 100) / 100
      : null;

  const salaryRemaining =
    salaryTotal !== null ? Math.round((salaryTotal - monthSpend) * 100) / 100 : null;
  const salaryNegative = salaryRemaining !== null && salaryRemaining < 0;

  const hasBudget =
    typeof settings.monthlyBudget === "number" && settings.monthlyBudget > 0;
  const remaining = hasBudget
    ? Math.round(((settings.monthlyBudget ?? 0) - monthSpend) * 100) / 100
    : null;
  const percentUsed = hasBudget
    ? Math.min(100, Math.round((monthSpend / (settings.monthlyBudget ?? 1)) * 100))
    : 0;
  const overBudget = hasBudget && monthSpend > (settings.monthlyBudget ?? 0);

  return {
    todayKey,
    monthKey,
    todaySpend: Math.round(todaySpend * 100) / 100,
    monthSpend: Math.round(monthSpend * 100) / 100,
    monthCredits: Math.round((monthSalaryCredits + monthRefunds) * 100) / 100,
    salaryTotal,
    salaryRemaining,
    salaryNegative,
    remaining,
    percentUsed,
    overBudget,
    byCategory,
  };
}
