const passport = require('passport');
const GitHubStrategy = require('passport-github2').Strategy;
const User = require('./models/User');
const GitHubService = require('./services/githubService');
const { githubClientId, githubClientSecret } = require('./config');

passport.use(new GitHubStrategy({
  clientID: githubClientId,
  clientSecret: githubClientSecret,
  callbackURL: "/api/auth/github/callback",
  scope: ['user:email', 'read:user', 'repo', 'read:org']
}, async function(accessToken, refreshToken, profile, done) {
  try {
    const email = profile.emails && profile.emails.length ? profile.emails[0].value : null;

    let user = await User.findOne({ githubId: profile.id });

    if (!user) {
      user = new User({
        githubId: profile.id,
        username: profile.username,
        displayName: profile.displayName || profile.username,
        email,
        avatar: profile._json?.avatar_url || '',
        profileUrl: profile.profileUrl || '',
        accessToken
      });
    } else {
      user.username = profile.username;
      user.displayName = profile.displayName || profile.username;
      user.email = email;
      user.avatar = profile._json?.avatar_url || '';
      user.profileUrl = profile.profileUrl || '';
      user.accessToken = accessToken;
      user.updatedAt = Date.now();
    }

    // Fetch comprehensive GitHub data in the background
    setImmediate(async () => {
      try {
        console.log('Fetching comprehensive GitHub data for:', user.username);
        const githubService = new GitHubService(accessToken);
        const githubData = await githubService.fetchCompleteUserData(user.username);

        // Safe assignments for all GitHub data
        user.githubData = {
          profile: {
            bio: githubData.profile?.bio || '',
            company: githubData.profile?.company || '',
            location: githubData.profile?.location || '',
            websiteUrl: githubData.profile?.websiteUrl || '',
            twitterUsername: githubData.profile?.twitterUsername || '',
            createdAt: githubData.profile?.createdAt || null,
            followers: githubData.profile?.followers?.totalCount || 0,
            following: githubData.profile?.following?.totalCount || 0,
            starredRepositories: githubData.profile?.starredRepositories?.totalCount || 0,
            watching: githubData.profile?.watching?.totalCount || 0
          },
          pullRequests: Array.isArray(githubData.pullRequests) ? githubData.pullRequests : [],
          issues: Array.isArray(githubData.issues) ? githubData.issues : [],
          discussions: Array.isArray(githubData.discussions) ? githubData.discussions : [],
          commits: {
            totalCommitContributions: githubData.commits?.totalCommitContributions || 0,
            byRepository: Array.isArray(githubData.commits?.byRepository)
              ? githubData.commits.byRepository.map(c => ({
                  repository: c.repository?.nameWithOwner || '',
                  totalCommits: c.totalCommits || 0
                }))
              : []
          },
          repositories: Array.isArray(githubData.repositories) ? githubData.repositories : [],
          gists: Array.isArray(githubData.gists) ? githubData.gists : [],
          organizations: githubData.profile?.organizations?.nodes || [],
          achievements: Array.isArray(githubData.achievements) ? githubData.achievements : [],
          contributionsCollection: {
            totalCommitContributions: githubData.profile?.contributionsCollection?.totalCommitContributions || 0,
            totalIssueContributions: githubData.profile?.contributionsCollection?.totalIssueContributions || 0,
            totalPullRequestContributions: githubData.profile?.contributionsCollection?.totalPullRequestContributions || 0,
            totalPullRequestReviewContributions: githubData.profile?.contributionsCollection?.totalPullRequestReviewContributions || 0,
            totalRepositoryContributions: githubData.profile?.contributionsCollection?.totalRepositoryContributions || 0,
            totalContributions: githubData.profile?.contributionsCollection?.totalContributions || 0,
            contributionCalendar: githubData.profile?.contributionsCollection?.contributionCalendar || {}
          },
          summary: githubData.summary || {},
          lastFetched: new Date(),
          mentor:false,
          earning:0,
          rating:5.0,
          calender:[],
        };

        await user.save();
        console.log('GitHub data fetched and saved successfully for:', user.username);
      } catch (error) {
        console.error('Error fetching GitHub data:', error.message);
      }
    });

    await user.save();
    console.log(user);

    return done(null, user);
  } catch (err) {
    console.error('Auth error:', err);
    return done(err);
  }
}));
