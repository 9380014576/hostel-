import { useRef, useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  Menu,
  ShieldCheck,
  X,
} from 'lucide-react';
import { api } from '../api';
import type { AuthStatus, User } from '../types';

interface AuthScreenProps {
  authStatus: AuthStatus;
  onAuthenticated: (token: string, user: User) => void;
  onAuthStatusChange: () => void;
}

type AuthMode = 'login' | 'register' | 'setup-admin';

export function AuthScreen({
  authStatus,
  onAuthenticated,
  onAuthStatusChange,
}: AuthScreenProps) {
  const needsAdminSetup = !authStatus.adminConfigured && !authStatus.envPasscodeActive;
  const [mode, setMode] = useState<AuthMode>('login');
  const [menuOpen, setMenuOpen] = useState(false);
  const formCardRef = useRef<HTMLElement | null>(null);

  // Login fields
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPw, setShowLoginPw] = useState(false);

  // Student registration fields (FR-01)
  const [regName, setRegName] = useState('');
  const [regUsn, setRegUsn] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [showRegPw, setShowRegPw] = useState(false);

  // First-run Admin setup fields
  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPhone, setAdminPhone] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [showAdminPw, setShowAdminPw] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const switchMode = (next: AuthMode, scrollToCard = false) => {
    setMode(next);
    setError('');
    setSuccessMsg('');
    if (scrollToCard) {
      formCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    if (!loginEmail.trim() || !loginPassword) {
      setError('Email and password are required.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.login({
        email: loginEmail.trim(),
        password: loginPassword,
      });
      onAuthenticated(res.token, res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid email or password');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    if (
      !regName.trim() ||
      !regUsn.trim() ||
      !regEmail.trim() ||
      !regPhone.trim() ||
      !regPassword
    ) {
      setError('All fields are mandatory for student registration.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.registerStudent({
        name: regName.trim(),
        usn: regUsn.trim().toUpperCase(),
        email: regEmail.trim(),
        phone: regPhone.trim(),
        password: regPassword,
      });
      setSuccessMsg(res.message);
      onAuthenticated(res.token, res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSetupAdminSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    if (
      !adminName.trim() ||
      !adminEmail.trim() ||
      !adminPhone.trim() ||
      !adminPassword
    ) {
      setError('All fields are required to configure the initial administrator.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.setupAdmin({
        name: adminName.trim(),
        email: adminEmail.trim(),
        phone: adminPhone.trim(),
        password: adminPassword,
      });
      onAuthStatusChange();
      onAuthenticated(res.token, res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to configure administrator.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Clean 3-Zone Top Bar Contract */}
      <header className="bg-white/95 backdrop-blur border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            HostelCare Portal
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => switchMode('login', true)}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => switchMode('register', true)}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Create Account
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => switchMode('register', true)}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Create Account
            </button>
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-expanded={menuOpen}
              aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {menuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
              <span>Menu</span>
            </button>
          </div>
        </div>

        {menuOpen && (
          <div className="border-t border-slate-200 bg-white px-6 py-4">
            <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
              <span className="text-xs font-medium text-slate-500">
                Hostel Complaint Management System
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    switchMode('login', true);
                  }}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  User Login
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    switchMode('register', true);
                  }}
                  className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
                >
                  Create Account
                </button>
                {needsAdminSetup && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      switchMode('setup-admin', true);
                    }}
                    className="px-3.5 py-2 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg cursor-pointer"
                  >
                    Admin Setup
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </header>

      {/* Architectural Hero + Interactive Auth Card */}
      <section
        id="top"
        className="relative flex-1 flex items-center bg-slate-950 text-white border-b border-slate-800 overflow-hidden"
      >
        {/* Subtle Architectural Blueprint Grid */}
        <svg
          aria-hidden="true"
          className="absolute inset-0 h-full w-full stroke-white/5 [mask-image:radial-gradient(80%_70%_at_30%_30%,white,transparent)]"
        >
          <defs>
            <pattern id="hcms-grid" width="48" height="48" patternUnits="userSpaceOnUse">
              <path d="M48 0H0V48" fill="none" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#hcms-grid)" />
        </svg>

        <div className="relative max-w-7xl mx-auto px-6 py-14 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
          {/* Left Hero Narrative */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="lg:col-span-6 flex flex-col justify-between space-y-10"
          >
            <div className="space-y-6">
              <p className="text-xs font-medium tracking-wide text-blue-300">
                Hostel Complaint Management System · Campus Operations
              </p>
              <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-white leading-[1.12] text-balance">
                Resolve hostel maintenance without paper registers or delays.
              </h1>
              <p className="text-base text-slate-300 leading-relaxed max-w-xl">
                Students log room issues in seconds, hostel wardens dispatch the right
                technician, and every repair stays tracked from pending to verified resolution.
              </p>

              <div className="flex flex-wrap items-center gap-4 pt-2">
                <button
                  type="button"
                  onClick={() => switchMode('register', true)}
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  Create Account
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('login', true)}
                  className="inline-flex items-center gap-2 px-4 py-3 text-sm font-medium text-slate-200 hover:text-white border border-slate-700 hover:border-slate-500 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  Sign In
                </button>
              </div>
            </div>

            {/* Clean Typographic Metric Strip */}
            <div className="grid grid-cols-3 gap-6 pt-8 border-t border-slate-800/90">
              <div>
                <div className="text-2xl font-bold font-mono tabular-nums text-white">3</div>
                <div className="text-xs text-slate-400 mt-1">Role Portals</div>
              </div>
              <div>
                <div className="text-2xl font-bold font-mono tabular-nums text-white">7</div>
                <div className="text-xs text-slate-400 mt-1">Issue Categories</div>
              </div>
              <div>
                <div className="text-2xl font-bold font-mono tabular-nums text-white">6</div>
                <div className="text-xs text-slate-400 mt-1">Tracked Statuses</div>
              </div>
            </div>
          </motion.div>

          {/* Right Auth Card */}
          <motion.section
            ref={formCardRef}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, delay: 0.05, ease: [0.16, 1, 0.3, 1] }}
            className="lg:col-span-6 bg-white text-slate-900 border border-slate-200 rounded-2xl p-6 sm:p-8 flex flex-col justify-center"
          >
            {/* Segmented Mode Control */}
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg mb-6">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className={`flex-1 py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  mode === 'login'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                User Login
              </button>
              <button
                type="button"
                onClick={() => switchMode('register')}
                className={`flex-1 py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  mode === 'register'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Create Account
              </button>
              {needsAdminSetup && (
                <button
                  type="button"
                  onClick={() => switchMode('setup-admin')}
                  className={`flex-1 py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    mode === 'setup-admin'
                      ? 'bg-white text-blue-700 shadow-sm'
                      : 'text-blue-700 hover:text-blue-900'
                  }`}
                >
                  Admin Setup
                </button>
              )}
            </div>

            {needsAdminSetup && mode !== 'setup-admin' && (
              <div className="mb-5 p-3.5 bg-blue-50 border border-blue-200 rounded-lg flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 text-xs text-blue-900 leading-relaxed">
                  <ShieldCheck className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                  <span>
                    First-time setup: claim the initial Administrator account to manage blocks,
                    categories, and staff.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => switchMode('setup-admin')}
                  className="text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Setup Now
                </button>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="mb-5 p-3.5 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800"
              >
                {error}
              </div>
            )}

            {successMsg && (
              <div className="mb-5 p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-sm text-emerald-800 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{successMsg}</span>
              </div>
            )}

            {mode === 'login' && (
              <form onSubmit={handleLoginSubmit} className="space-y-4">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">Sign in to your portal</h2>
                  <p className="text-sm text-slate-500 mt-1">
                    Access your Student, Maintenance Staff, or Administrator workspace.
                  </p>
                </div>

                {authStatus.envPasscodeActive && (
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600 leading-relaxed">
                    Administrator access uses the <span className="font-mono font-medium text-slate-800">ADMIN_PASSCODE</span> secret from Settings. Enter your warden email and that passcode below (or clear the secret to enable the Admin Setup tab).
                  </div>
                )}

                <div>
                  <label
                    htmlFor="login-email"
                    className="block text-sm font-medium text-slate-700 mb-1.5"
                  >
                    Email <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="login-email"
                    type="email"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="name@college.edu"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                  />
                </div>

                <div>
                  <label
                    htmlFor="login-pw"
                    className="block text-sm font-medium text-slate-700 mb-1.5"
                  >
                    Password <span className="text-red-600">*</span>
                  </label>
                  <div className="relative">
                    <input
                      id="login-pw"
                      type={showLoginPw ? 'text' : 'password'}
                      required
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full px-3.5 py-2.5 pr-10 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowLoginPw((v) => !v)}
                      aria-label={showLoginPw ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 p-1 cursor-pointer"
                    >
                      {showLoginPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                >
                  {submitting ? 'Signing in...' : 'Login'}
                </button>

                <p className="text-xs text-slate-500 text-center pt-2">
                  New hostel resident?{' '}
                  <button
                    type="button"
                    onClick={() => switchMode('register')}
                    className="text-blue-700 font-semibold hover:underline cursor-pointer"
                  >
                    Create an account
                  </button>
                </p>
              </form>
            )}

            {mode === 'register' && (
              <form onSubmit={handleRegisterSubmit} className="space-y-4">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">Create Student Account</h2>
                  <p className="text-sm text-slate-500 mt-1">
                    Register with your University Seat Number to report and track hostel issues.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="reg-name"
                      className="block text-sm font-medium text-slate-700 mb-1.5"
                    >
                      Full Name <span className="text-red-600">*</span>
                    </label>
                    <input
                      id="reg-name"
                      type="text"
                      required
                      maxLength={50}
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      placeholder="e.g., Prajwal S S"
                      className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="reg-usn"
                      className="block text-sm font-medium text-slate-700 mb-1.5"
                    >
                      USN <span className="text-red-600">*</span>
                    </label>
                    <input
                      id="reg-usn"
                      type="text"
                      required
                      maxLength={10}
                      value={regUsn}
                      onChange={(e) => setRegUsn(e.target.value.toUpperCase())}
                      placeholder="4PM24CS099"
                      className="w-full px-3.5 py-2 text-sm font-mono uppercase bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="reg-email"
                      className="block text-sm font-medium text-slate-700 mb-1.5"
                    >
                      Email <span className="text-red-600">*</span>
                    </label>
                    <input
                      id="reg-email"
                      type="email"
                      required
                      maxLength={50}
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      placeholder="student@college.edu"
                      className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="reg-phone"
                      className="block text-sm font-medium text-slate-700 mb-1.5"
                    >
                      Phone (10 digits) <span className="text-red-600">*</span>
                    </label>
                    <input
                      id="reg-phone"
                      type="tel"
                      required
                      maxLength={10}
                      value={regPhone}
                      onChange={(e) => setRegPhone(e.target.value.replace(/\D/g, ''))}
                      placeholder="9876543210"
                      className="w-full px-3.5 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="reg-pw"
                    className="block text-sm font-medium text-slate-700 mb-1.5"
                  >
                    Password (min 6 characters) <span className="text-red-600">*</span>
                  </label>
                  <div className="relative">
                    <input
                      id="reg-pw"
                      type={showRegPw ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      placeholder="Create a secure password"
                      className="w-full px-3.5 py-2 pr-10 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowRegPw((v) => !v)}
                      aria-label={showRegPw ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 p-1 cursor-pointer"
                    >
                      {showRegPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                >
                  {submitting ? 'Creating Account...' : 'Create Student Account'}
                </button>
              </form>
            )}

            {mode === 'setup-admin' && needsAdminSetup && (
              <form onSubmit={handleSetupAdminSubmit} className="space-y-4">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">
                    Initial Administrator Setup
                  </h2>
                  <p className="text-sm text-slate-500 mt-1">
                    One-time setup to claim the Hostel Warden account. Locks automatically once
                    created.
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="adm-name"
                    className="block text-sm font-medium text-slate-700 mb-1.5"
                  >
                    Administrator Name <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="adm-name"
                    type="text"
                    required
                    maxLength={50}
                    value={adminName}
                    onChange={(e) => setAdminName(e.target.value)}
                    placeholder="Chief Hostel Warden"
                    className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="adm-email"
                      className="block text-sm font-medium text-slate-700 mb-1.5"
                    >
                      Admin Email <span className="text-red-600">*</span>
                    </label>
                    <input
                      id="adm-email"
                      type="email"
                      required
                      maxLength={50}
                      value={adminEmail}
                      onChange={(e) => setAdminEmail(e.target.value)}
                      placeholder="warden@hostel.edu"
                      className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="adm-phone"
                      className="block text-sm font-medium text-slate-700 mb-1.5"
                    >
                      Phone (10 digits) <span className="text-red-600">*</span>
                    </label>
                    <input
                      id="adm-phone"
                      type="tel"
                      required
                      maxLength={10}
                      value={adminPhone}
                      onChange={(e) => setAdminPhone(e.target.value.replace(/\D/g, ''))}
                      placeholder="9845011223"
                      className="w-full px-3.5 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="adm-pw"
                    className="block text-sm font-medium text-slate-700 mb-1.5"
                  >
                    Administrator Password <span className="text-red-600">*</span>
                  </label>
                  <div className="relative">
                    <input
                      id="adm-pw"
                      type={showAdminPw ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={adminPassword}
                      onChange={(e) => setAdminPassword(e.target.value)}
                      placeholder="Minimum 6 characters"
                      className="w-full px-3.5 py-2 pr-10 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowAdminPw((v) => !v)}
                      aria-label={showAdminPw ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 p-1 cursor-pointer"
                    >
                      {showAdminPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                >
                  {submitting ? 'Configuring...' : 'Claim Administrator Account'}
                </button>
              </form>
            )}
          </motion.section>
        </div>
      </section>

      {/* Quiet Institutional Footer */}
      <footer className="bg-slate-950 text-slate-400 border-t border-slate-800 py-8 px-6">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-2 text-slate-200 font-semibold">
            <Building2 className="w-4 h-4 text-blue-400" />
            <span>Hostel Complaint Management System</span>
          </div>
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => switchMode('login', true)}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => switchMode('register', true)}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Student Register
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
