import { ContactCategory, SubmissionStatus } from './types';

export const SUBMISSION_CATEGORY_OPTIONS: { value: ContactCategory; label: string }[] = [
  { value: 'general', label: 'General Enquiry' },
  { value: 'software_development', label: 'Software Development Enquiry' },
  { value: 'digital_innovation', label: 'Digital Innovation / Project Enquiry' },
  { value: 'technology', label: 'Technology & R&D' },
  { value: 'projects', label: 'Projects Enquiry' },
  { value: 'services', label: 'Digital Services' },
  { value: 'business', label: 'Business Enquiry' },
  { value: 'partnership', label: 'Partnership Enquiry' },
  { value: 'esports', label: 'Esports Division Enquiry' },
  { value: 'support', label: 'Support Request' },
  { value: 'other', label: 'Other Enquiry' },
];

export const CATEGORY_LABEL_MAP: Record<string, string> = {
  general: 'General Enquiry',
  software_development: 'Software Development',
  digital_innovation: 'Digital Innovation / Project',
  technology: 'Technology & R&D',
  projects: 'Projects',
  services: 'Digital Services',
  business: 'Business Enquiry',
  esports: 'Esports Division',
  partnership: 'Partnership',
  support: 'Support',
  other: 'Other',
  account: 'Account Support',
  technical: 'Technical Support',
  billing: 'Billing Support',
  tournament_registration: 'Tournament Registration',
  competition_registration: 'Competition Registration',
  user_registration: 'User Registration',
};

export function getCategoryLabel(category?: string): string {
  if (!category) return 'General Enquiry';
  return CATEGORY_LABEL_MAP[category] || category.replace(/_/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase());
}

export const SUBMISSION_STATUS_OPTIONS: { value: SubmissionStatus; label: string }[] = [
  { value: 'new', label: 'New' },
  { value: 'reviewed', label: 'Reviewed' },
  { value: 'replied', label: 'Replied' },
  { value: 'archived', label: 'Archived' },
];

export interface PublicSubmissionPayload {
  name: string;
  email: string;
  phone?: string;
  organization?: string;
  category: ContactCategory;
  sourceForm: string;
  sourcePath?: string;
  subject: string;
  message: string;
  extraDetails?: Record<string, string>;
  website?: string; // Honeypot field — must stay empty
  idempotencyKey?: string;
}

export interface PublicSubmissionResponse {
  ok: boolean;
  saved: boolean;
  duplicate?: boolean;
  submissionId: string;
  referenceId: string;
  submittedAt: string;
  status: SubmissionStatus;
  message: string;
}

export function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `sub-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

/**
 * Single reusable helper for ALL existing and future public forms.
 * Sends validated form payloads to POST /api/submissions so every submission
 * is stored in the database and appears inside Admin Dashboard → Contact Messages
 * without requiring email delivery credentials.
 */
export async function submitPublicForm(
  payload: PublicSubmissionPayload
): Promise<PublicSubmissionResponse> {
  const res = await fetch('/api/submissions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: payload.name.trim().slice(0, 100),
      email: payload.email.trim().slice(0, 200),
      phone: payload.phone ? payload.phone.trim().slice(0, 40) : '',
      organization: payload.organization ? payload.organization.trim().slice(0, 120) : '',
      category: payload.category,
      sourceForm: payload.sourceForm.trim().slice(0, 100),
      sourcePath:
        payload.sourcePath && payload.sourcePath.startsWith('/')
          ? payload.sourcePath.slice(0, 120)
          : typeof window !== 'undefined'
            ? window.location.pathname.slice(0, 120)
            : '/contact',
      subject: payload.subject.trim().slice(0, 160),
      message: payload.message.trim().slice(0, 4000),
      extraDetails: payload.extraDetails,
      website: payload.website || '',
      idempotencyKey: payload.idempotencyKey || generateIdempotencyKey(),
    }),
  });

  const data = (await res.json().catch(() => ({}))) as Partial<PublicSubmissionResponse> & {
    error?: string;
  };

  if (!res.ok || !data.ok || !data.saved) {
    throw new Error(
      data.error || 'Unable to save your submission right now. Please check your details and try again.'
    );
  }

  return {
    ok: true,
    saved: true,
    duplicate: Boolean(data.duplicate),
    submissionId: data.submissionId || '',
    referenceId: data.referenceId || data.submissionId || '',
    submittedAt: data.submittedAt || new Date().toISOString(),
    status: data.status || 'new',
    message: data.message || 'Submission Received Successfully',
  };
}

export function formatSubmissionDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
