import {
  AlertCircle,
  CheckCircle2,
  Clock,
  MinusCircle,
  UserCheck,
  Wrench,
} from 'lucide-react';
import type { ComplaintPriority, ComplaintStatus } from '../types';

export function StatusText({ status }: { status: ComplaintStatus }) {
  switch (status) {
    case 'Pending':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 shrink-0" />
          Pending
        </span>
      );
    case 'Assigned':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 whitespace-nowrap">
          <UserCheck className="w-3.5 h-3.5 shrink-0" />
          Assigned
        </span>
      );
    case 'In Progress':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-700 whitespace-nowrap">
          <Wrench className="w-3.5 h-3.5 shrink-0" />
          In Progress
        </span>
      );
    case 'Resolved':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          Resolved
        </span>
      );
    case 'Not Resolved':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 whitespace-nowrap">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          Not Resolved
        </span>
      );
    case 'Withdrawn':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 whitespace-nowrap">
          <MinusCircle className="w-3.5 h-3.5 shrink-0" />
          Withdrawn
        </span>
      );
  }
}

export function PriorityText({ priority }: { priority: ComplaintPriority }) {
  if (priority === 'High') {
    return <span className="text-xs font-semibold text-red-700 whitespace-nowrap">High</span>;
  }
  if (priority === 'Medium') {
    return <span className="text-xs font-medium text-amber-700 whitespace-nowrap">Medium</span>;
  }
  return <span className="text-xs font-medium text-slate-600 whitespace-nowrap">Low</span>;
}
