import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  Bell,
  Plus,
  ChevronDown,
  Menu,
  ArrowRight,
  LayoutGrid,
  Flame,
  Trophy,
  Shirt,
  Users,
  ShieldCheck,
  LogOut,
  UserRound,
  Settings2,
  LockKeyhole,
} from "lucide-react";
import {
  Context,
  api,
  logout,
  Logo,
  Avatar,
  Form,
  Field,
  Modal,
  Empty,
} from "./ui";
import {
  Dashboard,
  Challenges,
  Detail,
  Standings,
  ChallengeForm,
} from "./round";
import { Friends, Leagues, Profile, Admin, Closet, LeagueForm } from "./social";
import "./style.css";
function Login() {
  const [register, set] = useState(false),
    [demo, enable] = useState(false);
  useEffect(() => {
    api("health").then((x) => enable(x.demo));
  }, []);
  async function login(b, signup = false) {
    const r = await api(
      "profiles/auth/" + (signup ? "register" : "login"),
      "POST",
      b,
    );
    sessionStorage.jwt = r.token;
    location.href = "/";
  }
  return (
    <div className="login">
      <div className="pitch">
        <Logo />
      </div>
      <section className="entryform stack">
        <h1>{register ? "Join VibeLeague" : "Welcome back"}</h1>
        <Form
          submit={(b) => login(b, register)}
          label={register ? "Create account" : "Sign in →"}
        >
          {register ? (
            <>
              <Field name="full_name" />
              <Field name="username" />
              <Field name="email" type="email" />
              <Field name="city" initial="Islamabad" />
              <Field
                name="interests"
                placeholder="Running, streetwear"
                optional
              />
            </>
          ) : (
            <Field
              name="login"
              label="Email or username"
              placeholder="Your email or username"
            />
          )}
          <Field
            name="password"
            type="password"
            minLength={8}
            placeholder="At least 8 characters"
          />
        </Form>
        <button className="link" onClick={() => set(!register)}>
          {register
            ? "Already a member? Sign in"
            : "New to VibeLeague? Create an account"}
        </button>
        {demo && !register && (
          <>
            <div className="divider">EXPLORE THE DEMO</div>
            <div className="demo-accounts">
              {[
                ["asadhayat", "Try demo as Asad", "Organizer"],
                ["affantarar", "Affan", "Member"],
                ["hariskhan", "Haris", "Guest"],
              ].map(([username, name, role]) => (
                <button
                  className="outline"
                  key={username}
                  onClick={() =>
                    login({
                      login: username,
                      password: "VibeLeague@2026",
                    }).catch((e) => alert(e.message))
                  }
                >
                  {name} <small>{role}</small>
                </button>
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
const nav = [
  ["Overview", LayoutGrid, Dashboard],
  ["Challenges", Flame, Challenges],
  ["Leaderboard", Trophy, Standings],
  ["Closet", Shirt, Closet],
  ["Friends", Users, Friends],
];
function App() {
  const [home, H] = useState(),
    [round, R] = useState(),
    [modal, M] = useState(""),
    [msg, T] = useState(""),
    [page, P] = useState(location.hash.slice(1) || "Overview"),
    [tick, U] = useState(0),
    [err, E] = useState("");
  const user = home?.me,
    lid = round?.l.league_id;
  const refresh = () => U((x) => x + 1);
  function go(x) {
    M("");
    location.hash = x;
    P(x);
    window.scrollTo(0, 0);
  }
  function choose(id) {
    sessionStorage.league = id;
    R(null);
    go("Overview");
    refresh();
  }
  useEffect(() => {
    const change = () => {
      P(location.hash.slice(1) || "Overview");
      M("");
    };
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  useEffect(() => {
    if (!msg) return;
    const timeout = setTimeout(() => T(""), 3600);
    return () => clearTimeout(timeout);
  }, [msg]);
  useEffect(() => {
    if (!sessionStorage.jwt) return;
    let live = true;
    async function load() {
      try {
        const h = await api("home"),
          mine = h.leagues.filter((x) => x.invitation === "ACTIVE");
        const selected =
          mine.find((x) => x.league_id === sessionStorage.league) || mine[0];
        const r = selected ? await api("leagues/" + selected.league_id) : null;
        if (live) {
          H(h);
          R(r);
          E("");
        }
      } catch (e) {
        if (live) E(e.message);
      }
    }
    load();
    const timer = setInterval(load, 30000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [tick, page]);
  async function act(path, method = "POST", b, after) {
    try {
      const data = await api(path, method, b);
      refresh();
      M("");
      T("Changes saved");
      after?.(data);
      return data;
    } catch (e) {
      T(e.message);
    }
  }
  const invitations =
    home?.leagues.filter(
      (x) => x.invitation === "INVITED" && x.status === "ACTIVE",
    ) || [];
  const pending =
    home?.users.filter(
      (x) =>
        x.link?.addressee_id === user.user_id && x.link.status === "PENDING",
    ) || [];
  const count = invitations.length + pending.length;
  const Page = page.startsWith("entry/")
    ? Detail
    : nav.find((a) => a[0] === page)?.[2] ||
      { Leagues, Profile, Admin }[page] ||
      Dashboard;
  const links = nav.map(([name, Icon]) => (
    <button
      key={name}
      className={
        page === name || (name === "Challenges" && Page === Detail)
          ? "current"
          : ""
      }
      onClick={() => go(name)}
    >
      <Icon size={17} />
      {name}
    </button>
  ));
  const close = () => M("");
  return (
    <Context.Provider
      value={{
        ...home,
        ...round,
        round,
        user,
        lid,
        go,
        choose,
        page,
        act,
        toast: T,
        open: M,
        close,
        refresh,
        tick,
        invitations,
        pending,
      }}
    >
      {!sessionStorage.jwt ? (
        <Login />
      ) : err ? (
        <Empty>
          {err}
          <button onClick={refresh}>Retry</button>
        </Empty>
      ) : !home ? (
        <Empty>Loading league…</Empty>
      ) : (
        <>
          <header>
            <div className="shell row spread">
              <button className="bare" onClick={() => go("Overview")}>
                <Logo />
              </button>
              <nav>{links}</nav>
              <div className="row tools">
                <button
                  aria-label="Notifications"
                  className="icon"
                  onClick={() => M("Alerts")}
                >
                  <Bell size={21} />
                  {!!count && <i />}
                </button>
                <button
                  className="bare"
                  aria-label="Account"
                  onClick={() => M("Account")}
                >
                  <Avatar a={user} size={37} />
                  <ChevronDown size={15} />
                </button>
                <button
                  className="icon mobile"
                  aria-label="Navigation"
                  onClick={() => M("Menu")}
                >
                  <Menu />
                </button>
              </div>
            </div>
          </header>
          <main className="shell">
            {home.settings.notice && (
              <p className="notice">{home.settings.notice}</p>
            )}
            {!round &&
            [Dashboard, Challenges, Standings, Detail].includes(Page) ? (
              <Leagues />
            ) : (
              <Page key={page + "-" + lid} />
            )}
          </main>
          {["Account", "Menu", "Alerts"].includes(modal) && (
            <Modal title={modal} close={close}>
              {modal === "Alerts" ? (
                <>
                  {!count && <p>No pending invitations.</p>}
                  {!!pending.length && (
                    <button onClick={() => go("Friends")}>
                      {pending.length} friend requests
                    </button>
                  )}
                  {!!invitations.length && (
                    <button onClick={() => go("Leagues")}>
                      {invitations.length} league invitations
                    </button>
                  )}
                  {round && (
                    <button className="soft" onClick={() => go("Challenges")}>
                      Week {round.l.current_week_no} closes Sunday at 23:59 PKT
                    </button>
                  )}
                </>
              ) : (
                <>
                  {modal === "Menu" && links}
                  <button className="soft" onClick={() => go("Profile")}>
                    <UserRound />
                    {user.full_name} · Profile
                  </button>
                  <button className="soft" onClick={() => go("Leagues")}>
                    <Users />
                    My leagues
                  </button>
                  {user.role === "ADMIN" && (
                    <button className="soft" onClick={() => go("Admin")}>
                      <ShieldCheck />
                      Moderation & settings
                    </button>
                  )}
                  <button className="outline" onClick={logout}>
                    <LogOut />
                    Sign out
                  </button>
                </>
              )}
            </Modal>
          )}
          {modal === "league" && <LeagueForm />}
          {modal === "challenge" && <ChallengeForm />}
        </>
      )}
      {msg && (
        <div className="toast" role="status" onClick={() => T("")}>
          {msg}
        </div>
      )}
    </Context.Provider>
  );
}
createRoot(document.getElementById("root")).render(<App />);
