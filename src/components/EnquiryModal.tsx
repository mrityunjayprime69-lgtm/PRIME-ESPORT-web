import { useState, useRef, useEffect, FormEvent } from 'react';
import { X, CheckCircle2, Loader2, Copy, Check } from 'lucide-react';
import { ContactCategory } from '../lib/types';
import {
  SUBMISSION_CATEGORY_OPTIONS,
  getCategoryLabel,
  generateIdempotencyKey,
  submitPublicForm,
  formatSubmissionDateTime,
  PublicSubmissionResponse,
} from '../lib/submissions';

interface EnquiryModalProps {
  open: boolean;
  onClose: () => void;
  defaultCategory: ContactCategory;
  sourceForm: string;
  sourcePath: string;
  heading: string;
  subtitle?: string;
  defaultSubject?: string;
  extraDetails?: Record<string, string>;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function EnquiryModal({
  open,
  onClose,
  defaultCategory,
  sourceForm,
  sourcePath,
  heading,
  subtitle,
  defaultSubject = '',
  extraDetails,
}: EnquiryModalProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [organization, setOrganization] = useState('');
  const [category, setCategory] = useState<ContactCategory>(defaultCategory);
  const [subject, setSubject] = useState(defaultSubject);
  const [message, setMessage] = useState('');
  const [website, setWebsite] = useState(''); // Hidden anti-spam honeypot
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<PublicSubmissionResponse | null>(null);
  const [copiedRef, setCopiedRef] = useState(false);

  const submitLockRef = useRef(false);
  const idempotencyKeyRef = useRef<string>(generateIdempotencyKey());

  useEffect(() => {
    if (open) {
      setCategory(defaultCategory);
      setSubject(defaultSubject);
      setError(null);
      setReceipt(null);
      setCopiedRef(false);
      idempotencyKeyRef.current = generateIdempotencyKey();
    }
  }, [open, defaultCategory, defaultSubject]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, submitting, onClose]);

  if (!open) return null;

  const validate = (): string | null => {
    if (!name.trim()) return 'Please enter your full name.';
    if (!email.trim() || !EMAIL_PATTERN.test(email.trim())) {
      return 'Please enter a valid email address.';
    }
    if (!subject.trim()) return 'Please enter a subject for your enquiry.';
    if (message.trim().length < 5) {
      return 'Please enter a message of at least 5 characters.';
    }
    return null;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current || submitting) return;

    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);
    setError(null);

    try {
      const response = await submitPublicForm({
        name,
        email,
        phone,
        organization,
        category,
        sourceForm,
        sourcePath,
        subject,
        message,
        extraDetails,
        website,
        idempotencyKey: idempotencyKeyRef.current,
      });

      setReceipt(response);
      setName('');
      setEmail('');
      setPhone('');
      setOrganization('');
      setSubject('');
      setMessage('');
      setWebsite('');
      idempotencyKeyRef.current = generateIdempotencyKey();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to save your submission right now. Please try again.'
      );
    } finally {
      setSubmitting(false);
      submitLockRef.current = false;
    }
  };

  const copyReference = async () => {
    if (!receipt?.referenceId) return;
    try {
      await navigator.clipboard.writeText(receipt.referenceId);
      setCopiedRef(true);
      setTimeout(() => setCopiedRef(false), 2000);
    } catch {
      // clipboard unavailable
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="enquiry-modal-heading"
    >
      <div className="w-full max-w-2xl bg-[#111114] border border-white/15 p-6 sm:p-8 chamfer-card my-auto">
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#FF1E32]">
              {sourceForm}
            </p>
            <h2
              id="enquiry-modal-heading"
              className="text-2xl font-bold uppercase text-white mt-1"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {heading}
            </h2>
            {subtitle && <p className="mt-1.5 text-sm text-[#A1A1AA]">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="text-[#A1A1AA] hover:text-white p-1 cursor-pointer disabled:opacity-50"
            aria-label="Close enquiry modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {receipt ? (
          <div className="py-6 text-center space-y-4">
            <CheckCircle2 className="w-11 h-11 text-emerald-400 mx-auto" />
            <h3 className="text-xl font-semibold text-white">Submission Received Successfully</h3>
            <p className="text-sm text-[#A1A1AA] max-w-md mx-auto leading-relaxed">
              Your enquiry has been saved securely in the PRIME ESPORT database and routed to our Admin Contact Messages inbox for review.
            </p>
            <div className="bg-[#050505] border border-white/10 p-4 max-w-md mx-auto text-left space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#A1A1AA]">Reference ID</span>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-white font-semibold">{receipt.referenceId}</span>
                  <button
                    type="button"
                    onClick={copyReference}
                    className="text-[#A1A1AA] hover:text-white cursor-pointer"
                    title="Copy reference ID"
                    aria-label="Copy reference ID"
                  >
                    {copiedRef ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#A1A1AA]">Category</span>
                <span className="text-white">{getCategoryLabel(category)}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#A1A1AA]">Source Form</span>
                <span className="text-white">{sourceForm}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#A1A1AA]">Submitted</span>
                <span className="text-white tabular-nums">
                  {formatSubmissionDateTime(receipt.submittedAt)}
                </span>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setReceipt(null)}
                className="px-4 py-2 text-sm text-[#A1A1AA] hover:text-white border border-white/15 cursor-pointer"
              >
                Submit Another
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2 bg-[#FF1E32] hover:bg-[#B80020] text-white text-sm font-semibold chamfer-sm cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            {/* Hidden anti-spam honeypot */}
            <div className="hidden" aria-hidden="true">
              <label htmlFor="modal-enquiry-website">Website</label>
              <input
                id="modal-enquiry-website"
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="modal-enquiry-name" className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                  Full Name <span className="text-[#FF1E32]">*</span>
                </label>
                <input
                  id="modal-enquiry-name"
                  required
                  maxLength={100}
                  disabled={submitting}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full bg-[#050505] border border-white/15 focus:border-[#FF1E32] px-3.5 py-2.5 text-sm text-white outline-none disabled:opacity-60"
                />
              </div>
              <div>
                <label htmlFor="modal-enquiry-email" className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                  Email Address <span className="text-[#FF1E32]">*</span>
                </label>
                <input
                  id="modal-enquiry-email"
                  type="email"
                  required
                  maxLength={200}
                  disabled={submitting}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-[#050505] border border-white/15 focus:border-[#FF1E32] px-3.5 py-2.5 text-sm text-white outline-none disabled:opacity-60"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="modal-enquiry-phone" className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                  Phone Number (Optional)
                </label>
                <input
                  id="modal-enquiry-phone"
                  type="tel"
                  maxLength={40}
                  disabled={submitting}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+1 555 000 0000"
                  className="w-full bg-[#050505] border border-white/15 focus:border-[#FF1E32] px-3.5 py-2.5 text-sm text-white outline-none disabled:opacity-60"
                />
              </div>
              <div>
                <label htmlFor="modal-enquiry-org" className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                  Company / Organization (Optional)
                </label>
                <input
                  id="modal-enquiry-org"
                  maxLength={120}
                  disabled={submitting}
                  value={organization}
                  onChange={(e) => setOrganization(e.target.value)}
                  className="w-full bg-[#050505] border border-white/15 focus:border-[#FF1E32] px-3.5 py-2.5 text-sm text-white outline-none disabled:opacity-60"
                />
              </div>
            </div>

            <div>
              <label htmlFor="modal-enquiry-category" className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                Enquiry Category
              </label>
              <select
                id="modal-enquiry-category"
                disabled={submitting}
                value={category}
                onChange={(e) => setCategory(e.target.value as ContactCategory)}
                className="w-full bg-[#050505] border border-white/15 focus:border-[#FF1E32] px-3.5 py-2.5 text-sm text-white outline-none disabled:opacity-60"
              >
                {SUBMISSION_CATEGORY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="modal-enquiry-subject" className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                Subject <span className="text-[#FF1E32]">*</span>
              </label>
              <input
                id="modal-enquiry-subject"
                required
                maxLength={160}
                disabled={submitting}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full bg-[#050505] border border-white/15 focus:border-[#FF1E32] px-3.5 py-2.5 text-sm text-white outline-none disabled:opacity-60"
              />
            </div>

            <div>
              <label htmlFor="modal-enquiry-message" className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                Message / Details <span className="text-[#FF1E32]">*</span>
              </label>
              <textarea
                id="modal-enquiry-message"
                required
                minLength={5}
                maxLength={4000}
                rows={4}
                disabled={submitting}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className="w-full bg-[#050505] border border-white/15 focus:border-[#FF1E32] px-3.5 py-2.5 text-sm text-white outline-none resize-y disabled:opacity-60"
              />
            </div>

            {error && (
              <div
                role="alert"
                className="p-3 bg-[#FF1E32]/10 border border-[#FF1E32]/30 text-xs text-[#FF1E32]"
              >
                {error}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="px-4 py-2 text-sm text-[#A1A1AA] hover:text-white border border-white/15 cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center justify-center gap-2 px-6 py-2.5 bg-[#FF1E32] hover:bg-[#B80020] text-white text-sm font-semibold uppercase tracking-wide chamfer-sm transition-colors cursor-pointer disabled:opacity-60"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{submitting ? 'Submitting...' : 'Submit Enquiry'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
