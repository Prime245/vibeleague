# VibeLeague assessment checklist

Use the repository root for the final application. Run `npm ci`, `npm test`, then `npm start`. Test data is isolated in memory. The browser evaluation uses the configured database.

| Deliverable 2 | Where to verify |
| --- | --- |
| FR-01, FR-02 | Profile settings and Friends. Edit city, preferences, bio and photo scope. Add and remove a friend. Suggestions use shared interests. |
| FR-03, FR-04, UC-01 | My leagues. Create a private league, invite friends, join or decline, change roles, leave or close. Guest access to Capital Crew returns 403. |
| FR-05–07, UC-02 | Closet. Add photos and weather tags, save outfits, edit or delete them. Open-Meteo supplies city conditions. The map and park search use Google Maps. |
| FR-08, UC-03 | New challenge. Choose fitness or outfit. Future starts permit edits. Active rules lock and completed challenges archive with the round. |
| FR-09, UC-04 | Challenges and League feed. Submit, revise or withdraw a log or an outfit with a photo. Organizers review proof. The bundled pretrained image model estimates synthetic content. |
| FR-10, FR-11, UC-05 | Open an accepted friend's outfit. Rate once, update or withdraw the vote. Create, edit and remove comments. |
| FR-12, UC-06 | Leaderboard and history. See `src/score.js` and `tests/round.test.js` for points, ties, Sunday cutoff, archive and reset. |
| FR-13 | Use Draft and Style tip. Provider contracts are tested with fixtures. No paid API call is needed for local suggestions. |
| FR-14 | Report an entry or comment, then use the admin moderation queue and settings. |
| NFR-01 | Login and dashboard checked at 360 and 1920 CSS pixels in Chromium. |
| NFR-02, NFR-05 | API tests check anonymous and guest access, unique votes, self-vote rejection and locked rounds. Schema constraints and vote triggers supplement server checks. |
| NFR-03 | Weather and AI fallbacks allow continued local use. Tests simulate provider failures. |
| NFR-04 | The API test prints the combined home and standings request time and nearest-rank p95 across its HTTP calls. Compare against 2 seconds and 500 ms respectively. This is a single-client SQLite sample. Remote Neon latency and concurrent load depend on deployment. |
| NFR-06 | Bcrypt cost 10, expiring signed JWTs, parameterized queries, validated inputs and optional HTTPS. Use trusted TLS for hosted sessions and keep private configuration outside Git. |

The design document's endpoint map is preliminary. The final API groups reads by screen and archives challenges with the weekly transaction. The scheduler runs in the server process and catches up on startup. See the README and API tests for the implemented flows.
