import React, { useEffect, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  Plus,
  Trophy,
  Timer,
  Flag,
  Send,
  Star,
  MapPin,
  Lock,
  CheckCircle2,
  Users,
  Flame,
  Shirt,
  Dumbbell,
  Clock3,
  Medal,
  Sparkles,
  ChevronRight,
  MessageCircle,
  CalendarDays,
} from "lucide-react";
import {
  api,
  useApp,
  Modal,
  Field,
  Form,
  Avatar,
  Head,
  Empty,
  Remove,
  Tabs,
  Upload,
} from "./ui";
const upcoming = (c) => Date.parse(c.starts) > Date.now();
const date = (s) =>
  new Date(s).toLocaleString("en-GB", {
    timeZone: "Asia/Karachi",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }) + " PKT";
function Actions() {
  const { go, l, open } = useApp();
  return (
    <>
      <button className="outline" onClick={() => go("Leagues")}>
        <Users />
        {l.name}
        <ChevronDown />
      </button>
      {l.status === "ACTIVE" && l.role === "ORGANIZER" && (
        <button onClick={() => open("challenge")}>
          <Plus />
          New challenge
        </button>
      )}
    </>
  );
}
function Clock() {
  const { l } = useApp();
  const [now, set] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => set(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);
  const m = Math.max(0, Math.floor((Date.parse(l.deadline) - now) / 60000));
  return (
    <span className="row">
      <Clock3 size={15} />
      {l.status === "CLOSED"
        ? "Closed"
        : Math.floor(m / 1440) +
          "d " +
          (Math.floor(m / 60) % 24) +
          "h " +
          (m % 60) +
          "m left"}
    </span>
  );
}
export function Dashboard() {
  const { user, l, go, board, challenges, members } = useApp();
  const me = board.find((x) => x.user_id === user.user_id);
  const roster = members.filter((m) => m.status === "ACTIVE");
  return (
    <>
      <Head
        title={"Welcome back, " + user.full_name.split(" ")[0] + "!"}
        sub="Here’s what’s happening in your league this week."
      >
        <Actions />
      </Head>
      <div className="dashboard">
        <div className="hero">
          <div className="row">
            <b className="week">
              WEEK {String(l.current_week_no).padStart(2, "0")}
            </b>
            <Clock />
          </div>
          <h1>{l.name}</h1>
          <button className="bare" onClick={() => go("Leagues")}>
            <span className="pile">
              {roster.slice(0, 4).map((a) => (
                <Avatar key={a.user_id} a={a} size={29} />
              ))}
            </span>
            {roster.length} members
            <ChevronRight size={16} />
          </button>
          <div className="metrics">
            {[
              ["Your rank", "#" + me.final_rank],
              ["Total points", me.total_points],
              ["Completed", me.completed_cnt + " / " + challenges.length],
            ].map(([s, n]) => (
              <div key={s}>
                <span>{s}</span>
                <strong>{n}</strong>
              </div>
            ))}
          </div>
        </div>
        <section className="panel leaders">
          <div className="row spread">
            <h2 className="row">
              <Trophy size={21} />
              Leaderboard
            </h2>
            <button
              className="icon"
              aria-label="Full leaderboard"
              onClick={() => go("Leaderboard")}
            >
              <ArrowUpRight />
            </button>
          </div>
          <Rows list={board.slice(0, 5)} />
        </section>
      </div>
      <div className="row spread section">
        <h2>Weekly challenges</h2>
        <button className="link" onClick={() => go("Challenges")}>
          View all <ArrowRight />
        </button>
      </div>
      <Cards list={challenges.slice(0, 3)} />
    </>
  );
}
function Rows({ list, full = false }) {
  const { user } = useApp();
  return (
    <div className="ranks">
      {list.map((x) => (
        <div
          key={x.standing_id || x.user_id}
          className={"rank row " + (user.user_id === x.user_id ? "you" : "")}
        >
          <strong className={"place p" + x.final_rank}>{x.final_rank}</strong>
          <Avatar a={x} size={full ? 42 : 30} />
          <b className="grow">
            {x.display_name}
            {user.user_id === x.user_id ? " (you)" : ""}
          </b>
          {full && (
            <span>
              {x.completed_cnt} done · +{x.bonus_points} bonus
            </span>
          )}
          <b>
            {x.total_points} <span>pts</span>
          </b>
        </div>
      ))}
    </div>
  );
}
export function Standings() {
  const { l, board, history } = useApp();
  const weeks = [
    "This week",
    ...new Set(history.map((x) => "Week " + x.week_no)),
  ];
  const [week, set] = useState(weeks[0]);
  const rows =
    week === weeks[0]
      ? board
      : history.filter((x) => "Week " + x.week_no === week);
  return (
    <>
      <Head
        title="Leaderboard"
        sub={l.name + " • Standings and weekly archive"}
      >
        <Actions />
      </Head>
      <div className="split">
        <section className="panel stack">
          <Field
            name="week"
            label="Round"
            options={weeks}
            onChange={(e) => set(e.target.value)}
          />
          <Rows list={rows} full />
        </section>
        <section className="panel stack">
          <h2>How to score</h2>
          <p>
            Earn 10 points for every accepted entry. Friends give each eligible
            outfit one rating of 1–5 stars. The three highest positive star
            totals in each challenge earn 5, 3 and 1 extra points.
          </p>
          <p>
            Ties share a rank. When a single winner is needed, more completions
            break the tie. If still equal, the win is shared.
          </p>
          <p>
            Results freeze on Sunday at 23:59 Pakistan time. Each new week
            starts at zero.
          </p>
        </section>
      </div>
    </>
  );
}
function Badge({ c }) {
  return (
    <span className={"badge " + c.type}>
      {c.type === "FITNESS" ? <Dumbbell /> : <Shirt />}
      {c.type === "FITNESS" ? "Fitness" : "Outfit"}
    </span>
  );
}
function challengeCover(c) {
  return c.challenge_id === "c0" && c.cover === 0
    ? "url(/run.webp)"
    : "url(/sport" + c.cover + ".webp)";
}
function Cards({ list }) {
  const { go } = useApp();
  if (!list.length) return <Empty>No challenges here yet.</Empty>;
  return (
    <div className="grid">
      {list.map((c) => (
        <button
          key={c.challenge_id}
          className="card"
          onClick={() => go("entry/" + c.challenge_id)}
        >
          <div className="cover" style={{ backgroundImage: challengeCover(c) }}>
            <Badge c={c} />
            {c.mine === "ACCEPTED" && (
              <span className="done">
                <CheckCircle2 />
                Completed
              </span>
            )}
          </div>
          <article>
            <div className="row spread">
              <h3>{c.title}</h3>
              <ArrowUpRight size={20} />
            </div>
            <p>{c.completion_rules}</p>
            <div className="row spread">
              <span className="row">
                <Users />
                {c.attempts} entries
              </span>
              <b>
                {upcoming(c)
                  ? "Scheduled"
                  : c.status === "ARCHIVED"
                    ? "Archived"
                    : c.mine === "SUBMITTED"
                      ? "In review"
                      : c.mine === "FLAGGED"
                        ? "Revise"
                        : c.type === "OUTFIT"
                          ? "10 + bonus pts"
                          : "10 pts"}
              </b>
            </div>
          </article>
        </button>
      ))}
    </div>
  );
}
function FeedPhoto({ entry, cover, photo }) {
  const fallback = "/sport" + (entry.cover ?? cover ?? 0) + ".webp";
  const src = entry.preview || photo || fallback;
  const [failed, setFailed] = useState("");
  return (
    <img
      src={src === failed ? fallback : src}
      onError={() => setFailed(src)}
      alt=""
    />
  );
}

export function Challenges() {
  const { challenges, feed, go } = useApp();
  const [filter, set] = useState("All");
  const [photos, setPhotos] = useState({});
  useEffect(() => {
    if (filter !== "League feed") return;
    let active = true;
    setPhotos({});
    // Older servers omit preview. Uploaded photos also stay out of the
    // polling response. Use the photo permissions of the detail endpoint.
    const missing = feed.filter(
      (x) => x.status === "ACCEPTED" && x.preview == null,
    );
    for (const cid of new Set(missing.map((x) => x.challenge_id))) {
      api("challenges/" + cid + "/entries")
        .then(({ entries }) => {
          if (!active) return;
          const visible = entries.filter(
            (e) => e.status === "ACCEPTED" && e.proof_url,
          );
          setPhotos((prev) => ({
            ...prev,
            ...Object.fromEntries(
              visible.map((e) => [e.entry_id, e.proof_url]),
            ),
          }));
        })
        .catch(() => {}); // Keep the challenge cover when offline.
    }
    return () => {
      active = false;
    };
  }, [filter, feed]);
  return (
    <>
      <Head
        title="Challenges"
        sub="Pick a challenge to see the rules and join in."
      >
        <Actions />
      </Head>
      <Tabs
        items={["All", "Fitness", "Outfit", "My entries", "League feed"]}
        value={filter}
        set={set}
      />
      {filter === "League feed" ? (
        <section className="grid">
          {!feed.length && <Empty>No entries yet.</Empty>}
          {feed.map((x) => (
            <button
              className="feed-card outline"
              key={x.entry_id}
              onClick={() => go("entry/" + x.challenge_id)}
            >
              <FeedPhoto
                entry={x}
                cover={
                  challenges.find((c) => c.challenge_id === x.challenge_id)
                    ?.cover
                }
                photo={photos[x.entry_id]}
              />
              <div className="row">
                <Avatar a={x} />
                <div className="grow">
                  {x.full_name}
                  <small>{x.title}</small>
                </div>
                <ArrowUpRight />
              </div>
              <p>{x.caption || x.status.toLowerCase()}</p>
            </button>
          ))}
        </section>
      ) : (
        <Cards
          list={challenges.filter(
            (c) =>
              filter === "All" ||
              filter.toUpperCase() === c.type ||
              (filter === "My entries" && c.mine),
          )}
        />
      )}
    </>
  );
}
export function ChallengeForm({ c, exit }) {
  const { act, lid, close, toast } = useApp();
  const [draft, set] = useState(
      c || { type: "FITNESS", title: "", completion_rules: "" },
    ),
    [note, N] = useState(""),
    [topic, Q] = useState("");
  const path = "leagues/" + lid;
  async function suggest() {
    N("Drafting…");
    try {
      const d = await api(path + "/draft", "POST", { type: draft.type, topic });
      set({ ...draft, title: d.title, completion_rules: d.completion_rules });
      N(d.source + " • Review before publishing.");
    } catch (e) {
      N(e.message);
    }
  }
  return (
    <Modal title={c ? "Edit challenge" : "New challenge"} close={exit || close}>
      <Form
        label={c ? "Save rules" : "Publish challenge"}
        submit={(b) =>
          act(
            path + "/challenges" + (c ? "/" + c.challenge_id : ""),
            c ? "PUT" : "POST",
            {
              ...b,
              starts: b.starts ? new Date(b.starts).toISOString() : null,
            },
            exit,
          )
        }
      >
        <Field
          name="type"
          options={["FITNESS", "OUTFIT"]}
          initial={draft.type}
          onChange={(e) => set({ ...draft, type: e.target.value })}
        />
        <div className="row">
          <input
            placeholder="Optional theme for AI"
            value={topic}
            onChange={(e) => Q(e.target.value)}
          />
          <button type="button" className="soft" onClick={suggest}>
            <Sparkles />
            Draft
          </button>
        </div>
        {note && <small>{note}</small>}
        <Field
          name="title"
          value={draft.title}
          onChange={(e) => set({ ...draft, title: e.target.value })}
        />
        <Field
          name="completion_rules"
          rows={3}
          value={draft.completion_rules}
          onChange={(e) => set({ ...draft, completion_rules: e.target.value })}
        />
        <Field
          name="starts"
          label="Start time (your local time)"
          type="datetime-local"
          optional
          initial={
            c
              ? new Date(
                  Date.parse(c.starts) -
                    new Date(c.starts).getTimezoneOffset() * 60000,
                )
                  .toISOString()
                  .slice(0, 16)
              : ""
          }
        />
        <small>
          Leave blank to start now. Rules lock at the start. Ends Sunday 23:59
          PKT.
        </small>
        <label className="row">
          <input type="checkbox" name="alt" defaultChecked={c?.cover > 1} />
          Use alternate cover
        </label>
      </Form>
    </Modal>
  );
}
function Submit({ c, mine, exit }) {
  const { act, go } = useApp();
  const [image, I] = useState(""),
    [looks, L] = useState();
  useEffect(() => {
    api("closet").then((x) => L(x.outfits));
  }, []);
  const style = c.type === "OUTFIT";
  return (
    <Modal title={mine ? "Revise entry" : "Submit entry"} close={exit}>
      <p>{c.completion_rules}</p>
      {style && !looks?.length ? (
        <button onClick={() => go("Closet")}>
          Compose an outfit in your closet
        </button>
      ) : (
        <Form
          label="Submit for review"
          submit={(b) =>
            act(
              "challenges/" +
                c.challenge_id +
                "/entries" +
                (mine ? "/" + mine.entry_id : ""),
              mine ? "PUT" : "POST",
              { ...b, image },
              exit,
            )
          }
        >
          {style ? (
            <Field
              name="outfit_id"
              label="Saved outfit"
              initial={mine?.outfit_id}
              options={looks.map((o) => ({
                label: o.title,
                value: o.outfit_id,
              }))}
            />
          ) : (
            <Field
              name="activity_log"
              rows={3}
              placeholder="Distance, sets, time or route"
              initial={mine?.activity_log}
            />
          )}
          <Upload
            src={image || mine?.proof_url}
            set={I}
            required={style && !mine?.proof_url}
          />
          <Field name="caption" optional initial={mine?.caption} />
          <small>
            Photos are screened locally by an image model. Organizers can review
            proof. Outfit details and logs are visible to your league.{" "}
            {mine && "Revisions clear ratings and require fresh approval."}
          </small>
        </Form>
      )}
    </Modal>
  );
}
function Post({ e, c, locked, edit }) {
  const { user, l, act, refresh } = useApp();
  const [comment, C] = useState(null);
  const mine = e.user_id === user.user_id,
    path = "entries/" + e.entry_id;
  const accept = e.status === "ACCEPTED";
  return (
    <article className="panel stack">
      <div className="row spread">
        <div className="row">
          <Avatar a={e} />
          <b>{e.full_name}</b>
        </div>
        <span className="pill">
          {e.status === "FLAGGED" ? "Revise" : e.status.toLowerCase()}
        </span>
      </div>
      {e.proof_url && (
        <img className="proof" src={e.proof_url} alt="Challenge proof" />
      )}
      <b>{e.activity_log || e.look}</b>
      {e.caption && <div>{e.caption}</div>}
      {(mine || l.role === "ORGANIZER") && (
        <small>
          {e.ai_model_used}
          {e.ai_authenticity_score > 0
            ? " • " +
              e.ai_authenticity_label +
              " (" +
              Math.round(e.ai_authenticity_score * 100) +
              "% model score) • Estimate only"
            : ""}
        </small>
      )}
      {c.type === "OUTFIT" && (
        <div className="row wrap">
          <b>★ {e.votes}</b>
          {!locked &&
            !mine &&
            accept &&
            (e.connected ? (
              <>
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    className="bare"
                    aria-label={"Rate " + n}
                    onClick={() =>
                      act(path + "/ratings", e.vote ? "PUT" : "POST", {
                        score: n,
                      })
                    }
                  >
                    <Star size={20} fill={n <= e.vote ? "#ffbd39" : "none"} />
                  </button>
                ))}
                {e.vote && (
                  <button
                    className="link"
                    onClick={() => act(path + "/ratings", "DELETE")}
                  >
                    Withdraw rating
                  </button>
                )}
              </>
            ) : (
              <small>Only friends can rate.</small>
            ))}
        </div>
      )}
      {!locked && (
        <div className="row wrap">
          {l.role === "ORGANIZER" && (
            <button
              className="soft"
              onClick={() => act(path + "/review", "PUT", { accept: !accept })}
            >
              {accept ? "Request revision" : "Accept +10"}
            </button>
          )}
          {mine ? (
            <>
              <button className="outline" onClick={edit}>
                Revise
              </button>
              <Remove label="Withdraw" path={path} />
            </>
          ) : (
            <button className="link" onClick={() => act(path + "/report")}>
              <Flag />
              Report
            </button>
          )}
        </div>
      )}
      <div className="thread stack">
        {e.comments.map((t) => (
          <div key={t.comment_id}>
            <b>{t.full_name} </b>
            {t.content}{" "}
            {!locked &&
              (t.author_id === user.user_id ? (
                <>
                  <button className="link" onClick={() => C(t)}>
                    Edit
                  </button>{" "}
                  <Remove path={"comments/" + t.comment_id} />
                </>
              ) : (
                <button
                  className="link"
                  onClick={() => act("comments/" + t.comment_id + "/report")}
                >
                  Report
                </button>
              ))}
          </div>
        ))}
        {!locked && (
          <form
            className="row"
            key={comment?.comment_id || "new"}
            onSubmit={async (event) => {
              event.preventDefault();
              const form = event.currentTarget;
              if (
                await act(
                  comment
                    ? "comments/" + comment.comment_id
                    : path + "/comments",
                  comment ? "PUT" : "POST",
                  { content: form.content.value },
                )
              ) {
                form.reset();
                C(null);
              }
            }}
          >
            <input
              name="content"
              placeholder="Write a comment…"
              required
              defaultValue={comment?.content}
            />
            <button aria-label="Send comment">
              {comment ? "Save" : <Send />}
            </button>
          </form>
        )}
      </div>
    </article>
  );
}
export function Detail() {
  const { page, tick, l, user, go, refresh } = useApp(),
    id = page.split("/")[1];
  const [data, D] = useState(),
    [modal, M] = useState(""),
    [error, E] = useState("");
  useEffect(() => {
    let live = true,
      timer;
    async function load() {
      try {
        const r = await api("challenges/" + id + "/entries");
        if (live) {
          D(r);
          if (r.entries.some((e) => e.ai_model_used === "Checking image"))
            timer = setTimeout(load, 1700);
        }
      } catch (e) {
        E(e.message);
      }
    }
    load();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [tick, id]);
  if (!data) return <Empty>{error || "Loading entries…"}</Empty>;
  const { c, entries } = data,
    mine = entries.find((e) => e.user_id === user.user_id),
    locked =
      upcoming(c) ||
      c.status !== "ACTIVE" ||
      Date.parse(c.deadline) <= Date.now();
  const exit = () => M("");
  return (
    <>
      <button className="link" onClick={() => go("Challenges")}>
        ← Challenges
      </button>
      <Head title={c.title} sub={date(c.starts) + " – " + date(c.deadline)}>
        {upcoming(c) && l.role === "ORGANIZER" && (
          <>
            <button onClick={() => M("rules")}>Edit rules</button>
            <Remove path={"challenges/" + id} after={() => go("Challenges")} />
          </>
        )}
        {!locked && (
          <button onClick={() => M("submit")}>
            {mine ? "Revise entry" : "Submit entry"}
            <ArrowUpRight />
          </button>
        )}
      </Head>
      <div className="split">
        <div className="panel stack">
          <div className="cover" style={{ backgroundImage: challengeCover(c) }}>
            <Badge c={c} />
          </div>
          <h2>Challenge rules</h2>
          <p>{c.completion_rules}</p>
          <small>
            10 points on approval{" "}
            {c.type === "OUTFIT" ? " + up to 5 bonus points" : ""}
          </small>
          {locked && <b>{upcoming(c) ? "Scheduled" : "Round closed"}</b>}
          {c.type === "FITNESS" && (
            <a
              target="_blank"
              rel="noreferrer"
              href={
                "https://www.google.com/maps/search/?api=1&query=" +
                encodeURIComponent("running parks in " + user.city)
              }
            >
              <MapPin size={16} /> Find parks on Google Maps
            </a>
          )}
        </div>
        <div className="stack">
          <div className="row spread">
            <h2>Entries ({entries.length})</h2>
            <button className="link" onClick={refresh}>
              Refresh
            </button>
          </div>
          {entries.map((e) => (
            <Post
              key={e.entry_id}
              {...{ e, c, locked }}
              edit={() => M("submit")}
            />
          ))}
          {!entries.length && <Empty>No entries yet.</Empty>}
        </div>
      </div>
      {modal === "submit" && <Submit {...{ c, mine, exit }} />}
      {modal === "rules" && <ChallengeForm {...{ c, exit }} />}
    </>
  );
}
