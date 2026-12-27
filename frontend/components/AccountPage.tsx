"use client";
import { useEffect, useRef, useState } from "react";

type Mode = "login" | "register" | "otp" | "forgot" | "done";
type Errors = Record<string, string>;

const emailOk = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
const phoneOk = (v: string) => /^(\+?880|0)1[3-9]\d{8}$/.test(v.replace(/[\s-]/g, ""));

export default function AccountPage() {
  const [mode, setMode] = useState<Mode>("login");
  const [name, setName] = useState("");
  const [id, setId] = useState(""); // email or phone
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [pass, setPass] = useState("");
  const [pass2, setPass2] = useState("");
  const [show, setShow] = useState(false);
  const [remember, setRemember] = useState(true);
  const [agree, setAgree] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [otp, setOtp] = useState(["", "", "", "", "", ""]);
  const [count, setCount] = useState(0);
  const [user, setUser] = useState<{ name: string; id: string } | null>(null);
  const [notice, setNotice] = useState("");
  const otpRefs = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem("fabriklo-user");
      if (raw) setUser(JSON.parse(raw));
      const q = new URLSearchParams(location.search).get("mode");
      if (q === "register") setMode("register");
    } catch {}
  }, []);

  useEffect(() => {
    if (count <= 0) return;
    const t = setTimeout(() => setCount((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [count]);

  const save = (n: string, i: string) => {
    const u = { name: n || "Fabriklo Member", id: i };
    try { (remember ? localStorage : sessionStorage).setItem("fabriklo-user", JSON.stringify(u)); } catch {}
    setUser(u); setMode("done");
  };

  const submitLogin = (e: React.FormEvent) => {
    e.preventDefault();
    const er: Errors = {};
    if (!emailOk(id) && !phoneOk(id)) er.id = "Enter a valid email or Bangladeshi mobile number.";
    if (pass.length < 6) er.pass = "Password must be at least 6 characters.";
    setErrors(er);
    if (Object.keys(er).length) return;
    save(id.split("@")[0].replace(/[._-]/g, " "), id);
  };

  const submitRegister = (e: React.FormEvent) => {
    e.preventDefault();
    const er: Errors = {};
    if (name.trim().length < 3) er.name = "Please enter your full name.";
    if (!phoneOk(phone)) er.phone = "Enter a valid mobile number, e.g. 01712 345678.";
    if (!emailOk(email)) er.email = "Enter a valid email address.";
    if (pass.length < 6) er.pass = "Password must be at least 6 characters.";
    if (pass !== pass2) er.pass2 = "Passwords do not match.";
    if (!agree) er.agree = "Please accept the terms to continue.";
    setErrors(er);
    if (Object.keys(er).length) return;
    setMode("otp"); setCount(30); setNotice("");
    setTimeout(() => otpRefs.current[0]?.focus(), 80);
  };

  const submitOtp = (e: React.FormEvent) => {
    e.preventDefault();
    if (otp.join("").length < 6) { setErrors({ otp: "Enter the 6-digit code. Demo: any 6 digits work." }); return; }
    setErrors({}); save(name, phone || email);
  };

  const onOtp = (i: number, v: string) => {
    const d = v.replace(/\D/g, "").slice(-1);
    const next = [...otp]; next[i] = d; setOtp(next);
    if (d && i < 5) otpRefs.current[i + 1]?.focus();
  };

  const field = (label: string, key: string, input: React.ReactNode) => (
    <label className="acc-field">
      <span>{label}</span>{input}
      {errors[key] && <em role="alert">{errors[key]}</em>}
    </label>
  );

  const passInput = (val: string, set: (v: string) => void, ph: string, auto: string) => (
    <span className="acc-pass">
      <input type={show ? "text" : "password"} value={val} onChange={(e) => set(e.target.value)}
        placeholder={ph} autoComplete={auto} aria-label={ph} />
      <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"}>
        {show ? "Hide" : "Show"}
      </button>
    </span>
  );

  return (
    <main className="acc">
      <section className="acc-brand" aria-label="Fabriklo brand">
        <a className="acc-logo" href="/" aria-label="Fabriklo home">
          <img src="/brand/fabriklo-navbar-logo.png" alt="Fabriklo — It's you" />
        </a>
        <div className="acc-brand-copy">
          <p className="label acc-eyebrow">Members get the first stitch</p>
          <h1 className="display">Not for<br />everyone.<br /><span>Always<br />for you.</span></h1>
          <p className="acc-sub">Early drops, Fit Room saves, faster checkout and order tracking — one account, stitched to you.</p>
          <ul className="acc-perks">
            <li><b>01</b> Early access to every drop</li>
            <li><b>02</b> Saved fits &amp; wishlist</li>
            <li><b>03</b> Track orders in one place</li>
          </ul>
        </div>
        <img className="acc-garment acc-g1" src="/images/hoodie-e50397.png" alt="" />
        <img className="acc-garment acc-g2" src="/images/overshirt-410b10.png" alt="" />
        <img className="acc-garment acc-g3" src="/images/tote-7df03c.png" alt="" />
        <div className="acc-doors" aria-hidden="true"><i /><i /><i /><i /></div>
      </section>

      <section className="acc-panel">
        <div className="acc-top">
          <a href="/" className="acc-back">← Back to store</a>
          <span className="acc-demo">Demo account — no real data is sent</span>
        </div>

        {mode === "done" && user ? (
          <div className="acc-card acc-done">
            <div className="acc-check" aria-hidden="true">✓</div>
            <p className="label">Welcome to Fabriklo</p>
            <h2 className="display">It&apos;s you, {user.name.split(" ")[0]}.</h2>
            <p>Signed in as <b>{user.id}</b>. Your bag, fits and orders will live here when the live store opens.</p>
            <a className="acc-cta" href="/#shop">Start shopping →</a>
            <a className="acc-ghost" href="/#fit">Open the Fit Room</a>
            <button className="acc-link" onClick={() => {
              try { localStorage.removeItem("fabriklo-user"); sessionStorage.removeItem("fabriklo-user"); } catch {}
              setUser(null); setMode("login"); setPass("");
            }}>Sign out</button>
          </div>
        ) : mode === "otp" ? (
          <form className="acc-card" onSubmit={submitOtp} noValidate>
            <p className="label">Verify your number</p>
            <h2 className="display">Enter the code</h2>
            <p className="acc-note">We sent a 6-digit code to <b>{phone}</b>. Demo mode: any 6 digits work.</p>
            <div className="acc-otp" role="group" aria-label="One-time code">
              {otp.map((d, i) => (
                <input key={i} ref={(el) => { otpRefs.current[i] = el; }} value={d} inputMode="numeric"
                  autoComplete={i === 0 ? "one-time-code" : "off"} aria-label={`Digit ${i + 1}`}
                  onChange={(e) => onOtp(i, e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Backspace" && !otp[i] && i > 0) otpRefs.current[i - 1]?.focus(); }} />
              ))}
            </div>
            {errors.otp && <em className="acc-err" role="alert">{errors.otp}</em>}
            {notice && <p className="acc-ok" role="status">{notice}</p>}
            <button className="acc-cta" type="submit">Verify &amp; create account →</button>
            <button type="button" className="acc-link" disabled={count > 0}
              onClick={() => { setCount(30); setNotice("A new code was sent (demo)."); }}>
              {count > 0 ? `Resend code in ${count}s` : "Resend code"}
            </button>
            <button type="button" className="acc-link" onClick={() => setMode("register")}>← Change details</button>
          </form>
        ) : mode === "forgot" ? (
          <form className="acc-card" noValidate onSubmit={(e) => {
            e.preventDefault();
            if (!emailOk(id) && !phoneOk(id)) { setErrors({ id: "Enter a valid email or mobile number." }); return; }
            setErrors({}); setNotice(`Reset link sent to ${id} (demo).`);
          }}>
            <p className="label">Forgot password</p>
            <h2 className="display">Reset it</h2>
            {field("Email or mobile number", "id",
              <input value={id} onChange={(e) => setId(e.target.value)} placeholder="you@example.com or 01712 345678" autoComplete="username" />)}
            {notice && <p className="acc-ok" role="status">{notice}</p>}
            <button className="acc-cta" type="submit">Send reset link →</button>
            <button type="button" className="acc-link" onClick={() => setMode("login")}>← Back to sign in</button>
          </form>
        ) : (
          <div className="acc-card">
            <p className="label">{mode === "login" ? "Welcome back" : "Join Fabriklo"}</p>
            <h2 className="display">{mode === "login" ? "Sign in" : "Create account"}</h2>
            <div className="acc-tabs" role="tablist" aria-label="Account">
              <button role="tab" aria-selected={mode === "login"} className={mode === "login" ? "on" : ""}
                onClick={() => { setMode("login"); setErrors({}); }}>Sign in</button>
              <button role="tab" aria-selected={mode === "register"} className={mode === "register" ? "on" : ""}
                onClick={() => { setMode("register"); setErrors({}); }}>Register</button>
            </div>

            {mode === "login" ? (
              <form onSubmit={submitLogin} noValidate>
                {field("Email or mobile number", "id",
                  <input value={id} onChange={(e) => setId(e.target.value)} placeholder="you@example.com or 01712 345678" autoComplete="username" />)}
                {field("Password", "pass", passInput(pass, setPass, "Your password", "current-password"))}
                <div className="acc-row">
                  <label className="acc-checkline">
                    <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Remember me
                  </label>
                  <button type="button" className="acc-link" onClick={() => { setMode("forgot"); setNotice(""); }}>Forgot password?</button>
                </div>
                <button className="acc-cta" type="submit">Sign in →</button>
              </form>
            ) : (
              <form onSubmit={submitRegister} noValidate>
                {field("Full name", "name",
                  <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" autoComplete="name" />)}
                <div className="acc-two">
                  {field("Mobile number", "phone",
                    <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="01712 345678" autoComplete="tel" inputMode="tel" />)}
                  {field("Email", "email",
                    <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" />)}
                </div>
                {field("Password", "pass", passInput(pass, setPass, "At least 6 characters", "new-password"))}
                {field("Confirm password", "pass2", passInput(pass2, setPass2, "Repeat password", "new-password"))}
                <label className="acc-checkline">
                  <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
                  I agree to the Terms &amp; Privacy Policy
                </label>
                {errors.agree && <em className="acc-err" role="alert">{errors.agree}</em>}
                <button className="acc-cta" type="submit">Send OTP &amp; continue →</button>
              </form>
            )}

            <div className="acc-or"><span>or continue with</span></div>
            <div className="acc-social">
              <button type="button" onClick={() => save("Fabriklo Member", "google-demo@fabriklo")}>Google</button>
              <button type="button" onClick={() => save("Fabriklo Member", "facebook-demo@fabriklo")}>Facebook</button>
            </div>
            <p className="acc-switch">
              {mode === "login" ? "New to Fabriklo? " : "Already have an account? "}
              <button type="button" className="acc-link"
                onClick={() => { setMode(mode === "login" ? "register" : "login"); setErrors({}); }}>
                {mode === "login" ? "Create an account" : "Sign in"}
              </button>
            </p>
          </div>
        )}
        <footer className="acc-foot">© 2026 Fabriklo · GTATION — Not for everyone. Always for you!</footer>
      </section>
    </main>
  );
}
