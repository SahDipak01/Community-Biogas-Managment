const mongoose = require('mongoose');

const fertilizerRequestSchema = new mongoose.Schema(
  {
    requestNumber: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      index: true
    },
    household: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Household',
      required: true,
      index: true
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    village: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Village',
      required: true,
      index: true
    },
    biogasPlant: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'BiogasPlant',
      required: true,
      index: true
    },
    batch: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'DigestateBatch',
      required: true,
      index: true
    },
    requestedVolumeLiters: {
      type: Number,
      required: true,
      min: [1, 'Requested volume must be at least 1 liter']
    },
    approvedVolumeLiters: {
      type: Number,
      default: 0,
      min: 0
    },
    deliveredVolumeLiters: {
      type: Number,
      default: 0,
      min: 0
    },
    farmPlotName: {
      type: String,
      required: [true, 'Farm plot identification or name is required'],
      trim: true,
      maxlength: [120, 'Farm plot name cannot exceed 120 characters']
    },
    farmLocation: {
      type: String,
      required: [true, 'Farm plot location or landmark is required'],
      trim: true,
      maxlength: [200, 'Farm location cannot exceed 200 characters']
    },
    primaryCrop: {
      type: String,
      required: [true, 'Primary crop cultivated is required'],
      trim: true,
      maxlength: [80, 'Primary crop cannot exceed 80 characters']
    },
    deliveryNotes: {
      type: String,
      trim: true,
      default: '',
      maxlength: [500, 'Delivery notes cannot exceed 500 characters']
    },
    status: {
      type: String,
      enum: [
        'Pending',
        'Approved',
        'Reserved',
        'Ready for Collection / Delivery',
        'Fulfilled',
        'Rejected',
        'Cancelled'
      ],
      default: 'Pending',
      index: true
    },
    rejectionReason: {
      type: String,
      default: '',
      trim: true
    },
    cancellationReason: {
      type: String,
      default: '',
      trim: true
    },
    statusHistory: [
      {
        status: { type: String, required: true },
        changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        changedAt: { type: Date, default: Date.now },
        notes: { type: String, default: '' }
      }
    ],
    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    approvedAt: {
      type: Date,
      default: null
    },
    fulfilledBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    fulfilledAt: {
      type: Date,
      default: null
    },
    cancelledBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    cancelledAt: {
      type: Date,
      default: null
    }
  },
  {
    timestamps: true
  }
);

fertilizerRequestSchema.index({ village: 1, status: 1, createdAt: -1 });
fertilizerRequestSchema.index({ household: 1, createdAt: -1 });
fertilizerRequestSchema.index({ batch: 1, status: 1 });

module.exports = mongoose.model('FertilizerRequest', fertilizerRequestSchema);
