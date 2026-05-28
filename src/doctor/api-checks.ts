export type DoctorCheckResult = {
  ok: boolean;
  message: string;
  detail?: string;
};

type Fetch = typeof fetch;

export type GithubRepoCheckInput = {
  token: string;
  repo: string;
  fetch?: Fetch;
};

export type BitbucketRepoCheckInput = {
  token: string;
  username?: string;
  repo: string;
  fetch?: Fetch;
};

export type SentryProjectCheckInput = {
  token: string;
  org: string;
  project: string;
  fetch?: Fetch;
};

export type DiscordForumCheckInput = {
  botToken: string;
  guildId: string;
  forumChannelId: string;
  runTag: string;
  fetch?: Fetch;
};

export type JiraProjectCheckInput = {
  site: string;
  project: string;
  email: string;
  token: string;
  fetch?: Fetch;
};

export type GithubIssuesCheckInput = {
  repoName: string;
  runLabel: string;
  token: string;
  fetch?: Fetch;
};

function parseOwnerRepo(repo: string, providerLabel: string): { owner: string; name: string } {
  const [owner, name] = repo.split("/");

  if (!owner || !name) {
    throw new Error(`Invalid ${providerLabel} repository "${repo}". Expected owner/repo format.`);
  }

  return { owner, name };
}

function parseGithubRepo(repo: string): { owner: string; name: string } {
  return parseOwnerRepo(repo, "GitHub");
}

function statusDetail(status: number): string {
  if (status === 401) {
    return "Token was rejected.";
  }

  if (status === 403) {
    return "Token does not have enough permission or access is blocked.";
  }

  if (status === 404) {
    return "Resource was not found or the token cannot access it.";
  }

  return `API returned HTTP ${status}.`;
}

export async function checkGithubRepo(input: GithubRepoCheckInput): Promise<DoctorCheckResult> {
  const fetchImpl = input.fetch ?? fetch;
  const { owner, name } = parseGithubRepo(input.repo);
  const url = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;

  try {
    const response = await fetchImpl(url, {
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${input.token}`,
        "X-GitHub-Api-Version": "2022-11-28",
      },
    });

    if (!response.ok) {
      return {
        ok: false,
        message: `GitHub repo inaccessible: ${input.repo}`,
        detail: statusDetail(response.status),
      };
    }

    const body = (await response.json()) as { default_branch?: unknown };
    const defaultBranch = typeof body.default_branch === "string" ? body.default_branch : "unknown";

    return {
      ok: true,
      message: `GitHub repo accessible: ${input.repo} (default branch: ${defaultBranch})`,
    };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);

    return {
      ok: false,
      message: `GitHub repo check failed: ${input.repo}`,
      detail,
    };
  }
}

export async function checkBitbucketRepo(input: BitbucketRepoCheckInput): Promise<DoctorCheckResult> {
  const fetchImpl = input.fetch ?? fetch;
  const { owner, name } = parseOwnerRepo(input.repo, "Bitbucket");
  const url = `https://api.bitbucket.org/2.0/repositories/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;
  const authorization = input.username
    ? `Basic ${Buffer.from(`${input.username}:${input.token}`, "utf8").toString("base64")}`
    : `Bearer ${input.token}`;

  try {
    const response = await fetchImpl(url, {
      headers: {
        Accept: "application/json",
        Authorization: authorization,
      },
    });

    if (!response.ok) {
      return {
        ok: false,
        message: `Bitbucket repo inaccessible: ${input.repo}`,
        detail: statusDetail(response.status),
      };
    }

    const body = (await response.json()) as { mainbranch?: { name?: unknown } };
    const defaultBranch =
      typeof body.mainbranch?.name === "string" ? body.mainbranch.name : "unknown";

    return {
      ok: true,
      message: `Bitbucket repo accessible: ${input.repo} (default branch: ${defaultBranch})`,
    };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);

    return {
      ok: false,
      message: `Bitbucket repo check failed: ${input.repo}`,
      detail,
    };
  }
}

export async function checkGithubIssues(input: GithubIssuesCheckInput): Promise<DoctorCheckResult> {
  const fetchImpl = input.fetch ?? fetch;
  const { owner, name } = parseGithubRepo(input.repoName);
  const query = encodeURIComponent(
    `repo:${owner}/${name} is:issue is:open label:${input.runLabel.includes(" ") ? `"${input.runLabel}"` : input.runLabel}`,
  );
  const repoUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;
  const searchUrl = `https://api.github.com/search/issues?q=${query}&per_page=1`;

  try {
    const repoResponse = await fetchImpl(repoUrl, {
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${input.token}`,
        "X-GitHub-Api-Version": "2022-11-28",
      },
    });

    if (!repoResponse.ok) {
      return {
        ok: false,
        message: `GitHub repo inaccessible for issues: ${input.repoName}`,
        detail: statusDetail(repoResponse.status),
      };
    }

    const searchResponse = await fetchImpl(searchUrl, {
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${input.token}`,
        "X-GitHub-Api-Version": "2022-11-28",
      },
    });

    if (!searchResponse.ok) {
      return {
        ok: false,
        message: `GitHub issue search failed for ${input.repoName}`,
        detail: statusDetail(searchResponse.status),
      };
    }

    return {
      ok: true,
      message: `GitHub issues accessible: ${input.repoName} (label: ${input.runLabel})`,
    };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);

    return {
      ok: false,
      message: `GitHub issues check failed: ${input.repoName}`,
      detail,
    };
  }
}

export async function checkJiraProject(input: JiraProjectCheckInput): Promise<DoctorCheckResult> {
  const fetchImpl = input.fetch ?? fetch;
  const site = input.site
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\.atlassian\.net.*$/i, "");
  const authorization = `Basic ${Buffer.from(`${input.email}:${input.token}`, "utf8").toString("base64")}`;
  const projectUrl = `https://${site}.atlassian.net/rest/api/3/project/${encodeURIComponent(input.project)}`;

  try {
    const projectResponse = await fetchImpl(projectUrl, {
      headers: {
        Accept: "application/json",
        Authorization: authorization,
      },
    });

    if (!projectResponse.ok) {
      return {
        ok: false,
        message: `Jira project inaccessible: ${input.project}`,
        detail: statusDetail(projectResponse.status),
      };
    }

    const searchUrl = new URL(`https://${site}.atlassian.net/rest/api/3/search/jql`);
    searchUrl.searchParams.set("jql", `project = ${input.project} ORDER BY updated DESC`);
    searchUrl.searchParams.set("maxResults", "1");
    searchUrl.searchParams.set("fields", "summary");

    const searchResponse = await fetchImpl(searchUrl.toString(), {
      headers: {
        Accept: "application/json",
        Authorization: authorization,
      },
    });

    if (!searchResponse.ok) {
      return {
        ok: false,
        message: `Jira JQL search failed for project ${input.project}`,
        detail: statusDetail(searchResponse.status),
      };
    }

    return {
      ok: true,
      message: `Jira project accessible: ${site}/${input.project}`,
    };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);

    return {
      ok: false,
      message: `Jira project check failed: ${input.project}`,
      detail,
    };
  }
}

export async function checkSentryProject(input: SentryProjectCheckInput): Promise<DoctorCheckResult> {
  const fetchImpl = input.fetch ?? fetch;
  const url = `https://sentry.io/api/0/projects/${encodeURIComponent(input.org)}/${encodeURIComponent(
    input.project,
  )}/`;

  try {
    const response = await fetchImpl(url, {
      headers: {
        Authorization: `Bearer ${input.token}`,
      },
    });

    if (!response.ok) {
      return {
        ok: false,
        message: `Sentry project inaccessible: ${input.org}/${input.project}`,
        detail: statusDetail(response.status),
      };
    }

    return {
      ok: true,
      message: `Sentry project accessible: ${input.org}/${input.project}`,
    };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);

    return {
      ok: false,
      message: `Sentry project check failed: ${input.org}/${input.project}`,
      detail,
    };
  }
}

export async function checkDiscordForum(input: DiscordForumCheckInput): Promise<DoctorCheckResult> {
  const fetchImpl = input.fetch ?? fetch;
  const headers = {
    Authorization: `Bot ${input.botToken}`,
  };

  try {
    const channelResponse = await fetchImpl(
      `https://discord.com/api/v10/channels/${encodeURIComponent(input.forumChannelId)}`,
      { headers },
    );

    if (!channelResponse.ok) {
      return {
        ok: false,
        message: `Discord forum channel inaccessible: ${input.forumChannelId}`,
        detail: statusDetail(channelResponse.status),
      };
    }

    const channel = (await channelResponse.json()) as { available_tags?: unknown };
    const tags = Array.isArray(channel.available_tags)
      ? channel.available_tags
          .filter((tag): tag is { id?: unknown; name?: unknown } => Boolean(tag) && typeof tag === "object")
          .map((tag) => ({
            id: typeof tag.id === "string" ? tag.id : "",
            name: typeof tag.name === "string" ? tag.name : "",
          }))
          .filter((tag) => tag.id && tag.name)
      : [];
    const runTag = tags.find((tag) => tag.name.toLowerCase() === input.runTag.toLowerCase());

    if (!runTag) {
      return {
        ok: false,
        message: `Discord forum tag missing: ${input.runTag}`,
        detail: "Create the tag on the forum channel before using Autohealer watch/run.",
      };
    }

    const threadsResponse = await fetchImpl(
      `https://discord.com/api/v10/guilds/${encodeURIComponent(input.guildId)}/threads/active`,
      { headers },
    );

    if (!threadsResponse.ok) {
      return {
        ok: false,
        message: `Discord guild threads inaccessible: ${input.guildId}`,
        detail: statusDetail(threadsResponse.status),
      };
    }

    return {
      ok: true,
      message: `Discord forum accessible (${input.runTag} tag found, bot can list active threads)`,
    };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);

    return {
      ok: false,
      message: `Discord forum check failed: ${input.forumChannelId}`,
      detail,
    };
  }
}
