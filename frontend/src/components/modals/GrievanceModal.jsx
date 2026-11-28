import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import api from '../../services/api';
import { useLanguage } from '../../context/LanguageContext';
import { MessageSquare, CheckCircle2, AlertCircle, X } from 'lucide-react';

const GrievanceModal = ({ isOpen, onClose, onGrievanceSubmitted }) => {
  const { t, language } = useLanguage();
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    if (isOpen) {
      document.body.style.overflow = 'hidden';
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.body.style.overflow = 'unset';
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  const [formData, setFormData] = useState({
    category: 'Gas Supply & Distribution',
    priority: 'Medium',
    subject: '',
    description: ''
  });

  if (!isOpen) return null;
  if (typeof document === 'undefined') return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.subject.trim() || !formData.description.trim()) {
      setError('Please provide subject and description.');
      return;
    }

    try {
      setSubmitting(true);
      setError('');
      const res = await api.post('/complaints', formData);
      if (res.data.success) {
        setSuccess(true);
        setTimeout(() => {
          setSuccess(false);
          onClose();
          if (onGrievanceSubmitted) onGrievanceSubmitted(res.data.data);
        }, 1800);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to submit grievance.');
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div 
      className="fixed inset-0 z-[9999] overflow-y-auto bg-slate-950/80 backdrop-blur-sm p-3 sm:p-6 flex flex-col"
      onClick={onClose}
    >
      <div 
        className="relative w-full max-w-lg bg-white rounded-3xl shadow-2xl border border-slate-200 flex flex-col max-h-[calc(100vh-2rem)] sm:max-h-[min(88vh,580px)] overflow-hidden m-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-gradient-to-r from-sky-600 to-indigo-700 p-4 sm:p-5 text-white flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/20 flex items-center justify-center flex-shrink-0">
              <MessageSquare className="w-5 h-5 text-white" />
            </div>
            <div>
              <h3 className="text-sm font-bold tracking-wide">
                {t('grievanceTitle', 'Lodge Grievance & Community Suggestion')}
              </h3>
              <p className="text-[11px] text-sky-100">
                {t('grievanceDesc', 'Direct village coordinator and administrative escalation')}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-white/80 hover:text-white hover:bg-white/10 transition-colors flex-shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {success ? (
          <div className="p-8 text-center space-y-3">
            <div className="w-14 h-14 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <h4 className="text-base font-bold text-slate-900">
              {t('ticketRegistered', 'Grievance Ticket Registered!')}
            </h4>
            <p className="text-xs text-slate-500">
              {t('ticketRegisteredDesc', 'Your ticket has been logged and assigned for coordinator review.')}
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto flex-1 min-h-0">
            {error && (
              <div className="p-3 bg-rose-50 text-rose-700 text-xs rounded-xl border border-rose-200 font-medium flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {t('grievanceCategory', 'Grievance Category')}
              </label>
              <select
                value={formData.category}
                onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-medium"
              >
                <option value="Gas Supply & Distribution">Gas Supply & Distribution</option>
                <option value="Waste Collection Service">Waste Collection Service</option>
                <option value="Fertilizer & Slurry Allocation">Fertilizer & Slurry Allocation</option>
                <option value="Billing & Financial Records">Billing & Financial Records</option>
                <option value="Coordinator / Worker Conduct">Coordinator / Worker Conduct</option>
                <option value="Subsidy & Scheme Application">Subsidy & Scheme Application</option>
                <option value="General Suggestion / Feedback">General Suggestion / Feedback</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {t('subjectSummary', 'Subject Summary')}
              </label>
              <input
                type="text"
                placeholder={t('subjectPlaceholder', 'e.g. Irregular waste pickup timing on street 3')}
                value={formData.subject}
                onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-medium"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {t('detailedExplanation', 'Detailed Explanation')}
              </label>
              <textarea
                rows={3}
                placeholder={t('explanationPlaceholder', 'Provide complete details to help the village coordinator resolve this promptly.')}
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-medium"
                required
              />
            </div>

            <div className="pt-2 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50"
              >
                {t('cancel', 'Cancel')}
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold shadow-md shadow-sky-600/30 flex items-center gap-2"
              >
                <MessageSquare className="w-4 h-4" />
                <span>{submitting ? 'Submitting...' : t('submitGrievance', 'Submit Grievance')}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>,
    document.body
  );
};

export default GrievanceModal;
