import type { Issue } from "@/lib/contracts";

export class OrderError extends Error {
  constructor(readonly status: number, readonly issue: Issue) {
    super(issue.message);
  }
}
