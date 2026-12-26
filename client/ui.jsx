import React, { useState, useContext, useEffect } from "react";
import { X, Plus, ArrowUpRight, ChevronRight, ImagePlus } from "lucide-react";
export const Context = React.createContext();
export const useApp = () => useContext(Context);
export async function api(path, method = "GET", data) {
  const res = await fetch("/api/" + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + (sessionStorage.jwt || ""),
    },
    body: data ? JSON.stringify(data) : undefined,
  });
  if (res.status === 401 && sessionStorage.jwt) logout();
  const r = await res.json();
  if (!res.ok) throw Error(r.error || "Something went wrong");
  const media = (r.items || r.entries || []).filter?.((row) => row.mediaPath);
  if (media?.length) {
    // Cap concurrent requests when loading a large wardrobe or challenge.
    async function readPhotos() {
      while (media.length) {
        const row = media.pop();
        const { image } = await api(row.mediaPath);
        row[row.item_id ? "image_url" : "proof_url"] = image;
      }
    }
    await Promise.all([readPhotos(), readPhotos(), readPhotos()]);
  }
  return r;
}
export function logout() {
  sessionStorage.clear();
  location.href = "/";
}
export const values = (e) => Object.fromEntries(new FormData(e.currentTarget));
export function Logo() {
  return (
    <strong className="logo">
      <svg width="38" height="33" viewBox="0 0 42 34">
        <path fill="currentColor" d="M0 4h10l6 16L26 4h11L19 32h-8z" />
        <path fill="#9bd914" d="M26 27L39 7l3 8-9 12z" />
      </svg>
      VibeLeague
    </strong>
  );
}
export function Avatar({ a, size = 40 }) {
  let n = a.full_name || a.display_name || "Member";
  return a.avatar ? (
    <img className="avatar" width={size} height={size} alt={n} src={a.avatar} />
  ) : (
    <span className="avatar" style={{ height: size, width: size }}>
      {n[0]}
    </span>
  );
}
export function Head({ title, children, sub }) {
  return (
    <div className="row spread head">
      <div>
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      <div className="row wrap">{children}</div>
    </div>
  );
}
export function Empty({ children }) {
  return <div className="empty">{children}</div>;
}
export function Field({
  name,
  label,
  initial,
  options,
  optional = false,
  ...rest
}) {
  const attr = { name, defaultValue: initial, required: !optional, ...rest };
  return (
    <label>
      {label || name.replaceAll("_", " ")}
      {options ? (
        <select {...attr}>
          {options.map((x) => (
            <option key={x.value ?? x} value={x.value ?? x}>
              {x.label ?? x}
            </option>
          ))}
        </select>
      ) : rest.rows ? (
        <textarea {...attr} />
      ) : (
        <input {...attr} />
      )}
    </label>
  );
}
export function Modal({ title, children, close }) {
  useEffect(() => {
    const key = (e) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [close]);
  return (
    <div
      className="veil"
      onMouseDown={(e) => e.target === e.currentTarget && close()}
    >
      <section
        className="modal stack"
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="row spread">
          <h2>{title}</h2>
          <button className="icon" aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}
export function Form({ submit, label = "Save changes", children }) {
  const [busy, set] = useState(false),
    { toast } = useApp();
  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault();
        const b = values(e);
        set(true);
        try {
          await submit(b);
        } catch (e) {
          toast(e.message);
        } finally {
          set(false);
        }
      }}
    >
      {children}
      <button disabled={busy}>{busy ? "Saving…" : label}</button>
    </form>
  );
}
export function Upload({ set, src, required }) {
  const { toast } = useApp();
  return (
    <label className="upload">
      {src ? <img src={src} /> : <ImagePlus />} Add photo
      <input
        type="file"
        required={required}
        accept="image/jpeg,image/png,image/webp"
        onChange={async (e) => {
          const input = e.target;
          const f = input.files[0];
          if (!f) return;
          try {
            const img = await createImageBitmap(f),
              canvas = document.createElement("canvas"),
              s = Math.min(1, 1200 / Math.max(img.width, img.height));
            canvas.width = img.width * s;
            canvas.height = img.height * s;
            canvas
              .getContext("2d")
              .drawImage(img, 0, 0, canvas.width, canvas.height);
            set(canvas.toDataURL("image/jpeg", 0.86));
            img.close();
          } catch {
            input.value = "";
            toast("Choose a readable photo");
          }
        }}
      />
    </label>
  );
}
export function Remove({ path, after, body, label = "Delete", msg }) {
  const { act } = useApp();
  return (
    <button
      className="danger"
      type="button"
      onClick={() =>
        confirm(msg || label + "?") &&
        act(path, body ? "PUT" : "DELETE", body, after)
      }
    >
      {label}
    </button>
  );
}
export function Tabs({ items, value, set }) {
  return (
    <div className="tabs">
      {items.map((i) => (
        <button
          key={i}
          className={i === value ? "on" : ""}
          onClick={() => set(i)}
        >
          {i}
        </button>
      ))}
    </div>
  );
}
