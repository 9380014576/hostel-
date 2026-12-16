import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Download,
  Edit2,
  FileSpreadsheet,
  Plus,
  Printer,
  Search,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { api } from '../api';
import type {
  Complaint,
  ComplaintCategory,
  ComplaintStatus,
  HostelBlock,
  ReportData,
  User,
} from '../types';
import { PriorityText, StatusText } from './StatusText';

export type AdminTab = 'complaints' | 'reports' | 'users' | 'master';

interface AdminPortalProps {
  activeTab: AdminTab;
}

const ALL_STATUSES: ('All' | ComplaintStatus)[] = [
  'All',
  'Pending',
  'Assigned',
  'In Progress',
  'Resolved',
  'Not Resolved',
  'Withdrawn',
];

export function AdminPortal({ activeTab }: AdminPortalProps) {
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [categories, setCategories] = useState<ComplaintCategory[]>([]);
  const [blocks, setBlocks] = useState<HostelBlock[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [banner, setBanner] = useState('');

  // Complaints Queue filters
  const [statusFilter, setStatusFilter] = useState<'All' | ComplaintStatus>('All');
  const [search, setSearch] = useState('');

  // Assign Staff modal (FR-07)
  const [assignTarget, setAssignTarget] = useState<Complaint | null>(null);
  const [selectedStaffId, setSelectedStaffId] = useState('');
  const [assigning, setAssigning] = useState(false);

  // User Management state (FR-10)
  const [userRoleFilter, setUserRoleFilter] = useState<'All' | 'Student' | 'Staff'>('All');
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [uRole, setURole] = useState<'Student' | 'Staff'>('Staff');
  const [uName, setUName] = useState('');
  const [uUsn, setUUsn] = useState('');
  const [uEmail, setUEmail] = useState('');
  const [uPhone, setUPhone] = useState('');
  const [uPassword, setUPassword] = useState('');
  const [savingUser, setSavingUser] = useState(false);

  // Category modal (FR-11)
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<ComplaintCategory | null>(null);
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [savingCat, setSavingCat] = useState(false);

  // Block modal (FR-11)
  const [blockModalOpen, setBlockModalOpen] = useState(false);
  const [editingBlock, setEditingBlock] = useState<HostelBlock | null>(null);
  const [blockName, setBlockName] = useState('');
  const [wardenName, setWardenName] = useState('');
  const [blockPhone, setBlockPhone] = useState('');
  const [savingBlock, setSavingBlock] = useState(false);

  // Reports state (FR-12)
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [report, setReport] = useState<ReportData | null>(null);
  const [loadingReport, setLoadingReport] = useState(false);

  const loadAll = async () => {
    setLoading(true);
    setError('');
    try {
      const [cRes, uRes, catRes, bRes] = await Promise.all([
        api.getComplaints(),
        api.adminGetUsers(),
        api.getCategories(),
        api.getBlocks(),
      ]);
      setComplaints(cRes.complaints);
      setUsers(uRes.users);
      setCategories(catRes.categories);
      setBlocks(bRes.blocks);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load administrator data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const fetchReport = async (fromVal = fromDate, toVal = toDate) => {
    setLoadingReport(true);
    setError('');
    try {
      const data = await api.adminGetReports(fromVal, toVal);
      setReport(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate report.');
    } finally {
      setLoadingReport(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'reports') {
      fetchReport(fromDate, toDate);
    }
  }, [activeTab]);

  const staffMembers = useMemo(
    () => users.filter((u) => u.role === 'Staff'),
    [users],
  );

  const filteredComplaints = useMemo(() => {
    const q = search.trim().toLowerCase();
    return complaints.filter((c) => {
      if (statusFilter !== 'All' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        String(c.complaint_id).includes(q) ||
        c.student_name.toLowerCase().includes(q) ||
        c.student_usn.toLowerCase().includes(q) ||
        c.category_name.toLowerCase().includes(q) ||
        c.block_name.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q)
      );
    });
  }, [complaints, statusFilter, search]);

  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      if (userRoleFilter === 'All') return true;
      return u.role === userRoleFilter;
    });
  }, [users, userRoleFilter]);

  // ---------- Assign Staff (FR-07) ----------

  const handleAssignSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!assignTarget) return;
    if (!selectedStaffId) {
      setError('Please select a maintenance staff member.');
      return;
    }
    setAssigning(true);
    setError('');
    try {
      const res = await api.assignComplaint(assignTarget.complaint_id, Number(selectedStaffId));
      setComplaints((prev) =>
        prev.map((c) => (c.complaint_id === assignTarget.complaint_id ? res.complaint : c)),
      );
      setBanner(res.message);
      setAssignTarget(null);
      setSelectedStaffId('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to assign complaint.');
    } finally {
      setAssigning(false);
    }
  };

  // ---------- Manage Users (FR-10) ----------

  const openAddUser = (role: 'Student' | 'Staff' = 'Staff') => {
    setEditingUser(null);
    setURole(role);
    setUName('');
    setUUsn('');
    setUEmail('');
    setUPhone('');
    setUPassword('');
    setUserModalOpen(true);
    setError('');
  };

  const openEditUser = (u: User) => {
    setEditingUser(u);
    setURole(u.role === 'Student' ? 'Student' : 'Staff');
    setUName(u.name);
    setUUsn(u.usn || '');
    setUEmail(u.email);
    setUPhone(u.phone);
    setUPassword('');
    setUserModalOpen(true);
    setError('');
  };

  const handleSaveUser = async (e: FormEvent) => {
    e.preventDefault();
    setSavingUser(true);
    setError('');
    try {
      if (editingUser) {
        const res = await api.adminUpdateUser(editingUser.user_id, {
          name: uName.trim(),
          usn: editingUser.role === 'Admin' ? undefined : uRole === 'Student' ? uUsn.trim().toUpperCase() : '',
          email: uEmail.trim(),
          phone: uPhone.trim(),
          role: editingUser.role === 'Admin' ? 'Admin' : uRole,
          password: uPassword || undefined,
        });
        setUsers((prev) => prev.map((x) => (x.user_id === res.user.user_id ? res.user : x)));
        setBanner(`Updated user ${res.user.name}.`);
      } else {
        const res = await api.adminCreateUser({
          name: uName.trim(),
          usn: uRole === 'Student' ? uUsn.trim().toUpperCase() : undefined,
          email: uEmail.trim(),
          phone: uPhone.trim(),
          role: uRole,
          password: uPassword,
        });
        setUsers((prev) => [res.user, ...prev]);
        setBanner(`Added ${res.user.role} account for ${res.user.name}.`);
      }
      setUserModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save user.');
    } finally {
      setSavingUser(false);
    }
  };

  const handleDeleteUser = async (u: User) => {
    setError('');
    try {
      await api.adminDeleteUser(u.user_id);
      setUsers((prev) => prev.filter((x) => x.user_id !== u.user_id));
      setBanner(`Deleted user ${u.name}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete user.');
    }
  };

  // ---------- Manage Categories (FR-11) ----------

  const openAddCategory = () => {
    setEditingCat(null);
    setCatName('');
    setCatDesc('');
    setCatModalOpen(true);
    setError('');
  };

  const openEditCategory = (cat: ComplaintCategory) => {
    setEditingCat(cat);
    setCatName(cat.category_name);
    setCatDesc(cat.description);
    setCatModalOpen(true);
    setError('');
  };

  const handleSaveCategory = async (e: FormEvent) => {
    e.preventDefault();
    setSavingCat(true);
    setError('');
    try {
      if (editingCat) {
        const res = await api.adminUpdateCategory(editingCat.category_id, {
          category_name: catName.trim(),
          description: catDesc.trim(),
        });
        setCategories((prev) =>
          prev.map((x) => (x.category_id === res.category.category_id ? res.category : x)),
        );
        setBanner(`Updated category "${res.category.category_name}".`);
      } else {
        const res = await api.adminCreateCategory({
          category_name: catName.trim(),
          description: catDesc.trim(),
        });
        setCategories((prev) => [...prev, res.category]);
        setBanner(`Added category "${res.category.category_name}".`);
      }
      setCatModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save category.');
    } finally {
      setSavingCat(false);
    }
  };

  const handleDeleteCategory = async (cat: ComplaintCategory) => {
    setError('');
    try {
      await api.adminDeleteCategory(cat.category_id);
      setCategories((prev) => prev.filter((x) => x.category_id !== cat.category_id));
      setBanner(`Deleted category "${cat.category_name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete category.');
    }
  };

  // ---------- Manage Hostel Blocks (FR-11) ----------

  const openAddBlock = () => {
    setEditingBlock(null);
    setBlockName('');
    setWardenName('');
    setBlockPhone('');
    setBlockModalOpen(true);
    setError('');
  };

  const openEditBlock = (blk: HostelBlock) => {
    setEditingBlock(blk);
    setBlockName(blk.block_name);
    setWardenName(blk.warden_name);
    setBlockPhone(blk.phone);
    setBlockModalOpen(true);
    setError('');
  };

  const handleSaveBlock = async (e: FormEvent) => {
    e.preventDefault();
    setSavingBlock(true);
    setError('');
    try {
      if (editingBlock) {
        const res = await api.adminUpdateBlock(editingBlock.block_id, {
          block_name: blockName.trim(),
          warden_name: wardenName.trim(),
          phone: blockPhone.trim(),
        });
        setBlocks((prev) =>
          prev.map((x) => (x.block_id === res.block.block_id ? res.block : x)),
        );
        setBanner(`Updated block "${res.block.block_name}".`);
      } else {
        const res = await api.adminCreateBlock({
          block_name: blockName.trim(),
          warden_name: wardenName.trim(),
          phone: blockPhone.trim(),
        });
        setBlocks((prev) => [...prev, res.block]);
        setBanner(`Added hostel block "${res.block.block_name}".`);
      }
      setBlockModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save hostel block.');
    } finally {
      setSavingBlock(false);
    }
  };

  const handleDeleteBlock = async (blk: HostelBlock) => {
    setError('');
    try {
      await api.adminDeleteBlock(blk.block_id);
      setBlocks((prev) => prev.filter((x) => x.block_id !== blk.block_id));
      setBanner(`Deleted hostel block "${blk.block_name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete hostel block.');
    }
  };

  // ---------- Report CSV Export ----------

  const exportReportCsv = () => {
    if (!report || report.complaints.length === 0) return;
    const headers = [
      'Complaint ID',
      'Date',
      'Student',
      'USN',
      'Block',
      'Room',
      'Category',
      'Priority',
      'Status',
      'Assigned Staff',
      'Remarks',
      'Rating',
    ];
    const escape = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const rows = report.complaints.map((c) =>
      [
        c.complaint_id,
        c.complaint_date,
        c.student_name,
        c.student_usn,
        c.block_name,
        c.room_no,
        c.category_name,
        c.priority,
        c.status,
        c.staff_name || '',
        c.remarks || '',
        c.feedback ? c.feedback.rating : '',
      ]
        .map(escape)
        .join(','),
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hostel_complaints_report_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {error && (
        <div
          role="alert"
          className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800 flex items-center justify-between gap-4 print:hidden"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError('')}
            className="text-red-700 hover:text-red-900 cursor-pointer"
            aria-label="Dismiss error"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {banner && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-sm text-emerald-800 flex items-center justify-between gap-4 print:hidden">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{banner}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner('')}
            className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
            aria-label="Dismiss notice"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* TAB 1: Complaints Queue & Assignment (FR-07) */}
      {activeTab === 'complaints' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-slate-900">Complaints Queue</h1>
              <p className="text-sm text-slate-500 mt-0.5">
                Review incoming hostel complaints and assign them to maintenance staff.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <div className="text-xs font-mono tabular-nums text-slate-600">
                {complaints.filter((c) => c.status === 'Pending').length} pending ·{' '}
                {complaints.length} total
              </div>
              <button
                type="button"
                onClick={() => api.adminDownloadReportExcel().catch((e) => setError(e.message))}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Export Excel (.xlsx)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-medium text-slate-500">Total Complaints</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                {complaints.length}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-medium text-slate-500">Pending Dispatch</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-amber-700 mt-1">
                {complaints.filter((c) => c.status === 'Pending').length}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-medium text-slate-500">Assigned / In Progress</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-blue-700 mt-1">
                {
                  complaints.filter(
                    (c) => c.status === 'Assigned' || c.status === 'In Progress',
                  ).length
                }
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-medium text-slate-500">Resolved</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
                {complaints.filter((c) => c.status === 'Resolved').length}
              </div>
            </div>
          </div>

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {ALL_STATUSES.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStatusFilter(s)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    statusFilter === s
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>

            <div className="relative w-full lg:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search ID, student, USN, block..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {loading ? (
              <div className="p-6 space-y-3">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="h-10 bg-slate-100 rounded animate-pulse" />
                ))}
              </div>
            ) : filteredComplaints.length === 0 ? (
              <div className="p-12 text-center text-sm text-slate-500">
                No complaints match the current filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-4">ID</th>
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-4">Resident & Location</th>
                      <th className="py-3 px-4">Category & Issue</th>
                      <th className="py-3 px-4">Priority</th>
                      <th className="py-3 px-4">Status & Staff</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {filteredComplaints.map((c) => (
                      <tr key={c.complaint_id} className="hover:bg-slate-50/60 align-top">
                        <td className="py-3.5 px-4 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          #{c.complaint_id}
                        </td>
                        <td className="py-3.5 px-4 font-mono tabular-nums text-xs text-slate-500 whitespace-nowrap">
                          {c.complaint_date}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-medium text-slate-900">{c.student_name}</div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            <span className="font-mono">{c.student_usn}</span> · {c.block_name}{' '}
                            Room <span className="font-mono">{c.room_no}</span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 max-w-xs">
                          <div className="font-medium text-slate-900">{c.category_name}</div>
                          <p className="text-xs text-slate-600 mt-0.5 leading-snug">
                            {c.description}
                          </p>
                          {c.remarks && (
                            <p className="text-xs text-slate-500 mt-1">Staff note: {c.remarks}</p>
                          )}
                          {c.feedback && (
                            <p className="text-xs text-slate-600 mt-1 font-mono tabular-nums">
                              Student rating: {c.feedback.rating}/5
                              {c.feedback.comments ? ` · "${c.feedback.comments}"` : ''}
                            </p>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          <PriorityText priority={c.priority} />
                        </td>
                        <td className="py-3.5 px-4">
                          <StatusText status={c.status} />
                          <div className="text-xs text-slate-500 mt-1">
                            {c.staff_name ? `Staff: ${c.staff_name}` : 'Unassigned'}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          {c.status !== 'Resolved' && c.status !== 'Withdrawn' ? (
                            <button
                              type="button"
                              onClick={() => {
                                setAssignTarget(c);
                                setSelectedStaffId(c.staff_id ? String(c.staff_id) : '');
                              }}
                              className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors cursor-pointer"
                            >
                              {c.staff_id ? 'Reassign' : 'Assign Staff'}
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Reports & Backup (FR-12, NFR-06) */}
      {activeTab === 'reports' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
            <div>
              <h1 className="text-2xl font-bold text-slate-900">Reports & Analytics</h1>
              <p className="text-sm text-slate-500 mt-0.5">
                Filter complaint counts by date range, export CSV, or print summaries.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => api.adminDownloadBackup().catch((e) => setError(e.message))}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Backup JSON
              </button>
              <button
                type="button"
                onClick={exportReportCsv}
                disabled={!report || report.complaints.length === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
              <button
                type="button"
                onClick={() =>
                  api
                    .adminDownloadReportExcel(fromDate, toDate)
                    .catch((e) => setError(e.message))
                }
                disabled={!report}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Export Excel (.xlsx)
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Print Report
              </button>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              fetchReport(fromDate, toDate);
            }}
            className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-end gap-4 print:hidden"
          >
            <div>
              <label htmlFor="rep-from" className="block text-xs font-medium text-slate-600 mb-1">
                From Date
              </label>
              <input
                id="rep-from"
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label htmlFor="rep-to" className="block text-xs font-medium text-slate-600 mb-1">
                To Date
              </label>
              <input
                id="rep-to"
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <button
              type="submit"
              disabled={loadingReport}
              className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors cursor-pointer"
            >
              {loadingReport ? 'Generating...' : 'Generate Report'}
            </button>
            {(fromDate || toDate) && (
              <button
                type="button"
                onClick={() => {
                  setFromDate('');
                  setToDate('');
                  fetchReport('', '');
                }}
                className="px-3 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Reset
              </button>
            )}
          </form>

          {loadingReport ? (
            <div className="h-40 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ) : !report || report.total === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 text-center text-sm text-slate-500">
              No records found
            </div>
          ) : (
            <div className="space-y-6">
              {/* 4-Column Summary Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="text-xs font-medium text-slate-500">Total Complaints</div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                    {report.total}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="text-xs font-medium text-slate-500">Pending Assignment</div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-amber-700 mt-1">
                    {report.byStatus.find((s) => s.status === 'Pending')?.count ?? 0}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="text-xs font-medium text-slate-500">Resolved</div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
                    {report.byStatus.find((s) => s.status === 'Resolved')?.count ?? 0}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="text-xs font-medium text-slate-500">Average Rating</div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                    {report.averageRating !== null ? `${report.averageRating} / 5` : '—'}
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5 font-mono tabular-nums">
                    {report.feedbackCount} reviews
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70">
                    <h2 className="text-sm font-semibold text-slate-900">Complaints by Status</h2>
                  </div>
                  <table className="w-full text-left border-collapse text-sm">
                    <tbody className="divide-y divide-slate-200">
                      {report.byStatus.map((row) => {
                        const pct = report.total > 0 ? Math.round((row.count / report.total) * 100) : 0;
                        return (
                          <tr key={row.status}>
                            <td className="py-3 px-4 w-40">
                              <StatusText status={row.status} />
                            </td>
                            <td className="py-3 px-4">
                              <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-blue-600 rounded-full"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                              {row.count} <span className="text-xs font-normal text-slate-400">({pct}%)</span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70">
                    <h2 className="text-sm font-semibold text-slate-900">
                      Complaints by Category
                    </h2>
                  </div>
                  <table className="w-full text-left border-collapse text-sm">
                    <tbody className="divide-y divide-slate-200">
                      {report.byCategory.map((row) => {
                        const pct = report.total > 0 ? Math.round((row.count / report.total) * 100) : 0;
                        return (
                          <tr key={row.category_name}>
                            <td className="py-3 px-4 text-slate-700 w-44">{row.category_name}</td>
                            <td className="py-3 px-4">
                              <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-slate-700 rounded-full"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                              {row.count} <span className="text-xs font-normal text-slate-400">({pct}%)</span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Manage Users (FR-10) */}
      {activeTab === 'users' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-slate-900">Manage Users</h1>
              <p className="text-sm text-slate-500 mt-0.5">
                Add, edit, or remove students and maintenance staff accounts.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => openAddUser('Staff')}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                Add Staff / Student
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
            {(['All', 'Staff', 'Student'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setUserRoleFilter(r)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  userRoleFilter === r
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {r === 'Staff' ? 'Maintenance Staff' : r}
              </button>
            ))}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">ID</th>
                    <th className="py-3 px-4">Name</th>
                    <th className="py-3 px-4">Role</th>
                    <th className="py-3 px-4">USN</th>
                    <th className="py-3 px-4">Email</th>
                    <th className="py-3 px-4">Phone</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {filteredUsers.map((u) => (
                    <tr key={u.user_id} className="hover:bg-slate-50/60">
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-500">
                        #{u.user_id}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900">{u.name}</td>
                      <td className="py-3 px-4 text-slate-700">{u.role}</td>
                      <td className="py-3 px-4 font-mono text-slate-600">{u.usn || '—'}</td>
                      <td className="py-3 px-4 text-slate-600">{u.email}</td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-600">{u.phone}</td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => openEditUser(u)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-md cursor-pointer"
                        >
                          <Edit2 className="w-3 h-3" />
                          Edit
                        </button>
                        {u.role !== 'Admin' && (
                          <button
                            type="button"
                            onClick={() => handleDeleteUser(u)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-700 border border-red-200 hover:bg-red-50 rounded-md cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            Delete
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: Categories & Hostel Blocks (FR-11) */}
      {activeTab === 'master' && (
        <div className="space-y-8">
          {/* Categories Section */}
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold text-slate-900">Categories & Hostel Blocks</h1>
                <p className="text-sm text-slate-500 mt-0.5">
                  Configure complaint categories and hostel blocks visible to students.
                </p>
              </div>
              <button
                type="button"
                onClick={openAddCategory}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Add Category
              </button>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70">
                <h2 className="text-sm font-semibold text-slate-900">Complaint Categories</h2>
              </div>
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Category Name</th>
                    <th className="py-3 px-4">Description</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {categories.map((cat) => (
                    <tr key={cat.category_id} className="hover:bg-slate-50/60">
                      <td className="py-3 px-4 font-medium text-slate-900">{cat.category_name}</td>
                      <td className="py-3 px-4 text-slate-600">{cat.description || '—'}</td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => openEditCategory(cat)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-md cursor-pointer"
                        >
                          <Edit2 className="w-3 h-3" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCategory(cat)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-700 border border-red-200 hover:bg-red-50 rounded-md cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Hostel Blocks Section */}
          <div className="space-y-4">
            <div className="flex items-center justify-end">
              <button
                type="button"
                onClick={openAddBlock}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Add Hostel Block
              </button>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70">
                <h2 className="text-sm font-semibold text-slate-900">Hostel Blocks</h2>
              </div>
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Block Name</th>
                    <th className="py-3 px-4">Warden Name</th>
                    <th className="py-3 px-4">Phone</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {blocks.map((blk) => (
                    <tr key={blk.block_id} className="hover:bg-slate-50/60">
                      <td className="py-3 px-4 font-medium text-slate-900">{blk.block_name}</td>
                      <td className="py-3 px-4 text-slate-700">{blk.warden_name}</td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-600">
                        {blk.phone}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => openEditBlock(blk)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-md cursor-pointer"
                        >
                          <Edit2 className="w-3 h-3" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteBlock(blk)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-700 border border-red-200 hover:bg-red-50 rounded-md cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Assign Complaint to Staff (FR-07) */}
      {assignTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  Assign Complaint #{assignTarget.complaint_id}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {assignTarget.category_name} · {assignTarget.block_name} Room{' '}
                  {assignTarget.room_no}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAssignTarget(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {staffMembers.length === 0 ? (
              <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-900 space-y-3">
                <p>No maintenance staff accounts exist yet. Add a staff member first.</p>
                <button
                  type="button"
                  onClick={() => {
                    setAssignTarget(null);
                    openAddUser('Staff');
                  }}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
                >
                  Add Maintenance Staff
                </button>
              </div>
            ) : (
              <form onSubmit={handleAssignSubmit} className="space-y-4">
                <div>
                  <label htmlFor="assign-staff" className="block text-sm font-medium text-slate-700 mb-1.5">
                    Select Maintenance Staff <span className="text-red-600">*</span>
                  </label>
                  <select
                    id="assign-staff"
                    required
                    value={selectedStaffId}
                    onChange={(e) => setSelectedStaffId(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="">Choose staff member</option>
                    {staffMembers.map((st) => (
                      <option key={st.user_id} value={st.user_id}>
                        {st.name} ({st.phone})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setAssignTarget(null)}
                    className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={assigning}
                    className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg cursor-pointer"
                  >
                    {assigning ? 'Assigning...' : 'Assign'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Modal: Add / Edit User (FR-10) */}
      {userModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <h2 className="text-lg font-semibold text-slate-900">
                {editingUser ? `Edit ${editingUser.name}` : 'Add User'}
              </h2>
              <button
                type="button"
                onClick={() => setUserModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveUser} className="space-y-4">
              {(!editingUser || editingUser.role !== 'Admin') && (
                <div>
                  <label htmlFor="u-role" className="block text-sm font-medium text-slate-700 mb-1.5">
                    Role <span className="text-red-600">*</span>
                  </label>
                  <select
                    id="u-role"
                    value={uRole}
                    onChange={(e) => setURole(e.target.value as 'Student' | 'Staff')}
                    className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="Staff">Maintenance Staff</option>
                    <option value="Student">Student</option>
                  </select>
                </div>
              )}

              <div>
                <label htmlFor="u-name" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Full Name <span className="text-red-600">*</span>
                </label>
                <input
                  id="u-name"
                  type="text"
                  required
                  maxLength={50}
                  value={uName}
                  onChange={(e) => setUName(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              {uRole === 'Student' && editingUser?.role !== 'Admin' && (
                <div>
                  <label htmlFor="u-usn" className="block text-sm font-medium text-slate-700 mb-1.5">
                    USN <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="u-usn"
                    type="text"
                    required
                    maxLength={10}
                    value={uUsn}
                    onChange={(e) => setUUsn(e.target.value.toUpperCase())}
                    className="w-full px-3.5 py-2 text-sm font-mono uppercase bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="u-email" className="block text-sm font-medium text-slate-700 mb-1.5">
                    Email <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="u-email"
                    type="email"
                    required
                    maxLength={50}
                    value={uEmail}
                    onChange={(e) => setUEmail(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="u-phone" className="block text-sm font-medium text-slate-700 mb-1.5">
                    Phone <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="u-phone"
                    type="tel"
                    required
                    maxLength={10}
                    value={uPhone}
                    onChange={(e) => setUPhone(e.target.value.replace(/\D/g, ''))}
                    className="w-full px-3.5 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="u-pw" className="block text-sm font-medium text-slate-700 mb-1.5">
                  {editingUser ? 'New Password (leave blank to keep current)' : 'Password *'}
                </label>
                <input
                  id="u-pw"
                  type="password"
                  required={!editingUser}
                  minLength={editingUser && !uPassword ? undefined : 6}
                  value={uPassword}
                  onChange={(e) => setUPassword(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setUserModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingUser}
                  className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {savingUser ? 'Saving...' : 'Save User'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Add / Edit Category (FR-11) */}
      {catModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <h2 className="text-lg font-semibold text-slate-900">
                {editingCat ? 'Edit Category' : 'Add Complaint Category'}
              </h2>
              <button
                type="button"
                onClick={() => setCatModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveCategory} className="space-y-4">
              <div>
                <label htmlFor="cat-name" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Category Name <span className="text-red-600">*</span>
                </label>
                <input
                  id="cat-name"
                  type="text"
                  required
                  maxLength={50}
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label htmlFor="cat-desc" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Description
                </label>
                <input
                  id="cat-desc"
                  type="text"
                  maxLength={100}
                  value={catDesc}
                  onChange={(e) => setCatDesc(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setCatModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingCat}
                  className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {savingCat ? 'Saving...' : 'Save Category'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Add / Edit Hostel Block (FR-11) */}
      {blockModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <h2 className="text-lg font-semibold text-slate-900">
                {editingBlock ? 'Edit Hostel Block' : 'Add Hostel Block'}
              </h2>
              <button
                type="button"
                onClick={() => setBlockModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveBlock} className="space-y-4">
              <div>
                <label htmlFor="blk-name" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Block Name <span className="text-red-600">*</span>
                </label>
                <input
                  id="blk-name"
                  type="text"
                  required
                  maxLength={50}
                  value={blockName}
                  onChange={(e) => setBlockName(e.target.value)}
                  placeholder="e.g., Block D"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label htmlFor="blk-warden" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Warden Name <span className="text-red-600">*</span>
                </label>
                <input
                  id="blk-warden"
                  type="text"
                  required
                  maxLength={50}
                  value={wardenName}
                  onChange={(e) => setWardenName(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label htmlFor="blk-phone" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Phone Number (10 digits) <span className="text-red-600">*</span>
                </label>
                <input
                  id="blk-phone"
                  type="tel"
                  required
                  maxLength={10}
                  value={blockPhone}
                  onChange={(e) => setBlockPhone(e.target.value.replace(/\D/g, ''))}
                  className="w-full px-3.5 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setBlockModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingBlock}
                  className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {savingBlock ? 'Saving...' : 'Save Block'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
