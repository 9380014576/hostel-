/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import {
  BarChart3,
  Building,
  Building2,
  ClipboardList,
  FolderCog,
  LogOut,
  Menu,
  PlusCircle,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { api, setAuthToken } from './api';
import { AdminPortal, type AdminTab } from './components/AdminPortal';
import { AuthScreen } from './components/AuthScreen';
import { StaffPortal } from './components/StaffPortal';
import { StudentPortal, type StudentTab } from './components/StudentPortal';
import type { AuthStatus, User } from './types';

export default function App() {
  const [authStatus, setAuthStatus] = useState<AuthStatus>({
    adminConfigured: true,
    envPasscodeActive: false,
  });
  const [statusLoading, setStatusLoading] = useState(true);
  const [user, setUser] = useState<User | null>(null);

  const [studentTab, setStudentTab] = useState<StudentTab>('complaints');
  const [adminTab, setAdminTab] = useState<AdminTab>('complaints');
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const fetchAuthStatus = async () => {
    try {
      const s = await api.getAuthStatus();
      setAuthStatus(s);
    } catch {
      // Keep safe default if status check temporarily fails
    } finally {
      setStatusLoading(false);
    }
  };

  useEffect(() => {
    fetchAuthStatus();
  }, []);

  const handleAuthenticated = (token: string, loggedInUser: User) => {
    setAuthToken(token);
    setUser(loggedInUser);
    setStudentTab('complaints');
    setAdminTab('complaints');
    setMobileMenuOpen(false);
  };

  const handleLogout = () => {
    setAuthToken(null);
    setUser(null);
    setMobileMenuOpen(false);
  };

  if (statusLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-sm text-slate-500">Loading Hostel Complaint Management System...</div>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthScreen
        authStatus={authStatus}
        onAuthenticated={handleAuthenticated}
        onAuthStatusChange={fetchAuthStatus}
      />
    );
  }

  const portalLabel =
    user.role === 'Student'
      ? 'Student Portal'
      : user.role === 'Staff'
        ? 'Maintenance Staff'
        : 'Administrator';

  const currentSectionLabel =
    user.role === 'Student'
      ? studentTab === 'complaints'
        ? 'My Complaints'
        : studentTab === 'submit'
          ? 'Submit Complaint'
          : 'Hostel Blocks'
      : user.role === 'Staff'
        ? 'Assigned Complaints'
        : adminTab === 'complaints'
          ? 'Complaints Queue'
          : adminTab === 'reports'
            ? 'Reports & Analytics'
            : adminTab === 'users'
              ? 'Manage Users'
              : 'Categories & Blocks';

  const renderSidebarNav = () => {
    if (user.role === 'Student') {
      const items: { id: StudentTab; label: string; icon: typeof ClipboardList }[] = [
        { id: 'complaints', label: 'My Complaints', icon: ClipboardList },
        { id: 'submit', label: 'Submit Complaint', icon: PlusCircle },
        { id: 'blocks', label: 'Hostel Blocks', icon: Building },
      ];
      return items.map((item) => {
        const Icon = item.icon;
        const active = studentTab === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setStudentTab(item.id);
              setMobileMenuOpen(false);
            }}
            className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              active
                ? 'bg-blue-600 text-white'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <Icon className="w-4 h-4 shrink-0" />
            {item.label}
          </button>
        );
      });
    }

    if (user.role === 'Staff') {
      return (
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg bg-blue-600 text-white whitespace-nowrap cursor-pointer"
        >
          <Wrench className="w-4 h-4 shrink-0" />
          Assigned Complaints
        </button>
      );
    }

    const adminItems: { id: AdminTab; label: string; icon: typeof ClipboardList }[] = [
      { id: 'complaints', label: 'Complaints Queue', icon: ClipboardList },
      { id: 'reports', label: 'Reports & Analytics', icon: BarChart3 },
      { id: 'users', label: 'Manage Users', icon: Users },
      { id: 'master', label: 'Categories & Blocks', icon: FolderCog },
    ];
    return adminItems.map((item) => {
      const Icon = item.icon;
      const active = adminTab === item.id;
      return (
        <button
          key={item.id}
          type="button"
          onClick={() => {
            setAdminTab(item.id);
            setMobileMenuOpen(false);
          }}
          className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
            active
              ? 'bg-blue-600 text-white'
              : 'text-slate-300 hover:bg-slate-800 hover:text-white'
          }`}
        >
          <Icon className="w-4 h-4 shrink-0" />
          {item.label}
        </button>
      );
    });
  };

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Deep Slate Sidebar */}
      {desktopSidebarOpen && (
        <aside className="hidden md:flex md:w-64 md:flex-col bg-slate-950 text-white border-r border-slate-800 shrink-0 print:hidden">
        <div className="px-5 py-4 border-b border-slate-800 flex items-center gap-2.5">
          <Building2 className="w-5 h-5 text-blue-400 shrink-0" />
          <span className="text-sm font-bold tracking-tight text-white truncate">
            HostelCare Portal
          </span>
        </div>

        <nav className="flex-1 p-3.5 space-y-1.5">{renderSidebarNav()}</nav>

        <div className="p-4 border-t border-slate-800 space-y-3">
          <div>
            <div className="text-sm font-semibold text-white truncate">{user.name}</div>
            <div className="text-xs text-slate-400 truncate">
              {user.role} {user.usn ? `· ${user.usn}` : ''}
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-700 hover:bg-slate-800 hover:text-white rounded-lg transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
        </aside>
      )}

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex print:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-full bg-slate-950 text-white h-full flex flex-col border-r border-slate-800 z-10">
            <div className="px-4 py-4 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Building2 className="w-5 h-5 text-blue-400" />
                <span className="text-sm font-bold text-white">HostelCare Portal</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
                aria-label="Close navigation"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3.5 space-y-1.5">{renderSidebarNav()}</nav>
            <div className="p-4 border-t border-slate-800 space-y-3">
              <div>
                <div className="text-sm font-semibold text-white truncate">{user.name}</div>
                <div className="text-xs text-slate-400 truncate">{user.email}</div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-700 rounded-lg cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-slate-200 px-6 py-3.5 flex items-center justify-between gap-6 print:hidden">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => {
                if (window.innerWidth >= 768) {
                  setDesktopSidebarOpen((prev) => !prev);
                } else {
                  setMobileMenuOpen(true);
                }
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              aria-label="Toggle navigation menu"
            >
              <Menu className="w-4 h-4" />
              <span>Menu</span>
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-500 whitespace-nowrap">{portalLabel}</span>
              <span className="text-slate-300" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-slate-900 truncate">{currentSectionLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {user.role === 'Student' && studentTab !== 'submit' && (
              <button
                type="button"
                onClick={() => setStudentTab('submit')}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                New Complaint
              </button>
            )}
            <button
              type="button"
              onClick={handleLogout}
              className="md:hidden px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {user.role === 'Student' && (
            <StudentPortal user={user} activeTab={studentTab} onTabChange={setStudentTab} />
          )}
          {user.role === 'Staff' && <StaffPortal user={user} />}
          {user.role === 'Admin' && <AdminPortal activeTab={adminTab} />}
        </main>
      </div>
    </div>
  );
}
