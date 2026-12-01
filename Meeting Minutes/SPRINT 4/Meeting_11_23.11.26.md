# CareerConnect – Meeting Minutes

**Date:** Monday, November 23, 2026  
**Time:** 11:30 AM – 12:00 PM  
**Duration:** 30 minutes  
**Attendees:** Yousef, Matthew, Catalin, Ray, Dak  
**Meeting Type:** SonarCloud Static Analysis & Code Quality Issue Review

---

## 1. SonarCloud Setup

- The repository is analyzed in SonarCloud under the project `Ionnerss_CareerConnect`. The analysis currently runs on the `main` branch.
- Every member must join the SonarCloud organization. Issues can only be assigned to organization members.
- Catalin will add the SonarCloud scan and Vitest coverage reporting to the CI pipeline so every pull request is analyzed automatically.
- Matthew shared the steps to join the organization, assign issues to ourselves and generate Vitest coverage locally.

## 2. Issue Review

The first analysis reported 13 issues at the Blocker, High and Medium levels, with an estimated 3h30 of effort. The team went through them and split them by who wrote the affected code:

### Yousef (5 issues)
- Regular expressions that can backtrack on long inputs (possible slow performance or denial of service) in:
  - `profile-image-url.ts`
  - `job-shortlist.ts`
  - `summaries.ts`
  - `candidate-scoring.ts` (2 issues)

### Catalin
- CI workflow (`ci.yml`): pin the action to a full commit SHA and install dependencies with `--ignore-scripts`.
- Missing compare function in a sort call (`test-recruiter-resume-mfa.mjs`).
- Regular expression in `profile-projects.ts`.
- Issue in `home-navigation.tsx`.

### Matthew
- Issues in the notifications page (`notifications/page.tsx`), `ui/label.tsx` and `change-status-real-time.tsx`.

## 3. Decisions

- Each member fixes their own issues on a branch created from `dev` and opens a pull request into `dev`.
- Every fix includes a test that proves the behavior did not change, for example regular expressions tested with very long inputs.
- Pull requests and commits must reference the SonarCloud issues they fix, so the fixes are linked to the analysis report.
- Issues are not marked "Resolved" or "False positive" by hand. They close on their own once `dev` is merged into `main` and SonarCloud analyzes it again.
- Static analysis findings and how they were resolved will be documented (#342).

## 4. Action Items

- [ ] All members: join the SonarCloud organization and assign their issues to themselves.
- [ ] Yousef: fix the 5 regular-expression issues with regression tests.
- [ ] Catalin: add the SonarCloud scan and coverage reporting to CI; fix the CI workflow and script issues.
- [ ] Matthew: fix the notifications, label and real-time status issues.
- [ ] All members: re-check SonarCloud after the next `dev` → `main` merge.
