import { z } from "zod";

const repoProviderSchema = z.enum(["github", "bitbucket"]);
const agentTypeSchema = z.enum(["codex", "claude", "cursor", "opencode", "gemini", "copilot"]);

const agentSchema = z.object({
  type: agentTypeSchema,
  fallback: agentTypeSchema.optional(),
  goal: z.string().min(1),
  instances: z.number().int().positive().default(1),
});

const builderStrategySchema = z.enum(["race", "sequential"]);

const defaultsSchema = z
  .object({
    github_token: z.string().optional(),
    bitbucket_token: z.string().optional(),
    bitbucket_username: z.string().optional(),
    sentry_token: z.string().optional(),
    discord_bot_token: z.string().optional(),
    jira_email: z.string().optional(),
    jira_token: z.string().optional(),
    max_review_cycles: z.number().int().positive().default(3),
    agent_timeout_seconds: z.number().int().positive().default(1800),
    validation_timeout_seconds: z.number().int().positive().default(600),
    builder_strategy: builderStrategySchema.optional(),
    max_concurrent_agents: z.number().int().positive().optional(),
  })
  .default({
    max_review_cycles: 3,
    agent_timeout_seconds: 1800,
    validation_timeout_seconds: 600,
  });

const issueWatchBaseSchema = z.object({
  interval_seconds: z.number().int().positive().default(300),
  in_progress_stale_minutes: z.number().int().positive().default(720),
});

const sentryIssueWatchSchema = issueWatchBaseSchema.extend({
  query: z.string().min(1).default("is:unresolved"),
  limit: z.number().int().positive().default(10),
});

const sentryIssueSchema = z.object({
  provider: z.literal("sentry"),
  org: z.string().min(1),
  project: z.string().min(1),
  token: z.string().optional(),
  watch: sentryIssueWatchSchema.optional(),
});

const discordIssueWatchSchema = issueWatchBaseSchema.extend({
  limit: z.number().int().positive().default(10),
});

const discordIssueSchema = z.object({
  provider: z.literal("discord"),
  guild_id: z.string().min(1),
  forum_channel_id: z.string().min(1),
  token: z.string().optional(),
  run_tag: z.string().min(1).default("autohealer"),
  thread_replies: z.boolean().default(true),
  watch: discordIssueWatchSchema.optional(),
});

const jiraIssueWatchSchema = issueWatchBaseSchema.extend({
  query: z.string().min(1).optional(),
  limit: z.number().int().positive().default(10),
});

const jiraIssueSchema = z.object({
  provider: z.literal("jira"),
  site: z.string().min(1),
  project: z.string().min(1),
  token: z.string().optional(),
  email: z.string().optional(),
  run_label: z.string().min(1).default("autohealer"),
  issue_comments: z.boolean().default(true),
  stacktrace_field: z.string().optional(),
  watch: jiraIssueWatchSchema.optional(),
});

const githubIssueWatchSchema = issueWatchBaseSchema.extend({
  query: z.string().min(1).optional(),
  limit: z.number().int().positive().default(10),
});

const githubIssueSchema = z.object({
  provider: z.literal("github"),
  name: z
    .string()
    .regex(/^[^/\s]+\/[^/\s]+$/, "Expected repository name in owner/repo format.")
    .optional(),
  token: z.string().optional(),
  run_label: z.string().min(1).default("autohealer"),
  issue_comments: z.boolean().default(true),
  watch: githubIssueWatchSchema.optional(),
});

const issueSchema = z.discriminatedUnion("provider", [
  sentryIssueSchema,
  discordIssueSchema,
  jiraIssueSchema,
  githubIssueSchema,
]);

const repoBaseSchema = z.object({
  name: z.string().regex(/^[^/\s]+\/[^/\s]+$/, "Expected repository name in owner/repo format."),
  branch: z.string().min(1).optional(),
  token: z.string().optional(),
});

const githubRepoSchema = repoBaseSchema.extend({
  provider: z.literal("github"),
});

const bitbucketRepoSchema = repoBaseSchema.extend({
  provider: z.literal("bitbucket"),
  username: z.string().min(1).optional(),
});

const repoSchema = z.discriminatedUnion("provider", [githubRepoSchema, bitbucketRepoSchema]);

const discordNotifySchema = z.object({
  webhook_url: z.string().min(1),
});

const telegramNotifySchema = z.object({
  bot_token: z.string().min(1),
  chat_id: z.string().min(1),
});

const teamsNotifySchema = z.object({
  webhook_url: z.string().min(1),
});

const notifySchema = z
  .object({
    discord: discordNotifySchema.optional(),
    telegram: telegramNotifySchema.optional(),
    teams: teamsNotifySchema.optional(),
  })
  .refine((value) => Boolean(value.discord || value.telegram || value.teams), {
    message: "At least one notifier must be configured (discord, telegram, and/or teams).",
  });

const validationSchema = z.object({
  commands: z.array(z.string().min(1)).default([]),
});

const workflowSchema = z.object({
  issue: issueSchema,
  repo: repoSchema,
  agents: z.array(z.string().min(1)).min(1),
  notify: notifySchema,
  validation: validationSchema.optional(),
  max_review_cycles: z.number().int().positive().optional(),
  agent_timeout_seconds: z.number().int().positive().optional(),
  validation_timeout_seconds: z.number().int().positive().optional(),
  cleanup_after_success: z.boolean().default(false),
  builder_strategy: builderStrategySchema.optional(),
  max_concurrent_agents: z.number().int().positive().optional(),
});

export const autohealerConfigSchema = z
  .object({
    version: z.literal(1),
    defaults: defaultsSchema,
    agents: z.record(z.string().min(1), agentSchema).refine((agents) => Object.keys(agents).length > 0, {
      message: "At least one agent must be configured.",
    }),
    workflows: z
      .record(z.string().min(1), workflowSchema)
      .refine((workflows) => Object.keys(workflows).length > 0, {
        message: "At least one workflow must be configured.",
      }),
  })
  .superRefine((config, context) => {
    const agentNames = new Set(Object.keys(config.agents));

    for (const [workflowName, workflow] of Object.entries(config.workflows)) {
      for (const agentName of workflow.agents) {
        if (!agentNames.has(agentName)) {
          context.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["workflows", workflowName, "agents"],
            message: `Unknown agent "${agentName}".`,
          });
        }
      }
    }
  });

export type AutohealerConfig = z.output<typeof autohealerConfigSchema>;
export type AgentConfig = AutohealerConfig["agents"][string];
export type IssueConfig = z.input<typeof issueSchema>;
export type WorkflowConfig = z.input<typeof workflowSchema>;
