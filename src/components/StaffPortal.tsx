import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { CheckCircle2, Search, X } from 'lucide-react';
import { api } from '../api';
import type { Complaint, ComplaintStatus, User } from '../types';
import { PriorityText, StatusText } from './StatusText';

interface StaffPortalProps {
  user: User;
}

const STAFF_FILTERS: ('All' | ComplaintStatus)[] = [
  'All',
  'Assigned',
  'In Progress',
  'Resolved',
  'Not Resolved',
];

type StaffUpdateStatus = 'In Progress' | 'Resolved' | 'Not Resolved';

export function StaffPortal({ user }: StaffPortalProps) {
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [banner, setBanner] = useState('');

  const [statusFilter, setStatusFilter] = useState<'All' | ComplaintStatus>('All');
  const [search, setSearch] = useState('');

  // Update Modal (FR-09)
  const [target, setTarget] = useState<Complaint | null>(null);
  const [newStatus, setNewStatus] = useState<StaffUpdateStatus>('In Progress');
  const [remarks, setRemarks] = useState('');
  const [updating, setUpdating] = useState(false);

  const loadComplaints = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getComplaints();
      setComplaints(res.complaints);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load assigned complaints.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadComplaints();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return complaints.filter((c) => {
      if (statusFilter !== 'All' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        String(c.complaint_id).includes(q) ||
        c.student_name.toLowerCase().includes(q) ||
        c.block_name.toLowerCase().includes(q) ||
        c.room_no.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q)
      );
    });
  }, [complaints, statusFilter, search]);

  const openUpdateModal = (complaint: Complaint) => {
    setTarget(complaint);
    const defaultNext: StaffUpdateStatus =
      complaint.status === 'In Progress' ||
      complaint.status === 'Resolved' ||
      complaint.status === 'Not Resolved'
        ? complaint.status
        : 'In Progress';
    setNewStatus(defaultNext);
    setRemarks(complaint.remarks || '');
    setError('');
  };

  const handleUpdateStatus = async (e: FormEvent) => {
    e.preventDefault();
    if (!target) return;
    setError('');

    if (newStatus === 'Not Resolved' && !remarks.trim()) {
      setError('Remarks are required when marking a complaint as Not Resolved.');
      return;
    }

    setUpdating(true);
    try {
      const res = await api.updateComplaintStatus(target.complaint_id, {
        status: newStatus,
        remarks: remarks.trim(),
      });
      setComplaints((prev) =>
        prev.map((c) => (c.complaint_id === target.complaint_id ? res.complaint : c)),
      );
      setBanner(res.message);
      setTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status.');
    } finally {
      setUpdating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">My Assigned Complaints</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Maintenance Queue · {user.name}
          </p>
        </div>
        <div className="text-xs font-mono tabular-nums text-slate-600">
          {complaints.length} total assigned
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Assigned</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-blue-700 mt-1">
            {complaints.filter((c) => c.status === 'Assigned').length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">In Progress</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-indigo-700 mt-1">
            {complaints.filter((c) => c.status === 'In Progress').length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Resolved</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
            {complaints.filter((c) => c.status === 'Resolved').length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Not Resolved</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-red-700 mt-1">
            {complaints.filter((c) => c.status === 'Not Resolved').length}
          </div>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800 flex items-center justify-between gap-4"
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
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-sm text-emerald-800 flex items-center justify-between gap-4">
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

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {STAFF_FILTERS.map((s) => (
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
            placeholder="Search ID, student, room..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
      </div>

      {/* Assigned Complaints Table (SRS Figure 4.3) */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-10 bg-slate-100 rounded animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <p className="text-base font-medium text-slate-900">No complaints assigned</p>
            <p className="text-sm text-slate-500">
              {complaints.length === 0
                ? 'Complaints assigned to you by the hostel administrator will appear here.'
                : 'No assigned complaints match your current filter.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Complaint ID</th>
                  <th className="py-3 px-4">Student / Room</th>
                  <th className="py-3 px-4">Category & Issue</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Priority</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filtered.map((c) => (
                  <tr key={c.complaint_id} className="hover:bg-slate-50/60 align-top">
                    <td className="py-3.5 px-4 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      #{c.complaint_id}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-medium text-slate-900">{c.student_name}</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {c.block_name} · Room <span className="font-mono">{c.room_no}</span> ·{' '}
                        <span className="font-mono tabular-nums">{c.student_phone}</span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 max-w-xs">
                      <div className="font-medium text-slate-900">{c.category_name}</div>
                      <p className="text-slate-600 text-xs mt-0.5 leading-snug">
                        {c.description}
                      </p>
                      {c.remarks && (
                        <p className="text-xs text-slate-500 mt-1">Remarks: {c.remarks}</p>
                      )}
                    </td>
                    <td className="py-3.5 px-4 font-mono tabular-nums text-xs text-slate-500 whitespace-nowrap">
                      {c.complaint_date}
                    </td>
                    <td className="py-3.5 px-4">
                      <PriorityText priority={c.priority} />
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusText status={c.status} />
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openUpdateModal(c)}
                        className="px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors cursor-pointer"
                      >
                        Update
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* FR-09: Update Complaint Status Modal */}
      {target && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  Update Complaint #{target.complaint_id}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {target.student_name} · {target.block_name} Room {target.room_no}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTarget(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700">
              <span className="font-medium text-slate-900">{target.category_name}:</span>{' '}
              {target.description}
            </div>

            <form onSubmit={handleUpdateStatus} className="space-y-4">
              <div>
                <label htmlFor="stf-status" className="block text-sm font-medium text-slate-700 mb-1.5">
                  New Status <span className="text-red-600">*</span>
                </label>
                <select
                  id="stf-status"
                  value={newStatus}
                  onChange={(e) => setNewStatus(e.target.value as StaffUpdateStatus)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="In Progress">In Progress</option>
                  <option value="Resolved">Resolved</option>
                  <option value="Not Resolved">Not Resolved</option>
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="stf-remarks" className="block text-sm font-medium text-slate-700">
                    Remarks{' '}
                    {newStatus === 'Not Resolved' ? (
                      <span className="text-red-600">* (Required)</span>
                    ) : (
                      <span className="text-slate-400 font-normal">(Optional)</span>
                    )}
                  </label>
                  <span className="text-xs font-mono tabular-nums text-slate-400">
                    {remarks.length}/200
                  </span>
                </div>
                <textarea
                  id="stf-remarks"
                  rows={3}
                  maxLength={200}
                  required={newStatus === 'Not Resolved'}
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder={
                    newStatus === 'Not Resolved'
                      ? 'Explain why the issue could not be resolved'
                      : 'Add technician notes or parts replaced'
                  }
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setTarget(null)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={updating}
                  className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {updating ? 'Saving...' : 'Save Update'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
