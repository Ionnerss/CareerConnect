# CareerConnect

## Live application

[Open CareerConnect on Vercel](https://career-connect-att-third.vercel.app/)

## Project description

CareerConnect is the newest and most trending web application that exists today for job seekers. Recruiters use this website daily to hire new candidates and network amongst important people.

## Identified problem

Job seekers usually tend to have a hard time managing job postings and lack the simplicity of getting job recommendations based on their skills and years of job experience.

## Proposed solution

Hence, CareerConnect provides a platform for all job seekers to get the most efficient and reliable job search on the market. The platform uses AI to recommend relevant jobs to job seekers and to help recruiters compare applicants against weighted job requirements. Recommendations are based on the skills, experience, education and preferences of the seeker, and the seeker always decides where to apply.

## Team members

- Catalin
- Matthew
- Daksikan
- Ray
- Yousef

## Technologies

CareerConnect uses **Next.js**, **TypeScript**, and **PostgreSQL through Supabase**. This stack supports frontend and backend development within one application, with a relational database for users, job postings, and applications.

| Category                          | Technology                  | Purpose                                                                     |
| --------------------------------- | --------------------------- | --------------------------------------------------------------------------- |
| Frontend and backend              | Next.js / React             | Build the user interface, API endpoints, and server-side application logic. |
| Programming language              | TypeScript                  | Improve reliability and maintainability through type checking.              |
| Database                          | PostgreSQL through Supabase | Store profiles, job postings, applications, and related data.               |
| Authentication                    | Supabase Auth               | Handle registration, login, and user sessions.                              |
| File storage                      | Supabase Storage            | Store uploaded resumes with access controls.                                |
| Styling and components            | Tailwind CSS / shadcn/ui    | Build a consistent, responsive interface.                                   |
| Input validation                  | Zod                         | Validate user input and server requests.                                    |
| Testing                           | Vitest / Playwright         | Test application logic and complete user workflows.                         |
| Version control and collaboration | Git / GitHub                | Manage code, issues, branches, and pull requests.                           |
| Continuous integration            | GitHub Actions              | Automate builds, tests, and code checks.                                    |
| Package management                | npm                         | Manage dependencies and run project scripts.                                |

**AI integration:** Two external AI providers power the AI features: Jev (TypeSafe AI, through the Vercel AI Gateway) scores candidates and job fit, and Groq (`openai/gpt-oss-20b`) writes the recommendation summaries.

## Git Workflow (Branches, User-Stories and Tasks)

- `main` — stable/production-ready code
- `dev` — integration branch for completed features and the deployment branch for the hosted Supabase database
- Each team member works on their own personal/feature branch.
- Changes are committed and pushed to the personal/feature branch.
- A Pull Request (PR) is created from the personal/feature branch into `dev`.
- Team members review and test the PR before merging.
- `dev` is eventually merged into `main` when the release is ready.

---

- For each User-story, there will be a description and checkbox tasks associated with it.
- Each member will be assigned to tasks based on respective roles.
- When each task is done, the issue must be closed and the respective task must be checked in the user story.

## Database development

Database changes must be committed as Supabase migrations and tested locally
before opening a PR into `dev`.

**Merging into `dev` triggers the Supabase GitHub integration to deploy pending
migrations to the hosted database.** Required CI checks and teammate review
must pass before merging.

Follow the [database workflow](docs/database-workflow.md) for migration creation,
local testing, deployment verification, and recovery guidance.

## Setup instructions

1. Clone the repository and switch to the production-ready branch:

   ```bash
   git clone https://github.com/Ionnerss/CareerConnect.git
   cd CareerConnect
   git switch main
   ```

2. Enter the application directory and install dependencies:

   ```bash
   cd web
   npm ci
   ```

3. In the `web` folder, copy `.env.example` and name the copy `.env.local`.

4. Open `.env.local` and replace the placeholders with the team's Supabase project URL and publishable key:

   ```dotenv
   NEXT_PUBLIC_SUPABASE_URL=your_supabase_project_url
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your_supabase_publishable_key
   ```

   Ask a team member for the project connection details. Do not commit `.env.local` to Git.

5. (Recruiter candidate comparison only) Add the AI Gateway key to `.env.local`. Ask Yousef for it, never commit it, and never prefix it with `NEXT_PUBLIC_`. See [docs/jev-setup.md](docs/jev-setup.md) for setup, key ownership, privacy and troubleshooting:

   ```dotenv
   AI_GATEWAY_API_KEY=your_vercel_ai_gateway_key
   ```

6. Start the development server:

   ```bash
   npm run dev
   ```

7. Open [http://localhost:3000](http://localhost:3000) in your browser.

## Proposed features ([More info here](https://github.com/Ionnerss/CareerConnect/wiki))

- Skill gap map
