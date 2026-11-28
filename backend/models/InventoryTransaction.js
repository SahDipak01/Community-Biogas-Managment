const mongoose = require('mongoose');

const inventoryTransactionSchema = new mongoose.Schema(
  {
    batch: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'DigestateBatch',
      required: true,
      index: true
    },
    request: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'FertilizerRequest',
      default: null,
      index: true
    },
    transactionType: {
      type: String,
      enum: [
        'INITIAL_STOCK',
        'RESERVATION',
        'RESERVATION_RELEASE_REJECTED',
        'RESERVATION_RELEASE_CANCELLED',
        'FULFILLMENT',
        'MANUAL_ADJUSTMENT'
      ],
      required: true
    },
    volumeLiters: {
      type: Number,
      required: true
    },
    previousAvailable: {
      type: Number,
      required: true
    },
    newAvailable: {
      type: Number,
      required: true
    },
    previousReserved: {
      type: Number,
      default: 0
    },
    newReserved: {
      type: Number,
      default: 0
    },
    performedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    notes: {
      type: String,
      default: ''
    }
  },
  {
    timestamps: true
  }
);

inventoryTransactionSchema.index({ batch: 1, createdAt: -1 });

module.exports = mongoose.model('InventoryTransaction', inventoryTransactionSchema);
