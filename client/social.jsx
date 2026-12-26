import React, { useEffect, useState } from "react";
import {
  UserPlus,
  Plus,
  CloudSun,
  Shirt,
  Sparkles,
  MapPin,
  ArrowRight,
  ChevronRight,
  Settings2,
  Lock,
  Users,
} from "lucide-react";
import {
  api,
  useApp,
  Form,
  Field,
  Modal,
  Head,
  Avatar,
  Empty,
  Remove,
  Tabs,
  Upload,
  logout,
} from "./ui";
export function LeagueForm({ exit, edit }) {
  const { act, close, l, choose, users } = useApp();
  const [invites, setInvites] = useState([]);
  return (
    <Modal
      title={edit ? "Edit league" : "Create a private league"}
      close={exit || close}
    >
      <Form
        label={edit ? "Save changes" : "Create league"}
        submit={(b) =>
          act(
            edit ? "leagues/" + l.league_id : "leagues",
            edit ? "PUT" : "POST",
            { ...b, invites },
            edit ? exit : (r) => choose(r.league_id),
          )
        }
      >
        <Field name="name" initial={edit ? l.name : ""} />
        <Field
          name="description"
          rows={3}
          optional
          initial={edit ? l.description : ""}
        />
        {!edit &&
          users
            .filter((a) => a.link?.status === "ACCEPTED")
            .map((a) => (
              <label key={a.user_id} className="row">
                <input
                  type="checkbox"
                  onChange={(e) =>
                    setInvites(
                      e.target.checked
                        ? [...invites, a.user_id]
                        : invites.filter((x) => x !== a.user_id),
                    )
                  }
                />
                Invite {a.full_name}
              </label>
            ))}
        <small>
          Only invited members can join. Rounds close on Sundays at 23:59 PKT.
        </small>
      </Form>
    </Modal>
  );
}
export function Leagues() {
  const {
    l,
    user,
    users,
    leagues,
    invitations,
    members,
    choose,
    go,
    open,
    act,
  } = useApp();
  const [edit, set] = useState(false);
  const path = "leagues/" + l?.league_id,
    owner = l?.organizer_id === user.user_id,
    org = l?.role === "ORGANIZER";
  const available = users.filter(
    (a) =>
      a.link?.status === "ACCEPTED" &&
      !members?.some((m) => m.user_id === a.user_id),
  );
  return (
    <>
      <Head
        title="My leagues"
        sub="Manage your private groups and invitations."
      >
        <button onClick={() => open("league")}>
          <Plus />
          Create league
        </button>
      </Head>
      <div className="split">
        <div className="stack">
          {invitations.map((x) => (
            <section key={x.league_id} className="panel stack">
              <h3>{x.name}</h3>
              <p>{x.description}</p>
              <div className="row">
                {["Join", "Decline"].map((s, i) => (
                  <button
                    key={s}
                    className={i ? "outline" : ""}
                    onClick={() =>
                      act(
                        "leagues/" + x.league_id + "/members/join",
                        "PUT",
                        { decline: !!i },
                        () => !i && choose(x.league_id),
                      )
                    }
                  >
                    {s}
                  </button>
                ))}
              </div>
            </section>
          ))}
          {leagues
            .filter((x) => x.invitation === "ACTIVE")
            .map((x) => (
              <button
                className={
                  x.league_id === l?.league_id ? "spread" : "outline spread"
                }
                key={x.league_id}
                onClick={() => {
                  sessionStorage.league = x.league_id;
                  choose(x.league_id);
                  go("Leagues");
                }}
              >
                <Lock />
                {x.name} ·{" "}
                {x.status === "CLOSED" ? "Closed" : "Week " + x.current_week_no}
                <ChevronRight />
              </button>
            ))}
          {!l && (
            <Empty>
              Create a league or ask a friend for an invitation.
              <button onClick={() => go("Friends")}>Find friends</button>
            </Empty>
          )}
          {l && (
            <section className="panel stack">
              <h2>{l.name}</h2>
              <p>{l.description}</p>
              <button className="soft" onClick={() => go("Overview")}>
                Open dashboard <ArrowRight />
              </button>
              <div className="row wrap">
                {org && l.status === "ACTIVE" && (
                  <>
                    <button className="outline" onClick={() => set(true)}>
                      Edit
                    </button>
                    <Remove
                      label="Close league"
                      msg="Archive this round and close the league permanently?"
                      path={path}
                      body={{ close: true }}
                    />
                  </>
                )}
                {owner ? (
                  <Remove
                    label="Delete league"
                    msg="Delete the league and all its history for everyone?"
                    path={path}
                    after={() => choose("")}
                  />
                ) : (
                  <Remove
                    label="Leave"
                    path={path + "/members/" + user.user_id}
                    body={{ remove: true }}
                    after={() => choose("")}
                  />
                )}
              </div>
            </section>
          )}
        </div>
        {l && (
          <div className="panel stack">
            <h2>Members</h2>
            {members.map((a) => (
              <div className="row wrap" key={a.user_id}>
                <Avatar a={a} />
                <div className="grow">
                  <b>{a.full_name}</b>
                  <small>
                    {a.status === "INVITED" ? "Invited" : a.role.toLowerCase()}
                  </small>
                </div>
                {a.user_id !== l.organizer_id &&
                  org &&
                  a.user_id !== user.user_id && (
                    <>
                      {owner &&
                        a.status === "ACTIVE" &&
                        l.status === "ACTIVE" && (
                          <button
                            className="outline"
                            onClick={() =>
                              act(path + "/members/" + a.user_id, "PUT", {
                                role:
                                  a.role === "MEMBER" ? "ORGANIZER" : "MEMBER",
                              })
                            }
                          >
                            {a.role === "MEMBER" ? "Promote" : "Demote"}
                          </button>
                        )}
                      <Remove
                        path={path + "/members/" + a.user_id}
                        label="Remove"
                        body={{ remove: true }}
                      />
                    </>
                  )}
              </div>
            ))}
            {l.status === "ACTIVE" && (
              <>
                <h3>Invite friends</h3>
                {available.map((a) => (
                  <div key={a.user_id} className="row">
                    <Avatar a={a} />
                    <b className="grow">{a.full_name}</b>
                    <button
                      onClick={() =>
                        act(path + "/members/invite", "POST", {
                          user_id: a.user_id,
                        })
                      }
                    >
                      Invite
                    </button>
                  </div>
                ))}
                <button className="outline" onClick={() => go("Friends")}>
                  Find more friends
                </button>
              </>
            )}
          </div>
        )}
      </div>
      {edit && <LeagueForm edit exit={() => set(false)} />}
    </>
  );
}
export function Friends() {
  const { users, user, act } = useApp();
  const [q, Q] = useState("");
  return (
    <>
      <Head title="Friends" sub="Discover people through shared interests.">
        <input
          value={q}
          placeholder="Search name or username"
          onChange={(e) => Q(e.target.value)}
        />
      </Head>
      {["Requests", "My friends", "People you may know"].map((title, i) => {
        const group = users.filter(
          (a) =>
            (a.full_name + " " + a.username)
              .toLowerCase()
              .includes(q.toLowerCase()) &&
            (!a.link ? 2 : a.link.status === "PENDING" ? 0 : 1) === i,
        );
        if (!group.length) return null;
        return (
          <section key={title}>
            <h2 className="section">{title}</h2>
            <div className="grid">
              {group.map((a) => (
                <div key={a.user_id} className="panel stack">
                  <div className="row">
                    <Avatar a={a} size={52} />
                    <div>
                      <h3>{a.full_name}</h3>
                      <small>@{a.username}</small>
                    </div>
                  </div>
                  {a.bio && <p>{a.bio}</p>}
                  <small>
                    {a.shared.length
                      ? "Shared interests • " + a.shared.join(", ")
                      : "No shared interests yet"}
                  </small>
                  <div className="row">
                    {!a.link ? (
                      <button
                        className="soft"
                        onClick={() =>
                          act("friends/invite", "POST", { user_id: a.user_id })
                        }
                      >
                        <UserPlus />
                        Add friend
                      </button>
                    ) : (
                      <>
                        {!i && a.link.addressee_id === user.user_id && (
                          <button
                            onClick={() =>
                              act(
                                "friends/" + a.link.friendship_id + "/accept",
                                "PUT",
                              )
                            }
                          >
                            Accept
                          </button>
                        )}
                        <Remove
                          label={
                            i
                              ? "Remove friend"
                              : a.link.addressee_id === user.user_id
                                ? "Decline"
                                : "Cancel request"
                          }
                          path={"friends/" + a.link.friendship_id}
                        />
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        );
      })}
      {!users.some((a) =>
        (a.full_name + " " + a.username)
          .toLowerCase()
          .includes(q.toLowerCase()),
      ) && <Empty>No people found.</Empty>}
    </>
  );
}
export function Profile() {
  const { user: a, act } = useApp();
  return (
    <>
      <Head title="Your profile" />
      <div className="split">
        <section className="panel stack">
          <Avatar a={a} size={82} />
          <h2>{a.full_name}</h2>
          <p>
            @{a.username} · {a.email}
          </p>
          <small>Account ID · {a.user_id}</small>
          <small>
            Your name and shared interests help others find you. Profile privacy
            controls your bio and full interests. Organizers can see proof, and
            admins can review reported content.
          </small>
          <button
            className="danger"
            onClick={() => {
              const password = prompt(
                "Permanently delete account and personal entries? Enter password to confirm.",
              );
              if (password) act("profiles/me", "DELETE", { password }, logout);
            }}
          >
            Delete account
          </button>
        </section>
        <section className="panel">
          <Form submit={(b) => act("profiles/me", "PUT", b)}>
            {["full_name", "city", "bio", "interests", "preferences"].map(
              (n) => (
                <Field
                  key={n}
                  name={n}
                  optional={!["full_name", "city"].includes(n)}
                  initial={a[n] === "{}" ? "" : a[n]}
                  label={
                    n === "interests"
                      ? "Interests (comma separated)"
                      : undefined
                  }
                />
              ),
            )}
            <Field
              name="privacy_level"
              label="Bio visibility"
              options={["PRIVATE", "FRIENDS_ONLY", "PUBLIC"]}
              initial={a.privacy_level}
            />
            <Field
              name="photo_scope"
              label="Proof photos"
              options={["League", "Friends", "Only me"]}
              initial={a.photo_scope}
            />
          </Form>
        </section>
      </div>
    </>
  );
}
export function Admin() {
  const { tick, settings, act, user } = useApp();
  const [data, D] = useState();
  useEffect(() => {
    if (user.role === "ADMIN") api("moderation").then(D);
  }, [tick]);
  if (user.role !== "ADMIN")
    return <Empty>Administrator access required</Empty>;
  return (
    <>
      <Head title="Moderation" />
      <div className="split">
        <div className="panel stack">
          <h2>Reported content</h2>
          {data &&
            Object.entries(data).map(([kind, list]) =>
              list.map((x) => {
                const k = x.comment_id || x.entry_id;
                return (
                  <div key={k} className="stack">
                    {x.proof_url && <img className="proof" src={x.proof_url} />}
                    <b>{x.content || x.caption || x.look}</b>
                    <p>{x.activity_log}</p>
                    <div className="row">
                      <button
                        onClick={() =>
                          act("moderation/" + kind + "/" + k, "PUT", {})
                        }
                      >
                        Dismiss
                      </button>
                      <Remove
                        label="Remove"
                        body={{ remove: true }}
                        path={"moderation/" + kind + "/" + k}
                      />
                    </div>
                  </div>
                );
              }),
            )}
          {data && !data.comments.length && !data.entries.length && (
            <p>No reports pending.</p>
          )}
        </div>
        <div className="panel stack">
          <h2>Platform settings</h2>
          <Form submit={(b) => act("settings", "PUT", b)}>
            <label className="row">
              <input
                name="signup"
                type="checkbox"
                defaultChecked={!!settings.signup}
              />
              Allow registration
            </label>
            <Field
              name="notice"
              label="Announcement"
              rows={3}
              optional
              initial={settings.notice}
            />
          </Form>
        </div>
      </div>
    </>
  );
}
export function Closet() {
  const { user, tick, act, toast, go } = useApp();
  const [weatherOnly, filterWeather] = useState(false),
    [tab, S] = useState("Pieces"),
    [data, D] = useState({ items: [], outfits: [] }),
    [w, W] = useState(),
    [edit, E] = useState(),
    [image, I] = useState(""),
    [ids, J] = useState([]),
    [tip, T] = useState({});
  useEffect(() => {
    api("closet")
      .then(D)
      .catch((e) => toast(e.message));
  }, [tick]);
  useEffect(() => {
    let timer,
      live = true;
    async function load(retry) {
      const result = await api("closet/weather").catch(() => ({
        offline: true,
      }));
      if (live) {
        W(result);
        if (result.offline && retry)
          timer = setTimeout(() => load(false), 5000);
      }
    }
    load(true);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [user.city]);
  const item = tab === "Pieces",
    path = "closet/" + (item ? "items" : "outfits"),
    list = item
      ? weatherOnly && w && !w.offline
        ? suggestions
        : data.items
      : data.outfits,
    key = item ? "item_id" : "outfit_id";
  function start(x) {
    E(x);
    I("");
    J(x.ids || []);
  }
  const exit = () => E(null),
    suggestions = data.items.filter((x) =>
      [w?.tag, "ALL_WEATHER"].includes(x.weather_tag),
    );
  const map = encodeURIComponent(user.city);
  return (
    <>
      <Head
        title="Digital closet"
        sub="Save individual pieces and put them together for outfit challenges."
      >
        <button onClick={() => start({})}>
          <Plus />
          {item ? "Add piece" : "Compose outfit"}
        </button>
      </Head>
      <section className="weather row spread wrap">
        <div className="row">
          <CloudSun size={34} />
          <div>
            <h3>
              {w?.city || user.city}{" "}
              {w && !w.offline && " · " + w.t + "°C · " + w.condition}
            </h3>
            <p>
              {!w
                ? "Checking Open-Meteo…"
                : w.offline
                  ? "Weather unavailable. All closet features still work."
                  : {
                      WARM: "Choose breathable fabrics.",
                      COOL: "Try a light layer.",
                      COLD: "Add a warm coat.",
                      RAINY: "Choose waterproof layers.",
                    }[w.tag] +
                    " " +
                    suggestions.map((x) => x.name).join(" · ")}
            </p>
          </div>
        </div>
        <div className="row">
          <button className="outline" onClick={() => go("Profile")}>
            Change city
          </button>
          <a
            href={"https://www.google.com/maps/search/?api=1&query=" + map}
            target="_blank"
            rel="noreferrer"
          >
            <MapPin size={16} />
            Google Maps
          </a>
        </div>
      </section>
      <details
        onToggle={(e) => {
          if (e.currentTarget.open)
            e.currentTarget.querySelector("iframe").src =
              "https://maps.google.com/maps?q=" + map + "&z=12&output=embed";
        }}
      >
        <summary>Explore {user.city} on Google Maps</summary>
        <iframe loading="lazy" title="City map" />
      </details>
      <Tabs items={["Pieces", "Outfits"]} value={tab} set={S} />
      {item && w && !w.offline && (
        <label className="row" style={{ marginBottom: 18 }}>
          <input
            type="checkbox"
            checked={weatherOnly}
            onChange={(e) => filterWeather(e.target.checked)}
          />
          Show only pieces for this weather · Open-Meteo
        </label>
      )}
      {!list.length && (
        <Empty>
          {item
            ? weatherOnly
              ? "No matching pieces."
              : "Add your first piece."
            : "Combine at least two pieces to create an outfit."}
        </Empty>
      )}
      <div className="grid">
        {list.map((x) => (
          <section key={x[key]} className="panel stack">
            <div className="pieces">
              {(item
                ? [x]
                : data.items.filter((a) => x.ids.includes(a.item_id))
              ).map((a) =>
                a.image_url ? (
                  <img key={a.item_id} alt={a.name} src={a.image_url} />
                ) : (
                  <span key={a.item_id}>
                    <Shirt />
                    {a.name}
                  </span>
                ),
              )}
            </div>
            <h3>{x.name || x.title}</h3>
            <small>
              {item
                ? [x.category, x.color, x.weather_tag].join(" · ")
                : data.items
                    .filter((a) => x.ids.includes(a.item_id))
                    .map((a) => a.name)
                    .join(" · ")}
            </small>
            {x.caption && <p>{x.caption}</p>}
            <div className="row wrap">
              <button className="outline" onClick={() => start(x)}>
                Edit
              </button>
              <Remove path={path + "/" + x[key]} />
              {!item && (
                <button
                  className="soft"
                  onClick={async () => {
                    try {
                      T({ id: x[key], tip: "Thinking…" });
                      T({
                        id: x[key],
                        ...(await api(
                          path + "/" + x[key] + "/ai-tips",
                          "POST",
                        )),
                      });
                    } catch (e) {
                      toast(e.message);
                    }
                  }}
                >
                  <Sparkles />
                  Style tip
                </button>
              )}
            </div>
            {tip.id === x[key] && (
              <p>
                {tip.source} {tip.tip}
              </p>
            )}
          </section>
        ))}
      </div>
      {edit && (
        <Modal
          title={(edit[key] ? "Edit " : "New ") + (item ? "piece" : "outfit")}
          close={exit}
        >
          <Form
            label="Save to closet"
            submit={(b) =>
              act(
                path + (edit[key] ? "/" + edit[key] : ""),
                edit[key] ? "PUT" : "POST",
                { ...b, ids, image },
                exit,
              )
            }
          >
            {item ? (
              <>
                <Upload src={image || edit.image_url} set={I} />
                <Field name="name" initial={edit.name} />
                <Field
                  name="category"
                  options={["TOP", "BOTTOM", "SHOES", "OUTERWEAR", "ACCESSORY"]}
                  initial={edit.category}
                />
                <Field name="color" initial={edit.color} />
                <Field
                  name="weather_tag"
                  options={["ALL_WEATHER", "WARM", "COOL", "COLD", "RAINY"]}
                  initial={edit.weather_tag}
                />
              </>
            ) : (
              <>
                <Field name="title" initial={edit.title} />
                <Field name="caption" optional initial={edit.caption} />
                <b>Select at least two pieces</b>
                {data.items.length < 2 && <p>Add more pieces first.</p>}
                {data.items.map((a) => (
                  <label key={a.item_id} className="row">
                    <input
                      type="checkbox"
                      checked={ids.includes(a.item_id)}
                      onChange={(e) =>
                        J(
                          e.target.checked
                            ? [...ids, a.item_id]
                            : ids.filter((k) => k !== a.item_id),
                        )
                      }
                    />
                    {a.name}
                  </label>
                ))}
                <small>
                  Optional AI tips send piece names, categories, colors and
                  weather tags to the configured provider.
                </small>
              </>
            )}
          </Form>
        </Modal>
      )}
    </>
  );
}
