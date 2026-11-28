# VibeLeague — Full Stack Backend API (Deliverable 3)

**Course:** Full Stack Web Development Lab (CS-301L) | BSCS 5B | Fall 2026  
**Institution:** Air University Islamabad Campus  
**Deliverable:** Deliverable 3 — Complete Backend with Database Connected + Jira Board Task Division & GitHub Collaboration  

## Team Members
| Name | Roll Number | Section | Role |
| :--- | :--- | :--- | :--- |
| **Muhammad Asad Hayat Awan** | `241792` | BSCS 5B | Team Leader |
| **Affan Tarar** | `241894` | BSCS 5B | Team Member |

---

## 1. Architecture & Database Connection (3NF Relational Schema)
In strict alignment with **Deliverable 1**, **Deliverable 2 (Figures 2, 4, 5, 12 & Table 10)**, and **Sir's Handwritten Requirements**, this backend implements a **Layered Three-Tier RESTful MVC + Service-Layer Architecture** using **Node.js, Express.js, and PostgreSQL (Neon Cloud PostgreSQL Cluster)** with an automatic local 3NF SQLite mirror for offline resilience.

### Connected Database Entities (3NF ERD — Figure 2)
1. `USER_PROFILE` (CRUD #1 — Profiles, Bio, Preferred City for Weather API, Interests Keywords, Privacy Toggles, JWT Auth)
2. `FRIEND_CONNECTION` (CRUD #2 — Invite, Accept, View, Remove + **Interest-Based Friend Suggestions**)
3. `LEAGUE` (CRUD #3 — Private Friend Leagues, Organizer Role, Sunday 23:59 Reset Config)
4. `MEMBERSHIP` (CRUD #4 — Invite, Join, Manage Roles, Leave + `HTTP 403` League Privacy Guard Middleware)
5. `CLOTHING_ITEM` (CRUD #5 — Digital Closet Items with Category & Weather Suitability Tags)
6. `OUTFIT` & `OUTFIT_ITEM` (CRUD #6 — 3NF M:N Composed Outfits + Optional AI Styling Tips)
7. `CHALLENGE` (CRUD #7 — Weekly `FITNESS` and `OUTFIT` Challenges + Optional AI Draft Generator + Post-Start Rule Lock)
8. `CHALLENGE_ENTRY` (CRUD #8 — Workout Proof / Outfit Photo Submissions + **Pre-trained AI Model Fake vs. Real Proof Classifier**)
9. `RATING` (CRUD #9 — Peer Outfit Voting: `UNIQUE(entry_id, voter_id)` enforcing 1 vote/friend and blocking self-voting)
10. `COMMENT` (CRUD #10 — League Entry Comments + Flagging & Platform Admin Moderation Queue)
11. `WEEKLY_STANDING_ARCHIVE` (Historical Leaderboard Archive: 10 Base Points + 5/3/1 Outfit Placement Bonuses + Completed Challenges Tie-Breaker + `node-cron` Sunday 23:59 Scheduler)

---

## 2. Quick Start Instructions

### Prerequisites
- Node.js (v22.5.0 or newer; the application uses the built-in `node:sqlite` module)

### Step 1: Install Dependencies
```bash
npm install
```

### Step 2: Start the Server (Auto-Connects to Neon PostgreSQL & Seeds Data)
```bash
npm start
```
- The server starts at **`http://localhost:5000`**
- Open **`http://localhost:5000/api/health`** in your browser or Postman to view the live Neon PostgreSQL connection status and full endpoint directory.

### Step 3: Run the Automated 12-Part End-to-End API Verification Suite
```bash
npm test
```

---

## 3. Pre-Seeded Test Accounts
| User | Username | Email | Password | Role |
| :--- | :--- | :--- | :--- | :--- |
| **Muhammad Asad Hayat Awan** | `asadhayat` | `asad.241792@students.au.edu.pk` | `VibeLeague@2026` | League Organizer & Admin |
| **Affan Tarar** | `affantarar` | `affan.241894@students.au.edu.pk` | `VibeLeague@2026` | League Member |
| **Haris Khan** | `hariskhan` | `haris.peer@students.au.edu.pk` | `VibeLeague@2026` | Non-Member (Tests NFR-02 `403` Guard & Friend Suggestions) |

---

## 4. Complete REST API Endpoint Reference (Table 10 Mapping)

| # | CRUD Entity / Module | Base Route | Supported HTTP Operations |
| :- | :--- | :--- | :--- |
| **1** | **Profiles** | `/api/profiles` | `POST /auth/register`, `POST /auth/login`, `GET /`, `GET /:id`, `PUT /:id`, `DELETE /:id` |
| **2** | **Friend Connections** | `/api/friends` | `POST /invite`, `PUT /:id/accept`, `GET /`, `GET /suggestions` *(Interests Match)*, `DELETE /:id` |
| **3** | **Leagues** | `/api/leagues` | `POST /`, `GET /`, `GET /:id` *(Dashboard)*, `PUT /:id`, `PATCH /:id/close`, `DELETE /:id` |
| **4** | **Memberships** | `/api/leagues/:id/members` | `GET /`, `POST /invite`, `PUT /join`, `PATCH /:uid/role`, `DELETE /leave` |
| **5** | **Clothing Items + Weather API** | `/api/closet/items` | `GET /` *(+ Live Weather API Layer Suggestions)*, `POST /`, `PUT /:id`, `DELETE /:id` |
| **6** | **Outfits + AI Styling Tips** | `/api/closet/outfits` | `GET /`, `POST /`, `PUT /:id`, `DELETE /:id`, `POST /:id/ai-tips` |
| **7** | **Challenges + AI Drafts** | `/api/leagues/:id/challenges` | `GET /`, `POST /` *(+ Optional AI Draft)*, `PUT /:cid`, `PATCH /:cid/archive`, `DELETE /:cid` |
| **8** | **Challenge Entries + Pre-trained AI Fake/Real** | `/api/challenges/:id/entries` | `GET /`, `POST /` *(+ Pre-trained AI Fake/Real Classifier)*, `PUT /:eid`, `DELETE /:eid` |
| **9** | **Ratings (Peer Voting)** | `/api/entries/:eid/ratings` | `GET /`, `POST /` *(1 vote/peer, no self-vote)*, `PUT /`, `DELETE /` |
| **10** | **Comments** | `/api/entries/:eid/comments` | `GET /`, `POST /`, `PUT /:cid`, `DELETE /:cid` |
| **11** | **Weekly Leaderboard & Archive** | `/api/leagues/:id/leaderboard` | `GET /`, `POST /archive` *(Sunday 23:59 Score & Reset)*, `GET /history` |
| **12** | **Moderation & AI Proof Classifier** | `/api/moderation` | `GET /queue`, `POST /classify-proof`, `POST /entries/:eid/report`, `DELETE /entries/:eid`, `DELETE /comments/:cid` |
