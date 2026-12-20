"use client";

import {
  BarChart3,
  CalendarCheck,
  FileSpreadsheet,
  LayoutList,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Printer,
  ReceiptText,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef } from "react";
import { getInitials } from "@/lib/dateHelpers";

export type SidebarTab = "ledger" | "activity";
export type QuickViewId = "all" | "today" | "collector" | "loan";

interface AppSidebarProps {
  user: {
    username: string;
    displayName: string;
    role: "admin" | "staff";
  };
  collapsed: boolean;
  onToggleCollapsed: () => void;
  mobileOpen: boolean;
  onMobileOpenChange: (open: boolean) => void;
  activeTab: SidebarTab;
  activeQuickView: QuickViewId | null;
  totalCount?: number;
  exportDisabled: boolean;
  exporting: boolean;
  onSelectTab: (tab: SidebarTab) => void;
  onSelectQuickView: (view: QuickViewId) => void;
  onOpenTeam: () => void;
  onExportExcel: () => void;
  onPrint: () => void;
  onSignOut: () => void;
}

export function AppSidebar({
  user,
  collapsed,
  onToggleCollapsed,
  mobileOpen,
  onMobileOpenChange,
  activeTab,
  activeQuickView,
  totalCount,
  exportDisabled,
  exporting,
  onSelectTab,
  onSelectQuickView,
  onOpenTeam,
  onExportExcel,
  onPrint,
  onSignOut,
}: AppSidebarProps) {
  const drawerRef = useRef<HTMLDialogElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  const closeMobileDrawer = useCallback(() => {
    const scroller = scrollerRef.current;
    const dialog = drawerRef.current;
    if (!dialog?.open) {
      onMobileOpenChange(false);
      return;
    }
    if (scroller) {
      scroller.scrollTo({ left: scroller.offsetWidth, behavior: "auto" });
    } else {
      dialog.close();
      onMobileOpenChange(false);
    }
  }, [onMobileOpenChange]);

  // Observe drawer sheet visibility to synchronize open/close state
  useEffect(() => {
    const dialog = drawerRef.current;
    const sheet = sheetRef.current;
    const scroller = scrollerRef.current;
    if (!dialog || !sheet || !scroller) return;

    const visibleThreshold = 1 / Math.max(window.innerWidth, 1);
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries.at(-1);
        if (!entry) return;
        if (entry.intersectionRatio < visibleThreshold && dialog.open) {
          dialog.close();
          onMobileOpenChange(false);
        } else if (entry.intersectionRatio === 1) {
          onMobileOpenChange(true);
        }
      },
      { root: dialog, threshold: [visibleThreshold, 1] }
    );
    observer.observe(sheet);

    const handleScrollFallback = () => {
      if (sheet.offsetWidth > 0) {
        const ratio = Math.max(
          0,
          Math.min(1, 1 - scroller.scrollLeft / sheet.offsetWidth)
        );
        dialog.style.setProperty("--drawer-backdrop", String(ratio));
      }
    };

    const supportsScrollTimeline =
      typeof CSS !== "undefined" &&
      CSS.supports("animation-timeline", "scroll()");
    if (!supportsScrollTimeline) {
      scroller.addEventListener("scroll", handleScrollFallback, {
        passive: true,
      });
    }

    return () => {
      observer.disconnect();
      if (!supportsScrollTimeline) {
        scroller.removeEventListener("scroll", handleScrollFallback);
      }
    };
  }, [onMobileOpenChange]);

  // Open mobile drawer smoothly when mobileOpen becomes true
  useEffect(() => {
    const dialog = drawerRef.current;
    const scroller = scrollerRef.current;
    if (!dialog || !scroller) return;

    let cancelled = false;
    async function openDrawer() {
      if (!dialog || !scroller || dialog.open) return;
      dialog.showModal();
      closeBtnRef.current?.focus({ preventScroll: true });

      if (
        typeof CSS !== "undefined" &&
        !CSS.supports("scroll-initial-target", "nearest")
      ) {
        scroller.scrollTo({ left: scroller.offsetWidth, behavior: "instant" });
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
        );
      }
      if (!cancelled) {
        scroller.scrollTo({ left: 0, behavior: "auto" });
      }
    }

    if (mobileOpen && !dialog.open) {
      void openDrawer();
    } else if (!mobileOpen && dialog.open) {
      closeMobileDrawer();
    }

    return () => {
      cancelled = true;
    };
  }, [mobileOpen, closeMobileDrawer]);

  function renderNavBody(isCompact: boolean, isMobile: boolean) {
    const runMobileAware = (fn: () => void) => {
      fn();
      if (isMobile) closeMobileDrawer();
    };

    return (
      <>
        {/* Navigation Links */}
        <div className="flex-1 overflow-y-auto overscroll-contain px-3 py-3 space-y-5">
          <nav aria-label={isMobile ? "Mobile primary" : "Primary"}>
            {!isCompact && (
              <p className="px-2.5 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                Workspace
              </p>
            )}
            <ul className="space-y-1">
              <li>
                <button
                  type="button"
                  onClick={() => runMobileAware(() => onSelectTab("ledger"))}
                  aria-current={activeTab === "ledger" ? "page" : undefined}
                  title={isCompact ? "Receipts Ledger" : undefined}
                  aria-label={isCompact ? "Receipts Ledger" : undefined}
                  className={`sidebar-link cursor-pointer ${
                    isCompact ? "justify-center px-0" : "justify-between"
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5 min-w-0">
                    <LayoutList
                      className="w-4 h-4 shrink-0"
                      aria-hidden="true"
                    />
                    {!isCompact && (
                      <span className="truncate">Receipts Ledger</span>
                    )}
                  </span>
                  {!isCompact && totalCount !== undefined && (
                    <span className="px-1.5 py-0.5 rounded-full bg-white border border-[var(--border-subtle)] text-[10px] font-mono-tabular text-[var(--ink-secondary)]">
                      {totalCount}
                    </span>
                  )}
                </button>
              </li>

              {user.role === "admin" && (
                <li>
                  <button
                    type="button"
                    onClick={() =>
                      runMobileAware(() => onSelectTab("activity"))
                    }
                    aria-current={
                      activeTab === "activity" ? "page" : undefined
                    }
                    title={isCompact ? "User Activity" : undefined}
                    aria-label={isCompact ? "User Activity" : undefined}
                    className={`sidebar-link cursor-pointer ${
                      isCompact ? "justify-center px-0" : ""
                    }`}
                  >
                    <BarChart3
                      className="w-4 h-4 shrink-0"
                      aria-hidden="true"
                    />
                    {!isCompact && (
                      <span className="truncate">User Activity</span>
                    )}
                  </button>
                </li>
              )}
            </ul>
          </nav>

          {/* Quick Views */}
          <div>
            {!isCompact && (
              <p className="px-2.5 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                Quick Views
              </p>
            )}
            <ul className="space-y-1">
              {(
                [
                  {
                    id: "all" as const,
                    label: "All Receipts",
                    icon: ReceiptText,
                  },
                  {
                    id: "today" as const,
                    label: "Today's Uploads",
                    icon: CalendarCheck,
                  },
                  {
                    id: "collector" as const,
                    label: "Cash Receipts",
                    icon: Wallet,
                  },
                  {
                    id: "loan" as const,
                    label: "Online Payments",
                    icon: ReceiptText,
                  },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const isActive =
                  activeTab === "ledger" && activeQuickView === item.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() =>
                        runMobileAware(() => onSelectQuickView(item.id))
                      }
                      title={isCompact ? item.label : undefined}
                      aria-label={isCompact ? item.label : undefined}
                      className={`sidebar-link cursor-pointer ${
                        isCompact ? "justify-center px-0" : ""
                      } ${
                        isActive
                          ? "bg-[var(--bg-subtle)] text-[var(--ink-primary)]"
                          : ""
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                      {!isCompact && (
                        <span className="truncate">{item.label}</span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Tools & Admin Settings */}
          <div>
            {!isCompact && (
              <p className="px-2.5 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                Tools &amp; Settings
              </p>
            )}
            <ul className="space-y-1">
              {user.role === "admin" && (
                <li>
                  <button
                    type="button"
                    onClick={() => runMobileAware(onOpenTeam)}
                    title={isCompact ? "Team & Options" : undefined}
                    aria-label={isCompact ? "Team & Options" : undefined}
                    className={`sidebar-link cursor-pointer ${
                      isCompact ? "justify-center px-0" : ""
                    }`}
                  >
                    <Users className="w-4 h-4 shrink-0" aria-hidden="true" />
                    {!isCompact && (
                      <span className="truncate">Team &amp; Options</span>
                    )}
                  </button>
                </li>
              )}

              <li>
                <button
                  type="button"
                  onClick={() => runMobileAware(onExportExcel)}
                  disabled={exportDisabled || exporting}
                  title={isCompact ? "Export Excel (.xlsx)" : undefined}
                  aria-label={isCompact ? "Export Excel" : undefined}
                  className={`sidebar-link disabled:opacity-40 cursor-pointer ${
                    isCompact ? "justify-center px-0" : ""
                  }`}
                >
                  <FileSpreadsheet
                    className="w-4 h-4 shrink-0 text-[var(--stamp-ink)]"
                    aria-hidden="true"
                  />
                  {!isCompact && (
                    <span className="truncate">
                      {exporting ? "Exporting..." : "Export Excel"}
                    </span>
                  )}
                </button>
              </li>

              <li>
                <button
                  type="button"
                  onClick={() => runMobileAware(onPrint)}
                  disabled={exportDisabled}
                  title={isCompact ? "Print Ledger" : undefined}
                  aria-label={isCompact ? "Print Ledger" : undefined}
                  className={`sidebar-link disabled:opacity-40 cursor-pointer ${
                    isCompact ? "justify-center px-0" : ""
                  }`}
                >
                  <Printer className="w-4 h-4 shrink-0" aria-hidden="true" />
                  {!isCompact && <span className="truncate">Print</span>}
                </button>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom User Profile & Sign Out */}
        <div className="p-3 border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70">
          <div
            className={`flex items-center gap-2.5 ${
              isCompact ? "flex-col" : "justify-between"
            }`}
          >
            <div
              className={`flex items-center gap-2.5 min-w-0 ${
                isCompact ? "justify-center" : ""
              }`}
              title={
                isCompact ? `${user.displayName} (@${user.username})` : undefined
              }
            >
              <div className="w-9 h-9 rounded-full bg-[var(--accent-soft)] border border-blue-200 text-[var(--accent-ink)] text-xs font-bold flex items-center justify-center shrink-0">
                {getInitials(user.displayName)}
              </div>
              {!isCompact && (
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[var(--ink-primary)] truncate">
                    {user.displayName}
                  </p>
                  <p className="text-[11px] font-mono-tabular text-[var(--ink-muted)] truncate">
                    @{user.username} •{" "}
                    <span className="uppercase">{user.role}</span>
                  </p>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => runMobileAware(onSignOut)}
              aria-label="Sign out"
              title="Sign out"
              className="min-w-9 min-h-9 px-2 rounded-lg border border-[var(--border-subtle)] bg-white hover:bg-[var(--danger-bg)] text-[var(--ink-secondary)] hover:text-[var(--danger)] inline-flex items-center justify-center shrink-0 cursor-pointer"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      {/* Desktop Persistent Fixed Collapsible Sidebar */}
      <aside
        aria-label="Sidebar navigation"
        className={`hidden lg:flex flex-col fixed top-1 bottom-0 left-0 z-20 bg-white border-r border-[var(--border-subtle)] will-change-[width] transform-gpu transition-[width] duration-200 ${
          collapsed ? "w-[74px]" : "w-64"
        }`}
      >
        <div
          className={`px-3 py-3 border-b border-[var(--border-subtle)] flex items-center ${
            collapsed ? "justify-center" : "justify-between gap-2"
          }`}
        >
          {!collapsed && (
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-white border border-[var(--border-subtle)] p-1 shrink-0 flex items-center justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/wms-finserv-logo.jpg"
                  alt="WMS Finserv"
                  width={32}
                  height={32}
                  className="w-full h-full object-contain"
                />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-semibold tracking-tight text-[var(--ink-primary)] truncate">
                    WMS Finserv
                  </span>
                  <span className="w-2 h-2 rounded-full bg-emerald-600 shrink-0" />
                </div>
                <p className="text-[10px] font-medium text-[var(--ink-muted)] truncate">
                  {user.role === "admin" ? "Admin Portal" : "Staff Portal"}
                </p>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={onToggleCollapsed}
            aria-expanded={!collapsed}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="min-w-9 min-h-9 rounded-lg border border-[var(--border-subtle)] bg-white hover:bg-[var(--bg-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] inline-flex items-center justify-center shrink-0 cursor-pointer"
          >
            {collapsed ? (
              <PanelLeftOpen className="w-4 h-4" aria-hidden="true" />
            ) : (
              <PanelLeftClose className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        </div>

        {renderNavBody(collapsed, false)}
      </aside>

      {/* Mobile Swipeable Navigation Drawer (< lg) */}
      <dialog
        ref={drawerRef}
        id="mobile-sidebar-drawer"
        aria-label="Navigation drawer"
        onClick={(e) => {
          if (sheetRef.current && !sheetRef.current.contains(e.target as Node)) {
            closeMobileDrawer();
          }
        }}
        onCancel={(e) => {
          if (e.cancelable) {
            e.preventDefault();
            closeMobileDrawer();
          }
        }}
        className="Drawer lg:hidden"
      >
        <div ref={scrollerRef} className="Drawer-scroller">
          <div ref={sheetRef as React.RefObject<HTMLDivElement>} className="Drawer-sheet">
            <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-white border border-[var(--border-subtle)] p-1 shrink-0 flex items-center justify-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/wms-finserv-logo.jpg"
                    alt="WMS Finserv"
                    width={32}
                    height={32}
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold tracking-tight text-[var(--ink-primary)] truncate">
                    WMS Finserv
                  </p>
                  <p className="text-[11px] text-[var(--ink-muted)] truncate">
                    {user.role === "admin" ? "Admin Portal" : "Staff Portal"}
                  </p>
                </div>
              </div>

              <button
                ref={closeBtnRef}
                type="button"
                onClick={closeMobileDrawer}
                aria-label="Close navigation menu"
                className="min-w-10 min-h-10 rounded-lg border border-[var(--border-subtle)] bg-white hover:bg-[var(--bg-subtle)] text-[var(--ink-secondary)] inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {renderNavBody(false, true)}
          </div>
        </div>
      </dialog>
    </>
  );
}
