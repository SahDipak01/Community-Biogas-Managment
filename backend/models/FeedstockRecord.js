const mongoose = require('mongoose');

const feedstockRecordSchema = new mongoose.Schema(
  {
    referenceNumber: {
      type: String,
      unique: true,
      sparse: true,
      trim: true
    },
    village: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Village',
      required: true
    },
    household: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Household',
      default: null
    },
    collectionDate: {
      type: Date,
      default: Date.now,
      required: true
    },
    reportingDate: {
      type: Date,
      default: Date.now
    },
    reportingDateStr: {
      type: String,
      default: null,
      index: true
    },
    registeredCattleCount: {
      type: Number,
      default: 0,
      min: 0
    },
    estimatedDungKg: {
      type: Number,
      default: 0,
      min: 0
    },
    dungKg: {
      type: Number,
      required: true,
      min: 0,
      default: 0
    },
    agriWasteKg: {
      type: Number,
      default: 0,
      min: 0
    },
    kitchenWasteKg: {
      type: Number,
      default: 0,
      min: 0
    },
    totalKg: {
      type: Number,
      required: true,
      min: 0
    },
    season: {
      type: String,
      enum: ['Winter', 'Summer', 'Monsoon', 'Post-Monsoon'],
      default: 'Summer'
    },
    collectorName: {
      type: String,
      trim: true,
      default: 'Village Self-Help Group'
    },
    status: {
      type: String,
      enum: [
        'Submitted',
        'Pending Verification',
        'Verified',
        'Collection Scheduled',
        'Collected',
        'Rejected',
        'Cancelled',
        'Recorded',
        'Fed to Digester',
        'Stored / Composted'
      ],
      default: 'Submitted'
    },
    rejectionReason: {
      type: String,
      default: ''
    },
    cancellationReason: {
      type: String,
      default: ''
    },
    verifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    verifiedAt: {
      type: Date,
      default: null
    },
    verifiedDungKg: {
      type: Number,
      default: null
    },
    verifiedKitchenKg: {
      type: Number,
      default: null
    },
    verifiedTotalKg: {
      type: Number,
      default: null
    },
    coordinatorRemarks: {
      type: String,
      default: ''
    },
    collectedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    collectedAt: {
      type: Date,
      default: null
    },
    collectedDungKg: {
      type: Number,
      default: null
    },
    collectedKitchenKg: {
      type: Number,
      default: null
    },
    collectedTotalKg: {
      type: Number,
      default: null
    },
    inventoryAdded: {
      type: Boolean,
      default: false
    },
    inventoryAddedAt: {
      type: Date,
      default: null
    },
    destinationPlant: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'BiogasPlant',
      default: null
    },
    notes: {
      type: String,
      default: ''
    },
    statusHistory: [
      {
        status: { type: String, required: true },
        changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        changedAt: { type: Date, default: Date.now },
        notes: { type: String, default: '' }
      }
    ]
  },
  {
    timestamps: true
  }
);

feedstockRecordSchema.index(
  { household: 1, reportingDateStr: 1 },
  {
    unique: true,
    partialFilterExpression: {
      household: { $type: 'objectId' },
      reportingDateStr: { $type: 'string' },
      status: { $nin: ['Cancelled', 'Rejected'] }
    }
  }
);
feedstockRecordSchema.index({ village: 1, collectionDate: -1 });
feedstockRecordSchema.index({ household: 1, collectionDate: -1 });

module.exports = mongoose.model('FeedstockRecord', feedstockRecordSchema);
