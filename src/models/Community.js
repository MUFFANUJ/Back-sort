const mongoose = require('mongoose');

const CommunitySchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  body: { type: String, required: true, trim: true },
  tags: { type: [String], default: [] },
  designation: { type: String, trim: true },
  likesCount: { type: Number, default: 0 },
  comments: { type: [String], default: [] },
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('Community', CommunitySchema);
