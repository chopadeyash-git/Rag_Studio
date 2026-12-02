const mongoose = require('mongoose');

const sourceSchema = new mongoose.Schema({
  documentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Document' },
  documentName: { type: String },
  pageNumber: { type: Number },
  chunkId: { type: String },
  relevanceScore: { type: Number },
});

const messageSchema = new mongoose.Schema(
  {
    role: {
      type: String,
      enum: ['user', 'assistant'],
      required: true,
    },
    content: {
      type: String,
      required: true,
    },
    sources: [sourceSchema],
    tokensUsed: { type: Number },
    processingTimeMs: { type: Number },
  },
  {
    timestamps: true,
  }
);

const conversationSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: {
      type: String,
      default: 'New Conversation',
      maxlength: 200,
    },
    messages: [messageSchema],
    documentScope: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Document',
      },
    ],
    isActive: {
      type: Boolean,
      default: true,
    },
    messageCount: {
      type: Number,
      default: 0,
    },
    lastMessageAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
  }
);

conversationSchema.index({ user: 1, createdAt: -1 });
conversationSchema.index({ user: 1, isActive: 1 });

conversationSchema.pre('save', function (next) {
  if (this.messages.length > 0) {
    this.messageCount = this.messages.length;
    this.lastMessageAt = this.messages[this.messages.length - 1].createdAt || new Date();
    if (this.messages.length === 2 && this.title === 'New Conversation') {
      this.title = this.messages[0].content.substring(0, 80) + (this.messages[0].content.length > 80 ? '...' : '');
    }
  }
  next();
});

module.exports = mongoose.model('Conversation', conversationSchema);
