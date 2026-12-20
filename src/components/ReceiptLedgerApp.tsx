"use client";

import { useMutation, useQuery } from "convex/react";
import {
  ArrowUpDown,
  Calendar,
  ChevronRight,
  Clock,
  FileSpreadsheet,
  FilterX,
  LayoutList,
  Menu,
  Plus,
  Printer,
  ReceiptText,
  Search,
  SlidersHorizontal,
  Table2,
  X,
} from "lucide-react";
import { CSSProperties, useMemo, useState } from "react";
import { api } from "../../convex/_generated/api";
import { Id } from "../../convex/_generated/dataModel";
import { COLLECTION_MODE_OPTIONS } from "@/lib/collectionModes";
import {
  formatCurrencyINR,
  formatSectionHeading,
  formatTodayISO,
  getInitials,
  shiftDaysISO,
  startOfMonthISO,
} from "@/lib/dateHelpers";
import { exportReceiptsToExcel } from "@/lib/exportExcel";
import { AdminUserActivityView } from "./AdminUserActivityView";
import { AdminUsersDialog } from "./AdminUsersDialog";
import { AppSidebar, QuickViewId } from "./AppSidebar";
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
type AdminTab = "ledger" | "activity";

function formatCountLabel(
  count: number,
  singular: string,
  plural: string
): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

export function ReceiptLedgerApp({
  token,
  user,
  onSignOut,
}: ReceiptLedgerAppProps) {
  const [adminTab, setAdminTab] = useState<AdminTab>("ledger");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [receiptType, setReceiptType] = useState<"all" | "collector" | "loan">(
    "all"
  );
  const [uploadedByFilter, setUploadedByFilter] = useState<string>("");
  const [collectionModeFilter, setCollectionModeFilter] = useState<string>("");

  const [dateField, setDateField] = useState<"upload" | "receipt">("upload");
  const [datePreset, setDatePreset] = useState<DatePreset>("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const [timePreset, setTimePreset] = useState<TimePreset>("all");
  const [timeFrom, setTimeFrom] = useState("");
  const [timeTo, setTimeTo] = useState("");

  const [sortOrder, setSortOrder] = useState<SortOrder>("newest");
  const [viewMode, setViewMode] = useState<ViewMode>("feed");
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [customRangeOpen, setCustomRangeOpen] = useState(false);
  const [exporting, setExporting] = useState(false);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [usersOpen, setUsersOpen] = useState(false);
  const [modalReceipt, setModalReceipt] = useState<ReceiptWithUrl | null>(null);

  const setMainDbFlagMutation = useMutation(api.receipts.setMainDbFlag);

  const companyUsers = useQuery(
    api.auth.listCompanyUsers,
    user.role === "admin" ? { token } : "skip"
  );

  const ledgerData = useQuery(api.receipts.listReceipts, {
    token,
    receiptType,
    uploadedByFilter:
      user.role === "admin" && adminTab === "ledger" && uploadedByFilter
        ? (uploadedByFilter as Id<"users">)
        : undefined,
    searchQuery: searchQuery.trim() || undefined,
    dateField,
    dateFrom: dateFrom || undefined,
    dateTo: dateTo || undefined,
    timeFrom: timeFrom || undefined,
    timeTo: timeTo || undefined,
  });

  function applyDatePreset(preset: DatePreset) {
    setDatePreset(preset);
    if (preset === "custom") {
      setCustomRangeOpen(true);
      return;
    }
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
    if (preset === "custom") {
      setCustomRangeOpen(true);
      return;
    }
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
    setUploadedByFilter("");
    setCollectionModeFilter("");
    setDateField("upload");
    setDatePreset("all");
    setDateFrom("");
    setDateTo("");
    setTimePreset("all");
    setTimeFrom("");
    setTimeTo("");
    setCustomRangeOpen(false);
    setSortOrder("newest");
  }

  const activeDateTimeCount =
    (dateFrom || dateTo ? 1 : 0) + (timeFrom || timeTo ? 1 : 0);

  const activeMobileFilterCount =
    (uploadedByFilter ? 1 : 0) +
    (collectionModeFilter ? 1 : 0) +
    (sortOrder !== "newest" ? 1 : 0) +
    (dateField !== "upload" ? 1 : 0) +
    activeDateTimeCount;

  const hasActiveFilters = Boolean(
    searchQuery.trim() ||
      receiptType !== "all" ||
      uploadedByFilter ||
      collectionModeFilter ||
      dateField !== "upload" ||
      dateFrom ||
      dateTo ||
      timeFrom ||
      timeTo
  );

  const sortedItems = useMemo(() => {
    let items = [...(ledgerData?.items ?? [])];
    if (collectionModeFilter) {
      items = items.filter(
        (item) => item.collectionMode === collectionModeFilter
      );
    }

    if (sortOrder === "newest") {
      items.sort((a, b) =>
        dateField === "upload"
          ? b.createdAt - a.createdAt
          : b.timestampMs - a.timestampMs
      );
    } else if (sortOrder === "oldest") {
      items.sort((a, b) =>
        dateField === "upload"
          ? a.createdAt - b.createdAt
          : a.timestampMs - b.timestampMs
      );
    } else if (sortOrder === "amount-desc") {
      items.sort((a, b) => b.amount - a.amount);
    } else if (sortOrder === "amount-asc") {
      items.sort((a, b) => a.amount - b.amount);
    }
    return items;
  }, [
    ledgerData,
    collectionModeFilter,
    sortOrder,
    dateField,
  ]);

  const splitSubtotals = useMemo(() => {
    let totalAmount = 0;
    let collectorTotal = 0;
    let collectorCount = 0;
    let loanTotal = 0;
    let loanCount = 0;
    for (const item of sortedItems) {
      totalAmount += item.amount;
      if (item.receiptType === "collector") {
        collectorTotal += item.amount;
        collectorCount++;
      } else {
        loanTotal += item.amount;
        loanCount++;
      }
    }
    return {
      totalAmount,
      collectorTotal,
      collectorCount,
      loanTotal,
      loanCount,
    };
  }, [sortedItems]);

  // Group receipts chronologically by Upload Date (or Receipt Date if selected)
  const groupedByDate = useMemo(() => {
    const groups: Array<{
      dateIso: string;
      heading: string;
      subtotal: number;
      rows: ReceiptWithUrl[];
    }> = [];
    const byDate = new Map<string, ReceiptWithUrl[]>();

    for (const item of sortedItems) {
      const key =
        dateField === "upload" ? item.uploadDate : item.receiptDate;
      const list = byDate.get(key);
      if (list) list.push(item);
      else byDate.set(key, [item]);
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
  }, [sortedItems, dateField]);

  const activeModalReceipt = useMemo(() => {
    if (!modalReceipt || !ledgerData?.items) return modalReceipt;
    return (
      ledgerData.items.find((r) => r._id === modalReceipt._id) ?? modalReceipt
    );
  }, [modalReceipt, ledgerData]);

  async function handleExportExcel() {
    if (sortedItems.length === 0 || exporting) return;
    setExporting(true);
    try {
      await exportReceiptsToExcel(sortedItems);
    } finally {
      setExporting(false);
    }
  }

  const showCustomRangeInputs =
    customRangeOpen || datePreset === "custom" || timePreset === "custom";

  const activeQuickView: QuickViewId | null = useMemo(() => {
    if (adminTab !== "ledger") return null;
    if (datePreset === "today" && receiptType === "all") return "today";
    if (receiptType === "collector" && datePreset === "all") return "collector";
    if (receiptType === "loan" && datePreset === "all") return "loan";
    if (
      receiptType === "all" &&
      datePreset === "all" &&
      timePreset === "all" &&
      !searchQuery.trim() &&
      !uploadedByFilter &&
      !collectionModeFilter
    ) {
      return "all";
    }
    return null;
  }, [
    adminTab,
    datePreset,
    receiptType,
    timePreset,
    searchQuery,
    uploadedByFilter,
    collectionModeFilter,
  ]);

  function handleSelectQuickView(view: QuickViewId) {
    setAdminTab("ledger");
    if (view === "all") {
      resetAllFilters();
    } else if (view === "today") {
      setReceiptType("all");
      setDateField("upload");
      applyDatePreset("today");
    } else if (view === "collector") {
      setReceiptType("collector");
      applyDatePreset("all");
    } else if (view === "loan") {
      setReceiptType("loan");
      applyDatePreset("all");
    }
  }

  return (
    <div className="min-h-dvh flex flex-col pt-1">
      {/* Fixed Top Brand Accent Line */}
      <div
        className="fixed top-0 left-0 right-0 z-30 h-1 w-full flex"
        aria-hidden="true"
      >
        <div className="flex-1 bg-[var(--accent)]" />
        <div className="w-32 sm:w-56 bg-[var(--loan-accent)]" />
      </div>

      <div className="flex-1 flex min-w-0">
        {/* Fixed Desktop Sidebar + Mobile Swipeable Drawer */}
        <AppSidebar
          user={user}
          collapsed={sidebarCollapsed}
          onToggleCollapsed={() => setSidebarCollapsed((c) => !c)}
          mobileOpen={mobileNavOpen}
          onMobileOpenChange={setMobileNavOpen}
          activeTab={adminTab}
          activeQuickView={activeQuickView}
          totalCount={ledgerData ? sortedItems.length : undefined}
          exportDisabled={!ledgerData || sortedItems.length === 0}
          exporting={exporting}
          onSelectTab={setAdminTab}
          onSelectQuickView={handleSelectQuickView}
          onOpenTeam={() => setUsersOpen(true)}
          onExportExcel={handleExportExcel}
          onPrint={() => window.print()}
          onSignOut={onSignOut}
        />

        {/* Right Workspace Column */}
        <div
          className={`flex-1 min-w-0 flex flex-col pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] sm:pb-6 transition-[padding-left] duration-200 ${
            sidebarCollapsed ? "lg:pl-[74px]" : "lg:pl-64"
          }`}
        >
          {/* Compact Page Context Bar */}
          <header className="sticky top-1 z-20 bg-white border-b border-[var(--border-subtle)] pt-[env(safe-area-inset-top,0px)]">
            <div className="w-full max-w-[1600px] mx-auto px-3.5 sm:px-6 py-2.5 flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  id="drawer-open"
                  type="button"
                  onClick={() => setMobileNavOpen(true)}
                  aria-expanded={mobileNavOpen}
                  aria-controls="mobile-sidebar-drawer"
                  aria-label="Open navigation menu"
                  className="lg:hidden min-w-10 min-h-10 inline-flex items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-white text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] shrink-0 cursor-pointer"
                >
                  <Menu className="w-4 h-4" aria-hidden="true" />
                </button>

                <div className="lg:hidden w-8 h-8 rounded-lg bg-white border border-[var(--border-subtle)] p-0.5 shrink-0 flex items-center justify-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/wms-finserv-logo.jpg"
                    alt="WMS Finserv"
                    width={28}
                    height={28}
                    className="w-full h-full object-contain"
                  />
                </div>

                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h1 className="text-sm sm:text-base font-semibold tracking-tight leading-tight text-[var(--ink-primary)]">
                      {user.role === "admin" && adminTab === "activity"
                        ? "Team Upload Activity"
                        : user.role === "admin"
                        ? "Collections & Online Payment Ledger"
                        : "My Receipt Uploads"}
                    </h1>
                    <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--stamp-bg)] text-[var(--stamp-ink)] text-[10px] font-bold">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                      {dateField === "upload" ? "Upload Time" : "Receipt Time"}
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--ink-muted)] truncate lg:hidden">
                    @{user.username} •{" "}
                    {user.role === "admin" ? "Admin" : "Staff"}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleExportExcel}
                  disabled={!ledgerData || sortedItems.length === 0 || exporting}
                  className="btn-tactile hidden sm:inline-flex px-3 min-h-9 rounded-lg border border-[var(--border-strong)] bg-white hover:bg-[var(--bg-subtle)] disabled:opacity-40 text-xs font-semibold text-[var(--ink-primary)] items-center gap-1.5 cursor-pointer"
                >
                  <FileSpreadsheet
                    className="w-3.5 h-3.5 text-[var(--stamp-ink)]"
                    aria-hidden="true"
                  />
                  <span>{exporting ? "Exporting..." : "Export Excel"}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setUploadOpen(true)}
                  className="btn-tactile hidden sm:inline-flex px-3.5 min-h-9 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs sm:text-sm font-semibold items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>Upload Receipt</span>
                </button>
              </div>
            </div>
          </header>

          {/* Full-Width Operations Workspace */}
          <main className="flex-1 w-full max-w-[1600px] mx-auto px-3 sm:px-6 py-3 sm:py-5 space-y-3 sm:space-y-4">
        {user.role === "admin" && adminTab === "activity" ? (
          <AdminUserActivityView
            token={token}
            onSelectReceipt={setModalReceipt}
          />
        ) : (
          <>
            {/* 4-Card Operational Summary Strip */}
            <section
              aria-label="Ledger summary"
              className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3.5"
            >
              <div
                style={{ "--enter-delay": "0ms" } as CSSProperties}
                className="interactive-card motion-enter bg-white border border-[var(--border-subtle)] rounded-xl p-2.5 sm:px-4 sm:py-3"
              >
                <p className="text-[11px] sm:text-xs font-medium text-[var(--ink-muted)]">
                  Total Shown
                </p>
                <p className="text-[15px] sm:text-2xl font-semibold tracking-tight font-mono-tabular text-[var(--ink-primary)] mt-0.5 truncate">
                  {ledgerData
                    ? formatCurrencyINR(splitSubtotals.totalAmount)
                    : "—"}
                </p>
                <p className="text-[11px] font-mono-tabular text-[var(--ink-muted)] mt-0.5">
                  {ledgerData
                    ? formatCountLabel(
                        sortedItems.length,
                        "receipt",
                        "receipts"
                      )
                    : "Loading..."}
                </p>
              </div>

              <div
                style={{ "--enter-delay": "40ms" } as CSSProperties}
                className="interactive-card motion-enter bg-white border border-[var(--border-subtle)] border-l-4 border-l-[var(--accent)] rounded-xl p-2.5 sm:px-4 sm:py-3"
              >
                <p className="text-[11px] sm:text-xs font-medium text-[var(--ink-muted)]">
                  Cash Receipts
                </p>
                <p className="text-[15px] sm:text-2xl font-semibold tracking-tight font-mono-tabular text-[var(--accent-ink)] mt-0.5 truncate">
                  {ledgerData
                    ? formatCurrencyINR(splitSubtotals.collectorTotal)
                    : "—"}
                </p>
                <p className="text-[11px] font-mono-tabular text-[var(--ink-muted)] mt-0.5">
                  {ledgerData
                    ? formatCountLabel(
                        splitSubtotals.collectorCount,
                        "entry",
                        "entries"
                      )
                    : "—"}
                </p>
              </div>

              <div
                style={{ "--enter-delay": "80ms" } as CSSProperties}
                className="interactive-card motion-enter bg-white border border-[var(--border-subtle)] border-l-4 border-l-[var(--loan-accent)] rounded-xl p-2.5 sm:px-4 sm:py-3"
              >
                <p className="text-[11px] sm:text-xs font-medium text-[var(--ink-muted)]">
                  Online Payments
                </p>
                <p className="text-[15px] sm:text-2xl font-semibold tracking-tight font-mono-tabular text-[var(--loan-ink)] mt-0.5 truncate">
                  {ledgerData
                    ? formatCurrencyINR(splitSubtotals.loanTotal)
                    : "—"}
                </p>
                <p className="text-[11px] font-mono-tabular text-[var(--ink-muted)] mt-0.5">
                  {ledgerData
                    ? formatCountLabel(
                        splitSubtotals.loanCount,
                        "entry",
                        "entries"
                      )
                    : "—"}
                </p>
              </div>

              <div
                style={{ "--enter-delay": "120ms" } as CSSProperties}
                className="interactive-card motion-enter bg-white border border-[var(--border-subtle)] rounded-xl p-2.5 sm:px-4 sm:py-3 flex flex-col justify-between gap-1.5 sm:gap-2"
              >
                <div className="flex items-center justify-between gap-1.5 flex-wrap">
                  <p className="text-[11px] sm:text-xs font-medium text-[var(--ink-muted)]">
                    Export &amp; Print
                  </p>
                  <span className="hidden sm:inline text-[10px] font-mono-tabular text-[var(--ink-muted)]">
                    13 cols (.xlsx)
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                  <button
                    type="button"
                    onClick={handleExportExcel}
                    disabled={
                      !ledgerData || sortedItems.length === 0 || exporting
                    }
                    className="btn-tactile flex-1 min-w-[58px] px-2 sm:px-2.5 min-h-9 rounded-lg border border-[var(--border-strong)] bg-white hover:bg-[var(--bg-subtle)] disabled:opacity-40 text-xs font-semibold text-[var(--ink-primary)] inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <FileSpreadsheet
                      className="w-3.5 h-3.5 shrink-0 text-[var(--stamp-ink)]"
                      aria-hidden="true"
                    />
                    <span className="truncate">
                      {exporting ? "..." : "Excel"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    disabled={!ledgerData || sortedItems.length === 0}
                    className="btn-tactile flex-1 min-w-[58px] px-2 sm:px-2.5 min-h-9 rounded-lg border border-[var(--border-strong)] bg-white hover:bg-[var(--bg-subtle)] disabled:opacity-40 text-xs font-semibold text-[var(--ink-primary)] inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Print</span>
                  </button>
                </div>
              </div>
            </section>

            {/* Full-Width Search & Filter Bar */}
            <search className="block bg-white border border-[var(--border-subtle)] rounded-2xl p-3 sm:p-4 space-y-2.5 sm:space-y-3">
              {/* Row 1: Wide Search Input + View Mode Switcher */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-2.5">
                <div className="relative flex-1 min-w-0">
                  <label htmlFor="ledger-search" className="visually-hidden">
                    Search by customer name, LAN, receipt number, UTR,
                    collection type, mode, or amount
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
                    placeholder="Search customer, LAN, UTR, amount..."
                    className="field-input min-h-10 py-1.5 pl-10 pr-10 text-base sm:text-sm"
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

                <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                  {/* View Mode Switcher */}
                  <div
                    role="group"
                    aria-label="Choose layout view"
                    className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5"
                  >
                    <button
                      type="button"
                      onClick={() => setViewMode("feed")}
                      aria-pressed={viewMode === "feed"}
                      aria-label="Split feed view"
                      className={`px-2.5 sm:px-3 min-h-9 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                        viewMode === "feed"
                          ? "bg-white text-[var(--accent-ink)] shadow-xs border border-[var(--border-subtle)]"
                          : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                      }`}
                    >
                      <LayoutList className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Feed</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode("table")}
                      aria-pressed={viewMode === "table"}
                      aria-label="Full-width table audit view"
                      className={`px-2.5 sm:px-3 min-h-9 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                        viewMode === "table"
                          ? "bg-white text-[var(--accent-ink)] shadow-xs border border-[var(--border-subtle)]"
                          : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                      }`}
                    >
                      <Table2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Table</span>
                    </button>
                  </div>

                  {/* Mobile Filters Drawer Toggle */}
                  <button
                    type="button"
                    onClick={() => setMobileFiltersOpen((v) => !v)}
                    aria-expanded={mobileFiltersOpen}
                    className={`btn-tactile sm:hidden px-3 min-h-10 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                      mobileFiltersOpen || activeMobileFilterCount > 0
                        ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-primary)]"
                    }`}
                  >
                    <SlidersHorizontal
                      className="w-3.5 h-3.5"
                      aria-hidden="true"
                    />
                    <span>Filters</span>
                    {activeMobileFilterCount > 0 && (
                      <span className="px-1.5 py-0.2 rounded-full bg-[var(--accent)] text-white text-[10px] leading-tight">
                        {activeMobileFilterCount}
                      </span>
                    )}
                  </button>
                </div>
              </div>

              {/* Row 2: Type Tabs & Dropdown Filters */}
              <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2.5">
                <div
                  role="group"
                  aria-label="Filter by receipt type"
                  className="grid grid-cols-3 sm:inline-flex w-full sm:w-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5 shrink-0"
                >
                  {(
                    [
                      { id: "all", label: "All" },
                      { id: "collector", label: "Cash Receipt" },
                      { id: "loan", label: "Online Payment" },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setReceiptType(tab.id)}
                      aria-pressed={receiptType === tab.id}
                      className={`px-1.5 sm:px-3 min-h-9 sm:min-h-8 rounded-md text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap inline-flex items-center justify-center text-center ${
                        receiptType === tab.id
                          ? "bg-white text-[var(--accent-ink)] shadow-xs border border-[var(--border-subtle)]"
                          : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div
                  className={`${
                    mobileFiltersOpen
                      ? "motion-enter grid pt-2.5 border-t border-[var(--border-subtle)]"
                      : "hidden sm:flex"
                  } w-full sm:w-auto sm:pt-0 sm:border-t-0 grid-cols-2 sm:flex-wrap items-center gap-2`}
                >
                  {user.role === "admin" && companyUsers && (
                    <div className="min-w-0">
                      <label
                        htmlFor="filter-uploaded-by"
                        className="visually-hidden"
                      >
                        Filter by login user
                      </label>
                      <select
                        id="filter-uploaded-by"
                        value={uploadedByFilter}
                        onChange={(e) => setUploadedByFilter(e.target.value)}
                        className="w-full sm:w-auto min-h-10 sm:min-h-9 sm:max-w-[180px] px-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-xs font-semibold text-[var(--ink-primary)] cursor-pointer truncate"
                      >
                        <option value="">All Users</option>
                        {companyUsers.map((u) => (
                          <option key={u._id} value={u._id}>
                            {u.displayName} (@{u.username})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="min-w-0">
                    <label
                      htmlFor="filter-collection-mode"
                      className="visually-hidden"
                    >
                      Filter by collection mode
                    </label>
                    <select
                      id="filter-collection-mode"
                      value={collectionModeFilter}
                      onChange={(e) => setCollectionModeFilter(e.target.value)}
                      className="w-full sm:w-auto min-h-10 sm:min-h-9 sm:max-w-[200px] px-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-xs font-semibold text-[var(--ink-primary)] cursor-pointer truncate"
                    >
                      <option value="">All Modes</option>
                      {COLLECTION_MODE_OPTIONS.map((mode) => (
                        <option key={mode} value={mode}>
                          {mode}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Sort Dropdown */}
                  <div
                    className={`relative min-w-0 ${
                      user.role === "admin" && companyUsers
                        ? "col-span-2 sm:col-span-1"
                        : ""
                    }`}
                  >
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
                      onChange={(e) =>
                        setSortOrder(e.target.value as SortOrder)
                      }
                      className="w-full sm:w-auto min-h-10 sm:min-h-9 pl-8 pr-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-xs font-semibold text-[var(--ink-primary)] cursor-pointer"
                    >
                      <option value="newest">Newest First</option>
                      <option value="oldest">Oldest First</option>
                      <option value="amount-desc">Highest Amount</option>
                      <option value="amount-asc">Lowest Amount</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Compact Date & Time Preset Strip (Custom Pickers Revealed On Demand) */}
              <div
                className={`${
                  mobileFiltersOpen ? "motion-enter flex" : "hidden sm:flex"
                } flex-wrap items-center justify-between gap-3 pt-2.5 border-t border-[var(--border-subtle)]`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-[var(--ink-secondary)] inline-flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                    Basis:
                  </span>
                  <div
                    role="group"
                    aria-label="Date and sort basis"
                    className="inline-flex rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5 text-[11px] font-semibold"
                  >
                    <button
                      type="button"
                      onClick={() => setDateField("upload")}
                      aria-pressed={dateField === "upload"}
                      className={`px-2 py-1 rounded cursor-pointer ${
                        dateField === "upload"
                          ? "bg-white text-[var(--accent-ink)] shadow-xs"
                          : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                      }`}
                    >
                      Upload Time
                    </button>
                    <button
                      type="button"
                      onClick={() => setDateField("receipt")}
                      aria-pressed={dateField === "receipt"}
                      className={`px-2 py-1 rounded cursor-pointer ${
                        dateField === "receipt"
                          ? "bg-white text-[var(--accent-ink)] shadow-xs"
                          : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                      }`}
                    >
                      Receipt Time
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pl-1">
                    {(
                      [
                        { id: "all", label: "All Dates" },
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

                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-[var(--ink-secondary)] inline-flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                    Window:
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

                  <button
                    type="button"
                    onClick={() => setCustomRangeOpen((v) => !v)}
                    aria-expanded={showCustomRangeInputs}
                    className={`px-2.5 min-h-8 rounded-md text-[11px] font-semibold border cursor-pointer ${
                      showCustomRangeInputs
                        ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                        : "border-[var(--border-subtle)] bg-white text-[var(--ink-secondary)] hover:bg-[var(--bg-canvas)]"
                    }`}
                  >
                    Custom Range
                  </button>

                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={resetAllFilters}
                      className="inline-flex items-center gap-1 px-2 min-h-8 text-xs font-semibold text-[var(--accent)] hover:underline cursor-pointer"
                    >
                      <FilterX className="w-3.5 h-3.5" aria-hidden="true" />
                      Reset
                    </button>
                  )}
                </div>
              </div>

              {/* On-Demand Custom Date/Time Inputs */}
              {showCustomRangeInputs && (
                <div className="motion-enter grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-2.5 border-t border-[var(--border-subtle)]">
                  <div>
                    <label
                      htmlFor="filter-date-from"
                      className="block text-[11px] text-[var(--ink-muted)] mb-1"
                    >
                      From {dateField === "upload" ? "Upload" : "Receipt"} Date
                    </label>
                    <input
                      id="filter-date-from"
                      type="date"
                      value={dateFrom}
                      onChange={(e) => {
                        setDatePreset("custom");
                        setDateFrom(e.target.value);
                      }}
                      className="field-input text-base sm:text-xs min-h-10 sm:min-h-9 py-1 font-mono-tabular"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="filter-date-to"
                      className="block text-[11px] text-[var(--ink-muted)] mb-1"
                    >
                      To {dateField === "upload" ? "Upload" : "Receipt"} Date
                    </label>
                    <input
                      id="filter-date-to"
                      type="date"
                      value={dateTo}
                      onChange={(e) => {
                        setDatePreset("custom");
                        setDateTo(e.target.value);
                      }}
                      className="field-input text-base sm:text-xs min-h-10 sm:min-h-9 py-1 font-mono-tabular"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="filter-time-from"
                      className="block text-[11px] text-[var(--ink-muted)] mb-1"
                    >
                      From {dateField === "upload" ? "Upload" : "Receipt"} Time
                    </label>
                    <input
                      id="filter-time-from"
                      type="time"
                      value={timeFrom}
                      onChange={(e) => {
                        setTimePreset("custom");
                        setTimeFrom(e.target.value);
                      }}
                      className="field-input text-base sm:text-xs min-h-10 sm:min-h-9 py-1 font-mono-tabular"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="filter-time-to"
                      className="block text-[11px] text-[var(--ink-muted)] mb-1"
                    >
                      To {dateField === "upload" ? "Upload" : "Receipt"} Time
                    </label>
                    <input
                      id="filter-time-to"
                      type="time"
                      value={timeTo}
                      onChange={(e) => {
                        setTimePreset("custom");
                        setTimeTo(e.target.value);
                      }}
                      className="field-input text-base sm:text-xs min-h-10 sm:min-h-9 py-1 font-mono-tabular"
                    />
                  </div>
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
                <div className="motion-enter bg-white border border-[var(--border-subtle)] rounded-2xl p-8 sm:p-10 text-center space-y-3">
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
                      : "Upload your first Cash Receipt or Online Payment image to extract and store its details."}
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
                /* Full-Width Audit Table View */
                <div className="motion-enter sm:bg-white sm:border sm:border-[var(--border-subtle)] sm:rounded-2xl overflow-hidden">
                  <div
                    tabIndex={0}
                    role="region"
                    aria-labelledby="receipt-table-caption"
                    className="table-wrapper"
                  >
                    <table className="ledger-table text-left">
                      <caption
                        id="receipt-table-caption"
                        className="visually-hidden"
                      >
                        WMS Finserv Payment Receipts Ledger
                      </caption>
                      <thead>
                        <tr className="border-b border-[var(--border-subtle)] text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-secondary)]">
                          <th
                            scope="col"
                            className="px-3 py-3 whitespace-nowrap"
                          >
                            SL
                          </th>
                          <th
                            scope="col"
                            className="px-3 py-3 whitespace-nowrap"
                          >
                            Customer
                          </th>
                          <th
                            scope="col"
                            className="px-3 py-3 whitespace-nowrap"
                          >
                            Employee / User
                          </th>
                          <th
                            scope="col"
                            className="px-3 py-3 whitespace-nowrap"
                          >
                            LAN / Acc
                          </th>
                          <th
                            scope="col"
                            className="px-3 py-3 whitespace-nowrap"
                          >
                            Receipt / UTR
                          </th>
                          <th
                            scope="col"
                            className="px-3 py-3 whitespace-nowrap"
                          >
                            Upload Date &amp; Time
                          </th>
                          <th
                            scope="col"
                            className="px-3 py-3 whitespace-nowrap"
                          >
                            Receipt Date &amp; Time
                          </th>
                          <th
                            scope="col"
                            className="px-3 py-3 whitespace-nowrap"
                          >
                            Collection Type &amp; Mode
                          </th>
                          <th
                            scope="col"
                            className="px-3 py-3 whitespace-nowrap text-right"
                          >
                            Bill Amount
                          </th>
                          {user.role === "admin" && (
                            <th
                              scope="col"
                              className="px-3 py-3 whitespace-nowrap text-center"
                            >
                              Main DB
                            </th>
                          )}
                          <th
                            scope="col"
                            className="px-3 py-3 whitespace-nowrap text-right"
                          >
                            Receipt
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-subtle)] text-sm">
                        {sortedItems.map((item, idx) => {
                          const isCollector = item.receiptType === "collector";
                          const lan = isCollector
                            ? item.accountNo ?? "—"
                            : item.loanNo ?? "—";
                          const refNo = isCollector
                            ? item.receiptNo ?? "—"
                            : item.utr ?? "—";
                          return (
                            <tr
                              key={item._id}
                              onClick={() => setModalReceipt(item)}
                              className="hover:bg-[#F8FAFD] transition-colors cursor-pointer"
                            >
                              <td
                                data-label="SL No"
                                className="px-3 py-3 font-mono-tabular text-xs text-[var(--ink-muted)] whitespace-nowrap"
                              >
                                {idx + 1}
                              </td>
                              <th
                                scope="row"
                                className="px-3 py-3 font-semibold text-[var(--ink-primary)]"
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
                                  <div className="min-w-0">
                                    <span className="truncate block">
                                      {item.customerName}
                                    </span>
                                    <span
                                      className={`inline-flex items-center px-1.5 py-0.2 rounded text-[9px] font-bold uppercase tracking-wide ${
                                        isCollector
                                          ? "bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                                          : "bg-[var(--loan-bg)] text-[var(--loan-ink)]"
                                      }`}
                                    >
                                      {isCollector ? "Cash Receipt" : "Online Payment"}
                                    </span>
                                  </div>
                                </div>
                              </th>
                              <td
                                data-label="Employee"
                                className="px-3 py-3 text-xs text-[var(--ink-secondary)] whitespace-nowrap"
                              >
                                <div>
                                  <div className="font-semibold text-[var(--ink-primary)]">
                                    {item.uploadedByName}
                                  </div>
                                  <div className="font-mono-tabular text-[11px] text-[var(--ink-muted)]">
                                    @{item.uploadedByUsername}
                                  </div>
                                </div>
                              </td>
                              <td
                                data-label="LAN"
                                className="px-3 py-3 font-mono-tabular text-xs text-[var(--ink-secondary)] whitespace-nowrap"
                              >
                                {lan}
                              </td>
                              <td
                                data-label="Receipt / UTR"
                                className="px-3 py-3 font-mono-tabular text-xs text-[var(--ink-secondary)] whitespace-nowrap"
                              >
                                {refNo}
                              </td>
                              <td
                                data-label="Upload Time"
                                className="px-3 py-3 font-mono-tabular text-xs text-[var(--ink-primary)] whitespace-nowrap"
                              >
                                <div>
                                  <div className="font-semibold">
                                    {item.uploadDateDisplay}
                                  </div>
                                  <div className="text-[11px] text-[var(--ink-muted)]">
                                    {item.uploadTimeDisplay}
                                  </div>
                                </div>
                              </td>
                              <td
                                data-label="Receipt Time"
                                className="px-3 py-3 font-mono-tabular text-xs text-[var(--ink-secondary)] whitespace-nowrap"
                              >
                                <div>
                                  <div>{item.receiptDateDisplay}</div>
                                  <div className="text-[11px] text-[var(--ink-muted)]">
                                    {item.receiptTimeDisplay}
                                  </div>
                                </div>
                              </td>
                              <td
                                data-label="Collection Type & Mode"
                                className="px-3 py-3 text-xs text-[var(--ink-secondary)]"
                              >
                                <div>
                                  <div className="font-semibold text-[var(--ink-primary)]">
                                    {item.collectionType || "—"}
                                  </div>
                                  <div className="text-[11px] text-[var(--ink-muted)]">
                                    {item.collectionMode || "—"}
                                  </div>
                                </div>
                              </td>
                              <td
                                data-label="Bill Amount"
                                className="px-3 py-3 font-mono-tabular font-semibold text-[var(--ink-primary)] sm:text-right whitespace-nowrap"
                              >
                                ₹{item.amountFormatted}
                              </td>
                              {user.role === "admin" && (
                                <td
                                  data-label="Main DB Flag"
                                  className="px-3 py-3 sm:text-center whitespace-nowrap"
                                >
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void setMainDbFlagMutation({
                                        token,
                                        receiptId: item._id,
                                        mainDbFlag: !item.mainDbFlag,
                                      });
                                    }}
                                    className={`px-2.5 min-h-7 rounded-md border text-[11px] font-bold cursor-pointer ${
                                      item.mainDbFlag
                                        ? "border-emerald-200 bg-[var(--stamp-bg)] text-[var(--stamp-ink)]"
                                        : "border-[var(--border-subtle)] bg-white text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                                    }`}
                                  >
                                    {item.mainDbFlag ? "Yes" : "No"}
                                  </button>
                                </td>
                              )}
                              <td
                                data-label="Receipt"
                                className="px-3 py-3 sm:text-right whitespace-nowrap"
                              >
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setModalReceipt(item);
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
                  <div className="px-4 py-2.5 bg-[var(--bg-subtle)] border-t border-[var(--border-subtle)] flex items-center justify-between text-xs font-mono-tabular">
                    <span className="text-[var(--ink-secondary)]">
                      Showing{" "}
                      {formatCountLabel(
                        sortedItems.length,
                        "receipt",
                        "receipts"
                      )}
                    </span>
                    <span className="font-semibold text-[var(--ink-primary)]">
                      Total: {formatCurrencyINR(splitSubtotals.totalAmount)}
                    </span>
                  </div>
                </div>
              ) : sortOrder === "amount-desc" || sortOrder === "amount-asc" ? (
                /* Flat List when sorted by Amount */
                <div className="motion-enter bg-white border border-[var(--border-subtle)] rounded-2xl overflow-hidden">
                  <div className="px-4 sm:px-5 py-2.5 bg-[var(--bg-subtle)] border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-secondary)]">
                      {sortOrder === "amount-desc"
                        ? "Sorted by Highest Amount"
                        : "Sorted by Lowest Amount"}
                    </h2>
                    <span className="text-xs font-mono-tabular font-semibold text-[var(--ink-primary)]">
                      {formatCountLabel(
                        sortedItems.length,
                        "receipt",
                        "receipts"
                      )}
                    </span>
                  </div>
                  <ul className="divide-y divide-[var(--border-subtle)]">
                    {sortedItems.map((item) => (
                      <ReceiptFeedRow
                        key={item._id}
                        item={item}
                        onSelect={setModalReceipt}
                      />
                    ))}
                  </ul>
                </div>
              ) : (
                /* Full-Width Date-Grouped History Feed */
                groupedByDate.map((group) => (
                  <div
                    key={group.dateIso}
                    className="motion-enter bg-white border border-[var(--border-subtle)] rounded-2xl overflow-hidden"
                  >
                    <div className="px-4 sm:px-5 py-2.5 bg-[var(--bg-subtle)] border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
                      <h2 className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-[var(--ink-secondary)]">
                        {group.heading}
                      </h2>
                      <div className="flex items-center gap-2.5 sm:gap-3 text-xs font-mono-tabular">
                        <span className="text-[var(--ink-muted)]">
                          {formatCountLabel(
                            group.rows.length,
                            "receipt",
                            "receipts"
                          )}
                        </span>
                        <span className="font-semibold text-[var(--ink-primary)]">
                          {formatCurrencyINR(group.subtotal)}
                        </span>
                      </div>
                    </div>

                    <ul className="divide-y divide-[var(--border-subtle)]">
                      {group.rows.map((item) => (
                        <ReceiptFeedRow
                          key={item._id}
                          item={item}
                          onSelect={setModalReceipt}
                        />
                      ))}
                    </ul>
                  </div>
                ))
              )}
            </section>
          </>
        )}
          </main>
        </div>
      </div>

      {/* Mobile Sticky Bottom Action Bar (safe-area aware) */}
      <div className="sm:hidden fixed bottom-0 left-0 right-0 z-20 bg-white border-t border-[var(--border-subtle)] pt-2.5 pl-[max(1rem,env(safe-area-inset-left,0px))] pr-[max(1rem,env(safe-area-inset-right,0px))] pb-[max(0.625rem,env(safe-area-inset-bottom,0px))]">
        <button
          type="button"
          onClick={() => setUploadOpen(true)}
          className="btn-tactile w-full min-h-12 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer"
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
        receipt={activeModalReceipt}
        token={token}
        onClose={() => setModalReceipt(null)}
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
        className="group w-full text-left px-3.5 sm:px-5 py-3.5 hover:bg-[#F8FAFD] focus-visible:bg-[#F8FAFD] transition-colors flex items-start sm:items-center justify-between gap-3 sm:gap-4 cursor-pointer"
      >
        <div className="flex items-start sm:items-center gap-3 sm:gap-3.5 flex-1 min-w-0">
          <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] overflow-hidden shrink-0 flex items-center justify-center">
            {item.imageUrl ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={item.imageUrl}
                alt=""
                className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105"
              />
            ) : (
              <span className="text-xs font-bold text-[var(--ink-secondary)]">
                {getInitials(item.customerName)}
              </span>
            )}
          </div>

          <div className="flex-1 min-w-0 space-y-1">
            <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
              <span className="text-sm sm:text-[15px] font-semibold text-[var(--ink-primary)] break-words">
                {item.customerName}
              </span>
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide ${
                  isCollector
                    ? "bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                    : "bg-[var(--loan-bg)] text-[var(--loan-ink)]"
                }`}
              >
                {isCollector ? "Cash Receipt" : "Online Payment"}
              </span>
            </div>

            <p className="text-xs text-[var(--ink-secondary)] font-mono-tabular truncate">
              {isCollector ? (
                <>
                  LAN/Acc {item.accountNo} • {item.receiptNo}
                </>
              ) : (
                <>
                  LAN {item.loanNo} • UTR {item.utr}
                </>
              )}
            </p>

            {(item.collectionType || item.collectionMode) && (
              <p className="text-[11px] text-[var(--ink-secondary)] truncate">
                {item.collectionType ? `Type: ${item.collectionType}` : ""}
                {item.collectionType && item.collectionMode ? " • " : ""}
                {item.collectionMode ? `Mode: ${item.collectionMode}` : ""}
              </p>
            )}

            <p className="text-[11px] text-[var(--ink-muted)] flex items-center gap-x-2.5 gap-y-0.5 flex-wrap">
              <span className="font-mono-tabular font-semibold text-[var(--ink-primary)]">
                Uploaded {item.uploadDateDisplay}, {item.uploadTimeDisplay}
              </span>
              <span className="font-mono-tabular">
                • Receipt {item.receiptDateDisplay}, {item.receiptTimeDisplay}
              </span>
              <span className="hidden sm:inline">
                • {item.uploadedByName} (@{item.uploadedByUsername})
              </span>
            </p>
          </div>
        </div>

        <div className="text-right shrink-0 flex items-center gap-2">
          <div className="space-y-0.5">
            <p className="text-sm sm:text-base font-semibold tracking-tight font-mono-tabular text-[var(--ink-primary)]">
              ₹{item.amountFormatted}
            </p>
            <p className="text-[11px] font-semibold text-[var(--accent)] hidden sm:block">
              View details &rarr;
            </p>
          </div>
          <ChevronRight
            className="w-4 h-4 text-[var(--ink-muted)] sm:hidden transition-transform duration-150 group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        </div>
      </button>
    </li>
  );
}
