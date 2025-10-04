const express = require('express');
const mongoose = require('mongoose');
const passport = require('passport');
const cookieParser = require('cookie-parser');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const config = require('./config');
const GitHubService = require('./services/githubService');
const Community = require('./models/Community');
const http = require('http');
require('./auth');

const User = require('./models/User');

const app = express();
app.use(express.json());
app.use(cookieParser());
app.use(passport.initialize());

app.use(cors({
  origin: config.frontendUrl,
  credentials: true
}));

mongoose.connect(config.mongoUri, { useNewUrlParser: true, useUnifiedTopology: true })
  .then(() => console.log('Mongo connected'))
  .catch(err => console.error(err));

// Middleware to verify JWT token
const authenticateToken = async (req, res, next) => {
  try {
    const token = req.cookies?.token;
    if (!token) return res.status(401).json({ ok: false, message: 'Not authenticated' });
    
    const decoded = jwt.verify(token, config.jwtSecret);
    const user = await User.findById(decoded.id);
    if (!user) return res.status(401).json({ ok: false, message: 'User not found' });
    
    req.user = user;
    next();
  } catch (err) {
    res.status(401).json({ ok: false, message: 'Invalid token' });
  }
};

// GitHub OAuth
app.get('/api/auth/github', passport.authenticate('github', { session: false }));

app.get('/api/auth/github/callback',
  passport.authenticate('github', { session: false, failureRedirect: `${config.frontendUrl}/login` }),
  (req, res) => {
    const user = req.user;
    const payload = { id: user._id, githubId: user.githubId, username: user.username };
    const token = jwt.sign(payload, config.jwtSecret, { expiresIn: '7d' });
    res.cookie('token', token, {
        httpOnly: false,          // ❌ disable httpOnly so React can access it
        secure: false,            // set true if using HTTPS
        sameSite: 'lax',
        maxAge: 7 * 24 * 3600 * 1000, // 7 days
    });
    res.redirect(`${config.frontendUrl}/mentor-dashboard`);
  }
);

// Get basic user info
app.get('/api/me', async (req, res) => {
  try {
    const token = req.cookies?.token;
    if (!token) return res.status(401).json({ ok: false, message: 'Not authenticateddd' });
    const decoded = jwt.verify(token, config.jwtSecret);
    const user = await User.findById(decoded.id).select('-accessToken -__v');
    if (!user) return res.status(401).json({ ok: false });
    res.json({ ok: true, user });
  } catch (err) {
    res.status(401).json({ ok: false, message: 'Invalid token' });
  }
});

// Refresh GitHub data
app.post('/api/github/refresh', authenticateToken, async (req, res) => {
  try {
    const user = req.user;
    if (!user.accessToken) return res.status(400).json({ ok: false, message: 'No access token available' });

    if (user.githubData?.lastFetched) {
      const diff = Date.now() - new Date(user.githubData.lastFetched).getTime();
      if (diff < 5 * 60 * 1000) {
        return res.status(429).json({ ok: false, message: 'Please wait before refreshing again', nextRefreshIn: Math.ceil((5 * 60 * 1000 - diff) / 1000) });
      }
    }

    res.json({ ok: true, message: 'GitHub data refresh started. Check back in a few moments.' });

    const githubService = new GitHubService(user.accessToken);
    const githubData = await githubService.fetchCompleteUserData(user.username);

    // Map commits to schema-safe format
    const commitsFixed = {
      total: githubData.commits.total,
      byRepository: githubData.commits.byRepository.map(c => ({
        repository: typeof c.repository === 'object' ? c.repository.nameWithOwner : c.repository,
        total: c.total
      }))
    };

    // Map pull requests
    const pullRequestsFixed = githubData.pullRequests.map(pr => ({
      repository: pr.repository.nameWithOwner,
      total: pr.total
    }));

    // Map issues
    const issuesFixed = githubData.issues.map(issue => ({
      repository: issue.repository.nameWithOwner,
      total: issue.total
    }));

    user.githubData = {
      profile: {
        bio: githubData.profile.bio,
        company: githubData.profile.company,
        location: githubData.profile.location,
        websiteUrl: githubData.profile.websiteUrl,
        twitterUsername: githubData.profile.twitterUsername,
        createdAt: githubData.profile.createdAt,
        followers: githubData.profile.followers.totalCount,
        following: githubData.profile.following.totalCount,
        starredRepositories: githubData.profile.starredRepositories.totalCount,
        watching: githubData.profile.watching.totalCount
      },
      pullRequests: pullRequestsFixed,
      issues: issuesFixed,
      discussions: githubData.discussions,
      commits: commitsFixed,
      repositories: githubData.repositories,
      gists: githubData.gists,
      organizations: githubData.profile.organizations.nodes,
      achievements: githubData.achievements,
      contributionsCollection: {
        totalCommitContributions: githubData.profile.contributionsCollection.totalCommitContributions,
        totalIssueContributions: githubData.profile.contributionsCollection.totalIssueContributions,
        totalPullRequestContributions: githubData.profile.contributionsCollection.totalPullRequestContributions,
        totalPullRequestReviewContributions: githubData.profile.contributionsCollection.totalPullRequestReviewContributions,
        totalRepositoryContributions: githubData.profile.contributionsCollection.totalRepositoriesWithContributedCommits,
        totalContributions: githubData.profile.contributionsCollection.totalContributions,
        contributionCalendar: githubData.profile.contributionsCollection.contributionCalendar
      },
      summary: githubData.summary,
      lastFetched: new Date()
    };

    await user.save();
    console.log('GitHub data refreshed for:', user.username);

  } catch (err) {
    console.error('Error refreshing GitHub data:', err.message);
  }
});

// Get GitHub data endpoints (stats, commits, PRs, issues, etc.)
const githubEndpoints = [
  { path: 'stats', key: 'summary' },
  { path: 'pullrequests', key: 'pullRequests' },
  { path: 'issues', key: 'issues' },
  { path: 'discussions', key: 'discussions' },
  { path: 'commits', key: 'commits' },
  { path: 'repositories', key: 'repositories' },
  { path: 'organizations', key: 'organizations' },
  { path: 'achievements', key: 'achievements' },
  { path: 'contributions', key: 'contributionsCollection' },
  { path: 'gists', key: 'gists' }
];

githubEndpoints.forEach(ep => {
  app.get(`/api/github/${ep.path}`, authenticateToken, async (req, res) => {
    try {
      const user = req.user;
      if (!user.githubData || !user.githubData[ep.key]) {
        return res.status(404).json({ ok: false, message: `${ep.key} data not available` });
      }
      res.json({ ok: true, data: user.githubData[ep.key] });
    } catch (err) {
      res.status(500).json({ ok: false, message: err.message });
    }
  });
});

// Get complete GitHub data
app.get('/api/github/complete', authenticateToken, async (req, res) => {
  try {
    const user = req.user;
    if (!user.githubData) return res.status(202).json({ ok: false, message: 'GitHub data is being fetched. Try again soon.' });
    res.json({ ok: true, data: user.githubData });
  } catch (err) {
    res.status(500).json({ ok: false, message: err.message });
  }
});

// Logout
app.post('/api/logout', (req, res) => {
  res.clearCookie('token');
  res.json({ ok: true });
});

// community chat

// Create a community post (you already have this)
app.post('/api/community', async (req, res) => {
    try {
      const { name, body, tags, designation } = req.body;
  
      if (!name || !body) return res.status(400).json({ ok: false, message: 'Name and body are required' });
  
      const communityPost = new Community({
        name,
        body,
        tags: Array.isArray(tags) ? tags : [],
        designation: designation || '',
        likesCount: 0,
        comments: []
      });
  
      const savedPost = await communityPost.save();
      res.status(201).json({ ok: true, post: savedPost });
    } catch (error) {
      res.status(500).json({ ok: false, message: error.message });
    }
  });
  
  // GET all community posts
  app.get('/api/community', async (req, res) => {
    try {
      const posts = await Community.find().sort({ createdAt: -1 });
      res.json({ ok: true, posts });
    } catch (error) {
      res.status(500).json({ ok: false, message: error.message });
    }
  });
  
  // GET single community post by ID
  app.get('/api/community/:id', async (req, res) => {
    try {
      const post = await Community.findById(req.params.id);
      if (!post) return res.status(404).json({ ok: false, message: 'Post not found' });
      res.json({ ok: true, post });
    } catch (error) {
      res.status(500).json({ ok: false, message: error.message });
    }
  });
  
  // UPDATE a community post by ID
  app.put('/api/community/:id', async (req, res) => {
    try {
      const { name, body, tags, designation, likesCount, comments } = req.body;
  
      const updatedPost = await Community.findByIdAndUpdate(
        req.params.id,
        {
          $set: {
            name,
            body,
            tags: Array.isArray(tags) ? tags : [],
            designation,
            likesCount,
            comments
          }
        },
        { new: true, runValidators: true }
      );
  
      if (!updatedPost) return res.status(404).json({ ok: false, message: 'Post not found' });
      res.json({ ok: true, post: updatedPost });
    } catch (error) {
      res.status(500).json({ ok: false, message: error.message });
    }
  });
  
  // DELETE a community post by ID
  app.delete('/api/community/:id', async (req, res) => {
    try {
      const deletedPost = await Community.findByIdAndDelete(req.params.id);
      if (!deletedPost) return res.status(404).json({ ok: false, message: 'Post not found' });
      res.json({ ok: true, message: 'Post deleted successfully' });
    } catch (error) {
      res.status(500).json({ ok: false, message: error.message });
    }
  });  




app.listen(config.port, () => console.log(`Server running on port ${config.port}`));
