"use client";

import { useAction, useMutation, useQuery } from "convex/react";
import {
  AlertTriangle,
  CheckCircle2,
  FileImage,
  Loader2,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import {
  ChangeEvent,
  ClipboardEvent,
  DragEvent,
  FormEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { api } from "../../convex/_generated/api";
import { Id } from "../../convex/_generated/dataModel";
import { COLLECTION_MODE_OPTIONS } from "@/lib/collectionModes";
import { useDialogLightDismiss } from "@/lib/dialogLightDismiss";

interface UploadReceiptDialogProps {
  open: boolean;
  token: string;
  onClose: () => void;
  onSaved: () => void;
}

type ReceiptType = "collector" | "loan";

interface FormFields {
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
  notes: string;
}

const EMPTY_FIELDS: FormFields = {
  customerName: "",
  amount: "",
  date: "",
  time: "",
  accountNo: "",
  receiptNo: "",
  statusBadge: "RECEIVED BY COLLECTOR",
  loanNo: "",
  utr: "",
  pingDate: "",
  notes: "",
};

export function UploadReceiptDialog({
  open,
  token,
  onClose,
  onSaved,
}: UploadReceiptDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const generateUploadUrl = useMutation(api.receipts.generateUploadUrl);
  const extractReceipt = useAction(api.ocr.extractReceiptFromImage);
  const createReceipt = useMutation(api.receipts.createReceipt);
  const discardUploadedFile = useMutation(api.receipts.discardUploadedFile);
  const collectorOptions = useQuery(
    api.collectors.listCollectorOptions,
    open ? { token } : "skip"
  );
  const collectionTypeOptions = useQuery(
    api.collectionOptions.listCollectionTypes,
    open ? { token } : "skip"
  );

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string>("");
  const [mimeType, setMimeType] = useState<string>("image/jpeg");
  const [storageId, setStorageId] = useState<Id<"_storage"> | null>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [ocrStatus, setOcrStatus] = useState<{
    tone: "success" | "warning" | "error";
    text: string;
  } | null>(null);

  const [receiptType, setReceiptType] = useState<ReceiptType>("collector");
  const [fields, setFields] = useState<FormFields>(EMPTY_FIELDS);
  const [collectorName, setCollectorName] = useState("");
  const [collectionType, setCollectionType] = useState("");
  const [collectionMode, setCollectionMode] = useState("");
  const [extractionSource, setExtractionSource] = useState<"gemini" | "manual">(
    "manual"
  );
  const [confidence, setConfidence] = useState<"high" | "medium" | "low">(
    "high"
  );
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const duplicateCheck = useQuery(
    api.receipts.checkDuplicateReceipt,
    open &&
      fields.customerName.trim() &&
      fields.amount.trim() &&
      fields.time.trim() &&
      (receiptType === "collector"
        ? fields.date.trim() && fields.accountNo.trim() && fields.receiptNo.trim()
        : fields.pingDate.trim() && fields.loanNo.trim() && fields.utr.trim())
      ? {
          token,
          receiptType,
          customerName: fields.customerName,
          amount: fields.amount,
          date: receiptType === "loan" ? fields.pingDate : fields.date,
          time: fields.time,
          accountNo: receiptType === "collector" ? fields.accountNo : undefined,
          receiptNo: receiptType === "collector" ? fields.receiptNo : undefined,
          loanNo: receiptType === "loan" ? fields.loanNo : undefined,
          utr: receiptType === "loan" ? fields.utr : undefined,
        }
      : "skip"
  );

  const isDuplicate = duplicateCheck?.isDuplicate === true;

  useDialogLightDismiss(dialogRef, false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  function resetAll() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setFileName("");
    setMimeType("image/jpeg");
    setStorageId(null);
    setUploadingImage(false);
    setExtracting(false);
    setOcrStatus(null);
    setReceiptType("collector");
    setFields(EMPTY_FIELDS);
    setCollectorName("");
    setCollectionType("");
    setCollectionMode("");
    setExtractionSource("manual");
    setSaveError(null);
  }

  function handleClose() {
    if (storageId) {
      void discardUploadedFile({ token, storageId }).catch(() => {});
    }
    resetAll();
    onClose();
  }

  async function processFile(file: File) {
    if (!file.type.startsWith("image/")) {
      setOcrStatus({
        tone: "error",
        text: "Please upload an image file (JPG, PNG, or WEBP).",
      });
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const localUrl = URL.createObjectURL(file);
    setPreviewUrl(localUrl);
    setFileName(file.name || `receipt-${Date.now()}.jpg`);
    setMimeType(file.type || "image/jpeg");
    setSaveError(null);
    setOcrStatus(null);
    setUploadingImage(true);
    setExtracting(false);

    try {
      const uploadUrl = await generateUploadUrl({ token });
      const uploadRes = await fetch(uploadUrl, {
        method: "POST",
        headers: { "Content-Type": file.type || "application/octet-stream" },
        body: file,
      });
      if (!uploadRes.ok) {
        throw new Error("Failed to upload receipt image to Convex storage.");
      }
      const { storageId: newStorageId } = (await uploadRes.json()) as {
        storageId: Id<"_storage">;
      };
      if (storageId) {
        void discardUploadedFile({ token, storageId }).catch(() => {});
      }
      setStorageId(newStorageId);
      setUploadingImage(false);
      setExtracting(true);

      const result = await extractReceipt({
        token,
        storageId: newStorageId,
        mimeType: file.type || "image/jpeg",
      });

      if (result.ok && result.fields) {
        const detectedType = result.receiptType ?? "collector";
        setReceiptType(detectedType);
        setExtractionSource("gemini");
        setConfidence(result.confidence ?? "high");
        setFields({
          customerName: result.fields.customerName,
          amount: result.fields.amount,
          date: result.fields.date,
          time: result.fields.time,
          accountNo: result.fields.accountNo,
          receiptNo: result.fields.receiptNo,
          statusBadge:
            result.fields.statusBadge ||
            (detectedType === "collector" ? "RECEIVED BY COLLECTOR" : ""),
          loanNo: result.fields.loanNo,
          utr: result.fields.utr,
          pingDate: result.fields.pingDate || result.fields.date,
          notes: "",
        });
        setOcrStatus({
          tone: "success",
          text: `Recognized as ${
            detectedType === "collector"
              ? "Collector Receipt"
              : "Loan / UTR Receipt"
          } (${result.confidence ?? "high"} confidence). Review fields before saving.`,
        });
      } else {
        setExtractionSource("manual");
        setOcrStatus({
          tone: "warning",
          text:
            result.message ||
            "Image stored. Auto-recognition could not read all fields — enter them manually below.",
        });
      }
    } catch (err) {
      setOcrStatus({
        tone: "error",
        text:
          err instanceof Error
            ? err.message
            : "Error uploading or processing receipt image.",
      });
    } finally {
      setUploadingImage(false);
      setExtracting(false);
    }
  }

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) void processFile(file);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void processFile(file);
  }

  function handlePaste(e: ClipboardEvent<HTMLDialogElement>) {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          void processFile(file);
          break;
        }
      }
    }
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaveError(null);

    if (!storageId) {
      setSaveError("Please upload a receipt image first.");
      return;
    }

    if (!collectorName.trim()) {
      setSaveError("Please select a Collector Name.");
      return;
    }

    if (!collectionType.trim()) {
      setSaveError("Please select a Collection Type.");
      return;
    }

    if (!collectionMode.trim()) {
      setSaveError("Please select a Collection Mode.");
      return;
    }

    setSaving(true);
    try {
      await createReceipt({
        token,
        receiptType,
        customerName: fields.customerName,
        amount: fields.amount,
        date: receiptType === "loan" ? fields.pingDate : fields.date,
        time: fields.time,
        accountNo:
          receiptType === "collector" ? fields.accountNo : undefined,
        receiptNo:
          receiptType === "collector" ? fields.receiptNo : undefined,
        statusBadge:
          receiptType === "collector" ? fields.statusBadge : undefined,
        loanNo: receiptType === "loan" ? fields.loanNo : undefined,
        utr: receiptType === "loan" ? fields.utr : undefined,
        pingDate: receiptType === "loan" ? fields.pingDate : undefined,
        collectorName: collectorName.trim(),
        collectionType: collectionType.trim(),
        collectionMode: collectionMode.trim(),
        storageId,
        fileName: fileName || "receipt.jpg",
        mimeType,
        extractionSource,
        extractionConfidence:
          extractionSource === "gemini" ? confidence : undefined,
        notes: fields.notes || undefined,
      });

      resetAll();
      onSaved();
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : "Could not save receipt."
      );
    } finally {
      setSaving(false);
    }
  }

  function updateField(key: keyof FormFields, value: string) {
    setFields((prev) => ({ ...prev, [key]: value }));
  }

  return (
    <dialog
      ref={dialogRef}
      onClose={handleClose}
      onPaste={handlePaste}
      aria-labelledby="upload-dialog-title"
      className="w-[min(96vw,960px)] max-h-[92dvh] overflow-y-auto"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-4 px-4 sm:px-6 py-3.5 sm:py-4 bg-white border-b border-[var(--border-subtle)]">
        <div>
          <h1
            id="upload-dialog-title"
            className="text-base sm:text-lg font-bold text-[var(--ink-primary)]"
          >
            Upload &amp; Recognize Receipt
          </h1>
          <p className="text-xs text-[var(--ink-muted)]">
            Drop, tap to upload, or paste (Ctrl+V) a Collector or Loan/UTR image
          </p>
        </div>
        <button
          type="button"
          onClick={handleClose}
          aria-label="Close upload dialog"
          className="min-w-10 min-h-10 inline-flex items-center justify-center rounded-lg border border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      <div className="p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
        {/* Left: Image Dropzone & Preview */}
        <div className="lg:col-span-5 flex flex-col gap-3">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`rounded-xl border-2 border-dashed p-4 transition-colors ${
              isDragging
                ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                : "border-[var(--border-strong)] bg-[var(--bg-canvas)]"
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="visually-hidden"
              id="receipt-file-input"
            />

            {previewUrl ? (
              <div className="space-y-3">
                <div className="relative rounded-lg overflow-hidden border border-[var(--border-subtle)] bg-white">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={previewUrl}
                    alt="Uploaded receipt preview"
                    className="w-full max-h-72 sm:max-h-80 object-contain mx-auto"
                  />
                </div>
                <div className="flex items-center justify-between gap-2 text-xs text-[var(--ink-secondary)]">
                  <span className="truncate font-mono-tabular">{fileName}</span>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="shrink-0 font-semibold text-[var(--accent)] hover:underline cursor-pointer"
                  >
                    Replace image
                  </button>
                </div>
              </div>
            ) : (
              <div className="py-8 sm:py-10 px-3 text-center space-y-3">
                <div className="w-12 h-12 mx-auto rounded-full bg-white border border-[var(--border-subtle)] flex items-center justify-center text-[var(--accent)]">
                  <FileImage className="w-6 h-6" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-[var(--ink-primary)]">
                    Choose or drop receipt screenshot
                  </p>
                  <p className="text-xs text-[var(--ink-muted)] mt-1">
                    Supports JPG, PNG, WEBP — or press Ctrl+V to paste
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-4 min-h-11 rounded-lg bg-white border border-[var(--border-strong)] text-sm font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                >
                  <Upload className="w-4 h-4" aria-hidden="true" />
                  Select Receipt Image
                </button>
              </div>
            )}
          </div>

          {(uploadingImage || extracting) && (
            <div
              role="status"
              className="flex items-center gap-2.5 rounded-lg border border-blue-200 bg-[var(--accent-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--accent-ink)]"
            >
              <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
              <span>
                {uploadingImage
                  ? "Uploading image to Convex File Storage..."
                  : "Recognizing receipt fields with Gemini Vision..."}
              </span>
            </div>
          )}

          {ocrStatus && !uploadingImage && !extracting && (
            <div
              role="status"
              className={`flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs ${
                ocrStatus.tone === "success"
                  ? "border-blue-200 bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                  : ocrStatus.tone === "warning"
                  ? "border-orange-200 bg-[var(--loan-bg)] text-[var(--loan-ink)]"
                  : "border-red-200 bg-[var(--danger-bg)] text-[var(--danger)]"
              }`}
            >
              {ocrStatus.tone === "success" ? (
                <Sparkles className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              ) : (
                <AlertTriangle
                  className="w-4 h-4 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
              )}
              <span>{ocrStatus.text}</span>
            </div>
          )}
        </div>

        {/* Right: Receipt Type Toggle & Verification Form */}
        <form onSubmit={handleSubmit} className="lg:col-span-7 space-y-4">
          <fieldset>
            <legend className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)] mb-2">
              Receipt Format
            </legend>
            <div className="grid grid-cols-2 gap-2">
              <label
                className={`flex items-center gap-2 rounded-lg border px-3 py-2.5 text-xs sm:text-sm font-semibold cursor-pointer transition-colors ${
                  receiptType === "collector"
                    ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                    : "border-[var(--border-subtle)] bg-white text-[var(--ink-secondary)] hover:bg-[var(--bg-canvas)]"
                }`}
              >
                <input
                  type="radio"
                  name="receiptType"
                  value="collector"
                  checked={receiptType === "collector"}
                  onChange={() => setReceiptType("collector")}
                  className="accent-[var(--accent)]"
                />
                <span>Collector Receipt</span>
              </label>

              <label
                className={`flex items-center gap-2 rounded-lg border px-3 py-2.5 text-xs sm:text-sm font-semibold cursor-pointer transition-colors ${
                  receiptType === "loan"
                    ? "border-[var(--loan-accent)] bg-[var(--loan-bg)] text-[var(--loan-ink)]"
                    : "border-[var(--border-subtle)] bg-white text-[var(--ink-secondary)] hover:bg-[var(--bg-canvas)]"
                }`}
              >
                <input
                  type="radio"
                  name="receiptType"
                  value="loan"
                  checked={receiptType === "loan"}
                  onChange={() => setReceiptType("loan")}
                  className="accent-[var(--loan-accent)]"
                />
                <span>Loan / UTR Receipt</span>
              </label>
            </div>
          </fieldset>

          {receiptType === "collector" ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="sm:col-span-2">
                <label
                  htmlFor="up-name"
                  className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1"
                >
                  Name *
                </label>
                <input
                  id="up-name"
                  name="customerName"
                  type="text"
                  required
                  value={fields.customerName}
                  onChange={(e) => updateField("customerName", e.target.value)}
                  className="field-input"
                  placeholder="e.g. SURESH MOHITE"
                />
              </div>

              <div>
                <label
                  htmlFor="up-account-no"
                  className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1"
                >
                  Account No *
                </label>
                <input
                  id="up-account-no"
                  name="accountNo"
                  type="text"
                  required
                  value={fields.accountNo}
                  onChange={(e) => updateField("accountNo", e.target.value)}
                  className="field-input font-mono-tabular"
                  placeholder="e.g. 172823813"
                />
              </div>

              <div>
                <label
                  htmlFor="up-receipt-no"
                  className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1"
                >
                  Receipt No *
                </label>
                <input
                  id="up-receipt-no"
                  name="receiptNo"
                  type="text"
                  required
                  value={fields.receiptNo}
                  onChange={(e) => updateField("receiptNo", e.target.value)}
                  className="field-input font-mono-tabular"
                  placeholder="e.g. RN-043060758"
                />
              </div>

              <div>
                <label
                  htmlFor="up-amount"
                  className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1"
                >
                  Amount (₹) *
                </label>
                <input
                  id="up-amount"
                  name="amount"
                  type="text"
                  inputMode="decimal"
                  required
                  value={fields.amount}
                  onChange={(e) => updateField("amount", e.target.value)}
                  className="field-input font-mono-tabular"
                  placeholder="28000.00"
                />
              </div>

              <div>
                <label
                  htmlFor="up-status-badge"
                  className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1"
                >
                  Receipt Status Tag
                </label>
                <input
                  id="up-status-badge"
                  name="statusBadge"
                  type="text"
                  value={fields.statusBadge}
                  onChange={(e) => updateField("statusBadge", e.target.value)}
                  className="field-input"
                  placeholder="RECEIVED BY COLLECTOR"
                />
              </div>

              <div>
                <label
                  htmlFor="up-date"
                  className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1"
                >
                  Date (DD/MM/YY or YYYY-MM-DD) *
                </label>
                <input
                  id="up-date"
                  name="date"
                  type="text"
                  required
                  value={fields.date}
                  onChange={(e) => updateField("date", e.target.value)}
                  className="field-input font-mono-tabular"
                  placeholder="19/12/26"
                />
              </div>

              <div>
                <label
                  htmlFor="up-time"
                  className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1"
                >
                  Time (e.g. 07:00 PM or 19:00) *
                </label>
                <input
                  id="up-time"
                  name="time"
                  type="text"
                  required
                  value={fields.time}
                  onChange={(e) => updateField("time", e.target.value)}
                  className="field-input font-mono-tabular"
                  placeholder="07:00 PM"
                />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="sm:col-span-2">
                <label
                  htmlFor="up-loan-customer"
                  className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1"
                >
                  Customer Name *
                </label>
                <input
                  id="up-loan-customer"
                  name="customerName"
                  type="text"
                  required
                  value={fields.customerName}
                  onChange={(e) => updateField("customerName", e.target.value)}
                  className="field-input"
                  placeholder="Customer full name"
                />
              </div>

              <div>
                <label
                  htmlFor="up-loan-no"
                  className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1"
                >
                  Loan No *
                </label>
                <input
                  id="up-loan-no"
                  name="loanNo"
                  type="text"
                  required
                  value={fields.loanNo}
                  onChange={(e) => updateField("loanNo", e.target.value)}
                  className="field-input font-mono-tabular"
                  placeholder="Loan number"
                />
              </div>

              <div>
                <label
                  htmlFor="up-utr"
                  className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1"
                >
                  UTR *
                </label>
                <input
                  id="up-utr"
                  name="utr"
                  type="text"
                  required
                  value={fields.utr}
                  onChange={(e) => updateField("utr", e.target.value)}
                  className="field-input font-mono-tabular"
                  placeholder="UTR reference number"
                />
              </div>

              <div>
                <label
                  htmlFor="up-bill-amount"
                  className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1"
                >
                  Bill Amount (₹) *
                </label>
                <input
                  id="up-bill-amount"
                  name="amount"
                  type="text"
                  inputMode="decimal"
                  required
                  value={fields.amount}
                  onChange={(e) => updateField("amount", e.target.value)}
                  className="field-input font-mono-tabular"
                  placeholder="0.00"
                />
              </div>

              <div>
                <label
                  htmlFor="up-ping-date"
                  className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1"
                >
                  Ping Date (DD/MM/YY or YYYY-MM-DD) *
                </label>
                <input
                  id="up-ping-date"
                  name="pingDate"
                  type="text"
                  required
                  value={fields.pingDate}
                  onChange={(e) => updateField("pingDate", e.target.value)}
                  className="field-input font-mono-tabular"
                  placeholder="19/12/26"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="up-loan-time"
                  className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1"
                >
                  Time (e.g. 07:00 PM or 19:00) *
                </label>
                <input
                  id="up-loan-time"
                  name="time"
                  type="text"
                  required
                  value={fields.time}
                  onChange={(e) => updateField("time", e.target.value)}
                  className="field-input font-mono-tabular"
                  placeholder="07:00 PM"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="up-collection-type"
                className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1"
              >
                Select Collection Type *
              </label>
              <select
                id="up-collection-type"
                name="collectionType"
                required
                value={collectionType}
                onChange={(e) => setCollectionType(e.target.value)}
                className="field-input"
              >
                <option value="">Select collection type...</option>
                {(collectionTypeOptions ?? []).map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
              {collectionTypeOptions && collectionTypeOptions.length === 0 && (
                <p className="text-[11px] text-[var(--loan-ink)] mt-1">
                  No collection types added yet — add them in Team settings.
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="up-collection-mode"
                className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1"
              >
                Select Collection Mode *
              </label>
              <select
                id="up-collection-mode"
                name="collectionMode"
                required
                value={collectionMode}
                onChange={(e) => setCollectionMode(e.target.value)}
                className="field-input"
              >
                <option value="">Select collection mode...</option>
                {COLLECTION_MODE_OPTIONS.map((mode) => (
                  <option key={mode} value={mode}>
                    {mode}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="up-collector-name"
              className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1"
            >
              Collector Name *
            </label>
            <select
              id="up-collector-name"
              name="collectorName"
              required
              value={collectorName}
              onChange={(e) => setCollectorName(e.target.value)}
              className="field-input"
            >
              <option value="">Select collector...</option>
              {(collectorOptions ?? []).map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="up-notes"
              className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1"
            >
              Internal Notes (optional)
            </label>
            <input
              id="up-notes"
              name="notes"
              type="text"
              value={fields.notes}
              onChange={(e) => updateField("notes", e.target.value)}
              className="field-input"
              placeholder="Collector remark or branch tag"
            />
          </div>

          {isDuplicate && (
            <div
              role="alert"
              className="rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-950 flex items-start gap-2.5"
            >
              <AlertTriangle
                className="w-4 h-4 shrink-0 mt-0.5 text-amber-700"
                aria-hidden="true"
              />
              <div>
                <p className="font-bold">Duplicate receipt detected</p>
                <p className="text-xs mt-0.5">
                  An identical entry ({duplicateCheck.summary}) is already saved
                  in the ledger. Duplicate uploads are blocked.
                </p>
              </div>
            </div>
          )}

          {saveError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-[var(--danger-bg)] px-3.5 py-2.5 text-sm text-[var(--danger)]"
            >
              {saveError}
            </div>
          )}

          <div className="pt-2 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 border-t border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={handleClose}
              className="w-full sm:w-auto px-4 min-h-11 rounded-lg border border-[var(--border-strong)] bg-white text-sm font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={
                saving || uploadingImage || extracting || !storageId || isDuplicate
              }
              className="w-full sm:w-auto px-5 min-h-11 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {saving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  Saving...
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  Save to Ledger
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}
