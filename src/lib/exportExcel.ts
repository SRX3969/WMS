import { ReceiptWithUrl } from "@/components/ReceiptDetailDialog";
import { formatTodayISO } from "@/lib/dateHelpers";

export async function exportReceiptsToExcel(
  items: ReceiptWithUrl[],
  filePrefix = "wms-finserv-receipts"
): Promise<void> {
  if (items.length === 0) return;

  const { default: writeXlsxFile } = await import("write-excel-file/browser");

  const headerCell = (text: string) => ({
    value: text,
    type: String,
    fontWeight: "bold" as const,
    backgroundColor: "#EDF2F7",
    color: "#0F1F3D",
  });

  const headerRow = [
    headerCell("SL No"),
    headerCell("Username"),
    headerCell("Employee name"),
    headerCell("LAN[Loan Account Number]"),
    headerCell("Customer name"),
    headerCell("Receipt number or UTR number"),
    headerCell("Bill amount"),
    headerCell("Receipt date"),
    headerCell("Receipt time"),
    headerCell("Upload Date"),
    headerCell("Upload Time"),
    headerCell("Collector Name"),
    headerCell("Collection Type"),
    headerCell("Collection Mode"),
  ];

  const dataRows = items.map((r, index) => {
    const lan = r.receiptType === "loan" ? r.loanNo ?? "" : r.accountNo ?? "";
    const refNo = r.receiptType === "loan" ? r.utr ?? "" : r.receiptNo ?? "";

    return [
      { type: Number, value: index + 1 },
      { type: String, value: r.uploadedByUsername || "" },
      { type: String, value: r.uploadedByName || "" },
      { type: String, value: lan },
      { type: String, value: r.customerName || "" },
      { type: String, value: refNo },
      { type: Number, value: r.amount, format: "#,##0.00" },
      { type: String, value: r.receiptDateDisplay || "" },
      { type: String, value: r.receiptTimeDisplay || "" },
      { type: String, value: r.uploadDateDisplay || "" },
      { type: String, value: r.uploadTimeDisplay || "" },
      { type: String, value: r.collectorName || "" },
      { type: String, value: r.collectionType || "" },
      { type: String, value: r.collectionMode || "" },
    ];
  });

  await writeXlsxFile([headerRow, ...dataRows], {
    sheet: "WMS Receipts",
    columns: [
      { width: 8 },
      { width: 16 },
      { width: 22 },
      { width: 24 },
      { width: 26 },
      { width: 28 },
      { width: 15 },
      { width: 14 },
      { width: 14 },
      { width: 14 },
      { width: 16 },
      { width: 22 },
      { width: 20 },
      { width: 30 },
    ],
  }).toFile(`${filePrefix}-${formatTodayISO()}.xlsx`);
}
