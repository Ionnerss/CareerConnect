# CareerConnect – Meeting Minutes

**Date:** Thursday, November 26, 2026  
**Time:** 2:15 PM – 2:45 PM  
**Duration:** 30 minutes  
**Attendees:** Yousef, Matthew, Catalin, Ray, Dak  
**Meeting Type:** Setting Up Vitest, Unit Testing & Code Coverage Configuration

---

## 1. Vitest Setup

- Catalin went over the Vitest setup and explained how everyone should run the unit tests locally.
- Reviewed where test files should be placed and how to follow the structure of the existing tests.
- Discussed the shared test configuration so everyone uses the same setup when adding tests.

## 2. Unit Testing

- Went over the features that still needed additional unit tests.
- Agreed that each member would focus on testing the features they worked on.
- Discussed covering successful operations, invalid inputs, empty results and error handling.
- Reviewed using mocks for external dependencies so tests can run without relying on live services.

## 3. Code Coverage

- Discussed generating coverage reports and using them to identify parts of the application that still need tests.
- Went over reviewing uncovered lines and branches instead of only looking at the overall percentage.
- Agreed that tests should check meaningful behavior and expected results rather than only increase coverage.
- Discussed keeping the coverage configuration consistent across local runs and CI.

## 4. CI and SonarCloud

- Reviewed how unit tests and coverage reporting fit into the CI pipeline.
- Discussed making coverage results available when reviewing pull requests.
- Went over connecting the coverage report to SonarCloud so the team can review coverage alongside static analysis findings.
- Agreed to investigate failing tests before merging changes into `dev`.

## 5. Action Items

- Catalin: review the shared Vitest and coverage configuration and complete the CI reporting setup.
- All members: add or improve unit tests for their assigned features.
- All members: run their tests locally and review uncovered cases before opening a pull request.
- Reviewers: check that new tests cover the expected behavior and relevant failure cases.

## 6. Meeting Outcome

Everyone had a clearer understanding of how to run unit tests, review coverage and follow the shared testing setup.

The team agreed to focus on meaningful tests for their own features and use the coverage reports to identify remaining gaps before the Sprint 4 submission.