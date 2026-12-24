import { v } from "convex/values";
import { action } from "./_generated/server";
import { internal } from "./_generated/api";
import { normalizeUtr } from "./lib/receiptNormalize";

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export interface ExtractedReceiptResult {
  ok: boolean;
  errorCode?: "MISSING_API_KEY" | "GEMINI_ERROR" | "PARSE_ERROR";
  message?: string;
  receiptType?: "collector" | "loan";
  confidence?: "high" | "medium" | "low";
  fields?: {
    customerName: string;
    amount: string;
    date: string;
    time: string;
    accountNo: string;
    receiptNo: string;
    statusBadge: string;
    loanNo: string;
    utr: string;
    pingDate: string;
  };
}

const EXTRACTION_PROMPT = `You are a high-precision financial receipt OCR extractor for an Indian lending and collections company.
Analyze the uploaded receipt image and determine which of the two supported formats it belongs to:

1) "collector": Collector Receipt (does NOT contain a Loan No or UTR).
   Look for:
   - customerName: Customer / payer name (e.g. "SURESH MOHITE")
   - amount: Numeric amount without currency symbol or commas (e.g. "28000.00")
   - date: Receipt / issued date normalized as DD/MM/YY or YYYY-MM-DD (e.g. "19/12/26")
   - time: Time as shown or hh:mm AM/PM (e.g. "07:00 PM")
   - accountNo: Account number (e.g. "172823813")
   - receiptNo: Receipt number (e.g. "RN-043060758")
   - statusBadge: Status tag if present (e.g. "RECEIVED BY COLLECTOR")

2) "loan": Loan / Bill / UTR Receipt (contains Loan No, Bill amount, Customer name, UTR, Ping date, Time).
   Look for:
   - loanNo: Loan number / loan account ID
   - amount: Bill amount numeric string without currency symbol or commas
   - customerName: Customer name
   - utr: UTR / transaction reference number
   - pingDate: Ping date (also put in date) normalized as DD/MM/YY or YYYY-MM-DD
   - time: Time (e.g. "07:00 PM" or "19:00")

Return ONLY a valid JSON object matching this exact schema:
{
  "receiptType": "collector" | "loan",
  "confidence": "high" | "medium" | "low",
  "customerName": string,
  "amount": string,
  "date": string,
  "time": string,
  "accountNo": string,
  "receiptNo": string,
  "statusBadge": string,
  "loanNo": string,
  "utr": string,
  "pingDate": string
}
Leave fields that do not exist in the image as empty strings "". Do not invent data.`;

export const extractReceiptFromImage = action({
  args: {
    token: v.string(),
    storageId: v.id("_storage"),
    mimeType: v.string(),
  },
  handler: async (ctx, args): Promise<ExtractedReceiptResult> => {
    await ctx.runQuery(internal.receipts.verifyTokenInternal, {
      token: args.token,
    });

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return {
        ok: false,
        errorCode: "MISSING_API_KEY",
        message:
          "GEMINI_API_KEY is not set in Convex Environment Variables yet. Fill in the fields manually below or add GEMINI_API_KEY in your Convex Dashboard.",
      };
    }

    const blob = await ctx.storage.get(args.storageId);
    if (!blob) {
      return {
        ok: false,
        errorCode: "GEMINI_ERROR",
        message: "Uploaded image could not be read from Convex storage.",
      };
    }

    const base64Data = arrayBufferToBase64(await blob.arrayBuffer());
    const safeMime = args.mimeType || blob.type || "image/jpeg";

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
      apiKey
    )}`;

    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [
              { text: EXTRACTION_PROMPT },
              {
                inlineData: {
                  mimeType: safeMime,
                  data: base64Data,
                },
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: "application/json",
        },
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      return {
        ok: false,
        errorCode: "GEMINI_ERROR",
        message: `Gemini API returned ${response.status}: ${errText.slice(0, 220)}`,
      };
    }

    const payload = (await response.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };

    const rawText =
      payload.candidates?.[0]?.content?.parts
        ?.map((p) => p.text ?? "")
        .join("")
        .trim() ?? "";

    if (!rawText) {
      return {
        ok: false,
        errorCode: "PARSE_ERROR",
        message: "Gemini returned an empty response. Please enter fields manually.",
      };
    }

    try {
      const cleaned = rawText
        .replace(/^```json\s*/i, "")
        .replace(/^```\s*/i, "")
        .replace(/```$/i, "")
        .trim();
      const parsed = JSON.parse(cleaned) as Record<string, unknown>;

      const receiptType =
        parsed.receiptType === "loan" ? "loan" : "collector";
      const confidence =
        parsed.confidence === "low" || parsed.confidence === "medium"
          ? parsed.confidence
          : "high";

      const str = (key: string) =>
        typeof parsed[key] === "string" ? parsed[key].trim() : "";

      const pingDate = str("pingDate");
      const date = str("date") || pingDate;

      return {
        ok: true,
        receiptType,
        confidence,
        fields: {
          customerName: str("customerName"),
          amount: str("amount").replace(/[₹,\s]/g, ""),
          date,
          time: str("time"),
          accountNo: str("accountNo"),
          receiptNo: str("receiptNo"),
          statusBadge: str("statusBadge"),
          loanNo: str("loanNo"),
          utr: normalizeUtr(str("utr")) ?? "",
          pingDate: pingDate || (receiptType === "loan" ? date : ""),
        },
      };
    } catch {
      return {
        ok: false,
        errorCode: "PARSE_ERROR",
        message:
          "Could not parse structured JSON from Gemini output. Please verify fields manually.",
      };
    }
  },
});
