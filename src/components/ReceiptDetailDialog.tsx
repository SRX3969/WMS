"use client";

import { useMutation, useQuery } from "convex/react";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  Pencil,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { FormEvent, useEffect, useRef, useState } from "react";
import { api } from "../../convex/_generated/api";
import { Doc } from "../../convex/_generated/dataModel";
import { COLLECTION_MODE_OPTIONS } from "@/lib/collectionModes";
import { useDialogLightDismiss } from "@/lib/dialogLightDismiss";

export type ReceiptWithUrl = Doc<"receipts"> & {
  imageUrl: string | null;
  uploadedByName: string;
  collectorName: string;
  collectionType: string;
  collectionMode: string;
  uploadDate: string;
  uploadDateDisplay: string;
  uploadTime: string;
  uploadTimeDisplay: string;
  mainDbFlag: boolean;
};

interface ReceiptDetailDialogProps {
  receipt: ReceiptWithUrl | null;
  token: string;
  onClose: () => void;
}

export function ReceiptDetailDialog({
  receipt,
  token,
  onClose,
}: ReceiptDetailDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const confirmDialogRef = useRef<HTMLDialogElement>(null);

  const updateReceipt = useMutation(api.receipts.updateReceipt);
  const deleteReceipt = useMutation(api.receipts.deleteReceipt);
  const setMainDbFlagMutation = useMutation(api.receipts.setMainDbFlag);
  const collectorOptions = useQuery(
    api.collectors.listCollectorOptions,
    receipt ? { token } : "skip"
  );
  const collectionTypeOptions = useQuery(
    api.collectionOptions.listCollectionTypes,
    receipt ? { token } : "skip"
  );

  const [isEditing, setIsEditing] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [togglingFlag, setTogglingFlag] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [receiptType, setReceiptType] = useState<"collector" | "loan">(
    "collector"
  );
  const [customerName, setCustomerName] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [accountNo, setAccountNo] = useState("");
  const [receiptNo, setReceiptNo] = useState("");
  const [statusBadge, setStatusBadge] = useState("");
  const [loanNo, setLoanNo] = useState("");
  const [utr, setUtr] = useState("");
  const [pingDate, setPingDate] = useState("");
  const [collectorName, setCollectorName] = useState("");
  const [collectionType, setCollectionType] = useState("");
  const [collectionMode, setCollectionMode] = useState("");
  const [mainDbFlag, setMainDbFlag] = useState(false);
  const [notes, setNotes] = useState("");

  useDialogLightDismiss(dialogRef, !isEditing, onClose);

  useEffect(() => {
    dialogRef.current?.setAttribute("closedby", isEditing ? "none" : "any");
  }, [isEditing]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (receipt && !dialog.open) {
      dialog.showModal();
    } else if (!receipt && dialog.open) {
      dialog.close();
    }
  }, [receipt]);

  useEffect(() => {
    if (!receipt) return;
    setIsEditing(false);
    setZoomed(false);
    setErrorMsg(null);
    setReceiptType(receipt.receiptType);
    setCustomerName(receipt.customerName);
    setAmount(String(receipt.amount));
    setDate(receipt.receiptDateDisplay);
    setTime(receipt.receiptTimeDisplay);
    setAccountNo(receipt.accountNo ?? "");
    setReceiptNo(receipt.receiptNo ?? "");
    setStatusBadge(receipt.statusBadge ?? "");
    setLoanNo(receipt.loanNo ?? "");
    setUtr(receipt.utr ?? "");
    setPingDate(receipt.pingDateDisplay ?? receipt.receiptDateDisplay);
    setCollectorName(receipt.collectorName ?? "");
    setCollectionType(receipt.collectionType ?? "");
    setCollectionMode(receipt.collectionMode ?? "");
    setMainDbFlag(receipt.mainDbFlag ?? false);
    setNotes(receipt.notes ?? "");
  }, [receipt]);

  async function copyValue(key: string, value: string | undefined) {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1500);
    } catch {
      // Clipboard API unavailable
    }
  }

  async function handleSaveEdit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!receipt) return;
    setErrorMsg(null);
    if (!collectorName.trim()) {
      setErrorMsg("Please select a Collector Name.");
      return;
    }
    setSaving(true);
    try {
      await updateReceipt({
        token,
        receiptId: receipt._id,
        receiptType,
        customerName,
        amount,
        date: receiptType === "loan" ? pingDate : date,
        time,
        accountNo: receiptType === "collector" ? accountNo : undefined,
        receiptNo: receiptType === "collector" ? receiptNo : undefined,
        statusBadge: receiptType === "collector" ? statusBadge : undefined,
        loanNo: receiptType === "loan" ? loanNo : undefined,
        utr: receiptType === "loan" ? utr : undefined,
        pingDate: receiptType === "loan" ? pingDate : undefined,
        collectorName: collectorName.trim(),
        collectionType: collectionType.trim() || undefined,
        collectionMode: collectionMode.trim() || undefined,
        mainDbFlag,
        notes: notes || undefined,
      });
      setIsEditing(false);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to save changes."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleMainDbFlag() {
    if (!receipt || togglingFlag) return;
    setTogglingFlag(true);
    setErrorMsg(null);
    try {
      await setMainDbFlagMutation({
        token,
        receiptId: receipt._id,
        mainDbFlag: !receipt.mainDbFlag,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to update Main DB flag."
      );
    } finally {
      setTogglingFlag(false);
    }
  }

  async function handleConfirmDelete() {
    if (!receipt) return;
    setDeleting(true);
    try {
      await deleteReceipt({ token, receiptId: receipt._id });
      confirmDialogRef.current?.close();
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to delete receipt."
      );
      confirmDialogRef.current?.close();
    } finally {
      setDeleting(false);
    }
  }

  if (!receipt) {
    return <dialog ref={dialogRef} className="hidden" />;
  }

  const isCollector = receipt.receiptType === "collector";

  return (
    <>
      <dialog
        ref={dialogRef}
        onClose={onClose}
        aria-labelledby="detail-dialog-title"
        className="w-[min(96vw,980px)] max-h-[92dvh] overflow-y-auto"
      >
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-4 sm:px-6 py-3.5 sm:py-4 bg-white border-b border-[var(--border-subtle)]">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold uppercase tracking-wide ${
                  isCollector
                    ? "bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                    : "bg-[var(--loan-bg)] text-[var(--loan-ink)]"
                }`}
              >
                {isCollector ? "Collector Receipt" : "Loan / UTR Receipt"}
              </span>
              {receipt.statusBadge && (
                <span className="inline-flex items-center px-2 py-0.5 rounded bg-[var(--stamp-bg)] text-[var(--stamp-ink)] text-[11px] font-bold uppercase">
                  {receipt.statusBadge}
                </span>
              )}
            </div>
            <h1
              id="detail-dialog-title"
              className="text-base sm:text-lg font-bold text-[var(--ink-primary)] truncate mt-1"
            >
              {receipt.customerName} — ₹{receipt.amountFormatted}
            </h1>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {!isEditing && (
              <>
                <button
                  type="button"
                  onClick={() => setIsEditing(true)}
                  className="px-2.5 sm:px-3 min-h-10 rounded-lg border border-[var(--border-strong)] bg-white text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Edit</span>
                </button>
                <button
                  type="button"
                  onClick={() => confirmDialogRef.current?.showModal()}
                  className="px-2.5 sm:px-3 min-h-10 rounded-lg border border-red-200 bg-white text-xs font-semibold text-[var(--danger)] hover:bg-[var(--danger-bg)] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Delete</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close receipt details"
              className="min-w-10 min-h-10 inline-flex items-center justify-center rounded-lg border border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
          {/* Left Pane: Stored Receipt Image with 1x / 2x Zoom */}
          <div className="lg:col-span-6 flex flex-col gap-3">
            <div className="relative rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5 sm:p-3 overflow-auto max-h-[420px] sm:max-h-[480px] flex items-center justify-center min-h-56">
              {receipt.imageUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={receipt.imageUrl}
                  alt={`Uploaded receipt for ${receipt.customerName}`}
                  onClick={() => setZoomed((z) => !z)}
                  className={`rounded-lg transition-transform duration-200 cursor-zoom-in ${
                    zoomed
                      ? "w-[175%] max-w-none cursor-zoom-out"
                      : "w-full max-h-[430px] object-contain"
                  }`}
                />
              ) : (
                <p className="text-sm text-[var(--ink-muted)]">
                  Receipt image unavailable.
                </p>
              )}
            </div>

            {receipt.imageUrl && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-[var(--ink-muted)] truncate font-mono-tabular max-w-[180px] sm:max-w-xs">
                  {receipt.fileName}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setZoomed((z) => !z)}
                    className="inline-flex items-center gap-1 px-2.5 min-h-9 rounded-md border border-[var(--border-subtle)] bg-white text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] font-medium cursor-pointer"
                  >
                    {zoomed ? (
                      <>
                        <ZoomOut className="w-3.5 h-3.5" aria-hidden="true" />
                        1x Fit
                      </>
                    ) : (
                      <>
                        <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
                        2x Zoom
                      </>
                    )}
                  </button>
                  <a
                    href={receipt.imageUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 min-h-9 rounded-md border border-[var(--border-subtle)] bg-white text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] font-medium"
                  >
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    Open
                  </a>
                  <a
                    href={receipt.imageUrl}
                    download={receipt.fileName}
                    className="inline-flex items-center gap-1 px-2.5 min-h-9 rounded-md border border-[var(--border-subtle)] bg-white text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] font-medium"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    Save
                  </a>
                </div>
              </div>
            )}
          </div>

          {/* Right Pane: Structured Data / Edit Form */}
          <div className="lg:col-span-6">
            {isEditing ? (
              <form onSubmit={handleSaveEdit} className="space-y-3.5">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setReceiptType("collector")}
                    className={`px-3 min-h-10 rounded-lg border text-xs font-semibold cursor-pointer ${
                      receiptType === "collector"
                        ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                        : "border-[var(--border-subtle)] bg-white text-[var(--ink-secondary)]"
                    }`}
                  >
                    Collector Receipt
                  </button>
                  <button
                    type="button"
                    onClick={() => setReceiptType("loan")}
                    className={`px-3 min-h-10 rounded-lg border text-xs font-semibold cursor-pointer ${
                      receiptType === "loan"
                        ? "border-[var(--loan-accent)] bg-[var(--loan-bg)] text-[var(--loan-ink)]"
                        : "border-[var(--border-subtle)] bg-white text-[var(--ink-secondary)]"
                    }`}
                  >
                    Loan / UTR Receipt
                  </button>
                </div>

                <div>
                  <label
                    htmlFor="ed-name"
                    className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1"
                  >
                    {receiptType === "collector" ? "Name *" : "Customer Name *"}
                  </label>
                  <input
                    id="ed-name"
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="field-input"
                  />
                </div>

                {receiptType === "collector" ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="ed-acc"
                        className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1"
                      >
                        Account No *
                      </label>
                      <input
                        id="ed-acc"
                        type="text"
                        required
                        value={accountNo}
                        onChange={(e) => setAccountNo(e.target.value)}
                        className="field-input font-mono-tabular"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="ed-rcpt"
                        className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1"
                      >
                        Receipt No *
                      </label>
                      <input
                        id="ed-rcpt"
                        type="text"
                        required
                        value={receiptNo}
                        onChange={(e) => setReceiptNo(e.target.value)}
                        className="field-input font-mono-tabular"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="ed-loan"
                        className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1"
                      >
                        Loan No *
                      </label>
                      <input
                        id="ed-loan"
                        type="text"
                        required
                        value={loanNo}
                        onChange={(e) => setLoanNo(e.target.value)}
                        className="field-input font-mono-tabular"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="ed-utr"
                        className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1"
                      >
                        UTR *
                      </label>
                      <input
                        id="ed-utr"
                        type="text"
                        required
                        value={utr}
                        onChange={(e) => setUtr(e.target.value)}
                        className="field-input font-mono-tabular"
                      />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label
                      htmlFor="ed-amount"
                      className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1"
                    >
                      {receiptType === "collector"
                        ? "Amount *"
                        : "Bill Amount *"}
                    </label>
                    <input
                      id="ed-amount"
                      type="text"
                      required
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      className="field-input font-mono-tabular"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="ed-date"
                      className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1"
                    >
                      {receiptType === "collector" ? "Date *" : "Ping Date *"}
                    </label>
                    <input
                      id="ed-date"
                      type="text"
                      required
                      value={receiptType === "collector" ? date : pingDate}
                      onChange={(e) =>
                        receiptType === "collector"
                          ? setDate(e.target.value)
                          : setPingDate(e.target.value)
                      }
                      className="field-input font-mono-tabular"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="ed-time"
                      className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1"
                    >
                      Time *
                    </label>
                    <input
                      id="ed-time"
                      type="text"
                      required
                      value={time}
                      onChange={(e) => setTime(e.target.value)}
                      className="field-input font-mono-tabular"
                    />
                  </div>
                </div>

                {receiptType === "collector" && (
                  <div>
                    <label
                      htmlFor="ed-badge"
                      className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1"
                    >
                      Status Badge
                    </label>
                    <input
                      id="ed-badge"
                      type="text"
                      value={statusBadge}
                      onChange={(e) => setStatusBadge(e.target.value)}
                      className="field-input"
                    />
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="ed-collection-type"
                      className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1"
                    >
                      Collection Type
                    </label>
                    <select
                      id="ed-collection-type"
                      value={collectionType}
                      onChange={(e) => setCollectionType(e.target.value)}
                      className="field-input"
                    >
                      <option value="">Select collection type...</option>
                      {collectionType &&
                        !(collectionTypeOptions ?? []).includes(
                          collectionType
                        ) && (
                          <option value={collectionType}>
                            {collectionType}
                          </option>
                        )}
                      {(collectionTypeOptions ?? []).map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="ed-collection-mode"
                      className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1"
                    >
                      Collection Mode
                    </label>
                    <select
                      id="ed-collection-mode"
                      value={collectionMode}
                      onChange={(e) => setCollectionMode(e.target.value)}
                      className="field-input"
                    >
                      <option value="">Select collection mode...</option>
                      {collectionMode &&
                        !COLLECTION_MODE_OPTIONS.includes(
                          collectionMode as (typeof COLLECTION_MODE_OPTIONS)[number]
                        ) && (
                          <option value={collectionMode}>
                            {collectionMode}
                          </option>
                        )}
                      {COLLECTION_MODE_OPTIONS.map((mode) => (
                        <option key={mode} value={mode}>
                          {mode}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="ed-collector"
                      className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1"
                    >
                      Collector Name *
                    </label>
                    <select
                      id="ed-collector"
                      required
                      value={collectorName}
                      onChange={(e) => setCollectorName(e.target.value)}
                      className="field-input"
                    >
                      <option value="">Select collector...</option>
                      {collectorName &&
                        !(collectorOptions ?? []).includes(collectorName) && (
                          <option value={collectorName}>{collectorName}</option>
                        )}
                      {(collectorOptions ?? []).map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="ed-main-db-flag"
                      className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1"
                    >
                      Main Database Flag
                    </label>
                    <select
                      id="ed-main-db-flag"
                      value={mainDbFlag ? "yes" : "no"}
                      onChange={(e) => setMainDbFlag(e.target.value === "yes")}
                      className="field-input"
                    >
                      <option value="no">No (Pending)</option>
                      <option value="yes">Yes (Entered in Main DB)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="ed-notes"
                    className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1"
                  >
                    Notes
                  </label>
                  <input
                    id="ed-notes"
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="field-input"
                  />
                </div>

                {errorMsg && (
                  <div
                    role="alert"
                    className="rounded-lg border border-red-200 bg-[var(--danger-bg)] px-3 py-2 text-xs text-[var(--danger)]"
                  >
                    {errorMsg}
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setIsEditing(false)}
                    className="px-4 min-h-10 rounded-lg border border-[var(--border-strong)] bg-white text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 min-h-10 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {saving && (
                      <Loader2
                        className="w-3.5 h-3.5 animate-spin"
                        aria-hidden="true"
                      />
                    )}
                    Save Changes
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-4">
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-[var(--ink-muted)]">
                      {isCollector ? "Amount Received" : "Bill Amount"}
                    </p>
                    <p className="text-2xl font-bold font-mono-tabular text-[var(--ink-primary)] mt-0.5">
                      ₹ {receipt.amountFormatted}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={togglingFlag}
                      onClick={handleToggleMainDbFlag}
                      className={`px-3 min-h-9 rounded-md border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                        receipt.mainDbFlag
                          ? "border-emerald-200 bg-[var(--stamp-bg)] text-[var(--stamp-ink)]"
                          : "border-[var(--border-strong)] bg-white text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                      }`}
                    >
                      Main DB: {receipt.mainDbFlag ? "Yes" : "No"}
                    </button>
                    <button
                      type="button"
                      onClick={() => copyValue("amount", String(receipt.amount))}
                      className="px-3 min-h-9 rounded-md border border-[var(--border-subtle)] bg-white text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {copiedKey === "amount" ? (
                        <Check
                          className="w-3.5 h-3.5 text-[var(--accent)]"
                          aria-hidden="true"
                        />
                      ) : (
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      {copiedKey === "amount" ? "Copied" : "Copy"}
                    </button>
                  </div>
                </div>

                <dl className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-white">
                  <DetailRow
                    label="Customer Name"
                    value={receipt.customerName}
                    copyKey="name"
                    copiedKey={copiedKey}
                    onCopy={copyValue}
                  />

                  <DetailRow
                    label={isCollector ? "LAN / Account No" : "LAN (Loan No)"}
                    value={
                      isCollector
                        ? receipt.accountNo ?? "—"
                        : receipt.loanNo ?? "—"
                    }
                    mono
                    copyKey="lan"
                    copiedKey={copiedKey}
                    onCopy={copyValue}
                  />

                  <DetailRow
                    label={isCollector ? "Receipt No" : "UTR Number"}
                    value={
                      isCollector ? receipt.receiptNo ?? "—" : receipt.utr ?? "—"
                    }
                    mono
                    copyKey="ref"
                    copiedKey={copiedKey}
                    onCopy={copyValue}
                  />

                  <DetailRow
                    label={isCollector ? "Receipt Date" : "Ping / Receipt Date"}
                    value={`${receipt.receiptDateDisplay} (${receipt.receiptDate})`}
                    mono
                  />
                  <DetailRow
                    label="Receipt Time"
                    value={`${receipt.receiptTimeDisplay} (${receipt.receiptTime})`}
                    mono
                  />
                  <DetailRow
                    label="Upload Date"
                    value={`${receipt.uploadDateDisplay} (${receipt.uploadDate})`}
                    mono
                  />
                  <DetailRow
                    label="Upload Time"
                    value={`${receipt.uploadTimeDisplay} (${receipt.uploadTime})`}
                    mono
                  />
                  <DetailRow
                    label="Collector Name"
                    value={receipt.collectorName || "—"}
                  />
                  <DetailRow
                    label="Collection Type"
                    value={receipt.collectionType || "—"}
                  />
                  <DetailRow
                    label="Collection Mode"
                    value={receipt.collectionMode || "—"}
                  />
                  <DetailRow
                    label="Employee Name"
                    value={`${receipt.uploadedByName} (@${receipt.uploadedByUsername})`}
                  />

                  {receipt.notes && (
                    <DetailRow label="Notes" value={receipt.notes} />
                  )}
                </dl>

                <div className="text-xs text-[var(--ink-muted)] flex flex-wrap items-center justify-between gap-2 px-1">
                  <span>
                    Uploaded by{" "}
                    <strong className="text-[var(--ink-secondary)]">
                      {receipt.uploadedByUsername}
                    </strong>
                  </span>
                  <span>
                    Source:{" "}
                    {receipt.extractionSource === "gemini"
                      ? `Gemini Vision (${receipt.extractionConfidence ?? "high"})`
                      : "Manual entry"}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      </dialog>

      {/* Destructive Delete Confirmation Dialog */}
      <dialog
        ref={confirmDialogRef}
        aria-labelledby="delete-confirm-title"
        className="w-[min(92vw,420px)]"
      >
        <div className="p-6 space-y-4">
          <h1
            id="delete-confirm-title"
            className="text-base font-bold text-[var(--ink-primary)]"
          >
            Delete receipt for {receipt.customerName}?
          </h1>
          <p className="text-sm text-[var(--ink-secondary)]">
            This permanently removes the stored receipt image and ledger record
            (₹{receipt.amountFormatted},{" "}
            {receipt.receiptNo || receipt.loanNo || receipt.receiptDateDisplay}).
          </p>
          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              autoFocus
              onClick={() => confirmDialogRef.current?.close()}
              className="px-4 min-h-10 rounded-lg border border-[var(--border-strong)] bg-white text-sm font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={handleConfirmDelete}
              className="px-4 min-h-10 rounded-lg bg-[var(--danger)] hover:bg-red-800 text-white text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {deleting && (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              )}
              Delete Permanently
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}

function DetailRow({
  label,
  value,
  mono,
  copyKey,
  copiedKey,
  onCopy,
}: {
  label: string;
  value: string;
  mono?: boolean;
  copyKey?: string;
  copiedKey?: string | null;
  onCopy?: (key: string, value: string) => void;
}) {
  return (
    <div className="px-4 py-3 flex items-center justify-between gap-3">
      <dt className="text-xs font-medium text-[var(--ink-muted)] shrink-0">
        {label}
      </dt>
      <dd className="flex items-center gap-2 min-w-0">
        <span
          className={`text-sm font-semibold text-[var(--ink-primary)] text-right break-all ${
            mono ? "font-mono-tabular" : ""
          }`}
        >
          {value}
        </span>
        {copyKey && onCopy && value !== "—" && (
          <button
            type="button"
            onClick={() => onCopy(copyKey, value)}
            aria-label={`Copy ${label}`}
            className="min-w-8 min-h-8 inline-flex items-center justify-center rounded hover:bg-[var(--bg-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
          >
            {copiedKey === copyKey ? (
              <Check
                className="w-3.5 h-3.5 text-[var(--accent)]"
                aria-hidden="true"
              />
            ) : (
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>
        )}
      </dd>
    </div>
  );
}
