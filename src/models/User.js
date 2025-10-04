// models/User.js
const mongoose = require('mongoose');
const Schema = mongoose.Schema;

const UserSchema = new Schema({
  githubId: { type: String, required: true, unique: true },
  username: String,
  displayName: String,
  email: String,
  avatar: String,
  profileUrl: String,
  accessToken: String,
  
  // GitHub comprehensive data
  githubData: {
    profile: {
      bio: String,
      company: String,
      location: String,
      websiteUrl: String,
      twitterUsername: String,
      createdAt: Date,
      followers: Number,
      following: Number,
      starredRepositories: Number,
      watching: Number
    },
    
    pullRequests: {
      total: Number,
      merged: Number,
      open: Number,
      closed: Number,
      stats: {
        totalAdditions: Number,
        totalDeletions: Number,
        totalFilesChanged: Number,
        totalCommits: Number
      }
    },
    
    issues: {
      total: Number,
      open: Number,
      closed: Number
    },
    
    discussions: {
      total: Number,
      comments: Number
    },
    
    commits: {
      total: Number,
      byRepository: [{
        repository: String,
        count: Number
      }]
    },
    
    repositories: {
      total: Number,
      public: Number,
      private: Number,
      forks: Number,
      archived: Number,
      totalStars: Number,
      totalForks: Number
    },
    
    gists: {
      total: Number,
      public: Number
    },
    
    organizations: [{
      login: String,
      name: String,
      description: String,
      avatarUrl: String,
      websiteUrl: String,
      location: String
    }],
    
    achievements: [{
      name: String,
      description: String,
      earnedAt: { type: Date, default: Date.now }
    }],
    
    contributionsCollection: {
      totalCommitContributions: Number,
      totalIssueContributions: Number,
      totalPullRequestContributions: Number,
      totalPullRequestReviewContributions: Number,
      totalRepositoryContributions: Number,
      totalContributions: Number,
      contributionCalendar: Schema.Types.Mixed
    },
    
    summary: {
      totalContributions: Number,
      totalCommits: Number,
      totalPRs: Number,
      mergedPRs: Number,
      totalIssues: Number,
      totalRepositories: Number,
      totalStars: Number,
      totalForks: Number,
      followers: Number,
      following: Number,
      organizations: Number,
      discussions: Number,
      gists: Number,
      accountAge: Number
    },
    lastFetched: { type: Date, default: Date.now }
  },
    mentor:{ type: Boolean, default: false },
    earning:{type:Number, default: 0},
    rating : {type:mongoose.Schema.Types.Decimal128,default:5.0},
    calender:[],
  updatedAt: { type: Date, default: Date.now }
});

// Index for faster queries
UserSchema.index({ githubId: 1 });
UserSchema.index({ username: 1 });

module.exports = mongoose.model('User', UserSchema);