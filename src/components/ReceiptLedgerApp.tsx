"use client";

import { useQuery } from "convex/react";
import {
  ArrowUpDown,
  Calendar,
  ChevronRight,
  Clock,
  FileSpreadsheet,
  FilterX,
  LayoutList,
  LogOut,
  Plus,
  Printer,
  ReceiptText,
  Search,
  SlidersHorizontal,
  Table2,
  Users,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { api } from "../../convex/_generated/api";
import { Id } from "../../convex/_generated/dataModel";
import {
  formatCurrencyINR,
  formatSectionHeading,
  formatTodayISO,
  getInitials,
  shiftDaysISO,
  startOfMonthISO,
} from "@/lib/dateHelpers";
import { AdminUsersDialog } from "./AdminUsersDialog";
import {
  ReceiptDetailDialog,
  ReceiptWithUrl,
} from "./ReceiptDetailDialog";
import { UploadReceiptDialog } from "./UploadReceiptDialog";

interface CurrentUser {
  _id: Id<"users">;
  username: string;
  displayName: string;
  role: "admin" | "staff";
}

interface ReceiptLedgerAppProps {
  token: string;
  user: CurrentUser;
  onSignOut: () => void;
}

type DatePreset = "all" | "today" | "7d" | "month" | "custom";
type TimePreset = "all" | "morning" | "afternoon" | "evening" | "custom";
type SortOrder = "newest" | "oldest" | "amount-desc" | "amount-asc";
type ViewMode = "feed" | "table";

export function ReceiptLedgerApp({
  token,
  user,
  onSignOut,
}: ReceiptLedgerAppProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [receiptType, setReceiptType] = useState<"all" | "collector" | "loan">(
    "all"
  );
  const [datePreset, setDatePreset] = useState<DatePreset>("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const [timePreset, setTimePreset] = useState<TimePreset>("all");
  const [timeFrom, setTimeFrom] = useState("");
  const [timeTo, setTimeTo] = useState("");

  const [sortOrder, setSortOrder] = useState<SortOrder>("newest");
  const [viewMode, setViewMode] = useState<ViewMode>("feed");
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [usersOpen, setUsersOpen] = useState(false);
  const [selectedReceipt, setSelectedReceipt] =
    useState<ReceiptWithUrl | null>(null);

  const ledgerData = useQuery(api.receipts.listReceipts, {
    token,
    receiptType,
    searchQuery: searchQuery.trim() || undefined,
    dateFrom: dateFrom || undefined,
    dateTo: dateTo || undefined,
    timeFrom: timeFrom || undefined,
    timeTo: timeTo || undefined,
  });

  function applyDatePreset(preset: DatePreset) {
    setDatePreset(preset);
    const today = formatTodayISO();
    if (preset === "all") {
      setDateFrom("");
      setDateTo("");
    } else if (preset === "today") {
      setDateFrom(today);
      setDateTo(today);
    } else if (preset === "7d") {
      setDateFrom(shiftDaysISO(-6));
      setDateTo(today);
    } else if (preset === "month") {
      setDateFrom(startOfMonthISO());
      setDateTo(today);
    }
  }

  function applyTimePreset(preset: TimePreset) {
    setTimePreset(preset);
    if (preset === "all") {
      setTimeFrom("");
      setTimeTo("");
    } else if (preset === "morning") {
      setTimeFrom("06:00");
      setTimeTo("11:59");
    } else if (preset === "afternoon") {
      setTimeFrom("12:00");
      setTimeTo("16:59");
    } else if (preset === "evening") {
      setTimeFrom("17:00");
      setTimeTo("23:59");
    }
  }

  function resetAllFilters() {
    setSearchQuery("");
    setReceiptType("all");
    setDatePreset("all");
    setDateFrom("");
    setDateTo("");
    setTimePreset("all");
    setTimeFrom("");
    setTimeTo("");
    setSortOrder("newest");
  }

  const activeDateTimeCount =
    (dateFrom || dateTo ? 1 : 0) + (timeFrom || timeTo ? 1 : 0);

  const hasActiveFilters = Boolean(
    searchQuery.trim() ||
      receiptType !== "all" ||
      dateFrom ||
      dateTo ||
      timeFrom ||
      timeTo
  );

  const sortedItems = useMemo(() => {
    const items = [...(ledgerData?.items ?? [])];
    if (sortOrder === "newest") {
      items.sort((a, b) => b.timestampMs - a.timestampMs);
    } else if (sortOrder === "oldest") {
      items.sort((a, b) => a.timestampMs - b.timestampMs);
    } else if (sortOrder === "amount-desc") {
      items.sort((a, b) => b.amount - a.amount);
    } else if (sortOrder === "amount-asc") {
      items.sort((a, b) => a.amount - b.amount);
    }
    return items;
  }, [ledgerData, sortOrder]);

  const splitSubtotals = useMemo(() => {
    let collectorTotal = 0;
    let loanTotal = 0;
    for (const item of sortedItems) {
      if (item.receiptType === "collector") collectorTotal += item.amount;
      else loanTotal += item.amount;
    }
    return { collectorTotal, loanTotal };
  }, [sortedItems]);

  // Group receipts chronologically by date (PhonePe History style)
  const groupedByDate = useMemo(() => {
    const groups: Array<{
      dateIso: string;
      heading: string;
      subtotal: number;
      rows: ReceiptWithUrl[];
    }> = [];
    const byDate = new Map<string, ReceiptWithUrl[]>();

    for (const item of sortedItems) {
      const list = byDate.get(item.receiptDate);
      if (list) list.push(item);
      else byDate.set(item.receiptDate, [item]);
    }

    for (const [dateIso, rows] of byDate.entries()) {
      const subtotal = rows.reduce((acc, r) => acc + r.amount, 0);
      groups.push({
        dateIso,
        heading: formatSectionHeading(dateIso),
        subtotal,
        rows,
      });
    }
    return groups;
  }, [sortedItems]);

  // Keep selected modal receipt synchronized if edited live
  const activeSelectedReceipt = useMemo(() => {
    if (!selectedReceipt || !ledgerData?.items) return selectedReceipt;
    return (
      ledgerData.items.find((r) => r._id === selectedReceipt._id) ??
      selectedReceipt
    );
  }, [selectedReceipt, ledgerData]);

  function handleExportCsv() {
    if (sortedItems.length === 0) return;

    const headers = [
      "Type",
      "Customer / Name",
      "Amount",
      "Date",
      "Time",
      "Account No",
      "Receipt No",
      "Loan No",
      "UTR",
      "Ping Date",
      "Status Badge",
      "Uploaded By",
      "Notes",
    ];

    const escapeCsv = (val: string | number | undefined) => {
      const s = val === undefined ? "" : String(val);
      return `"${s.replace(/"/g, '""')}"`;
    };

    const lines = [
      headers.map(escapeCsv).join(","),
      ...sortedItems.map((r) =>
        [
          r.receiptType,
          r.customerName,
          r.amount.toFixed(2),
          r.receiptDateDisplay,
          r.receiptTimeDisplay,
          r.accountNo,
          r.receiptNo,
          r.loanNo,
          r.utr,
          r.pingDateDisplay,
          r.statusBadge,
          r.uploadedByUsername,
          r.notes,
        ]
          .map(escapeCsv)
          .join(",")
      ),
    ];

    const blob = new Blob([lines.join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `wms-finserv-receipts-${formatTodayISO()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="min-h-dvh flex flex-col pb-20 sm:pb-6">
      {/* Top Brand Accent Line */}
      <div className="h-1 w-full flex" aria-hidden="true">
        <div className="flex-1 bg-[var(--accent)]" />
        <div className="w-28 sm:w-44 bg-[var(--loan-accent)]" />
      </div>

      {/* Sticky Top Operational Header */}
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-sm border-b border-[var(--border-subtle)]">
        <div className="max-w-6xl mx-auto px-3.5 sm:px-6 py-2.5 sm:py-3 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-white border border-[var(--border-subtle)] p-1 shrink-0 flex items-center justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/wms-finserv-logo.jpg"
                alt="WMS Finserv"
                width={40}
                height={40}
                className="w-full h-full object-contain"
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-sm sm:text-base font-bold tracking-tight text-[var(--ink-primary)] truncate">
                  WMS Finserv
                </h1>
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-[var(--stamp-bg)] text-[var(--stamp-ink)] text-[10px] font-bold">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                  Live
                </span>
              </div>
              <p className="text-[11px] sm:text-xs text-[var(--ink-muted)] truncate">
                Collections &amp; Loan UTR Ledger
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            {/* Desktop primary Upload button (mobile gets sticky bottom bar too) */}
            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="hidden sm:inline-flex px-4 min-h-10 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Upload Receipt</span>
            </button>

            {user.role === "admin" && (
              <button
                type="button"
                onClick={() => setUsersOpen(true)}
                aria-label="Manage team users"
                className="px-2.5 sm:px-3 min-h-10 rounded-lg border border-[var(--border-strong)] bg-white hover:bg-[var(--bg-subtle)] text-xs sm:text-sm font-semibold text-[var(--ink-primary)] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Users className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
                <span className="hidden sm:inline">Team</span>
              </button>
            )}

            <div className="hidden md:flex items-center gap-2 pl-2 border-l border-[var(--border-subtle)] text-xs">
              <span className="font-semibold text-[var(--ink-primary)]">
                {user.displayName}
              </span>
              <span className="text-[var(--ink-muted)] font-mono-tabular">
                @{user.username}
              </span>
            </div>

            <button
              type="button"
              onClick={onSignOut}
              aria-label="Sign out"
              title="Sign out"
              className="min-w-10 min-h-10 px-2.5 rounded-lg border border-[var(--border-subtle)] bg-white hover:bg-[var(--bg-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] inline-flex items-center justify-center gap-1.5 text-xs font-semibold cursor-pointer"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-3.5 sm:px-6 py-4 sm:py-6 space-y-4 sm:space-y-5">
        {/* 4-Card Operational Summary Strip */}
        <section
          aria-label="Ledger summary"
          className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3"
        >
          <div className="bg-white border border-[var(--border-subtle)] rounded-xl px-3.5 sm:px-4 py-3">
            <p className="text-[11px] sm:text-xs font-medium text-[var(--ink-muted)]">
              Total Shown
            </p>
            <p className="text-base sm:text-xl font-bold font-mono-tabular text-[var(--ink-primary)] mt-0.5 truncate">
              {ledgerData
                ? formatCurrencyINR(ledgerData.summary.totalAmount)
                : "—"}
            </p>
            <p className="text-[11px] font-mono-tabular text-[var(--ink-muted)] mt-0.5">
              {ledgerData
                ? `${ledgerData.summary.totalCount} ${
                    ledgerData.summary.totalCount === 1 ? "receipt" : "receipts"
                  }`
                : "Loading..."}
            </p>
          </div>

          <div className="bg-white border border-[var(--border-subtle)] border-l-4 border-l-[var(--accent)] rounded-xl px-3.5 sm:px-4 py-3">
            <p className="text-[11px] sm:text-xs font-medium text-[var(--ink-muted)]">
              Collector Receipts
            </p>
            <p className="text-base sm:text-xl font-bold font-mono-tabular text-[var(--accent-ink)] mt-0.5 truncate">
              {ledgerData
                ? formatCurrencyINR(splitSubtotals.collectorTotal)
                : "—"}
            </p>
            <p className="text-[11px] font-mono-tabular text-[var(--ink-muted)] mt-0.5">
              {ledgerData
                ? `${ledgerData.summary.collectorCount} entries`
                : "—"}
            </p>
          </div>

          <div className="bg-white border border-[var(--border-subtle)] border-l-4 border-l-[var(--loan-accent)] rounded-xl px-3.5 sm:px-4 py-3">
            <p className="text-[11px] sm:text-xs font-medium text-[var(--ink-muted)]">
              Loan / UTR Receipts
            </p>
            <p className="text-base sm:text-xl font-bold font-mono-tabular text-[var(--loan-ink)] mt-0.5 truncate">
              {ledgerData ? formatCurrencyINR(splitSubtotals.loanTotal) : "—"}
            </p>
            <p className="text-[11px] font-mono-tabular text-[var(--ink-muted)] mt-0.5">
              {ledgerData ? `${ledgerData.summary.loanCount} entries` : "—"}
            </p>
          </div>

          <div className="bg-white border border-[var(--border-subtle)] rounded-xl px-3.5 sm:px-4 py-3 flex flex-col justify-between gap-2">
            <p className="text-[11px] sm:text-xs font-medium text-[var(--ink-muted)]">
              Export &amp; Print
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={!ledgerData || sortedItems.length === 0}
                className="flex-1 px-2.5 min-h-9 rounded-lg border border-[var(--border-strong)] bg-white hover:bg-[var(--bg-subtle)] disabled:opacity-40 text-xs font-semibold text-[var(--ink-primary)] inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                CSV
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                disabled={!ledgerData || sortedItems.length === 0}
                className="flex-1 px-2.5 min-h-9 rounded-lg border border-[var(--border-strong)] bg-white hover:bg-[var(--bg-subtle)] disabled:opacity-40 text-xs font-semibold text-[var(--ink-primary)] inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                Print
              </button>
            </div>
          </div>
        </section>

        {/* Search, Type Tabs, Sort, View Toggle & Time/Date Filters */}
        <search className="block bg-white border border-[var(--border-subtle)] rounded-2xl p-3.5 sm:p-5 space-y-3.5 sm:space-y-4">
          <div className="flex flex-col lg:flex-row gap-3">
            {/* Search Input (pl-10 pr-10 cleanly separated from icon) */}
            <div className="relative flex-1">
              <label htmlFor="ledger-search" className="visually-hidden">
                Search by name, account number, receipt number, loan number,
                UTR, or amount
              </label>
              <Search
                className="w-4 h-4 text-[var(--ink-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="ledger-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search Name, Account No, Receipt No, Loan No, UTR, or Amount..."
                className="field-input pl-10 pr-10"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 min-w-8 min-h-8 inline-flex items-center justify-center rounded-md text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              )}
            </div>

            {/* Type Tabs + Sort + View Mode */}
            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Filter by receipt type"
                className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-1"
              >
                {(
                  [
                    { id: "all", label: "All" },
                    { id: "collector", label: "Collector" },
                    { id: "loan", label: "Loan / UTR" },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setReceiptType(tab.id)}
                    aria-pressed={receiptType === tab.id}
                    className={`px-3 min-h-9 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                      receiptType === tab.id
                        ? "bg-white text-[var(--accent-ink)] shadow-xs border border-[var(--border-subtle)]"
                        : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Sort Dropdown */}
              <div className="relative">
                <label htmlFor="ledger-sort" className="visually-hidden">
                  Sort receipts
                </label>
                <ArrowUpDown
                  className="w-3.5 h-3.5 text-[var(--ink-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <select
                  id="ledger-sort"
                  value={sortOrder}
                  onChange={(e) => setSortOrder(e.target.value as SortOrder)}
                  className="min-h-10 pl-8 pr-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-xs font-semibold text-[var(--ink-primary)] cursor-pointer"
                >
                  <option value="newest">Newest First</option>
                  <option value="oldest">Oldest First</option>
                  <option value="amount-desc">Highest Amount</option>
                  <option value="amount-asc">Lowest Amount</option>
                </select>
              </div>

              {/* View Mode Switcher */}
              <div
                role="group"
                aria-label="Choose layout view"
                className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-1"
              >
                <button
                  type="button"
                  onClick={() => setViewMode("feed")}
                  aria-pressed={viewMode === "feed"}
                  aria-label="History feed view"
                  className={`px-2.5 min-h-9 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                    viewMode === "feed"
                      ? "bg-white text-[var(--accent-ink)] shadow-xs border border-[var(--border-subtle)]"
                      : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  <LayoutList className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Feed</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("table")}
                  aria-pressed={viewMode === "table"}
                  aria-label="Table audit view"
                  className={`px-2.5 min-h-9 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                    viewMode === "table"
                      ? "bg-white text-[var(--accent-ink)] shadow-xs border border-[var(--border-subtle)]"
                      : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  <Table2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Table</span>
                </button>
              </div>

              {/* Mobile Date/Time Filter Drawer Toggle */}
              <button
                type="button"
                onClick={() => setMobileFiltersOpen((v) => !v)}
                aria-expanded={mobileFiltersOpen}
                className="sm:hidden ml-auto px-3 min-h-10 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-xs font-semibold text-[var(--ink-primary)] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Date &amp; Time</span>
                {activeDateTimeCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-[var(--accent)] text-white text-[10px]">
                    {activeDateTimeCount}
                  </span>
                )}
              </button>
            </div>
          </div>

          {/* Date & Time Window Filters (Collapsible on mobile, visible on sm+) */}
          <div
            className={`${
              mobileFiltersOpen ? "grid" : "hidden sm:grid"
            } grid-cols-1 lg:grid-cols-2 gap-4 pt-3 border-t border-[var(--border-subtle)]`}
          >
            {/* Date Filter */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--ink-secondary)] inline-flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                  Date Filter
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: "all", label: "All" },
                      { id: "today", label: "Today" },
                      { id: "7d", label: "7 Days" },
                      { id: "month", label: "Month" },
                    ] as const
                  ).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => applyDatePreset(p.id)}
                      className={`px-2.5 min-h-8 rounded-md text-[11px] font-semibold border cursor-pointer ${
                        datePreset === p.id
                          ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                          : "border-[var(--border-subtle)] bg-white text-[var(--ink-secondary)] hover:bg-[var(--bg-canvas)]"
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label
                    htmlFor="filter-date-from"
                    className="block text-[11px] text-[var(--ink-muted)] mb-1"
                  >
                    From Date
                  </label>
                  <input
                    id="filter-date-from"
                    type="date"
                    value={dateFrom}
                    onChange={(e) => {
                      setDatePreset("custom");
                      setDateFrom(e.target.value);
                    }}
                    className="field-input text-xs min-h-10 py-1.5 font-mono-tabular"
                  />
                </div>
                <div>
                  <label
                    htmlFor="filter-date-to"
                    className="block text-[11px] text-[var(--ink-muted)] mb-1"
                  >
                    To Date
                  </label>
                  <input
                    id="filter-date-to"
                    type="date"
                    value={dateTo}
                    onChange={(e) => {
                      setDatePreset("custom");
                      setDateTo(e.target.value);
                    }}
                    className="field-input text-xs min-h-10 py-1.5 font-mono-tabular"
                  />
                </div>
              </div>
            </div>

            {/* Time-of-Day Filter */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--ink-secondary)] inline-flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                  Time Filter
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: "all", label: "Any Time" },
                      { id: "morning", label: "Morning" },
                      { id: "afternoon", label: "Afternoon" },
                      { id: "evening", label: "Evening" },
                    ] as const
                  ).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => applyTimePreset(p.id)}
                      className={`px-2.5 min-h-8 rounded-md text-[11px] font-semibold border cursor-pointer ${
                        timePreset === p.id
                          ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                          : "border-[var(--border-subtle)] bg-white text-[var(--ink-secondary)] hover:bg-[var(--bg-canvas)]"
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label
                    htmlFor="filter-time-from"
                    className="block text-[11px] text-[var(--ink-muted)] mb-1"
                  >
                    From Time
                  </label>
                  <input
                    id="filter-time-from"
                    type="time"
                    value={timeFrom}
                    onChange={(e) => {
                      setTimePreset("custom");
                      setTimeFrom(e.target.value);
                    }}
                    className="field-input text-xs min-h-10 py-1.5 font-mono-tabular"
                  />
                </div>
                <div>
                  <label
                    htmlFor="filter-time-to"
                    className="block text-[11px] text-[var(--ink-muted)] mb-1"
                  >
                    To Time
                  </label>
                  <input
                    id="filter-time-to"
                    type="time"
                    value={timeTo}
                    onChange={(e) => {
                      setTimePreset("custom");
                      setTimeTo(e.target.value);
                    }}
                    className="field-input text-xs min-h-10 py-1.5 font-mono-tabular"
                  />
                </div>
              </div>
            </div>
          </div>

          {hasActiveFilters && (
            <div className="flex items-center justify-between pt-2 border-t border-[var(--border-subtle)] text-xs">
              <span className="text-[var(--ink-muted)]">
                Showing {sortedItems.length}{" "}
                {sortedItems.length === 1 ? "receipt" : "receipts"}
              </span>
              <button
                type="button"
                onClick={resetAllFilters}
                className="inline-flex items-center gap-1 font-semibold text-[var(--accent)] hover:underline cursor-pointer"
              >
                <FilterX className="w-3.5 h-3.5" aria-hidden="true" />
                Reset all filters
              </button>
            </div>
          )}
        </search>

        {/* Ledger Content Area */}
        <section aria-label="Payment receipt history" className="space-y-4">
          {ledgerData === undefined ? (
            <div
              className="bg-white border border-[var(--border-subtle)] rounded-2xl divide-y divide-[var(--border-subtle)] animate-pulse"
              aria-busy="true"
            >
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="p-4 flex items-center gap-4">
                  <div className="w-12 h-12 rounded-xl bg-[var(--bg-subtle)] shrink-0" />
                  <div className="flex-1 space-y-2">
                    <div className="h-4 w-44 bg-[var(--bg-subtle)] rounded" />
                    <div className="h-3 w-64 bg-[var(--bg-subtle)] rounded" />
                  </div>
                  <div className="h-5 w-24 bg-[var(--bg-subtle)] rounded" />
                </div>
              ))}
            </div>
          ) : sortedItems.length === 0 ? (
            <div className="bg-white border border-[var(--border-subtle)] rounded-2xl p-8 sm:p-10 text-center space-y-3">
              <div className="w-12 h-12 mx-auto rounded-full bg-[var(--bg-canvas)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--ink-muted)]">
                <ReceiptText className="w-6 h-6" aria-hidden="true" />
              </div>
              <h2 className="text-base font-bold text-[var(--ink-primary)]">
                {hasActiveFilters
                  ? "No receipts match these filters"
                  : "No receipts uploaded yet"}
              </h2>
              <p className="text-sm text-[var(--ink-secondary)] max-w-md mx-auto">
                {hasActiveFilters
                  ? "Clear the time window, date range, or search term to view all stored receipts."
                  : "Upload your first Collector or Loan/UTR receipt image to extract and store its details."}
              </p>
              <div className="pt-2">
                {hasActiveFilters ? (
                  <button
                    type="button"
                    onClick={resetAllFilters}
                    className="px-4 min-h-11 rounded-lg border border-[var(--border-strong)] bg-white hover:bg-[var(--bg-subtle)] text-sm font-semibold text-[var(--ink-primary)] cursor-pointer"
                  >
                    Reset Filters
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setUploadOpen(true)}
                    className="px-4 min-h-11 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    Upload First Receipt
                  </button>
                )}
              </div>
            </div>
          ) : viewMode === "table" ? (
            /* Responsive Audit Table View */
            <div className="bg-white border border-[var(--border-subtle)] rounded-2xl overflow-hidden">
              <div
                tabIndex={0}
                role="region"
                aria-labelledby="receipt-table-caption"
                className="table-wrapper"
              >
                <table className="ledger-table text-left">
                  <caption id="receipt-table-caption" className="visually-hidden">
                    WMS Finserv Payment Receipts Ledger
                  </caption>
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] text-[11px] font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                      <th scope="col" className="px-4 py-3">
                        Customer
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Type
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Reference IDs
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Date &amp; Time
                      </th>
                      <th scope="col" className="px-4 py-3 text-right">
                        Amount
                      </th>
                      <th scope="col" className="px-4 py-3 text-right">
                        Receipt
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)] text-sm">
                    {sortedItems.map((item) => {
                      const isCollector = item.receiptType === "collector";
                      return (
                        <tr
                          key={item._id}
                          onClick={() => setSelectedReceipt(item)}
                          className="hover:bg-[#F8FAFD] transition-colors cursor-pointer"
                        >
                          <th
                            scope="row"
                            className="px-4 py-3 font-bold text-[var(--ink-primary)]"
                          >
                            <div className="flex items-center gap-2.5">
                              <div className="w-8 h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] overflow-hidden shrink-0 flex items-center justify-center">
                                {item.imageUrl ? (
                                  /* eslint-disable-next-line @next/next/no-img-element */
                                  <img
                                    src={item.imageUrl}
                                    alt=""
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <span className="text-[10px] font-bold text-[var(--ink-secondary)]">
                                    {getInitials(item.customerName)}
                                  </span>
                                )}
                              </div>
                              <span className="truncate">{item.customerName}</span>
                            </div>
                          </th>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide ${
                                isCollector
                                  ? "bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                                  : "bg-[var(--loan-bg)] text-[var(--loan-ink)]"
                              }`}
                            >
                              {isCollector ? "Collector" : "Loan UTR"}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-mono-tabular text-xs text-[var(--ink-secondary)]">
                            {isCollector
                              ? `Acc ${item.accountNo} • ${item.receiptNo}`
                              : `Loan ${item.loanNo} • UTR ${item.utr}`}
                          </td>
                          <td className="px-4 py-3 font-mono-tabular text-xs text-[var(--ink-secondary)]">
                            {item.receiptDateDisplay}, {item.receiptTimeDisplay}
                          </td>
                          <td className="px-4 py-3 font-mono-tabular font-bold text-[var(--ink-primary)] sm:text-right">
                            ₹{item.amountFormatted}
                          </td>
                          <td className="px-4 py-3 sm:text-right">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedReceipt(item);
                              }}
                              className="text-xs font-semibold text-[var(--accent)] hover:underline cursor-pointer"
                            >
                              Inspect &rarr;
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : sortOrder === "amount-desc" || sortOrder === "amount-asc" ? (
            /* Flat List when sorted by Amount */
            <div className="bg-white border border-[var(--border-subtle)] rounded-2xl overflow-hidden">
              <div className="px-4 sm:px-5 py-2.5 bg-[var(--bg-subtle)] border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
                <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                  {sortOrder === "amount-desc"
                    ? "Sorted by Highest Amount"
                    : "Sorted by Lowest Amount"}
                </h2>
                <span className="text-xs font-mono-tabular font-bold text-[var(--ink-primary)]">
                  {sortedItems.length}{" "}
                  {sortedItems.length === 1 ? "receipt" : "receipts"}
                </span>
              </div>
              <ul className="divide-y divide-[var(--border-subtle)]">
                {sortedItems.map((item) => (
                  <ReceiptFeedRow
                    key={item._id}
                    item={item}
                    onSelect={setSelectedReceipt}
                  />
                ))}
              </ul>
            </div>
          ) : (
            /* PhonePe-Style Date-Grouped History Feed */
            groupedByDate.map((group) => (
              <div
                key={group.dateIso}
                className="bg-white border border-[var(--border-subtle)] rounded-2xl overflow-hidden"
              >
                <div className="px-4 sm:px-5 py-2.5 bg-[var(--bg-subtle)] border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
                  <h2 className="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                    {group.heading}
                  </h2>
                  <div className="flex items-center gap-2.5 sm:gap-3 text-xs font-mono-tabular">
                    <span className="text-[var(--ink-muted)]">
                      {group.rows.length}{" "}
                      {group.rows.length === 1 ? "receipt" : "receipts"}
                    </span>
                    <span className="font-bold text-[var(--ink-primary)]">
                      {formatCurrencyINR(group.subtotal)}
                    </span>
                  </div>
                </div>

                <ul className="divide-y divide-[var(--border-subtle)]">
                  {group.rows.map((item) => (
                    <ReceiptFeedRow
                      key={item._id}
                      item={item}
                      onSelect={setSelectedReceipt}
                    />
                  ))}
                </ul>
              </div>
            ))
          )}
        </section>
      </main>

      {/* Mobile Sticky Bottom Action Bar (safe-area aware) */}
      <div className="sm:hidden fixed bottom-0 left-0 right-0 z-20 bg-white/95 backdrop-blur-sm border-t border-[var(--border-subtle)] px-4 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom,0px))]">
        <button
          type="button"
          onClick={() => setUploadOpen(true)}
          className="w-full min-h-12 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          Upload Receipt
        </button>
      </div>

      <UploadReceiptDialog
        open={uploadOpen}
        token={token}
        onClose={() => setUploadOpen(false)}
        onSaved={() => setUploadOpen(false)}
      />

      <ReceiptDetailDialog
        receipt={activeSelectedReceipt}
        token={token}
        onClose={() => setSelectedReceipt(null)}
      />

      {user.role === "admin" && (
        <AdminUsersDialog
          open={usersOpen}
          token={token}
          currentUserId={user._id}
          onClose={() => setUsersOpen(false)}
        />
      )}
    </div>
  );
}

function ReceiptFeedRow({
  item,
  onSelect,
}: {
  item: ReceiptWithUrl;
  onSelect: (r: ReceiptWithUrl) => void;
}) {
  const isCollector = item.receiptType === "collector";
  return (
    <li>
      <button
        type="button"
        onClick={() => onSelect(item)}
        className="w-full text-left px-3.5 sm:px-5 py-3.5 hover:bg-[#F8FAFD] focus-visible:bg-[#F8FAFD] transition-colors flex items-center justify-between gap-3 sm:gap-4 cursor-pointer"
      >
        <div className="flex items-center gap-3 sm:gap-3.5 min-w-0">
          <div className="w-12 h-12 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] overflow-hidden shrink-0 flex items-center justify-center">
            {item.imageUrl ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={item.imageUrl}
                alt=""
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="text-xs font-bold text-[var(--ink-secondary)]">
                {getInitials(item.customerName)}
              </span>
            )}
          </div>

          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
              <span className="text-sm sm:text-[15px] font-bold text-[var(--ink-primary)] truncate max-w-[170px] sm:max-w-none">
                {item.customerName}
              </span>
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide ${
                  isCollector
                    ? "bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                    : "bg-[var(--loan-bg)] text-[var(--loan-ink)]"
                }`}
              >
                {isCollector ? "Collector" : "Loan UTR"}
              </span>
            </div>

            <p className="text-xs text-[var(--ink-secondary)] font-mono-tabular truncate">
              {isCollector ? (
                <>
                  Acc {item.accountNo} • {item.receiptNo}
                </>
              ) : (
                <>
                  Loan {item.loanNo} • UTR {item.utr}
                </>
              )}
            </p>

            <p className="text-[11px] text-[var(--ink-muted)] flex items-center gap-2 flex-wrap">
              <span className="font-mono-tabular">
                {item.receiptDateDisplay}, {item.receiptTimeDisplay}
              </span>
              {item.statusBadge && (
                <span className="hidden sm:inline text-[var(--stamp-ink)] font-semibold">
                  • {item.statusBadge}
                </span>
              )}
            </p>
          </div>
        </div>

        <div className="text-right shrink-0 flex items-center gap-2">
          <div className="space-y-0.5">
            <p className="text-sm sm:text-base font-bold font-mono-tabular text-[var(--ink-primary)]">
              ₹{item.amountFormatted}
            </p>
            <p className="text-[11px] font-semibold text-[var(--accent)] hidden sm:block">
              View image &rarr;
            </p>
          </div>
          <ChevronRight
            className="w-4 h-4 text-[var(--ink-muted)] sm:hidden"
            aria-hidden="true"
          />
        </div>
      </button>
    </li>
  );
}
