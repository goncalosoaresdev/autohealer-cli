import type { AutohealerConfig, IssueConfig, WorkflowConfig } from "../config/schema.js";
import type { IssueProvider } from "../core/issue.js";
import type { DoctorCheckResult } from "../doctor/api-checks.js";
import { MissingIssueCredentialError } from "./errors.js";
import { getIssueProviderDefinition } from "./registry.js";
import type {
  CliWatchOverrides,
  IssueCandidate,
  IssueProviderClient,
  IssueRunFollowUp,
  ParsedIssueReference,
  ResolvedWatchOptions,
} from "./types.js";

export { MissingIssueCredentialError, MissingRunLabelError, MissingRunTagError } from "./errors.js";

export type LoadWorkflowIssueInput = {
  workflow: WorkflowConfig;
  defaults: AutohealerConfig["defaults"];
  issueReference: string;
  force?: boolean;
};

export type LoadedWorkflowIssue = {
  issue: Awaited<ReturnType<IssueProviderClient["fetchIssue"]>>;
  timerLabel: string;
};

export function parseIssueReference(workflow: WorkflowConfig, reference: string): ParsedIssueReference {
  const definition = getIssueProviderDefinition(workflow.issue.provider);

  return {
    provider: definition.id,
    id: definition.parseReference(workflow.issue, reference),
    original: reference,
  };
}

export function resolveWatchOptions(issue: IssueConfig, cli: CliWatchOverrides): ResolvedWatchOptions {
  return getIssueProviderDefinition(issue.provider).resolveWatchOptions(issue, cli);
}

export function issueProviderSupportsWatchQuery(provider: IssueProvider): boolean {
  return getIssueProviderDefinition(provider).supportsWatchQuery;
}

export function watchStatusMessage(issue: IssueConfig, watchOptions: ResolvedWatchOptions): string {
  return getIssueProviderDefinition(issue.provider).watchStatusMessage(issue, watchOptions);
}

export function collectIssueRunSecrets(
  workflow: WorkflowConfig,
  defaults: AutohealerConfig["defaults"],
): string[] {
  const definition = getIssueProviderDefinition(workflow.issue.provider);
  return definition.collectRunSecrets?.(workflow.issue, defaults) ?? [];
}

export function createIssueRunFollowUp(
  workflow: WorkflowConfig,
  defaults: AutohealerConfig["defaults"],
): IssueRunFollowUp | undefined {
  const definition = getIssueProviderDefinition(workflow.issue.provider);
  const client = createIssueProviderClient(workflow, defaults);

  return definition.createRunFollowUp?.(client, workflow.issue);
}

export function createIssueProviderClient(
  workflow: WorkflowConfig,
  defaults: AutohealerConfig["defaults"],
): IssueProviderClient {
  const definition = getIssueProviderDefinition(workflow.issue.provider);
  const credential = definition.resolveCredential(workflow.issue, defaults);

  if (!credential) {
    throw new MissingIssueCredentialError(definition.missingCredentialMessage);
  }

  return definition.createClient(workflow.issue, credential, { defaults });
}

export async function loadWorkflowIssue(input: LoadWorkflowIssueInput): Promise<LoadedWorkflowIssue> {
  const definition = getIssueProviderDefinition(input.workflow.issue.provider);
  const parsedIssue = parseIssueReference(input.workflow, input.issueReference);
  const client = createIssueProviderClient(input.workflow, input.defaults);
  const issue = await client.fetchIssue(parsedIssue.id);

  definition.validateFetchedIssue?.({
    issue,
    issueConfig: input.workflow.issue,
    force: input.force,
  });

  return {
    issue,
    timerLabel: definition.timerLabel,
  };
}

export async function listWatchCandidates(input: {
  workflow: WorkflowConfig;
  defaults: AutohealerConfig["defaults"];
  watchOptions: ResolvedWatchOptions;
}): Promise<IssueCandidate[]> {
  const client = createIssueProviderClient(input.workflow, input.defaults);

  return client.listWatchCandidates({
    limit: input.watchOptions.limit,
    query: input.watchOptions.query,
  });
}

export async function checkIssueProvider(
  issue: IssueConfig,
  defaults: AutohealerConfig["defaults"],
  fetchImpl?: typeof globalThis.fetch,
): Promise<DoctorCheckResult> {
  const definition = getIssueProviderDefinition(issue.provider);

  if (!definition.doctorCheck) {
    return {
      ok: true,
      message: `${issue.provider} provider: no API check configured`,
    };
  }

  return definition.doctorCheck({ issue, defaults, fetch: fetchImpl });
}
