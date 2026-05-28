export class MissingIssueCredentialError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MissingIssueCredentialError";
  }
}

export class MissingRunTagError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MissingRunTagError";
  }
}

export class MissingRunLabelError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MissingRunLabelError";
  }
}
