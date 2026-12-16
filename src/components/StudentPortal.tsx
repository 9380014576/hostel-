import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Building, CheckCircle2, MessageSquarePlus, Plus, Search, Star, X } from 'lucide-react';
import { api } from '../api';
import type {
  Complaint,
  ComplaintCategory,
  ComplaintPriority,
  ComplaintStatus,
  HostelBlock,
  User,
} from '../types';
import { PriorityText, StatusText } from './StatusText';

export type StudentTab = 'complaints' | 'submit' | 'blocks';

interface StudentPortalProps {
  user: User;
  activeTab: StudentTab;
  onTabChange: (tab: StudentTab) => void;
}

const STATUS_FILTERS: ('All' | ComplaintStatus)[] = [
  'All',
  'Pending',
  'Assigned',
  'In Progress',
  'Resolved',
  'Not Resolved',
  'Withdrawn',
];

export function StudentPortal({ user, activeTab, onTabChange }: StudentPortalProps) {
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [blocks, setBlocks] = useState<HostelBlock[]>([]);
  const [categories, setCategories] = useState<ComplaintCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [banner, setBanner] = useState('');

  // Filter & search
  const [statusFilter, setStatusFilter] = useState<'All' | ComplaintStatus>('All');
  const [search, setSearch] = useState('');

  // Submit Complaint Form (FR-03)
  const [categoryId, setCategoryId] = useState('');
  const [blockId, setBlockId] = useState('');
  const [roomNo, setRoomNo] = useState('');
  const [priority, setPriority] = useState<ComplaintPriority>('Medium');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Feedback Modal (FR-13)
  const [feedbackTarget, setFeedbackTarget] = useState<Complaint | null>(null);
  const [rating, setRating] = useState(5);
  const [comments, setComments] = useState('');
  const [submittingFeedback, setSubmittingFeedback] = useState(false);

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [cRes, bRes, catRes] = await Promise.all([
        api.getComplaints(),
        api.getBlocks(),
        api.getCategories(),
      ]);
      setComplaints(cRes.complaints);
      setBlocks(bRes.blocks);
      setCategories(catRes.categories);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load student data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const filteredComplaints = useMemo(() => {
    const q = search.trim().toLowerCase();
    return complaints.filter((c) => {
      if (statusFilter !== 'All' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        String(c.complaint_id).includes(q) ||
        c.category_name.toLowerCase().includes(q) ||
        c.block_name.toLowerCase().includes(q) ||
        c.room_no.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q)
      );
    });
  }, [complaints, statusFilter, search]);

  const handleSubmitComplaint = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBanner('');
    if (!categoryId || !blockId || !roomNo.trim() || !description.trim()) {
      setError('Please complete all mandatory complaint fields.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.createComplaint({
        category_id: Number(categoryId),
        block_id: Number(blockId),
        room_no: roomNo.trim(),
        priority,
        description: description.trim(),
      });
      setComplaints((prev) => [res.complaint, ...prev]);
      setCategoryId('');
      setBlockId('');
      setRoomNo('');
      setPriority('Medium');
      setDescription('');
      setBanner(res.message);
      onTabChange('complaints');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit complaint.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleWithdraw = async (complaint: Complaint) => {
    setError('');
    setBanner('');
    try {
      const res = await api.withdrawComplaint(complaint.complaint_id);
      setComplaints((prev) =>
        prev.map((c) => (c.complaint_id === complaint.complaint_id ? res.complaint : c)),
      );
      setBanner(`Complaint #${complaint.complaint_id} has been withdrawn.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to withdraw complaint.');
    }
  };

  const handleSubmitFeedback = async (e: FormEvent) => {
    e.preventDefault();
    if (!feedbackTarget) return;
    setError('');
    setSubmittingFeedback(true);
    try {
      const res = await api.submitFeedback(feedbackTarget.complaint_id, {
        rating,
        comments: comments.trim(),
      });
      setComplaints((prev) =>
        prev.map((c) =>
          c.complaint_id === feedbackTarget.complaint_id ? res.complaint : c,
        ),
      );
      setBanner(`Feedback recorded for Complaint #${feedbackTarget.complaint_id}.`);
      setFeedbackTarget(null);
      setRating(5);
      setComments('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit feedback.');
    } finally {
      setSubmittingFeedback(false);
    }
  };

  return (
    <div className="space-y-6">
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

      {/* FR-04, FR-05, FR-13: My Complaints */}
      {activeTab === 'complaints' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-slate-900">My Complaints</h1>
              <p className="text-sm text-slate-500 mt-0.5">
                {user.name} · <span className="font-mono">{user.usn}</span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => onTabChange('submit')}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Submit Complaint
            </button>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-medium text-slate-500">Total Submitted</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                {complaints.length}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-medium text-slate-500">Pending Assignment</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-amber-700 mt-1">
                {complaints.filter((c) => c.status === 'Pending').length}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-medium text-slate-500">Assigned / Active</div>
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
              {STATUS_FILTERS.map((s) => (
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
                placeholder="Search ID, category, room..."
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
              <div className="p-12 text-center space-y-3">
                <p className="text-base font-medium text-slate-900">No complaints found</p>
                <p className="text-sm text-slate-500 max-w-md mx-auto">
                  {complaints.length === 0
                    ? 'You have not reported any hostel maintenance issues yet.'
                    : 'No complaints match the selected filter or search query.'}
                </p>
                {complaints.length === 0 && (
                  <button
                    type="button"
                    onClick={() => onTabChange('submit')}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Log First Complaint
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-4">ID</th>
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-4">Category & Location</th>
                      <th className="py-3 px-4">Description</th>
                      <th className="py-3 px-4">Priority</th>
                      <th className="py-3 px-4">Status & Remarks</th>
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
                          <div className="font-medium text-slate-900">{c.category_name}</div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            {c.block_name} · Room <span className="font-mono">{c.room_no}</span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 max-w-xs">
                          <p className="text-slate-700 leading-snug">{c.description}</p>
                          {c.staff_name && (
                            <p className="text-xs text-slate-500 mt-1">
                              Assigned to {c.staff_name}
                            </p>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          <PriorityText priority={c.priority} />
                        </td>
                        <td className="py-3.5 px-4">
                          <StatusText status={c.status} />
                          {c.remarks && (
                            <p className="text-xs text-slate-600 mt-1 max-w-xs">
                              Note: {c.remarks}
                            </p>
                          )}
                          {c.feedback && (
                            <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                              Rated {c.feedback.rating}/5
                              {c.feedback.comments ? ` · "${c.feedback.comments}"` : ''}
                            </p>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          {c.status === 'Pending' && (
                            <button
                              type="button"
                              onClick={() => handleWithdraw(c)}
                              className="px-3 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                            >
                              Withdraw
                            </button>
                          )}
                          {c.status === 'Resolved' && !c.feedback && (
                            <button
                              type="button"
                              onClick={() => {
                                setFeedbackTarget(c);
                                setRating(5);
                                setComments('');
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-white border border-blue-200 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                            >
                              <MessageSquarePlus className="w-3.5 h-3.5" />
                              Give Feedback
                            </button>
                          )}
                          {c.status !== 'Pending' && !(c.status === 'Resolved' && !c.feedback) && (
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

      {/* FR-03: Submit Complaint Form (SRS Figure 4.2) */}
      {activeTab === 'submit' && (
        <div className="max-w-2xl space-y-6">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Submit Complaint</h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Report an electrical, plumbing, furniture, cleanliness, mess, or Wi-Fi problem.
            </p>
          </div>

          <form
            onSubmit={handleSubmitComplaint}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="cmp-cat" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Complaint Category <span className="text-red-600">*</span>
                </label>
                <select
                  id="cmp-cat"
                  required
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="">Select category</option>
                  {categories.map((cat) => (
                    <option key={cat.category_id} value={cat.category_id}>
                      {cat.category_name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="cmp-block" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Hostel Block <span className="text-red-600">*</span>
                </label>
                <select
                  id="cmp-block"
                  required
                  value={blockId}
                  onChange={(e) => setBlockId(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="">Select block</option>
                  {blocks.map((b) => (
                    <option key={b.block_id} value={b.block_id}>
                      {b.block_name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="cmp-room" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Room Number <span className="text-red-600">*</span>
                </label>
                <input
                  id="cmp-room"
                  type="text"
                  required
                  maxLength={10}
                  value={roomNo}
                  onChange={(e) => setRoomNo(e.target.value)}
                  placeholder="e.g., 104"
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label htmlFor="cmp-priority" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Priority <span className="text-red-600">*</span>
                </label>
                <select
                  id="cmp-priority"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as ComplaintPriority)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="Low">Low</option>
                  <option value="Medium">Medium</option>
                  <option value="High">High</option>
                </select>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="cmp-desc" className="block text-sm font-medium text-slate-700">
                  Description of the Problem <span className="text-red-600">*</span>
                </label>
                <span className="text-xs font-mono tabular-nums text-slate-400">
                  {description.length}/200
                </span>
              </div>
              <textarea
                id="cmp-desc"
                required
                maxLength={200}
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g., Ceiling fan is not working"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 resize-none"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => onTabChange('complaints')}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                {submitting ? 'Submitting...' : 'Submit'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* FR-06: View Hostel Blocks */}
      {activeTab === 'blocks' && (
        <div className="space-y-5">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Hostel Blocks</h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Directory of hostel wings and assigned wardens.
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {blocks.length === 0 ? (
              <div className="p-12 text-center text-sm text-slate-500">
                No hostel blocks available
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Block Name</th>
                    <th className="py-3 px-4">Warden Name</th>
                    <th className="py-3 px-4">Phone Number</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {blocks.map((b) => (
                    <tr key={b.block_id} className="hover:bg-slate-50/60">
                      <td className="py-3.5 px-4 font-medium text-slate-900 flex items-center gap-2">
                        <Building className="w-4 h-4 text-slate-400 shrink-0" />
                        {b.block_name}
                      </td>
                      <td className="py-3.5 px-4 text-slate-700">{b.warden_name}</td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-slate-700">
                        {b.phone}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* FR-13: Give Feedback Modal */}
      {feedbackTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  Feedback for Complaint #{feedbackTarget.complaint_id}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {feedbackTarget.category_name} · {feedbackTarget.block_name} Room{' '}
                  {feedbackTarget.room_no}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFeedbackTarget(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitFeedback} className="space-y-4">
              <div>
                <span className="block text-sm font-medium text-slate-700 mb-2">
                  Rating (1 to 5) <span className="text-red-600">*</span>
                </span>
                <div className="flex items-center gap-2">
                  {[1, 2, 3, 4, 5].map((value) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setRating(value)}
                      className={`inline-flex items-center gap-1 px-3 py-2 text-sm font-mono tabular-nums rounded-lg border transition-colors cursor-pointer ${
                        rating === value
                          ? 'border-blue-600 bg-blue-50 text-blue-700 font-semibold'
                          : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <Star
                        className={`w-4 h-4 ${
                          value <= rating ? 'text-amber-500 fill-amber-500' : 'text-slate-300'
                        }`}
                      />
                      {value}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="fb-comments" className="block text-sm font-medium text-slate-700">
                    Comments (optional)
                  </label>
                  <span className="text-xs font-mono tabular-nums text-slate-400">
                    {comments.length}/200
                  </span>
                </div>
                <textarea
                  id="fb-comments"
                  rows={3}
                  maxLength={200}
                  value={comments}
                  onChange={(e) => setComments(e.target.value)}
                  placeholder="Share how quickly and effectively the issue was resolved"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setFeedbackTarget(null)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingFeedback}
                  className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {submittingFeedback ? 'Saving...' : 'Submit Feedback'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
