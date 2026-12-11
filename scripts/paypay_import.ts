#!/usr/bin/env bun
/**
 * Import PayPay transaction-history CSV exports as canonical expenses.
 *
 * PayPay's export ("取引履歴") has no category field and mixes real spending
 * with balance top-ups, points earned/expired, and PayPay's spare-change
 * auto-invest feature. Only rows that represent money actually leaving your
 * control become expenses; everything else (top-ups, points, investment,
 * received money, refunds) is intentionally skipped -- see
 * INCLUDED_TRANSACTION_TYPES / CATEGORY_KEYWORDS below for the exact rules.
 *
 * Re-running against overlapping exports is safe: each row's PayPay transaction
 * number (取引番号) becomes the expense's stable source ref, so the server's
 * create-idempotency (source_kind + source_ref) skips rows already imported.
 */

import { CliError, TransportError, loggedInClient } from "./iroha_cli/client.ts";

export const SOURCE_KIND = "paypay_csv";
export const USAGE = `usage: bun scripts/paypay_import.ts [--dry-run] [--api-base URL] <csv file> [...]`;

/** A command-line misuse; mirrors argparse's exit code 2. */
export class UsageError extends CliError {}

// 取引内容 (transaction type) values that represent real spending -- money that
// left PayPay and did not come back. Everything else in a PayPay export
// (チャージ/top-up, 受け取った金額/received, ポイント獲得/取消, 投資/auto-invest,
// 期間限定ポイントの期限切れ/point expiry, 返金/refund) is excluded on purpose.
export const INCLUDED_TRANSACTION_TYPES = new Set(["支払い", "請求書払い", "送った金額"]);
export const PERSON_TRANSFER_TYPE = "送った金額";

// First matching keyword wins; longer/more specific entries stay above generic
// ones. This is the only part of this script meant to be hand-tuned.
export const CATEGORY_KEYWORDS: Array<[string, string[]]> = [
  [
    "groceries",
    [
      "コモディイイダ", "東武ストア", "まるとく新鮮市場", "マルエツ", "スーパーベルクス",
      "オーケー", "ライフ", "ローソン", "セブン-イレブン", "ファミリーマート",
      "ヤマザキショップ", "NewDays", "物産店",
    ],
  ],
  ["health", ["薬局", "マツモトキヨシ", "ダイコクドラッグ", "ココカラファイン", "整骨院", "PayPayほけん"]],
  ["utilities", ["水道局", "電力", "ガス"]],
  ["subscriptions", ["Google", "Appleサービス", "OPENAI", "CLAUDE.AI", "Netflix", "Spotify"]],
  [
    "entertainment",
    [
      "HoYoverse", "PlayStation", "プレイステーション", "エンタテインメント", "ムビチケ",
      "ローソンチケット", "TOHOシネマズ", "アソビュー", "YostarGames", "まねきねこ", "快活CLUB",
    ],
  ],
  [
    "transport",
    ["Ｓｕｉｃａ", "Suica", "NEXCO", "SA・PA", "WILLER", "Peach Aviation", "AGODA", "Agoda"],
  ],
  [
    "shopping",
    ["Amazon", "ユニクロ", "BOOKOFF", "＊クリプトン", "キャンドゥ", "ららテラス", "ららぽーと", "オフィシャルストア"],
  ],
  [
    "food",
    [
      "料理", "食堂", "ラーメン", "麺屋", "飯店", "酒館", "菜館", "吉野家", "マクドナルド",
      "ケンタッキー", "バーガーキング", "スターバックス", "カフェ", "CoCo壱番屋", "スパイス",
      "くら寿司", "しゃぶ葉", "南国亭", "牛肉湯", "王将", "寿司", "焼肉", "肉と米", "ホテル",
      "フェスタガーデン", "リトルマーメイド", "黄燜鶏", "XI'AN", "味仙", "あじそう",
    ],
  ],
];

export interface ExpenseDraft {
  occurredOn: string;
  amountMinor: number;
  category: string;
  merchant: string;
  note: string;
  sourceRef: string;
}

export function categorizeMerchant(merchant: string): string {
  for (const [category, keywords] of CATEGORY_KEYWORDS) {
    if (keywords.some((keyword) => merchant.includes(keyword))) {
      return category;
    }
  }
  return "other";
}

export function parseAmount(withdrawalYen: string | undefined): number | null {
  const value = (withdrawalYen ?? "").trim().replaceAll(",", "");
  if (!value || value === "-") {
    return null;
  }
  const amount = Number.parseInt(value, 10);
  if (!Number.isInteger(amount) || String(amount) !== value) {
    return null;
  }
  return amount > 0 ? amount : null;
}

/** Pure and side-effect free: decide whether a CSV row becomes an expense. */
export function rowToDraft(row: Record<string, string>): ExpenseDraft | null {
  const transactionType = (row["取引内容"] ?? "").trim();
  if (!INCLUDED_TRANSACTION_TYPES.has(transactionType)) {
    return null;
  }
  const amountMinor = parseAmount(row["出金金額（円）"]);
  if (amountMinor === null) {
    return null;
  }
  const occurredOn = (row["取引日"] ?? "").trim().split(" ")[0].replaceAll("/", "-");
  const sourceRef = (row["取引番号"] ?? "").trim();
  if (!occurredOn || !sourceRef) {
    return null;
  }
  const merchant = (row["取引先"] ?? "").trim();
  const method = (row["取引方法"] ?? "").trim();
  const category =
    transactionType === PERSON_TRANSFER_TYPE ? "other" : categorizeMerchant(merchant);
  const note =
    `PayPay ${transactionType}` + (method && method !== "-" ? ` via ${method}` : "");
  return { occurredOn, amountMinor, category, merchant, note, sourceRef };
}

/** Minimal RFC 4180 reader: the PayPay export quotes fields containing commas. */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (char !== "\r") {
      field += char;
    }
  }
  if (field || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  const [headers, ...body] = rows.filter((candidate) => candidate.length > 1);
  if (!headers) {
    return [];
  }
  return body.map((values) => {
    const record: Record<string, string> = {};
    headers.forEach((header, index) => {
      record[header] = values[index] ?? "";
    });
    return record;
  });
}

export function readDrafts(text: string): {
  drafts: ExpenseDraft[];
  skippedByType: Map<string, number>;
} {
  const drafts: ExpenseDraft[] = [];
  const skippedByType = new Map<string, number>();
  for (const row of parseCsv(text)) {
    const draft = rowToDraft(row);
    if (draft) {
      drafts.push(draft);
      continue;
    }
    const type = (row["取引内容"] ?? "").trim() || "(unrecognized row)";
    skippedByType.set(type, (skippedByType.get(type) ?? 0) + 1);
  }
  return { drafts, skippedByType };
}

export function draftBody(draft: ExpenseDraft): string {
  return JSON.stringify({
    occurred_on: draft.occurredOn,
    currency: "JPY",
    amount_minor: draft.amountMinor,
    category: draft.category,
    merchant: draft.merchant,
    note: draft.note,
    items: [],
    source: { kind: SOURCE_KIND, ref: draft.sourceRef },
  });
}

/** Returns [created, alreadyImported, failed]. */
export async function importDrafts(
  client: { requestWithStatus: (method: string, path: string, body: string) => Promise<[number, Uint8Array]> },
  drafts: ExpenseDraft[],
): Promise<[number, number, number]> {
  let created = 0;
  let alreadyImported = 0;
  let failed = 0;
  for (const draft of drafts) {
    let status: number;
    try {
      [status] = await client.requestWithStatus("POST", "/api/v1/expenses", draftBody(draft));
    } catch (error) {
      if (!(error instanceof CliError) && !(error instanceof TransportError)) {
        throw error;
      }
      failed += 1;
      console.error(
        `  FAILED ${draft.occurredOn} '${draft.merchant}' (${draft.sourceRef}): ${(error as Error).message}`,
      );
      continue;
    }
    // handleCreateExpense returns 201 for a fresh row and 200 for an idempotent
    // retry against an already-imported source ref.
    if (status === 201) {
      created += 1;
    } else {
      alreadyImported += 1;
    }
  }
  return [created, alreadyImported, failed];
}

interface Options {
  csvFiles: string[];
  apiBase?: string;
  dryRun: boolean;
}

function parseArgs(argv: string[]): Options {
  const options: Options = { csvFiles: [], dryRun: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--dry-run") {
      options.dryRun = true;
    } else if (arg === "--api-base") {
      options.apiBase = argv[index + 1];
      if (options.apiBase === undefined) {
        throw new UsageError("--api-base requires a value");
      }
      index += 1;
    } else if (arg.startsWith("--api-base=")) {
      options.apiBase = arg.slice("--api-base=".length);
    } else if (arg.startsWith("--")) {
      throw new UsageError(`unrecognized argument: ${arg}`);
    } else {
      options.csvFiles.push(arg);
    }
  }
  if (options.csvFiles.length === 0) {
    throw new UsageError("at least one PayPay transaction CSV export is required");
  }
  return options;
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<number> {
  const options = parseArgs(argv);
  const drafts: ExpenseDraft[] = [];
  const skipped = new Map<string, number>();
  for (const csvPath of options.csvFiles) {
    const file = Bun.file(csvPath);
    if (!(await file.exists())) {
      console.error(`iroha-paypay-import: cannot read ${csvPath}: no such file`);
      return 1;
    }
    const { drafts: read, skippedByType } = readDrafts(await file.text());
    drafts.push(...read);
    for (const [type, count] of skippedByType) {
      skipped.set(type, (skipped.get(type) ?? 0) + count);
    }
  }

  const byCategory = new Map<string, number>();
  for (const draft of drafts) {
    byCategory.set(draft.category, (byCategory.get(draft.category) ?? 0) + 1);
  }

  console.log(`${drafts.length} rows to import across ${options.csvFiles.length} file(s):`);
  for (const [category, count] of [...byCategory].sort((left, right) => right[1] - left[1])) {
    console.log(`  ${category.padEnd(15)}${count}`);
  }
  if (skipped.size > 0) {
    console.log("skipped (not spending, or unparseable):");
    for (const [type, count] of [...skipped].sort((left, right) => right[1] - left[1])) {
      console.log(`  ${type.padEnd(15)}${count}`);
    }
  }

  if (options.dryRun) {
    console.log("dry run -- nothing was sent");
    return 0;
  }

  const client = await loggedInClient(options.apiBase);
  const [created, alreadyImported, failed] = await importDrafts(client, drafts);
  console.log(`created=${created} already_imported=${alreadyImported} failed=${failed}`);
  return failed ? 1 : 0;
}

export async function run(argv: string[] = process.argv.slice(2)): Promise<number> {
  try {
    return await main(argv);
  } catch (error) {
    if (error instanceof UsageError) {
      console.error(`iroha-paypay-import: ${error.message}`);
      console.error(USAGE);
      return 2;
    }
    if (error instanceof CliError) {
      console.error(`iroha-paypay-import: ${error.message}`);
      return 1;
    }
    throw error;
  }
}

if (import.meta.main) {
  process.exit(await run());
}
