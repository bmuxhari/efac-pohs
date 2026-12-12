/* The frame every admin page sits in: the side menu, the page title row, then the page itself. */
import { useEffect, useState, type ReactNode } from "react";
import { Bell, Menu, Search } from "lucide-react";
import { AdminSidebar, BrandLogo, type AdminPageKey } from "./AdminSidebar";
import { PageHeaderActionsSpot } from "./PageHeaderActions";
import type { StaffMember } from "../supabase/useAdminSession";
import styles from "./AdminLayout.module.css";

type AdminLayoutProps = {
  activePageKey: AdminPageKey;
  pageTitle: string;
  pageSubtitle: string;
  searchPlaceholder?: string; // no placeholder = this page has no search box
  searchValue?: string;
  onSearchChange?: (text: string) => void;
  children?: ReactNode;
  staffMember: StaffMember;
  onLogOut: () => void;
};

export function AdminLayout({
  activePageKey, pageTitle, pageSubtitle, searchPlaceholder, searchValue, onSearchChange, children, staffMember, onLogOut,
}: AdminLayoutProps) {
  const [isPhoneMenuOpen, setIsPhoneMenuOpen] = useState(false);
  const closePhoneMenu = () => setIsPhoneMenuOpen(false);
  const [headerActionsSpot, setHeaderActionsSpot] = useState<HTMLDivElement | null>(null); // where the page's main button goes

  // While the phone menu is open: Esc closes it and the page behind does not scroll
  useEffect(() => {
    if (!isPhoneMenuOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") setIsPhoneMenuOpen(false); };
    document.addEventListener("keydown", closeOnEscape);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", closeOnEscape);
      document.body.style.overflow = "";
    };
  }, [isPhoneMenuOpen]);

  return (
    <div className={styles["admin-layout"]}>
      <AdminSidebar activePageKey={activePageKey} isOpenOnPhone={isPhoneMenuOpen} onNavigate={closePhoneMenu} staffMember={staffMember} onLogOut={onLogOut} />
      {isPhoneMenuOpen && <div className={styles["phone-menu-backdrop"]} onClick={closePhoneMenu} aria-hidden="true" />}

      <div className={styles["admin-main-area"]}>
        <header className={styles["phone-top-bar"]}>
          <button
            type="button"
            className={styles["round-icon-button"]}
            aria-label="Open menu"
            aria-expanded={isPhoneMenuOpen}
            aria-controls="admin-sidebar"
            onClick={() => setIsPhoneMenuOpen(true)}
          >
            <Menu aria-hidden="true" strokeWidth={1.8} />
          </button>
          <a href="#/dashboard" className={styles["phone-top-bar-brand"]}>
            <span className={styles["phone-top-bar-badge"]}><BrandLogo /></span>
            Social Crust
          </a>
          <button type="button" className={styles["round-icon-button"]} aria-label="Notifications">
            <Bell aria-hidden="true" strokeWidth={1.8} />
          </button>
        </header>

        <main className={styles["admin-page"]}>
          <div className={styles["page-header"]}>
            <div className={styles["page-header-text"]}>
              <h1 className={styles["page-title"]}>{pageTitle}</h1>
              <p className={styles["page-subtitle"]}>{pageSubtitle}</p>
            </div>
            <div className={styles["page-header-tools"]}>
              {searchPlaceholder && (
                <label className={styles["header-search-box"]}>
                  <Search aria-hidden="true" strokeWidth={1.8} />
                  <span className="admin-visually-hidden">Search</span>
                  <input
                    type="search"
                    placeholder={searchPlaceholder}
                    value={searchValue ?? ""}
                    onChange={(event) => onSearchChange?.(event.target.value)}
                  />
                </label>
              )}
              <button type="button" className={`${styles["round-icon-button"]} ${styles["header-bell-button"]}`} aria-label="Notifications">
                <Bell aria-hidden="true" strokeWidth={1.8} />
              </button>
              <div ref={setHeaderActionsSpot} className={styles["page-header-actions"]} />
            </div>
          </div>
          <PageHeaderActionsSpot.Provider value={headerActionsSpot}>{children}</PageHeaderActionsSpot.Provider>
        </main>
      </div>
    </div>
  );
}
