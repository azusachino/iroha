import { describe, expect, test } from "bun:test";

import {
  type ExpenseDraft,
  draftBody,
  importDrafts,
  parseAmount,
  parseCsv,
  readDrafts,
  rowToDraft,
  run,
} from "./paypay_import.ts";
import { CliError } from "./iroha_cli/client.ts";

function row(overrides: Record<string, string> = {}): Record<string, string> {
  return {
    "取引日": "2026/07/31 12:04:48",
    "出金金額（円）": "650",
    "入金金額（円）": "-",
    "取引内容": "支払い",
    "取引先": "吉野家 - 虎ノ門店",
    "取引方法": "クレジット VISA 7240",
    "取引番号": "05036463223572652041",
    ...overrides,
  };
}

describe("paypay_import.rowToDraft", () => {
  test("payment row becomes a draft", () => {
    const draft = rowToDraft(row()) as ExpenseDraft;
    expect(draft.occurredOn).toBe("2026-07-31");
    expect(draft.amountMinor).toBe(650);
    expect(draft.category).toBe("food");
    expect(draft.merchant).toBe("吉野家 - 虎ノ門店");
    expect(draft.sourceRef).toBe("05036463223572652041");
    expect(draft.note).toContain("支払い");
    expect(draft.note).toContain("クレジット VISA 7240");
  });

  test("top-ups and received money are excluded", () => {
    expect(
      rowToDraft(row({ "取引内容": "チャージ", "出金金額（円）": "-", "入金金額（円）": "10,000" })),
    ).toBeNull();
    expect(
      rowToDraft(
        row({
          "取引内容": "受け取った金額",
          "出金金額（円）": "-",
          "入金金額（円）": "5,000",
          "取引先": "Yuu",
        }),
      ),
    ).toBeNull();
  });

  test("a person transfer is always other", () => {
    const draft = rowToDraft(row({ "取引内容": "送った金額", "取引先": "ローソン" })) as ExpenseDraft;
    expect(draft.category).toBe("other");
  });

  test("a row without a transaction number is skipped", () => {
    expect(rowToDraft(row({ "取引番号": "" }))).toBeNull();
  });
});

describe("paypay_import.parseAmount", () => {
  test("accepts grouped digits only", () => {
    expect(parseAmount("1,200")).toBe(1200);
    expect(parseAmount("-")).toBeNull();
    expect(parseAmount("")).toBeNull();
    expect(parseAmount("0")).toBeNull();
    expect(parseAmount("abc")).toBeNull();
  });
});

describe("paypay_import.parseCsv", () => {
  test("reads quoted fields and header names", () => {
    const rows = parseCsv('取引内容,取引先\n"支払い","吉野家, 虎ノ門店"\n');
    expect(rows).toEqual([{ "取引内容": "支払い", "取引先": "吉野家, 虎ノ門店" }]);
  });

  test("counts skipped rows by transaction type", () => {
    const text =
      "取引内容,取引先,出金金額（円）,取引日,取引番号\n" +
      "支払い,Amazon,1200,2026/07/01 10:00:00,t1\n" +
      "チャージ,-,-,2026/07/02 10:00:00,t2\n";
    const { drafts, skippedByType } = readDrafts(text);
    expect(drafts).toHaveLength(1);
    expect(drafts[0].category).toBe("shopping");
    expect(skippedByType.get("チャージ")).toBe(1);
  });
});

describe("paypay_import.importDrafts", () => {
  const draft: ExpenseDraft = {
    occurredOn: "2026-07-31",
    amountMinor: 650,
    category: "food",
    merchant: "吉野家",
    note: "PayPay 支払い",
    sourceRef: "t1",
  };

  test("201 counts as created and 200 as already imported", async () => {
    const statuses = [201, 200];
    const client = {
      requestWithStatus: async () => [statuses.shift() as number, new Uint8Array()] as [number, Uint8Array],
    };
    expect(await importDrafts(client, [draft, draft])).toEqual([1, 1, 0]);
  });

  test("a client error counts as failed and keeps going", async () => {
    let calls = 0;
    const client = {
      requestWithStatus: async () => {
        calls += 1;
        if (calls === 1) {
          throw new CliError("boom");
        }
        return [201, new Uint8Array()] as [number, Uint8Array];
      },
    };
    expect(await importDrafts(client, [draft, draft])).toEqual([1, 0, 1]);
  });

  test("the request body carries the stable paypay source", () => {
    expect(JSON.parse(draftBody(draft)).source).toEqual({ kind: "paypay_csv", ref: "t1" });
  });
});

describe("paypay_import.run", () => {
  async function exits(argv: string[]): Promise<{ code: number; err: string }> {
    const err: string[] = [];
    const original = console.error;
    console.error = (message: string) => err.push(String(message));
    try {
      return { code: await run(argv), err: err.join("\n") };
    } finally {
      console.error = original;
    }
  }

  test("a missing CSV is a usage error and exits 2", async () => {
    const { code, err } = await exits([]);
    expect(code).toBe(2);
    expect(err).toContain("at least one PayPay transaction CSV export is required");
    expect(err).toContain("usage: bun scripts/paypay_import.ts");
  });

  test("an unknown or incomplete flag is a usage error and exits 2", async () => {
    for (const argv of [["--nope"], ["--api-base"]]) {
      expect((await exits(argv)).code).toBe(2);
    }
    expect((await exits(["--nope"])).err).toContain("unrecognized argument: --nope");
    expect((await exits(["--api-base"])).err).toContain("--api-base requires a value");
  });

  test("an unreadable CSV stays a data error and exits 1", async () => {
    const { code, err } = await exits(["scripts/fixtures/does-not-exist.csv"]);
    expect(code).toBe(1);
    expect(err).toContain("cannot read scripts/fixtures/does-not-exist.csv");
  });
});
