# CollabSpace

<p align="center">
  <strong>One space. Multiple creative worlds. Unlimited ways to collaborate.</strong>
</p>

<p align="center">
  A collaborative creative workspace for visual thinking, design, drawing, learning, animation, and media organisation.
</p>

<p align="center">
  <a href="https://github.com/hemasiri-15/collabspace">Repository</a>
  ·
  <a href="#getting-started">Getting Started</a>
  ·
  <a href="#architecture">Architecture</a>
  ·
  <a href="#creative-studios">Creative Studios</a>
  ·
  <a href="#testing-and-verification">Testing</a>
</p>

---

## Project information

| Field | Details |
|---|---|
| Project | CollabSpace |
| Project type | Full-stack collaborative creative platform |
| Submission | CS50 Final Project |
| Author | Hema Siri Guduru |
| Institution | Mahindra University, Hyderabad |
| Frontend | React, TypeScript, Vite |
| Backend | Node.js, Express |
| Database | PostgreSQL |
| Real-time collaboration | Yjs, Socket.IO |
| Package manager | pnpm |
| Repository | `hemasiri-15/collabspace` |

**Demonstration:** [Add project demonstration video URL]

---

# 1. Introduction

Creative work rarely happens in one application.

An idea might begin as a sketch on a whiteboard, evolve into a structured design, become a presentation, and eventually involve illustrations, animations, or video-related assets. Moving between disconnected tools can interrupt the creative process and make it harder to organise projects and collaborate.

**CollabSpace explores a different approach: bringing multiple creative workflows together under one platform.**

CollabSpace is a full-stack, multi-editor creative workspace built around persistent projects, reusable templates, visual editing, and real-time collaboration.

Rather than treating every activity as a variation of the same whiteboard, the application brings together dedicated creative experiences:

- **Workspace:** Organise projects and connect related creative work.
- **Design:** Create visual compositions, graphics, and presentations.
- **Play:** Participate in collaborative drawing-and-guessing activities.
- **Animate:** Build frame-based animations and export GIFs.
- **Learn:** Explore guided drawing lessons.
- **Draw & Paint:** Create visual compositions using canvas-based tools.
- **Video:** Arrange visual media using a timeline-oriented workspace.

These experiences share a common application foundation while supporting different project structures and interaction models.

The objective is to make CollabSpace more than a collection of unrelated tools. It is designed as a connected environment in which different forms of creative work can coexist.

# 2. The problem and the motivation

Many creative applications are designed around one primary activity.

A whiteboard application is excellent for brainstorming, but it is not necessarily suitable for creating a presentation. A design editor may support polished graphics but not collaborative drawing games. Animation and video workflows require different ways of organising visual content.

This creates several challenges:

1. **Fragmented workflows:** Different activities require different applications.
2. **Disconnected projects:** Creative work becomes distributed across separate tools and files.
3. **Limited continuity:** Moving from brainstorming to structured creative work often requires recreating content.
4. **Collaboration overhead:** Sharing updates and maintaining a common working state can become difficult.
5. **Starting from scratch:** Repeatedly creating similar project structures wastes time.

CollabSpace approaches these challenges by combining multiple creative experiences within a single application.

## Design goals

The project is guided by five goals:

| Goal | Approach |
|---|---|
| Unified creative environment | Bring multiple studios into one application |
| Flexible project types | Use different editors for different creative activities |
| Collaborative workflows | Synchronise shared document state in real time |
| Reusable starting points | Provide a searchable template library |
| Maintainable architecture | Separate frontend, backend, shared contracts, and collaboration logic |

# 3. Platform overview

CollabSpace is organised around a central workspace and a collection of creative studios.

```text
                         COLLABSPACE
                              |
                 +------------+------------+
                 |                         |
             WORKSPACE               CREATIVE STUDIOS
                 |                         |
       Project organisation      +----------+----------+
                 |                |          |          |
       Linked project cards      PLAY      ANIMATE     LEARN
                 |                |          |          |
       Project references        DRAW & PAINT          VIDEO
                 |
          Project editors
                 |
      +----------+-----------+
      |          |           |
   WHITEBOARD  DESIGN   PRESENTATION
      |          |           |
      +----------+-----------+
                 |
       Shared application
          infrastructure
                 |
     +-----------+-----------+
     |           |           |
   Backend   Collaboration  Database
     |           |           |
  Express    Yjs + Socket   PostgreSQL
              .IO
```

The diagram represents the conceptual platform structure, not a claim that every studio uses an identical document model.

# 4. Creative studios

One of the central ideas behind CollabSpace is that different creative activities should have dedicated environments.

## 4.1 Play Studio

**A collaborative drawing-and-guessing experience.**

Play Studio introduces a more interactive and game-oriented side of the platform.

Instead of only creating static visual content, participants can join temporary rooms and take part in drawing-and-guessing activities.

### Capabilities

- Create and join temporary rooms.
- Draw using a shared drawing canvas.
- Participate in drawing-and-guessing sessions.
- Interact with other participants.
- Experience a collaborative activity inside the CollabSpace environment.

### Design purpose

Play Studio explores how a creative platform can support social and interactive experiences in addition to traditional project editing.

## 4.2 Animate Studio

**A frame-based environment for creating animations.**

Animate Studio provides a workflow for creating and previewing animations through individual frames.

### Capabilities

- Create and organise animation frames.
- Preview frame sequences through playback.
- Adjust frame timing.
- Use onion-skinning to reference neighbouring frames.
- Export animation sequences as GIF files.

### Animation workflow

1. Create an animation.
2. Add and organise frames.
3. Draw or modify the content of individual frames.
4. Use onion-skinning to maintain visual continuity.
5. Adjust timing.
6. Preview the animation.
7. Export the result as a GIF.

### Engineering focus

The animation implementation separates playback, frame timing, onion-skinning, and GIF export into dedicated functionality.

This keeps animation behaviour distinct from the main visual editor.

## 4.3 Learn Studio

**A guided environment for practising drawing.**

Learn Studio focuses on structured learning rather than unrestricted creative editing.

### Capabilities

- Explore guided drawing lessons.
- Follow step-by-step visual instructions.
- Practise drawing techniques.
- Track lesson progress locally in the browser.

### Design purpose

The goal is to make the platform useful not only for people who already know how to create visual content, but also for people learning how to do so.

Progress is currently browser-local rather than associated with a user account.

## 4.4 Draw & Paint Studio

**A visual creation environment built on the canvas editing foundation.**

Draw & Paint provides an environment for creating and arranging visual compositions.

### Capabilities

- Work with canvas-based visual content.
- Create and organise shapes and other visual elements.
- Develop illustrations and compositions.
- Use the platform's visual editing foundation.

### Scope

The current implementation is vector-oriented. It should not be confused with a professional raster painting application with advanced brush engines, raster layers, blending modes, or specialised painting tools.

## 4.5 Video Studio

**A timeline-oriented workspace for organising visual media.**

Video Studio explores a different type of creative interaction: arranging visual assets over time.

### Capabilities

- Add images to a media library.
- Add visual assets to a timeline.
- Arrange timeline items.
- Split timeline items.
- Remove items.
- Adjust clip durations.
- Organise media within a project workspace.

### Current scope

The current implementation focuses on timeline organisation and media arrangement.

Video rendering and MP4/WebM export are not currently implemented.

# 5. Core platform capabilities

Beyond the individual studios, CollabSpace contains shared functionality that connects the application.

## 5.1 Workspace and project organisation

The workspace acts as a central place for organising creative projects.

### Capabilities

- Create and organise workspace projects.
- Add linked projects as workspace cards.
- Move and arrange cards.
- Open linked projects in their respective editors.
- View read-only project previews.
- Collaborate on shared workspace state.

### Linked project architecture

Workspace cards reference projects rather than embedding duplicate project documents.

A project reference contains information such as:

- Referenced project ID.
- Position and dimensions.
- Display title.
- Project kind.

This makes it possible to organise projects visually without creating a second copy of the underlying document.

Linked previews are read-only. Opening the project takes the user to its actual editor.

## 5.2 Template library

Starting from a blank page is not always the most efficient way to create something.

CollabSpace includes a large template catalogue intended to provide reusable starting points for different creative workflows.

The V4 feature audit documents:

<details>
<summary><strong>Template catalogue statistics</strong></summary>

- 1,437 documented templates.
- 77 flagship templates.
- Multiple template categories and project types.

</details>

### Template functionality

- Browse the template library.
- Search for templates.
- Filter by category.
- Identify flagship templates.
- Preview template content.
- Create independent projects from supported templates.

### Template architecture

The template system separates template data from the editor implementation.

Its main responsibilities include:

- Template definitions.
- Schema validation.
- Template registry.
- Search and filtering.
- Compatibility handling.
- Project instantiation.

This makes it possible to add reusable project structures without placing every template directly inside the editor's rendering logic.

## 5.3 Whiteboard editor

The whiteboard editor provides an infinite-canvas environment for brainstorming and visual planning.

### Canvas navigation

- Pan across the canvas.
- Zoom in and out.
- Zoom around the cursor.
- Fit content to the available viewport.
- Navigate using supported mouse and keyboard interactions.

### Drawing and editing

- Select objects.
- Move objects.
- Resize objects.
- Create rectangles and ellipses.
- Draw lines and arrows.
- Use freehand drawing.
- Add text.
- Add sticky notes.
- Duplicate and delete objects.
- Arrange object order.

### Editing workflow

- Multi-selection.
- Alignment.
- Horizontal and vertical distribution.
- Inspector-based editing.
- Undo and redo.
- Automatic persistence.

## 5.4 Design editor

The design editor supports bounded visual compositions rather than an unrestricted infinite canvas.

It is intended for projects such as:

- Posters.
- Social media graphics.
- Invitations.
- Certificates.
- Banners.
- Other visual layouts.

### Capabilities

- Preset page sizes.
- Custom page dimensions.
- Text and shape elements.
- Lines and arrows.
- Image elements.
- Gradient fills.
- Object selection and arrangement.
- Alignment and distribution.
- Export functionality.

## 5.5 Presentation editor

Presentation projects are organised as ordered collections of slides.

### Capabilities

- Create multi-slide presentations.
- Add slides.
- Duplicate slides.
- Reorder slides.
- Delete slides.
- Edit visual content.
- Export presentation content.

The presentation editor supports PDF export for the deck, as well as PNG, SVG, and JSON exports in the supported workflows.

**Export note:** PDF pages are rasterised, so exported text is not selectable as ordinary PDF text. The current implementation also uses one background across the deck and does not include a presenter mode.

## 5.6 Real-time collaboration

Collaboration is a core part of the application architecture.

CollabSpace uses Yjs and Socket.IO to support shared editing and participant awareness.

### Collaboration capabilities

- Shared document synchronisation.
- Real-time changes across connected clients.
- Live participant presence.
- Participant indicators.
- Remote cursors.
- Remote selections.
- Concurrent editing.
- Per-client undo behaviour.
- Reconnection handling.
- Persistence of acknowledged changes.

### Conceptual collaboration flow

```text
          CLIENT A                  CLIENT B
              |                         |
         Local Editor               Local Editor
              |                         |
          Yjs Document              Yjs Document
              |                         |
              +-----------+-------------+
                          |
                      Socket.IO
                          |
                  Collaboration Server
                          |
                    Shared Document
                          |
                    PostgreSQL
```

The client-side document model manages collaborative editing while the backend provides durable project storage.

### Collaboration verification

The V4 workspace was manually exercised across two browser sessions.

The checks included:

- Opening a shared workspace.
- Observing participant presence.
- Synchronising workspace card movement.
- Reloading and checking persistence.
- Opening a linked project.

This is a manual verification of those workflows, not a claim that every possible concurrent-editing scenario has been exhaustively tested.

# 6. Technology stack

CollabSpace is built using a TypeScript-based monorepo architecture.

| Technology | Responsibility |
|---|---|
| React 19 | Component-based user interface |
| TypeScript | Static typing across the application |
| Vite 8 | Frontend development and build tooling |
| Node.js | Server runtime |
| Express 5 | Backend HTTP API |
| PostgreSQL | Persistent data storage |
| Socket.IO | Real-time communication |
| Yjs | Collaborative document model |
| Zod | Runtime schema validation |
| Vitest | Automated testing |
| pnpm | Package management and workspace orchestration |

## Why this stack?

### React and TypeScript

React supports reusable UI components, while TypeScript helps maintain consistent types across the application.

### Vite

Vite provides a fast development environment and production build pipeline.

### Node.js and Express

The backend exposes application APIs and coordinates access to persistent project data.

### PostgreSQL

PostgreSQL provides durable relational storage for projects and associated records.

### Yjs

Yjs provides the shared document model used for collaborative editing.

### Socket.IO

Socket.IO provides the communication layer for real-time collaboration and participant awareness.

### Zod

Zod provides runtime validation for shared data structures and API contracts.

### Vitest

Vitest supports testing across the frontend and shared packages.

# 7. Architecture

CollabSpace is structured as a monorepo so that application responsibilities can be separated while shared contracts remain consistent.

## 7.1 High-level system architecture

```text
+-------------------------------------------------------+
|                    COLLABSPACE                        |
+-------------------------------------------------------+
|                                                       |
|                    FRONTEND                           |
|                                                       |
|   React 19 + TypeScript + Vite                        |
|                                                       |
|   +----------------+  +-----------------------------+ |
|   | Workspace      |  | Creative Editors & Studios  | |
|   +----------------+  +-----------------------------+ |
|   | Project Cards  |  | Whiteboard                  | |
|   | Templates      |  | Design                      | |
|   | Navigation     |  | Presentation                | |
|   +----------------+  | Play / Animate / Learn      | |
|                       | Draw & Paint / Video        | |
|                       +-----------------------------+ |
|                              |                        |
|                    API / Collaboration Client         |
+------------------------------|------------------------+
                               |
              +----------------+----------------+
              |                                 |
        REST API                         Socket.IO
              |                                 |
+-------------|---------------------------------|-------+
|                         BACKEND                       |
|                                                       |
|                    Node.js + Express                  |
|                                                       |
|       Validation · Project Services · Persistence     |
|                                                       |
+-----------------------------|-------------------------+
                              |
                         PostgreSQL
                              |
                    Durable Project Data

        Shared types and collaboration packages
        are reused across the relevant application layers.
```

## 7.2 Monorepo responsibilities

### `apps/web`

The frontend application.

Responsibilities include:

- User interface.
- Workspace.
- Project navigation.
- Template discovery.
- Creative editors.
- Studio interfaces.
- Canvas interactions.
- API communication.
- Collaboration client.

### `apps/server`

The backend application.

Responsibilities include:

- REST API.
- Project operations.
- PostgreSQL integration.
- Database migrations.
- Request validation.
- Health and readiness endpoints.
- Real-time server functionality.

### `packages/shared`

The shared application contracts.

Responsibilities include:

- Shared TypeScript types.
- Zod schemas.
- API contracts.
- Project and document models.
- Shared validation logic.

### `packages/collaboration`

The collaborative document foundation.

Responsibilities include:

- Yjs-backed document operations.
- Shared document management.
- Collaboration-related state operations.
- Undo management.

## 7.3 Data ownership

The application separates persistent project content from temporary interface state.

| State | Primary responsibility |
|---|---|
| Durable project data | PostgreSQL |
| Collaborative document state | Yjs document |
| Real-time transport | Socket.IO |
| Selection and active editing | Local editor state |
| Gesture previews | Editor interaction layer |
| Viewport and camera | Canvas viewport layer |
| API contracts | Shared package |
| Validation | Zod schemas |

This separation helps keep data ownership explicit and reduces the risk of multiple application layers independently controlling the same project state.

## 7.4 Database migrations

The database schema is maintained through versioned SQL migrations.

Current migration files:

```text
apps/server/migrations/
├── 0001_create_boards.sql
├── 0002_document_kind.sql
├── 0003_project_kinds.sql
├── 0004_templates.sql
└── 0005_workspace_kind.sql
```

The migration system records applied versions and checksums in `schema_migrations`.

Migrations are applied in order, and already-applied migrations are not silently rerun.

# 8. Repository structure

```text
collabspace/
│
├── apps/
│   │
│   ├── web/
│   │   └── src/
│   │       ├── editors/
│   │       ├── templates/
│   │       ├── components/
│   │       ├── ...
│   │
│   └── server/
│       ├── src/
│       └── migrations/
│
├── packages/
│   │
│   ├── shared/
│   │
│   └── collaboration/
│
├── scripts/
│
├── docs/
│
├── .env.example
├── .gitignore
├── docker-compose.yml
├── eslint.config.js
├── package.json
├── pnpm-lock.yaml
├── pnpm-workspace.yaml
├── tsconfig.base.json
└── README.md
```

This is a high-level view of the monorepo; each application contains additional modules and implementation files.

# 9. Getting started

This section explains how to run the project locally.

## 9.1 Prerequisites

| Requirement | Version |
|---|---|
| Node.js | 22+ |
| pnpm | 10+ |
| PostgreSQL | 14+ |
| Git | Recent version |
| Docker | Recommended for local PostgreSQL |

Check installed versions:

```bash
node --version
pnpm --version
git --version
```

## 9.2 Clone the repository

To obtain the V4 project branch:

```bash
git clone --branch v4-local-2026-11-11 \
  --single-branch \
  https://github.com/hemasiri-15/collabspace.git

cd collabspace
```

The repository may be private, so GitHub authentication is required for users without access.

## 9.3 Install dependencies

```bash
pnpm install
```

This installs dependencies across the pnpm workspace.

## 9.4 Configure the environment

Create a local environment file:

```bash
cp .env.example .env
```

The example file provides development defaults. Update the database connection if your local PostgreSQL configuration differs.

## 9.5 Start PostgreSQL

Using Docker Compose:

```bash
docker compose up -d postgres
```

Alternatively, use a locally installed PostgreSQL server.

## 9.6 Apply migrations

```bash
pnpm db:migrate
```

This creates or upgrades the required database schema.

## 9.7 Seed templates

```bash
pnpm db:seed-templates
```

This adds or refreshes the built-in template library. The operation is designed to be idempotent.

## 9.8 Start the development environment

```bash
pnpm dev
```

Open the application:

| Component | URL |
|---|---|
| Frontend | http://localhost:5173 |
| Backend | http://127.0.0.1:4000 |

The Vite development server provides the frontend, while the backend handles API and collaboration functionality.

# 10. Environment configuration

The project includes `.env.example` with development configuration.

| Variable | Description |
|---|---|
| `NODE_ENV` | Application environment |
| `PORT` | Backend port |
| `HOST` | Backend bind address |
| `DATABASE_URL` | PostgreSQL connection string |
| `DB_POOL_MAX` | Database connection pool limit |
| `ALLOWED_ORIGINS` | Allowed browser origins |
| `AI_PROVIDER` | Optional AI provider selection |
| `OPENAI_API_KEY` | Optional OpenAI credential |
| Gemini configuration | Optional alternative AI provider settings |

Example development database URL:

```env
DATABASE_URL=postgres://collabspace:collabspace@localhost:5432/collabspace
```

**Security notes**

- Keep `.env` private.
- Never commit API keys or database passwords.
- Do not expose an unauthenticated development server publicly.
- Use appropriate production credentials and access controls before deployment.

# 11. Running tests

CollabSpace uses Vitest for automated testing.

## Build

```bash
pnpm build
```

## Type checking

```bash
pnpm typecheck
```

## Linting

```bash
pnpm lint
```

## Web application tests

For a more predictable run in resource-constrained environments:

```bash
pnpm --filter @collabspace/web exec vitest run \
  --maxWorkers=2 \
  --testTimeout=15000
```

## Verified test results

The following results were recorded in the V4 working copy:

| Package | Passing tests |
|---|---:|
| Shared | 108 |
| Collaboration | 126 |
| Server | 340 |
| Web | 763 |
| **Total** | **1,337** |

The complete web suite passed with two workers and a 15-second test timeout.

The default unrestricted web test run experienced some resource-related timeouts, so the bounded-worker command is the documented verification command.

The following project checks also passed:

- Production build.
- TypeScript type checking.
- Linting.

These figures describe the recorded verification run, not a guarantee that every environment will produce identical results.

# 12. Engineering decisions and challenges

Several architectural decisions were important to the development of CollabSpace.

## 12.1 Multiple editors instead of one universal editor

A whiteboard, presentation, design, animation, and timeline-based workspace have different data and interaction requirements.

Using a single generic editor for every activity would make the application difficult to extend.

CollabSpace instead uses distinct project types and editing experiences while reusing shared infrastructure where appropriate.

## 12.2 Collaborative state and persistent storage

Real-time collaboration introduces a distinction between the current working state and the durable saved state.

Yjs manages collaborative document state, Socket.IO handles communication, and PostgreSQL provides persistence.

This separation allows the editing experience to remain responsive without making the frontend the permanent owner of project data.

## 12.3 Template data and editor logic

Templates are handled as reusable, validated project data.

This avoids coupling every template to a separate hard-coded editor implementation.

## 12.4 Linked projects instead of duplicated documents

Workspace cards reference existing projects.

This avoids maintaining independent copies of project content inside the workspace and makes it possible to open the actual underlying project.

## 12.5 Optional AI functionality

AI functionality is designed to be optional rather than a requirement for the core application.

The intended proposal-based workflow gives users the opportunity to review changes before applying them.

# 13. Current limitations

CollabSpace is an evolving project. The following limitations should be considered when evaluating the current V4 implementation.

| Area | Current state |
|---|---|
| User authentication | No complete account and identity system |
| Access permissions | No production-grade user-level permissions |
| Shared links | Access is not protected by a complete identity-based permission model |
| Workspace previews | Read-only previews of linked projects |
| Offline editing | Unconfirmed changes can be lost if the tab is closed or reloaded |
| Play Studio | Temporary rooms rather than persistent user accounts |
| Learn Studio | Progress stored locally in the browser |
| Draw & Paint | Vector-oriented rather than a full raster painting engine |
| Video Studio | Timeline organisation without video rendering or MP4/WebM export |
| AI integration | Live provider-backed operation has not been independently verified |
| Production deployment | Authentication, operational hardening, and multi-instance scaling remain future work |

CollabSpace should be treated as a development project and run in a trusted environment. It is not currently intended as a production service for sensitive user data.

# 14. Future development

The current implementation provides a foundation for several possible extensions.

Potential future directions include:

### Platform and collaboration
- User registration and authentication.
- Project-level access control.
- Workspace membership and roles.
- Durable offline editing.
- Version history and snapshots.
- Improved collaboration management.

### Creative tools
- More advanced vector editing.
- Expanded drawing and painting tools.
- Additional animation capabilities.
- Video rendering and export.
- More reusable creative templates.

### Infrastructure
- Production deployment.
- Multi-instance collaboration support.
- More extensive browser automation.
- Reproducible performance benchmarks.
- Improved monitoring and operational tooling.

These items are future development directions and are not represented as completed features.

# 15. Project verification

The V4 implementation has been checked through:

- Monorepo production build.
- TypeScript type checking.
- ESLint validation.
- Shared-package automated tests.
- Collaboration-package automated tests.
- Server automated tests.
- Web application automated tests.
- Manual two-browser workspace collaboration checks.

See the testing section for the recorded results and the exact web test command.

# 16. Author

**Hema Siri Guduru**

B.Tech Computer Science and Engineering
Mahindra University, Hyderabad

GitHub: [@hemasiri-15](https://github.com/hemasiri-15)

Project: [CollabSpace](https://github.com/hemasiri-15/collabspace)

---

<p align="center">
  <strong>CollabSpace</strong>
  <br/>
  Think together. Create together.
  <br/><br/>
  Built with React, TypeScript, Node.js, PostgreSQL, Yjs, and Socket.IO.
</p>
