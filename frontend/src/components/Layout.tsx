import React, { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bot,
  CheckSquare,
  ClipboardList,
  Download,
  FileText,
  Gauge,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  Shield,
  ShieldCheck,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { FloatingChatWidget } from './FloatingChatWidget';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/questionnaire', label: 'Questionnaire', icon: ClipboardList },
  { to: '/documents', label: 'Document Center', icon: FileText },
  { to: '/gaps', label: 'Gap Analysis', icon: AlertTriangle },
  { to: '/score', label: 'Readiness Score', icon: Gauge },
  { to: '/recommendations', label: 'Action Roadmap', icon: CheckSquare },
  { to: '/deal-hub', label: 'Deal & Valuation', icon: TrendingUp },
  { to: '/experts', label: 'Experts & CAs', icon: Users },
  { to: '/assistant', label: 'Clari AI', icon: Bot },
];

export const Layout: React.FC = () => {
  const { user, dashboard, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);

  const handleDownloadPdf = async () => {
    if (downloadingPdf) return;
    setDownloadingPdf(true);
    setPdfError(null);
    try {
      await api.downloadPdfReport();
    } catch (e: any) {
      setPdfError(e?.message || 'Unable to generate PDF report.');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const isAdmin = user?.role === 'admin';

  const sidebarContent = (
    <div className="flex min-h-full flex-col justify-between bg-[#2B3620] text-[#EEF2E8]">
      <div>
        <div className="flex items-center gap-3 border-b border-[#3D4C2E] px-5 py-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#5E7347] text-white shadow-xs">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <span className="block text-base font-bold tracking-wide text-white">ClariDue</span>
            <span className="block text-[11px] text-[#C8D3BA]">
              {isAdmin ? 'Platform Admin' : 'Due Diligence AI'}
            </span>
          </div>
        </div>

        {isAdmin ? (
          <div className="mx-3 mt-4 rounded-xl bg-[#364428] p-3.5 text-xs">
            <p className="font-semibold text-white">Platform Operator</p>
            <p className="mt-0.5 text-[#C8D3BA]">Multi-Company Oversight</p>
            <p className="mt-1 inline-block rounded bg-[#4B5D38] px-2 py-0.5 text-[10px] font-medium text-[#EEF2E8]">
              Read-Only Company Views
            </p>
          </div>
        ) : (
          dashboard?.company && (
            <div className="mx-3 mt-4 rounded-xl bg-[#364428] p-3.5 text-xs">
              <p className="font-semibold text-white truncate">{dashboard.company.name}</p>
              <p className="mt-0.5 text-[#C8D3BA] truncate">
                {dashboard.company.profile?.country} · {dashboard.company.profile?.industry}
              </p>
              <p className="mt-1 inline-block rounded bg-[#4B5D38] px-2 py-0.5 text-[10px] font-medium text-[#EEF2E8]">
                {dashboard.assessment.transaction_purpose}
              </p>
            </div>
          )
        )}

        <nav className="mt-4 space-y-1 px-3">
          {!isAdmin &&
            NAV_ITEMS.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium transition ${
                    isActive
                      ? 'bg-[#4B5D38] text-white shadow-xs'
                      : 'text-[#D6DFCA] hover:bg-[#364428] hover:text-white'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{label}</span>
              </NavLink>
            ))}
          {isAdmin && (
            <NavLink
              to="/admin"
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium transition ${
                  isActive
                    ? 'bg-[#5E7347] text-white shadow-xs'
                    : 'text-[#DDE5D2] hover:bg-[#364428] hover:text-white'
                }`
              }
            >
              <Shield className="h-4 w-4 shrink-0" />
              <span>Admin Console</span>
            </NavLink>
          )}
        </nav>
      </div>

      <div className="space-y-2 border-t border-[#3D4C2E] p-4">
        {!isAdmin && (
          <>
            <button
              onClick={handleDownloadPdf}
              disabled={downloadingPdf}
              aria-busy={downloadingPdf}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#5E7347] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#4B5D38] disabled:cursor-not-allowed disabled:opacity-70 cursor-pointer"
            >
              {downloadingPdf ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              <span>{downloadingPdf ? 'Generating PDF...' : 'Export PDF Report'}</span>
            </button>
            {pdfError && (
              <p className="rounded-md bg-red-950/60 px-2.5 py-1.5 text-[11px] text-red-100">
                {pdfError}
              </p>
            )}
          </>
        )}

        <div className="flex items-center justify-between pt-2 text-xs text-[#C8D3BA]">
          <span className="truncate">{user?.full_name}</span>
          <button
            onClick={handleLogout}
            title="Sign out"
            className="inline-flex items-center gap-1 rounded p-1 text-[#C8D3BA] hover:bg-[#364428] hover:text-white cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F8F6F1]">
      {/* Desktop Sidebar (fixed to viewport while main content scrolls) */}
      <aside className="hidden w-64 shrink-0 lg:sticky lg:top-0 lg:block lg:h-screen lg:overflow-y-auto">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-64">{sidebarContent}</div>
          <div className="flex-1 bg-black/40" onClick={() => setMobileOpen(false)}>
            <button
              onClick={() => setMobileOpen(false)}
              className="m-4 rounded-lg bg-white p-2 text-[#1F241D]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex flex-1 flex-col min-w-0">
        <header className="flex items-center justify-between border-b border-[#E1E6DA] bg-white px-5 py-3.5">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-[#DCE1D5] p-1.5 text-[#3B4A2B] lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="text-xs text-[#5B6355]">
              <span className="font-semibold text-[#1F241D]">
                {isAdmin
                  ? 'ClariDue Platform Administration'
                  : dashboard?.assessment.title || 'Corporate Due Diligence'}
              </span>
              {!isAdmin && dashboard?.assessment && (
                <span className="ml-2 hidden sm:inline">
                  · Target Timeline: {dashboard.assessment.expected_timeline}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                dashboard?.ai_mode === 'live_llm'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-[#D2DAC7] bg-[#EEF2E8] text-[#4B5D38]'
              }`}
              title="Configure LLM_API_KEY in backend/.env to enable live LLM mode"
            >
              {dashboard?.ai_mode === 'live_llm' ? 'Live AI Mode' : 'Demo AI Mode (Deterministic)'}
            </span>
          </div>
        </header>

        <main className="flex-1 p-5 sm:p-7">
          <div className="mx-auto max-w-7xl">
            <Outlet />
          </div>
        </main>
      </div>

      {!isAdmin && <FloatingChatWidget />}
    </div>
  );
};
