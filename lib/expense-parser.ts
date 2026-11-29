import { dateKey, isValidDateKey } from "@/lib/fitness";
import {
  EXPENSE_CATEGORIES,
  type ExpenseCategory,
  type ExpenseDraft,
  type ExpenseKind,
  type ExpenseSource,
} from "@/lib/types";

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

export function formatInr(amount: number): string {
  return `₹${amount.toLocaleString("en-IN", {
    maximumFractionDigits: 2,
  })}`;
}

function parseBankDate(text: string, now = new Date()): string {
  const iso = text.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (iso && isValidDateKey(iso[1])) return iso[1];

  // DD-MMM-YY or DD-MMM-YYYY (e.g. `29-Nov-26`)
  const dmyWord = text.match(/\b(\d{1,2})[-/\s]([a-z]{3})[-/\s](\d{2,4})\b/i);
  if (dmyWord) {
    const day = Number(dmyWord[1]);
    const month = MONTHS[dmyWord[2].toLowerCase()];
    let year = Number(dmyWord[3]);
    if (year < 100) year += 2000;
    if (month !== undefined && day >= 1 && day <= 31) {
      const candidate = dateKey(new Date(year, month, day));
      if (isValidDateKey(candidate)) return candidate;
    }
  }

  // DD-MM-YY or DD/MM/YYYY (common in HDFC SMS: `29-11-26` or `29/11/2026`)
  const dmyNum = text.match(/\b(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})\b/);
  if (dmyNum) {
    const day = Number(dmyNum[1]);
    const month = Number(dmyNum[2]) - 1;
    let year = Number(dmyNum[3]);
    if (year < 100) year += 2000;
    if (month >= 0 && month <= 11 && day >= 1 && day <= 31) {
      const candidate = dateKey(new Date(year, month, day));
      if (isValidDateKey(candidate)) return candidate;
    }
  }

  if (/\byesterday\b/i.test(text)) {
    return dateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  }

  return dateKey(now);
}

function extractAmount(text: string): { amount: number; matched: string } | null {
  // Explicit currency: `Rs.450.00`, `Rs 1,299`, `INR 450`, `₹320.50`
  const currencyFirst = text.match(
    /(?:₹|rs\.?|inr)\s*(\d{1,3}(?:,\d{2,3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/i,
  );
  if (currencyFirst) {
    const val = Number(currencyFirst[1].replace(/,/g, ""));
    if (Number.isFinite(val) && val > 0 && val <= 10_000_000) {
      return { amount: Math.round(val * 100) / 100, matched: currencyFirst[0] };
    }
  }

  // Trailing currency: `450 rs`, `450 inr`, `450₹`
  const currencyAfter = text.match(
    /(\d{1,3}(?:,\d{2,3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\s*(?:₹|rs\.?|inr)\b/i,
  );
  if (currencyAfter) {
    const val = Number(currencyAfter[1].replace(/,/g, ""));
    if (Number.isFinite(val) && val > 0 && val <= 10_000_000) {
      return { amount: Math.round(val * 100) / 100, matched: currencyAfter[0] };
    }
  }

  // Action verb + bare number: `paid 450 swiggy`, `spent 180 uber`, `expense 1200 rent`, `450 swiggy`
  const verbNumber = text.match(
    /^(?:expense|spent|paid|debited|credited|received|pay)\s*[:\-]?\s*(\d+(?:\.\d{1,2})?)\b/i,
  );
  if (verbNumber) {
    const val = Number(verbNumber[1]);
    if (Number.isFinite(val) && val > 0 && val <= 10_000_000) {
      return { amount: Math.round(val * 100) / 100, matched: verbNumber[0] };
    }
  }

  // Leading number + merchant (not steps/kg/time): `450 swiggy`, `180 uber`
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
  // HDFC VPA pattern: `to VPA swiggy@icici on ...`
  const vpaMatch = text.match(/\bto\s+vpa\s+([^\s]+)(?:\s+on\b|\s+ref\b|[.]|$)/i);
  if (vpaMatch) return cleanMerchantName(vpaMatch[1]);

  // `at MERCHANT on` or `To MERCHANT On` (HDFC Card / UPI SMS)
  const atToMatch = text.match(
    /\b(?:at|to|from)\s+([a-z0-9*._@&-]+(?:\s+[a-z0-9._@&-]+){0,3}?)(?=\s+(?:on|via|using|ref|upi|for|avl|bal)\b|[.,]|$)/i,
  );
  if (
    atToMatch &&
    !/^(?:hdfc|a\/c|account|bank|card|vpa|\*+\d+|x+\d+)$/i.test(atToMatch[1].trim())
  ) {
    return cleanMerchantName(atToMatch[1]);
  }

  // Fallback: strip amount token, bank boilerplate, dates, and action verbs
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
 * Parses an HDFC Bank SMS/email alert, Google Pay notification, or natural
 * INR expense line (e.g. `"₹450 swiggy"`, `"Rs.240 debited from HDFC..."`).
 */
export function parseExpenseText(
  input: string,
  options?: { now?: Date; fallbackSource?: ExpenseSource },
): ExpenseDraft | null {
  const raw = input.trim();
  if (!raw) return null;

  const now = options?.now ?? new Date();

  // Require an expense/currency signal unless bank SMS keywords are present
  const hasBankSignal =
    /\b(hdfc|gpay|google pay|vpa|debited|credited|upi ref|spent on|paid\s+₹|sent rs)\b/i.test(
      raw,
    );
  const hasCurrencyOrVerb =
    /(?:₹|rs\.?|inr)/i.test(raw) ||
    /^(?:expense|spent|paid|debited|credited|received)\b/i.test(raw) ||
    /^\d+(?:\.\d{1,2})?\s+[a-z]/i.test(raw);

  if (!hasBankSignal && !hasCurrencyOrVerb) return null;

  // Avoid catching tasks like "Pay electricity bill" (no amount) or "30 mins"
  const amountInfo = extractAmount(raw);
  if (!amountInfo) return null;

  const kind: ExpenseKind = /\b(credited|received|refund|cashback|salary)\b/i.test(raw)
    ? "credit"
    : "debit";

  const source: ExpenseSource =
    /\bhdfc\b/i.test(raw)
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
