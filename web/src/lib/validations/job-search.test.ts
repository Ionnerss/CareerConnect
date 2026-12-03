import { describe, expect, it } from "vitest";
import { MAX_JOB_SEARCH_LENGTH, normalizeJobSearchQuery } from "./job-search";

describe("normalizeJobSearchQuery", () => {
  it("trims surrounding spaces", () => {
    expect(normalizeJobSearchQuery("  developer  ")).toBe("developer");
  });

  it.each([undefined, null, 42, ["developer"]])(
    "treats a missing or non-text value (%s) as an empty search",
    (value) => {
      expect(normalizeJobSearchQuery(value)).toBe("");
    }
  );

  it("treats a blank search as empty", () => {
    expect(normalizeJobSearchQuery("    ")).toBe("");
  });

  it("removes characters that would break the database filter", () => {
    expect(normalizeJobSearchQuery("react,(node)%*\\")).toBe("react node");
  });

  it("collapses repeated spaces", () => {
    expect(normalizeJobSearchQuery("software    engineer")).toBe("software engineer");
  });

  it("limits the search to the maximum length", () => {
    const result = normalizeJobSearchQuery("a".repeat(MAX_JOB_SEARCH_LENGTH + 50));
    expect(result).toHaveLength(MAX_JOB_SEARCH_LENGTH);
  });

  it("normalizes a query containing only prohibited characters", () => {
    expect(normalizeJobSearchQuery(",()%*\\")).toBe("");
  });

  it("normalizes tabs and line breaks", () => {
    expect(
      normalizeJobSearchQuery("software\t\nengineer")
    ).toBe("software engineer");
  });

  it("preserves a query at the exact maximum length", () => {
    const query = "a".repeat(MAX_JOB_SEARCH_LENGTH);

    expect(normalizeJobSearchQuery(query)).toBe(query);
  });

  it("removes trailing whitespace introduced by truncation", () => {
    const query =
      "a".repeat(MAX_JOB_SEARCH_LENGTH - 1) + " developer";

    expect(normalizeJobSearchQuery(query)).toBe(
      "a".repeat(MAX_JOB_SEARCH_LENGTH - 1)
    );
  });

  it("preserves mixed-case keywords", () => {
    expect(normalizeJobSearchQuery("  ReAcT  ")).toBe("ReAcT");
  });

  it("preserves accented characters in search queries", () => {
    expect(normalizeJobSearchQuery("Développeur Montréal"))
      .toBe("Développeur Montréal");
  });

  it("treats whitespace-only queries as empty", () => {
    expect(normalizeJobSearchQuery(" \t\n\r ")).toBe("");
  });

});
