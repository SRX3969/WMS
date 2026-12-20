"use client";

import { useMutation, useQuery } from "convex/react";
import {
  ArrowLeft,
  ChevronRight,
  FileSpreadsheet,
  Search,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { CSSProperties, useMemo, useState } from "react";
import { api } from "../../convex/_generated/api";
import { Id } from "../../convex/_generated/dataModel";
import { formatCurrencyINR, formatTodayISO, getInitials } from "@/lib/dateHelpers";
import { exportReceiptsToExcel } from "@/lib/exportExcel";
import { ReceiptWithUrl } from "./ReceiptDetailDialog";

interface AdminUserActivityViewProps {
  token: string;
  onSelectReceipt: (receipt: ReceiptWithUrl) => void;
}

export function AdminUserActivityView({
  token,
  onSelectReceipt,
}: AdminUserActivityViewProps) {
  const todayIso = useMemo(() => formatTodayISO(), []);
  const summaryRows = useQuery(api.receipts.getUserActivitySummary, {
    token,
    todayIso,
  });

  const [selectedUserId, setSelectedUserId] = useState<Id<"users"> | null>(
    null
  );
  const [userSearch, setUserSearch] = useState("");
  const [detailSearch, setDetailSearch] = useState("");
  const [exporting, setExporting] = useState(false);

  const setMainDbFlagMutation = useMutation(api.receipts.setMainDbFlag);

  const selectedUser = useMemo(
    () => summaryRows?.find((u) => u._id === selectedUserId) ?? null,
    [summaryRows, selectedUserId]
  );

  const selectedUserReceipts = useQuery(
    api.receipts.listReceipts,
    selectedUserId
      ? {
          token,
          uploadedByFilter: selectedUserId,
          searchQuery: detailSearch.trim() || undefined,
        }
      : "skip"
  );

  const filteredUsers = useMemo(() => {
    const rows = summaryRows ?? [];
    const q = userSearch.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (u) =>
        u.displayName.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        u.employeeId.toLowerCase().includes(q)
    );
  }, [summaryRows, userSearch]);

  const totals = useMemo(() => {
    const rows = summaryRows ?? [];
    let activeUsers = 0;
    let todayCount = 0;
    let todayAmount = 0;
    let totalCount = 0;
    let totalAmount = 0;
    let pendingMainDb = 0;
    for (const r of rows) {
      if (r.active) activeUsers++;
      todayCount += r.todayCount;
      todayAmount += r.todayAmount;
      totalCount += r.totalCount;
      totalAmount += r.totalAmount;
      pendingMainDb += r.mainDbPendingCount;
    }
    return {
      activeUsers,
      totalUsers: rows.length,
      todayCount,
      todayAmount,
      totalCount,
      totalAmount,
      pendingMainDb,
    };
  }, [summaryRows]);

  async function handleExportUserExcel() {
    if (!selectedUserReceipts?.items.length || exporting) return;
    setExporting(true);
    try {
      const safeUser = (selectedUser?.username || "user").replace(
        /[^a-z0-9_-]/gi,
        "-"
      );
      await exportReceiptsToExcel(
        selectedUserReceipts.items,
        `wms-${safeUser}-uploads`
      );
    } finally {
      setExporting(false);
    }
  }

  if (selectedUserId && selectedUser) {
    const items = selectedUserReceipts?.items ?? [];
    return (
      <div className="space-y-4 sm:space-y-5">
        <div className="motion-enter bg-white border border-[var(--border-subtle)] rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => {
                  setSelectedUserId(null);
                  setDetailSearch("");
                }}
                className="px-3 min-h-10 rounded-lg border border-[var(--border-strong)] bg-white hover:bg-[var(--bg-subtle)] text-xs font-semibold text-[var(--ink-primary)] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                All Users
              </button>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-base sm:text-lg font-semibold tracking-tight text-[var(--ink-primary)] truncate">
                    {selectedUser.displayName}
                  </h2>
                  <span className="text-xs font-mono-tabular text-[var(--ink-muted)]">
                    @{selectedUser.username}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                      selectedUser.role === "admin"
                        ? "bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                        : "bg-[var(--bg-subtle)] text-[var(--ink-secondary)]"
                    }`}
                  >
                    {selectedUser.role}
                  </span>
                </div>
                <p className="text-xs text-[var(--ink-muted)] mt-0.5">
                  {selectedUser.totalCount} total uploads •{" "}
                  {formatCurrencyINR(selectedUser.totalAmount)} •{" "}
                  {selectedUser.todayCount} uploaded today
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <label htmlFor="switch-activity-user" className="visually-hidden">
                Switch user
              </label>
              <select
                id="switch-activity-user"
                value={selectedUserId}
                onChange={(e) => {
                  setSelectedUserId(e.target.value as Id<"users">);
                  setDetailSearch("");
                }}
                className="flex-1 sm:flex-initial min-w-0 min-h-10 px-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-xs font-semibold text-[var(--ink-primary)] truncate"
              >
                {(summaryRows ?? []).map((u) => (
                  <option key={u._id} value={u._id}>
                    {u.displayName} (@{u.username})
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={handleExportUserExcel}
                disabled={items.length === 0 || exporting}
                className="px-3.5 min-h-10 rounded-lg border border-[var(--border-strong)] bg-white hover:bg-[var(--bg-subtle)] disabled:opacity-40 text-xs font-semibold text-[var(--ink-primary)] inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                {exporting ? "Exporting..." : "Export Excel"}
              </button>
            </div>
          </div>

          <div className="relative">
            <label htmlFor="user-detail-search" className="visually-hidden">
              Search this user&apos;s uploaded receipts
            </label>
            <Search
              className="w-4 h-4 text-[var(--ink-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="user-detail-search"
              type="search"
              value={detailSearch}
              onChange={(e) => setDetailSearch(e.target.value)}
              placeholder={`Filter ${selectedUser.displayName}'s uploads...`}
              className="field-input min-h-10 py-1.5 pl-10 pr-10 text-base sm:text-sm"
            />
            {detailSearch && (
              <button
                type="button"
                onClick={() => setDetailSearch("")}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 min-w-8 min-h-8 inline-flex items-center justify-center rounded-md text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <div className="motion-enter sm:bg-white sm:border sm:border-[var(--border-subtle)] sm:rounded-2xl overflow-hidden">
          {selectedUserReceipts === undefined ? (
            <div className="p-6 space-y-3 animate-pulse">
              <div className="h-4 w-48 bg-[var(--bg-subtle)] rounded" />
              <div className="h-12 w-full bg-[var(--bg-subtle)] rounded" />
            </div>
          ) : items.length === 0 ? (
            <div className="p-8 text-center text-sm text-[var(--ink-muted)]">
              No uploaded receipts found for {selectedUser.displayName}.
            </div>
          ) : (
            <div
              tabIndex={0}
              role="region"
              aria-label={`Receipts uploaded by ${selectedUser.displayName}`}
              className="table-wrapper"
            >
              <table className="ledger-table text-left">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-secondary)]">
                    <th scope="col" className="px-3 py-3 whitespace-nowrap">
                      SL
                    </th>
                    <th scope="col" className="px-3 py-3 whitespace-nowrap">
                      Customer
                    </th>
                    <th scope="col" className="px-3 py-3 whitespace-nowrap">
                      LAN / Acc
                    </th>
                    <th scope="col" className="px-3 py-3 whitespace-nowrap">
                      Receipt / UTR
                    </th>
                    <th scope="col" className="px-3 py-3 whitespace-nowrap">
                      Collection Type &amp; Mode
                    </th>
                    <th scope="col" className="px-3 py-3 whitespace-nowrap">
                      Upload Date &amp; Time
                    </th>
                    <th scope="col" className="px-3 py-3 whitespace-nowrap">
                      Receipt Date &amp; Time
                    </th>
                    <th
                      scope="col"
                      className="px-3 py-3 whitespace-nowrap text-right"
                    >
                      Bill Amount
                    </th>
                    <th
                      scope="col"
                      className="px-3 py-3 whitespace-nowrap text-center"
                    >
                      Main DB
                    </th>
                    <th
                      scope="col"
                      className="px-3 py-3 whitespace-nowrap text-right"
                    >
                      Receipt
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)] text-sm">
                  {items.map((item, idx) => {
                    const isCollector = item.receiptType === "collector";
                    return (
                      <tr
                        key={item._id}
                        onClick={() => onSelectReceipt(item)}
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
                            <span className="truncate">{item.customerName}</span>
                          </div>
                        </th>
                        <td
                          data-label="LAN"
                          className="px-3 py-3 font-mono-tabular text-xs text-[var(--ink-secondary)] whitespace-nowrap"
                        >
                          {isCollector
                            ? item.accountNo ?? "—"
                            : item.loanNo ?? "—"}
                        </td>
                        <td
                          data-label="Receipt / UTR"
                          className="px-3 py-3 font-mono-tabular text-xs text-[var(--ink-secondary)] whitespace-nowrap"
                        >
                          {isCollector ? item.receiptNo ?? "—" : item.utr ?? "—"}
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
                          data-label="Bill Amount"
                          className="px-3 py-3 font-mono-tabular font-semibold text-[var(--ink-primary)] sm:text-right whitespace-nowrap"
                        >
                          ₹{item.amountFormatted}
                        </td>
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
                        <td
                          data-label="Receipt"
                          className="px-3 py-3 sm:text-right whitespace-nowrap"
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectReceipt(item);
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
          )}
          {items.length > 0 && selectedUserReceipts && (
            <div className="px-4 py-2.5 bg-[var(--bg-subtle)] border-t border-[var(--border-subtle)] flex items-center justify-between text-xs font-mono-tabular">
              <span className="text-[var(--ink-secondary)]">
                Showing {items.length}{" "}
                {items.length === 1 ? "receipt" : "receipts"}
              </span>
              <span className="font-bold text-[var(--ink-primary)]">
                Total: {formatCurrencyINR(selectedUserReceipts.summary.totalAmount)}
              </span>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Team Summary Strip */}
      <section
        aria-label="User activity summary"
        className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3"
      >
        <div
          style={{ "--enter-delay": "0ms" } as CSSProperties}
          className="interactive-card motion-enter bg-white border border-[var(--border-subtle)] rounded-xl p-2.5 sm:px-4 sm:py-3"
        >
          <p className="text-[11px] sm:text-xs font-medium text-[var(--ink-muted)]">
            Team Logins
          </p>
          <p className="text-[15px] sm:text-xl font-semibold tracking-tight font-mono-tabular text-[var(--ink-primary)] mt-0.5">
            {summaryRows ? `${totals.activeUsers} / ${totals.totalUsers}` : "—"}
          </p>
          <p className="text-[11px] text-[var(--ink-muted)] mt-0.5">
            Active accounts
          </p>
        </div>

        <div
          style={{ "--enter-delay": "40ms" } as CSSProperties}
          className="interactive-card motion-enter bg-white border border-[var(--border-subtle)] border-l-4 border-l-[var(--accent)] rounded-xl p-2.5 sm:px-4 sm:py-3"
        >
          <p className="text-[11px] sm:text-xs font-medium text-[var(--ink-muted)]">
            Uploaded Today
          </p>
          <p className="text-[15px] sm:text-xl font-semibold tracking-tight font-mono-tabular text-[var(--accent-ink)] mt-0.5 truncate">
            {summaryRows ? formatCurrencyINR(totals.todayAmount) : "—"}
          </p>
          <p className="text-[11px] font-mono-tabular text-[var(--ink-muted)] mt-0.5">
            {summaryRows
              ? `${totals.todayCount} ${
                  totals.todayCount === 1 ? "receipt" : "receipts"
                }`
              : "—"}
          </p>
        </div>

        <div
          style={{ "--enter-delay": "80ms" } as CSSProperties}
          className="interactive-card motion-enter bg-white border border-[var(--border-subtle)] border-l-4 border-l-[var(--loan-accent)] rounded-xl p-2.5 sm:px-4 sm:py-3"
        >
          <p className="text-[11px] sm:text-xs font-medium text-[var(--ink-muted)]">
            All-Time Logged
          </p>
          <p className="text-[15px] sm:text-xl font-semibold tracking-tight font-mono-tabular text-[var(--loan-ink)] mt-0.5 truncate">
            {summaryRows ? formatCurrencyINR(totals.totalAmount) : "—"}
          </p>
          <p className="text-[11px] font-mono-tabular text-[var(--ink-muted)] mt-0.5">
            {summaryRows
              ? `${totals.totalCount} ${
                  totals.totalCount === 1 ? "receipt" : "receipts"
                }`
              : "—"}
          </p>
        </div>

        <div
          style={{ "--enter-delay": "120ms" } as CSSProperties}
          className="interactive-card motion-enter bg-white border border-[var(--border-subtle)] rounded-xl p-2.5 sm:px-4 sm:py-3"
        >
          <p className="text-[11px] sm:text-xs font-medium text-[var(--ink-muted)]">
            Pending Main DB
          </p>
          <p className="text-[15px] sm:text-xl font-semibold tracking-tight font-mono-tabular text-[var(--ink-primary)] mt-0.5">
            {summaryRows ? totals.pendingMainDb : "—"}
          </p>
          <p className="text-[11px] text-[var(--ink-muted)] mt-0.5">
            Marked &ldquo;No&rdquo;
          </p>
        </div>
      </section>

      {/* Search Users */}
      <div className="bg-white border border-[var(--border-subtle)] rounded-2xl p-3.5 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm sm:text-base font-semibold tracking-tight text-[var(--ink-primary)] flex items-center gap-2">
            <UserCheck
              className="w-4 h-4 text-[var(--accent)]"
              aria-hidden="true"
            />
            Staff &amp; Admin Upload Activity
          </h2>
          <p className="text-xs text-[var(--ink-muted)] mt-0.5">
            Click any login user to view every receipt, image, Collection Type, and Mode they uploaded.
          </p>
        </div>
        <div className="relative w-full sm:w-72">
          <label htmlFor="activity-user-search" className="visually-hidden">
            Search login user
          </label>
          <Search
            className="w-4 h-4 text-[var(--ink-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            id="activity-user-search"
            type="search"
            value={userSearch}
            onChange={(e) => setUserSearch(e.target.value)}
            placeholder="Search user or employee..."
            className="field-input pl-10"
          />
        </div>
      </div>

      {/* Per-User Summary Table */}
      <div className="motion-enter sm:bg-white sm:border sm:border-[var(--border-subtle)] sm:rounded-2xl overflow-hidden">
        {summaryRows === undefined ? (
          <div className="p-6 space-y-3 animate-pulse">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-12 bg-[var(--bg-subtle)] rounded-lg" />
            ))}
          </div>
        ) : filteredUsers.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <Users
              className="w-7 h-7 mx-auto text-[var(--ink-muted)]"
              aria-hidden="true"
            />
            <p className="text-sm font-semibold text-[var(--ink-primary)]">
              No matching login users
            </p>
          </div>
        ) : (
          <div
            tabIndex={0}
            role="region"
            aria-label="Per-user upload activity summary"
            className="table-wrapper"
          >
            <table className="ledger-table text-left">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[11px] font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                  <th scope="col" className="px-4 py-3 whitespace-nowrap">
                    Employee / User
                  </th>
                  <th scope="col" className="px-4 py-3 whitespace-nowrap">
                    Role &amp; Status
                  </th>
                  <th scope="col" className="px-4 py-3 whitespace-nowrap">
                    Today
                  </th>
                  <th scope="col" className="px-4 py-3 whitespace-nowrap">
                    Total Uploads
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-3 whitespace-nowrap text-right"
                  >
                    Total Amount
                  </th>
                  <th scope="col" className="px-4 py-3 whitespace-nowrap">
                    Main DB
                  </th>
                  <th scope="col" className="px-4 py-3 whitespace-nowrap">
                    Last Upload
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-3 whitespace-nowrap text-right"
                  >
                    Details
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] text-sm">
                {filteredUsers.map((u) => (
                  <tr
                    key={u._id}
                    onClick={() => setSelectedUserId(u._id)}
                    className="hover:bg-[#F8FAFD] transition-colors cursor-pointer"
                  >
                    <th
                      scope="row"
                      className="px-4 py-3 font-semibold text-[var(--ink-primary)]"
                    >
                      <div>{u.displayName}</div>
                      <div className="text-xs font-normal font-mono-tabular text-[var(--ink-muted)]">
                        @{u.username}
                        {u.employeeId ? ` • ${u.employeeId}` : ""}
                      </div>
                    </th>
                    <td data-label="Role" className="px-4 py-3 whitespace-nowrap">
                      <div className="flex items-center justify-end sm:justify-start gap-1.5 flex-wrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            u.role === "admin"
                              ? "bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                              : "bg-[var(--bg-subtle)] text-[var(--ink-secondary)]"
                          }`}
                        >
                          {u.role}
                        </span>
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold ${
                            u.active
                              ? "bg-[var(--stamp-bg)] text-[var(--stamp-ink)]"
                              : "bg-[var(--danger-bg)] text-[var(--danger)]"
                          }`}
                        >
                          {u.active ? "Active" : "Disabled"}
                        </span>
                      </div>
                    </td>
                    <td
                      data-label="Today"
                      className="px-4 py-3 font-mono-tabular text-xs whitespace-nowrap"
                    >
                      <div>
                        <div className="font-bold text-[var(--ink-primary)]">
                          {u.todayCount} {u.todayCount === 1 ? "entry" : "entries"}
                        </div>
                        <div className="text-[11px] text-[var(--ink-muted)]">
                          {formatCurrencyINR(u.todayAmount)}
                        </div>
                      </div>
                    </td>
                    <td
                      data-label="Total Uploads"
                      className="px-4 py-3 font-mono-tabular text-xs whitespace-nowrap"
                    >
                      <div>
                        <div className="font-bold text-[var(--ink-primary)]">
                          {u.totalCount} total
                        </div>
                        <div className="text-[11px] text-[var(--ink-muted)]">
                          {u.collectorCount} Cash • {u.loanCount} Online
                        </div>
                      </div>
                    </td>
                    <td
                      data-label="Total Amount"
                      className="px-4 py-3 font-mono-tabular font-semibold text-[var(--ink-primary)] sm:text-right whitespace-nowrap"
                    >
                      {formatCurrencyINR(u.totalAmount)}
                    </td>
                    <td
                      data-label="Main DB"
                      className="px-4 py-3 font-mono-tabular text-xs whitespace-nowrap"
                    >
                      <div>
                        <span className="text-[var(--stamp-ink)] font-semibold">
                          {u.mainDbYesCount} Yes
                        </span>{" "}
                        /{" "}
                        <span className="text-[var(--ink-muted)]">
                          {u.mainDbPendingCount} No
                        </span>
                      </div>
                    </td>
                    <td
                      data-label="Last Upload"
                      className="px-4 py-3 font-mono-tabular text-xs text-[var(--ink-secondary)] whitespace-nowrap"
                    >
                      {u.lastUploadAt ? (
                        <div>
                          <div>{u.lastUploadDateDisplay}</div>
                          <div className="text-[11px] text-[var(--ink-muted)]">
                            {u.lastUploadTimeDisplay}
                          </div>
                        </div>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td
                      data-label="Details"
                      className="px-4 py-3 sm:text-right whitespace-nowrap"
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedUserId(u._id);
                        }}
                        className="text-xs font-semibold text-[var(--accent)] hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        View Uploads
                        <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
