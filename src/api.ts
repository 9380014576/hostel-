import type {
  AuthStatus,
  Complaint,
  ComplaintCategory,
  ComplaintPriority,
  ComplaintStatus,
  HostelBlock,
  ReportData,
  User,
} from './types';

// Held strictly in JS memory — never persisted to localStorage or sessionStorage.
let authToken: string | null = null;

export function setAuthToken(token: string | null): void {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }

  const res = await fetch(path, {
    ...options,
    headers,
  });

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : null;

  if (!res.ok) {
    const message =
      (data && typeof data.error === 'string' && data.error) ||
      `Request failed with status ${res.status}`;
    throw new Error(message);
  }

  return data as T;
}

export const api = {
  getAuthStatus: () => apiRequest<AuthStatus>('/api/auth/status'),

  setupAdmin: (payload: { name: string; email: string; phone: string; password: string }) =>
    apiRequest<{ message: string; token: string; user: User }>('/api/auth/setup-admin', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  registerStudent: (payload: {
    name: string;
    usn: string;
    email: string;
    phone: string;
    password: string;
  }) =>
    apiRequest<{ message: string; token: string; user: User }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string }) =>
    apiRequest<{ token: string; user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getBlocks: () => apiRequest<{ blocks: HostelBlock[] }>('/api/blocks'),

  getCategories: () => apiRequest<{ categories: ComplaintCategory[] }>('/api/categories'),

  getComplaints: (status?: string) => {
    const qs = status && status !== 'All' ? `?status=${encodeURIComponent(status)}` : '';
    return apiRequest<{ complaints: Complaint[] }>(`/api/complaints${qs}`);
  },

  createComplaint: (payload: {
    category_id: number;
    block_id: number;
    room_no: string;
    priority: ComplaintPriority;
    description: string;
  }) =>
    apiRequest<{ message: string; complaint: Complaint }>('/api/complaints', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  withdrawComplaint: (complaintId: number) =>
    apiRequest<{ message: string; complaint: Complaint }>(
      `/api/complaints/${complaintId}/withdraw`,
      { method: 'POST', body: JSON.stringify({}) },
    ),

  submitFeedback: (complaintId: number, payload: { rating: number; comments: string }) =>
    apiRequest<{ message: string; complaint: Complaint }>(
      `/api/complaints/${complaintId}/feedback`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    ),

  assignComplaint: (complaintId: number, staffId: number) =>
    apiRequest<{ message: string; complaint: Complaint }>(
      `/api/complaints/${complaintId}/assign`,
      {
        method: 'POST',
        body: JSON.stringify({ staff_id: staffId }),
      },
    ),

  updateComplaintStatus: (
    complaintId: number,
    payload: { status: Extract<ComplaintStatus, 'In Progress' | 'Resolved' | 'Not Resolved'>; remarks: string },
  ) =>
    apiRequest<{ message: string; complaint: Complaint }>(
      `/api/complaints/${complaintId}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
    ),

  adminGetUsers: (role?: string) => {
    const qs = role && role !== 'All' ? `?role=${encodeURIComponent(role)}` : '';
    return apiRequest<{ users: User[] }>(`/api/admin/users${qs}`);
  },

  adminCreateUser: (payload: {
    name: string;
    usn?: string;
    email: string;
    phone: string;
    role: 'Student' | 'Staff';
    password: string;
  }) =>
    apiRequest<{ user: User }>('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  adminUpdateUser: (
    userId: number,
    payload: {
      name: string;
      usn?: string;
      email: string;
      phone: string;
      role: 'Student' | 'Staff' | 'Admin';
      password?: string;
    },
  ) =>
    apiRequest<{ user: User }>(`/api/admin/users/${userId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  adminDeleteUser: (userId: number) =>
    apiRequest<{ message: string }>(`/api/admin/users/${userId}`, {
      method: 'DELETE',
    }),

  adminCreateCategory: (payload: { category_name: string; description: string }) =>
    apiRequest<{ category: ComplaintCategory }>('/api/admin/categories', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  adminUpdateCategory: (id: number, payload: { category_name: string; description: string }) =>
    apiRequest<{ category: ComplaintCategory }>(`/api/admin/categories/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  adminDeleteCategory: (id: number) =>
    apiRequest<{ message: string }>(`/api/admin/categories/${id}`, {
      method: 'DELETE',
    }),

  adminCreateBlock: (payload: { block_name: string; warden_name: string; phone: string }) =>
    apiRequest<{ block: HostelBlock }>('/api/admin/blocks', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  adminUpdateBlock: (id: number, payload: { block_name: string; warden_name: string; phone: string }) =>
    apiRequest<{ block: HostelBlock }>(`/api/admin/blocks/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  adminDeleteBlock: (id: number) =>
    apiRequest<{ message: string }>(`/api/admin/blocks/${id}`, {
      method: 'DELETE',
    }),

  adminGetReports: (fromDate: string, toDate: string) => {
    const params = new URLSearchParams();
    if (fromDate) params.set('from_date', fromDate);
    if (toDate) params.set('to_date', toDate);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return apiRequest<ReportData>(`/api/admin/reports${qs}`);
  },

  adminDownloadReportExcel: async (fromDate = '', toDate = '') => {
    const params = new URLSearchParams();
    if (fromDate) params.set('from_date', fromDate);
    if (toDate) params.set('to_date', toDate);
    const qs = params.toString() ? `?${params.toString()}` : '';
    const headers: Record<string, string> = {};
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }
    const res = await fetch(`/api/admin/reports/excel${qs}`, { headers });
    if (!res.ok) {
      let msg = 'Failed to export Excel report.';
      try {
        const err = await res.json();
        if (err?.error) msg = err.error;
      } catch {
        // Ignore parse error on non-JSON failure
      }
      throw new Error(msg);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hostel_complaints_report_${new Date().toISOString().slice(0, 10)}.xlsx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  adminDownloadBackup: async () => {
    const headers: Record<string, string> = {};
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }
    const res = await fetch('/api/admin/backup', { headers });
    if (!res.ok) {
      throw new Error('Failed to generate backup.');
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hcms_backup_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
};
