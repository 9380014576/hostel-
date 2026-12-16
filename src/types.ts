export type UserRole = 'Student' | 'Staff' | 'Admin';

export type ComplaintPriority = 'Low' | 'Medium' | 'High';

export type ComplaintStatus =
  | 'Pending'
  | 'Assigned'
  | 'In Progress'
  | 'Resolved'
  | 'Not Resolved'
  | 'Withdrawn';

export interface User {
  user_id: number;
  name: string;
  usn: string;
  email: string;
  phone: string;
  role: UserRole;
}

export interface HostelBlock {
  block_id: number;
  block_name: string;
  warden_name: string;
  phone: string;
}

export interface ComplaintCategory {
  category_id: number;
  category_name: string;
  description: string;
}

export interface Feedback {
  feedback_id: number;
  rating: number;
  comments: string;
}

export interface Complaint {
  complaint_id: number;
  user_id: number;
  student_name: string;
  student_usn: string;
  student_phone: string;
  staff_id: number | null;
  staff_name: string;
  category_id: number;
  category_name: string;
  block_id: number;
  block_name: string;
  room_no: string;
  description: string;
  priority: ComplaintPriority;
  complaint_date: string;
  status: ComplaintStatus;
  remarks: string;
  feedback: Feedback | null;
}

export interface AuthStatus {
  adminConfigured: boolean;
  envPasscodeActive: boolean;
}

export interface ReportData {
  total: number;
  fromDate: string | null;
  toDate: string | null;
  byStatus: { status: ComplaintStatus; count: number }[];
  byCategory: { category_name: string; count: number }[];
  byBlock: { block_name: string; count: number }[];
  averageRating: number | null;
  feedbackCount: number;
  complaints: Complaint[];
}
