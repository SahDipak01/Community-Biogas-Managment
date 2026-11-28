import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { Sprout, CheckCircle2, AlertCircle, X, ShieldCheck, Info } from 'lucide-react';

const SlurryRequestModal = ({ isOpen, onClose, onSlurryRequested }) => {
  const { user } = useAuth();
  const [batches, setBatches] = useState([]);
  const [loadingBatches, setLoadingBatches] = useState(false);
  const [selectedBatch, setSelectedBatch] = useState('');
  const [requestedVolume, setRequestedVolume] = useState('');
  const [farmPlotName, setFarmPlotName] = useState('');
  const [farmLocation, setFarmLocation] = useState('');
  const [primaryCrop, setPrimaryCrop] = useState('');
  const [deliveryNotes, setDeliveryNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [successData, setSuccessData] = useState(null);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') handleCancel();
    };
    if (isOpen) {
      document.body.style.overflow = 'hidden';
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.body.style.overflow = 'unset';
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      setLoadingBatches(true);
      setError('');
      setFieldErrors({});
      api.get('/digestate/batches')
        .then((res) => {
          if (res.data.success && Array.isArray(res.data.data)) {
            // Filter only active available batches with inventory
            const activeBatches = res.data.data.filter(
              (b) => b.status === 'Available' && Number(b.availableVolumeLiters) > 0
            );
            setBatches(activeBatches);
            if (activeBatches.length > 0) {
              setSelectedBatch(activeBatches[0]._id);
              setRequestedVolume('150');
            } else {
              setSelectedBatch('');
              setRequestedVolume('');
            }
          }
        })
        .catch((err) => {
          setError(err.response?.data?.message || 'Failed to fetch available digestate batches.');
        })
        .finally(() => {
          setLoadingBatches(false);
        });
    }
  }, [isOpen]);

  if (!isOpen) return null;
  if (typeof document === 'undefined') return null;

  const selectedBatchData = batches.find((b) => b._id === selectedBatch) || null;
  const availableInventory = selectedBatchData ? Number(selectedBatchData.availableVolumeLiters) : 0;

  const resetForm = () => {
    setSelectedBatch(batches.length > 0 ? batches[0]._id : '');
    setRequestedVolume(batches.length > 0 ? '150' : '');
    setFarmPlotName('');
    setFarmLocation('');
    setPrimaryCrop('');
    setDeliveryNotes('');
    setError('');
    setFieldErrors({});
    setSuccessData(null);
    setSubmitting(false);
  };

  const handleCancel = () => {
    resetForm();
    onClose();
  };

  const validate = () => {
    const errors = {};

    if (!selectedBatch) {
      errors.batch = 'Please select an active digestate batch.';
    }

    const vol = Number(requestedVolume);
    if (!requestedVolume || isNaN(vol) || !isFinite(vol)) {
      errors.volume = 'Requested volume is required and must be a valid number.';
    } else if (vol <= 0) {
      errors.volume = 'Requested volume must be greater than zero.';
    } else if (selectedBatchData && vol > availableInventory) {
      errors.volume = `Requested volume (${vol} L) exceeds current available inventory (${availableInventory} L).`;
    } else {
      // Decimal precision check
      const parts = requestedVolume.toString().split('.');
      if (parts[1] && parts[1].length > 2) {
        errors.volume = 'Requested volume cannot have more than 2 decimal places.';
      }
    }

    if (!farmPlotName || !farmPlotName.trim()) {
      errors.farmPlotName = 'Farm plot identification or name is required.';
    } else if (farmPlotName.trim().length > 120) {
      errors.farmPlotName = 'Farm plot name cannot exceed 120 characters.';
    }

    if (!farmLocation || !farmLocation.trim()) {
      errors.farmLocation = 'Farm plot location or landmark is required.';
    } else if (farmLocation.trim().length > 200) {
      errors.farmLocation = 'Farm plot location cannot exceed 200 characters.';
    }

    if (!primaryCrop || !primaryCrop.trim()) {
      errors.primaryCrop = 'Primary crop being cultivated is required.';
    } else if (primaryCrop.trim().length > 80) {
      errors.primaryCrop = 'Primary crop name cannot exceed 80 characters.';
    }

    if (deliveryNotes && deliveryNotes.trim().length > 500) {
      errors.deliveryNotes = 'Additional instructions cannot exceed 500 characters.';
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) {
      setError('Please resolve all validation errors before submitting.');
      return;
    }

    try {
      setSubmitting(true);
      setError('');

      const payload = {
        batchId: selectedBatch,
        requestedVolumeLiters: Number(requestedVolume),
        requestedLiters: Number(requestedVolume),
        farmPlotName: farmPlotName.trim(),
        farmLocation: farmLocation.trim(),
        primaryCrop: primaryCrop.trim(),
        deliveryNotes: deliveryNotes.trim()
      };

      const res = await api.post(`/digestate/batches/${selectedBatch}/request`, payload);

      if (res.data.success) {
        setSuccessData(res.data.data);
        if (onSlurryRequested) {
          onSlurryRequested(res.data.data);
        }
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to submit fertilizer request.');
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div 
      className="fixed inset-0 z-[9999] overflow-y-auto bg-slate-950/80 backdrop-blur-sm p-3 sm:p-6 flex flex-col"
      onClick={handleCancel}
    >
      <div 
        className="relative w-full max-w-xl bg-white rounded-3xl shadow-2xl border border-slate-200 flex flex-col max-h-[calc(100vh-2rem)] sm:max-h-[min(90vh,680px)] overflow-hidden m-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-gradient-to-r from-emerald-600 to-green-700 p-4 sm:p-5 text-white flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/20 flex items-center justify-center flex-shrink-0">
              <Sprout className="w-5 h-5 text-white" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold tracking-wide">
                Request Bio-Slurry Organic Fertilizer
              </h3>
              <p className="text-[11px] text-emerald-100">
                High-NPK nutrient-rich organic digestate for village agriculture
              </p>
            </div>
          </div>
          <button
            onClick={handleCancel}
            className="p-2 rounded-xl text-white/80 hover:text-white hover:bg-white/10 transition-colors flex-shrink-0"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {successData ? (
          <div className="p-6 sm:p-8 text-center space-y-4 overflow-y-auto flex-1">
            <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto shadow-inner">
              <CheckCircle2 className="w-10 h-10" />
            </div>
            <div>
              <h4 className="text-lg font-bold text-slate-900">
                Fertilizer Request Submitted!
              </h4>
              <p className="text-xs text-slate-500 mt-1">
                Your organic bio-slurry allocation request has been registered in the system.
              </p>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 text-left space-y-2 text-xs">
              <div className="flex justify-between py-1 border-b border-slate-200/60">
                <span className="text-slate-500 font-medium">Request Reference:</span>
                <span className="font-extrabold text-emerald-700 tracking-wider">
                  {successData.requestNumber || 'FR-PENDING'}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-200/60">
                <span className="text-slate-500 font-medium">Batch Number:</span>
                <span className="font-bold text-slate-800">{successData.batchNumber || selectedBatchData?.batchNumber}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-200/60">
                <span className="text-slate-500 font-medium">Reserved Volume:</span>
                <span className="font-bold text-slate-900">
                  {successData.requestedVolumeLiters || successData.allocatedLiters} Liters
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-200/60">
                <span className="text-slate-500 font-medium">Farm Plot:</span>
                <span className="font-semibold text-slate-800">{successData.farmPlotName || farmPlotName}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-200/60">
                <span className="text-slate-500 font-medium">Primary Crop:</span>
                <span className="font-semibold text-slate-800">{successData.primaryCrop || primaryCrop}</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-slate-500 font-medium">Remaining Batch Inventory:</span>
                <span className="font-bold text-emerald-600">
                  {successData.remainingBatchVolume !== undefined ? `${successData.remainingBatchVolume} L` : 'Updated'}
                </span>
              </div>
            </div>

            <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200 text-left flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600 mt-0.5 flex-shrink-0" />
              <p className="text-[11px] text-emerald-800 leading-relaxed">
                Inventory is reserved. Your Village Coordinator has been notified to verify plot details and approve dispatch.
              </p>
            </div>

            <button
              onClick={handleCancel}
              className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-all shadow-md shadow-emerald-600/30"
            >
              Done & Close
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4 overflow-y-auto flex-1 min-h-0 text-left">
            {error && (
              <div className="p-3 bg-rose-50 text-rose-700 text-xs rounded-xl border border-rose-200 font-medium flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* Batch Selection */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Available Digester Batch <span className="text-rose-500">*</span>
              </label>
              {loadingBatches ? (
                <div className="p-3 bg-slate-50 text-slate-500 text-xs rounded-xl border border-slate-200 animate-pulse">
                  Loading active village digestate batches...
                </div>
              ) : batches.length === 0 ? (
                <div className="p-3.5 bg-amber-50 text-amber-900 text-xs rounded-xl border border-amber-200 space-y-1">
                  <div className="font-bold flex items-center gap-1.5 text-amber-800">
                    <Info className="w-4 h-4" />
                    <span>No Eligible Digestate Batches Available</span>
                  </div>
                  <p className="text-[11px] text-amber-700 leading-relaxed">
                    There are currently no active, tested digestate batches with inventory available in your Gram Panchayat. Please check back soon or contact your Village Coordinator.
                  </p>
                  {user && (user.role === 'coordinator' || user.role === 'admin') && (
                    <div className="pt-1.5">
                      <a
                        href="/digestate"
                        onClick={onClose}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800 hover:text-emerald-950 underline"
                      >
                        Go to Digestate Planner to register a new tested batch &rarr;
                      </a>
                    </div>
                  )}
                </div>
              ) : (
                <>
                  <select
                    value={selectedBatch}
                    onChange={(e) => {
                      setSelectedBatch(e.target.value);
                      if (fieldErrors.batch) {
                        setFieldErrors((prev) => ({ ...prev, batch: null }));
                      }
                    }}
                    className={`w-full px-3 py-2 text-xs border rounded-xl focus:ring-2 focus:ring-emerald-500 font-medium ${
                      fieldErrors.batch ? 'border-rose-400 bg-rose-50/20' : 'border-slate-300'
                    }`}
                  >
                    <option value="">-- Please select an active digestate batch --</option>
                    {batches.map((b) => (
                      <option key={b._id} value={b._id}>
                        {b.batchNumber} - {b.form} (Available: {Number(b.availableVolumeLiters).toLocaleString()} L | pH {b.qualityTesting?.phValue || 7.4})
                      </option>
                    ))}
                  </select>
                  {fieldErrors.batch && (
                    <p className="text-[11px] text-rose-600 mt-1">{fieldErrors.batch}</p>
                  )}
                </>
              )}

              {/* Dynamic Batch Details Card */}
              {selectedBatchData && (
                <div className="mt-2 p-2.5 bg-emerald-50/60 rounded-xl border border-emerald-200/80 text-[11px] text-emerald-950 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-bold text-emerald-800">Available Inventory: </span>
                    <span className="font-extrabold text-emerald-900">{availableInventory.toLocaleString()} Liters</span>
                  </div>
                  <div>
                    <span className="text-emerald-700">Form: </span>
                    <span className="font-semibold">{selectedBatchData.form}</span>
                  </div>
                  <div>
                    <span className="text-emerald-700">Quality: </span>
                    <span className="font-semibold">pH {selectedBatchData.qualityTesting?.phValue || 7.4}</span>
                  </div>
                </div>
              )}
            </div>

            {/* Requested Volume */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-bold text-slate-700">
                  Requested Volume (Liters) <span className="text-rose-500">*</span>
                </label>
                {selectedBatchData && (
                  <span className="text-[11px] text-slate-500">
                    Max: <strong className="text-emerald-700">{availableInventory.toLocaleString()} L</strong>
                  </span>
                )}
              </div>
              <input
                type="number"
                min="1"
                max={availableInventory || 5000}
                step="any"
                placeholder="e.g. 150"
                value={requestedVolume}
                onChange={(e) => {
                  setRequestedVolume(e.target.value);
                  if (fieldErrors.volume) {
                    setFieldErrors((prev) => ({ ...prev, volume: null }));
                  }
                }}
                className={`w-full px-3 py-2 text-xs border rounded-xl focus:ring-2 focus:ring-emerald-500 font-bold text-slate-900 ${
                  fieldErrors.volume ? 'border-rose-400 bg-rose-50/20' : 'border-slate-300'
                }`}
                disabled={batches.length === 0}
                required
              />
              {fieldErrors.volume ? (
                <p className="text-[11px] text-rose-600 mt-1">{fieldErrors.volume}</p>
              ) : (
                <p className="text-[10px] text-slate-400 mt-0.5">
                  Enter quantity in liters. Must not exceed currently available batch volume.
                </p>
              )}
            </div>

            {/* Farm Plot Identification */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Farm Plot Name / ID <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  placeholder="e.g. North Field Plot 3"
                  maxLength={120}
                  value={farmPlotName}
                  onChange={(e) => {
                    setFarmPlotName(e.target.value);
                    if (fieldErrors.farmPlotName) {
                      setFieldErrors((prev) => ({ ...prev, farmPlotName: null }));
                    }
                  }}
                  className={`w-full px-3 py-2 text-xs border rounded-xl focus:ring-2 focus:ring-emerald-500 font-medium ${
                    fieldErrors.farmPlotName ? 'border-rose-400 bg-rose-50/20' : 'border-slate-300'
                  }`}
                  disabled={batches.length === 0}
                  required
                />
                {fieldErrors.farmPlotName && (
                  <p className="text-[11px] text-rose-600 mt-1">{fieldErrors.farmPlotName}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Primary Crop Cultivated <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  placeholder="e.g. Paddy / Sugarcane"
                  maxLength={80}
                  value={primaryCrop}
                  onChange={(e) => {
                    setPrimaryCrop(e.target.value);
                    if (fieldErrors.primaryCrop) {
                      setFieldErrors((prev) => ({ ...prev, primaryCrop: null }));
                    }
                  }}
                  className={`w-full px-3 py-2 text-xs border rounded-xl focus:ring-2 focus:ring-emerald-500 font-medium ${
                    fieldErrors.primaryCrop ? 'border-rose-400 bg-rose-50/20' : 'border-slate-300'
                  }`}
                  disabled={batches.length === 0}
                  required
                />
                {fieldErrors.primaryCrop && (
                  <p className="text-[11px] text-rose-600 mt-1">{fieldErrors.primaryCrop}</p>
                )}
              </div>
            </div>

            {/* Farm Location / Landmark */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Farm Plot Location / Landmark <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                placeholder="e.g. Near Kalyanpur Canal, Survey No. 42"
                maxLength={200}
                value={farmLocation}
                onChange={(e) => {
                  setFarmLocation(e.target.value);
                  if (fieldErrors.farmLocation) {
                    setFieldErrors((prev) => ({ ...prev, farmLocation: null }));
                  }
                }}
                className={`w-full px-3 py-2 text-xs border rounded-xl focus:ring-2 focus:ring-emerald-500 font-medium ${
                  fieldErrors.farmLocation ? 'border-rose-400 bg-rose-50/20' : 'border-slate-300'
                }`}
                disabled={batches.length === 0}
                required
              />
              {fieldErrors.farmLocation && (
                <p className="text-[11px] text-rose-600 mt-1">{fieldErrors.farmLocation}</p>
              )}
            </div>

            {/* Delivery / Application Notes */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Additional Application or Delivery Instructions <span className="text-slate-400 font-normal">(Optional)</span>
              </label>
              <textarea
                rows={2}
                placeholder="e.g. Please coordinate delivery in 200L barrels for basal dressing."
                maxLength={500}
                value={deliveryNotes}
                onChange={(e) => setDeliveryNotes(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500 font-medium"
                disabled={batches.length === 0}
              />
            </div>

            {/* Action Buttons */}
            <div className="pt-2 flex items-center justify-end gap-3 border-t border-slate-100">
              <button
                type="button"
                onClick={handleCancel}
                disabled={submitting}
                className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || batches.length === 0}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-md shadow-emerald-600/30 flex items-center gap-2 disabled:opacity-50 transition-all cursor-pointer"
              >
                <Sprout className="w-4 h-4" />
                <span>{submitting ? 'Submitting Request...' : 'Request Fertilizer'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>,
    document.body
  );
};

export default SlurryRequestModal;
