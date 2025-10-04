// services/githubService.js
const axios = require('axios');

class GitHubService {
  constructor(accessToken) {
    this.accessToken = accessToken;
    this.restAPI = axios.create({
      baseURL: 'https://api.github.com',
      headers: {
        'Authorization': `token ${accessToken}`,
        'Accept': 'application/vnd.github.v3+json'
      }
    });
    this.graphqlAPI = axios.create({
      baseURL: 'https://api.github.com/graphql',
      headers: {
        'Authorization': `bearer ${accessToken}`,
        'Content-Type': 'application/json'
      }
    });
  }

  async fetchUserProfile() {
    const query = `
      query($login: String!) {
        user(login: $login) {
          login
          name
          bio
          company
          location
          email
          websiteUrl
          twitterUsername
          createdAt
          updatedAt
          followers {
            totalCount
          }
          following {
            totalCount
          }
          repositories(first: 1, ownerAffiliations: OWNER) {
            totalCount
          }
          starredRepositories {
            totalCount
          }
          watching {
            totalCount
          }
          contributionsCollection {
            totalCommitContributions
            totalIssueContributions
            totalPullRequestContributions
            totalPullRequestReviewContributions
            totalRepositoryContributions
            restrictedContributionsCount
            contributionCalendar {
              totalContributions
              weeks {
                contributionDays {
                  contributionCount
                  date
                }
              }
            }
          }
          organizations(first: 100) {
            totalCount
            nodes {
              login
              name
              description
              avatarUrl
              websiteUrl
              location
            }
          }
          sponsoring(first: 100) {
            totalCount
            nodes {
              ... on User {
                login
                name
              }
              ... on Organization {
                login
                name
              }
            }
          }
          sponsors(first: 100) {
            totalCount
          }
          repositoriesContributedTo(
            first: 100
            contributionTypes: [COMMIT, PULL_REQUEST, ISSUE, REPOSITORY]
          ) {
            totalCount
            nodes {
              nameWithOwner
              description
              stargazerCount
              forkCount
            }
          }
        }
      }
    `;

    const { data: userData } = await this.restAPI.get('/user');
    
    const { data: graphqlData } = await this.graphqlAPI.post('', {
      query,
      variables: { login: userData.login }
    });

    return {
      basic: userData,
      detailed: graphqlData.data.user
    };
  }

  async fetchPullRequests(username) {
    const query = `
      query($login: String!, $cursor: String) {
        user(login: $login) {
          pullRequests(first: 100, after: $cursor, orderBy: {field: CREATED_AT, direction: DESC}) {
            totalCount
            pageInfo {
              hasNextPage
              endCursor
            }
            nodes {
              title
              state
              createdAt
              closedAt
              mergedAt
              merged
              repository {
                nameWithOwner
              }
              additions
              deletions
              changedFiles
              commits {
                totalCount
              }
              reviews {
                totalCount
              }
              comments {
                totalCount
              }
            }
          }
        }
      }
    `;

    let allPRs = [];
    let hasNextPage = true;
    let cursor = null;

    while (hasNextPage) {
      const { data } = await this.graphqlAPI.post('', {
        query,
        variables: { login: username, cursor }
      });

      const pullRequests = data.data.user.pullRequests;
      allPRs = allPRs.concat(pullRequests.nodes);
      hasNextPage = pullRequests.pageInfo.hasNextPage;
      cursor = pullRequests.pageInfo.endCursor;

      if (allPRs.length >= 300) break; // Limit to prevent excessive API calls
    }

    const merged = allPRs.filter(pr => pr.merged);
    const open = allPRs.filter(pr => pr.state === 'OPEN');
    const closed = allPRs.filter(pr => pr.state === 'CLOSED' && !pr.merged);

    return {
      total: allPRs.length,
      merged: merged.length,
      open: open.length,
      closed: closed.length,
      details: allPRs,
      stats: {
        totalAdditions: allPRs.reduce((sum, pr) => sum + pr.additions, 0),
        totalDeletions: allPRs.reduce((sum, pr) => sum + pr.deletions, 0),
        totalFilesChanged: allPRs.reduce((sum, pr) => sum + pr.changedFiles, 0),
        totalCommits: allPRs.reduce((sum, pr) => sum + pr.commits.totalCount, 0)
      }
    };
  }

  async fetchIssues(username) {
    const query = `
      query($login: String!, $cursor: String) {
        user(login: $login) {
          issues(first: 100, after: $cursor, orderBy: {field: CREATED_AT, direction: DESC}) {
            totalCount
            pageInfo {
              hasNextPage
              endCursor
            }
            nodes {
              title
              state
              createdAt
              closedAt
              repository {
                nameWithOwner
              }
              comments {
                totalCount
              }
            }
          }
        }
      }
    `;

    let allIssues = [];
    let hasNextPage = true;
    let cursor = null;

    while (hasNextPage) {
      const { data } = await this.graphqlAPI.post('', {
        query,
        variables: { login: username, cursor }
      });

      const issues = data.data.user.issues;
      allIssues = allIssues.concat(issues.nodes);
      hasNextPage = issues.pageInfo.hasNextPage;
      cursor = issues.pageInfo.endCursor;

      if (allIssues.length >= 300) break;
    }

    return {
      total: allIssues.length,
      open: allIssues.filter(i => i.state === 'OPEN').length,
      closed: allIssues.filter(i => i.state === 'CLOSED').length,
      details: allIssues
    };
  }

  async fetchDiscussions(username) {
    const query = `
      query($login: String!) {
        user(login: $login) {
          repositoryDiscussions(first: 100) {
            totalCount
            nodes {
              title
              createdAt
              repository {
                nameWithOwner
              }
              comments {
                totalCount
              }
            }
          }
          repositoryDiscussionComments(first: 100) {
            totalCount
          }
        }
      }
    `;

    const { data } = await this.graphqlAPI.post('', {
      query,
      variables: { login: username }
    });

    return {
      discussions: data.data.user.repositoryDiscussions.totalCount,
      comments: data.data.user.repositoryDiscussionComments.totalCount,
      details: data.data.user.repositoryDiscussions.nodes
    };
  }

  async fetchCommits(username) {
    // Note: GitHub API doesn't provide direct total commit count
    // We'll use the contributions data from the main profile query
    const query = `
      query($login: String!) {
        user(login: $login) {
          contributionsCollection {
            totalCommitContributions
            commitContributionsByRepository(maxRepositories: 100) {
              repository {
                nameWithOwner
              }
              contributions {
                totalCount
              }
            }
          }
        }
      }
    `;

    const { data } = await this.graphqlAPI.post('', {
      query,
      variables: { login: username }
    });

    return {
      total: data.data.user.contributionsCollection.totalCommitContributions,
      byRepository: data.data.user.contributionsCollection.commitContributionsByRepository
    };
  }

  async fetchRepositories(username) {
    const query = `
      query($login: String!, $cursor: String) {
        user(login: $login) {
          repositories(first: 100, after: $cursor, ownerAffiliations: OWNER, orderBy: {field: CREATED_AT, direction: DESC}) {
            totalCount
            pageInfo {
              hasNextPage
              endCursor
            }
            nodes {
              name
              nameWithOwner
              description
              createdAt
              updatedAt
              stargazerCount
              forkCount
              watchers {
                totalCount
              }
              primaryLanguage {
                name
                color
              }
              languages(first: 10) {
                nodes {
                  name
                  color
                }
              }
              isPrivate
              isFork
              isArchived
              diskUsage
              openIssues: issues(states: OPEN) {
                totalCount
              }
              closedIssues: issues(states: CLOSED) {
                totalCount
              }
              openPRs: pullRequests(states: OPEN) {
                totalCount
              }
              mergedPRs: pullRequests(states: MERGED) {
                totalCount
              }
            }
          }
        }
      }
    `;

    let allRepos = [];
    let hasNextPage = true;
    let cursor = null;

    while (hasNextPage) {
      const { data } = await this.graphqlAPI.post('', {
        query,
        variables: { login: username, cursor }
      });

      const repos = data.data.user.repositories;
      allRepos = allRepos.concat(repos.nodes);
      hasNextPage = repos.pageInfo.hasNextPage;
      cursor = repos.pageInfo.endCursor;

      if (allRepos.length >= 300) break;
    }

    return {
      total: allRepos.length,
      public: allRepos.filter(r => !r.isPrivate).length,
      private: allRepos.filter(r => r.isPrivate).length,
      forks: allRepos.filter(r => r.isFork).length,
      archived: allRepos.filter(r => r.isArchived).length,
      totalStars: allRepos.reduce((sum, r) => sum + r.stargazerCount, 0),
      totalForks: allRepos.reduce((sum, r) => sum + r.forkCount, 0),
      details: allRepos
    };
  }

  async fetchGists(username) {
    try {
      const { data } = await this.restAPI.get(`/users/${username}/gists`);
      return {
        total: data.length,
        public: data.filter(g => g.public).length,
        details: data.map(g => ({
          id: g.id,
          description: g.description,
          public: g.public,
          files: Object.keys(g.files),
          createdAt: g.created_at,
          updatedAt: g.updated_at,
          comments: g.comments
        }))
      };
    } catch (error) {
      return { total: 0, public: 0, details: [] };
    }
  }

  async fetchAchievements(username) {
    // GitHub doesn't have a direct API for achievements/badges
    // But we can calculate them based on activity
    const profile = await this.fetchUserProfile();
    const repos = await this.fetchRepositories(username);
    const prs = await this.fetchPullRequests(username);
    const issues = await this.fetchIssues(username);

    const achievements = [];

    // Calculate achievements
    if (profile.detailed.followers.totalCount >= 50) achievements.push({ name: 'Popular', description: '50+ followers' });
    if (profile.detailed.followers.totalCount >= 500) achievements.push({ name: 'Influencer', description: '500+ followers' });
    if (repos.totalStars >= 100) achievements.push({ name: 'Star Collector', description: '100+ stars' });
    if (repos.totalStars >= 1000) achievements.push({ name: 'Star Gazer', description: '1000+ stars' });
    if (prs.merged >= 10) achievements.push({ name: 'Contributor', description: '10+ merged PRs' });
    if (prs.merged >= 100) achievements.push({ name: 'Active Contributor', description: '100+ merged PRs' });
    if (profile.detailed.contributionsCollection.totalCommitContributions >= 1000) achievements.push({ name: 'Committed', description: '1000+ commits' });
    if (profile.detailed.organizations.totalCount >= 5) achievements.push({ name: 'Team Player', description: 'Member of 5+ organizations' });
    if (repos.total >= 20) achievements.push({ name: 'Prolific', description: '20+ repositories' });
    
    const accountAge = Math.floor((Date.now() - new Date(profile.detailed.createdAt).getTime()) / (1000 * 60 * 60 * 24 * 365));
    if (accountAge >= 5) achievements.push({ name: 'Veteran', description: `${accountAge} years on GitHub` });

    return achievements;
  }

  async fetchCompleteUserData(username) {
    try {
      const [profile, pullRequests, issues, discussions, commits, repositories, gists, achievements] = await Promise.all([
        this.fetchUserProfile(),
        this.fetchPullRequests(username),
        this.fetchIssues(username),
        this.fetchDiscussions(username),
        this.fetchCommits(username),
        this.fetchRepositories(username),
        this.fetchGists(username),
        this.fetchAchievements(username)
      ]);

      return {
        profile: profile.detailed,
        pullRequests,
        issues,
        discussions,
        commits,
        repositories,
        gists,
        achievements,
        summary: {
          totalContributions: profile.detailed.contributionsCollection.totalContributions,
          totalCommits: commits.total,
          totalPRs: pullRequests.total,
          mergedPRs: pullRequests.merged,
          totalIssues: issues.total,
          totalRepositories: repositories.total,
          totalStars: repositories.totalStars,
          totalForks: repositories.totalForks,
          followers: profile.detailed.followers.totalCount,
          following: profile.detailed.following.totalCount,
          organizations: profile.detailed.organizations.totalCount,
          discussions: discussions.discussions,
          gists: gists.total,
          accountAge: Math.floor((Date.now() - new Date(profile.detailed.createdAt).getTime()) / (1000 * 60 * 60 * 24))
        }
      };
    } catch (error) {
      throw new Error(`Failed to fetch GitHub data: ${error.message}`);
    }
  }
}

module.exports = GitHubService;