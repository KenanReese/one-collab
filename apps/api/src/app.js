import express from "express";
import cors from "cors";
import * as store from "./store.js";

export function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json());

  // ---------- helpers ----------

  function auth(req, res, next) {
    const header = req.headers.authorization ?? "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : null;
    const user = token ? store.userForToken(token) : null;
    if (!user) return res.status(401).json({ error: "Sign in required." });
    req.user = user;
    next();
  }

  function loadCollab(req, res, next) {
    const collab = store.getCollab(req.params.id);
    if (!collab) return res.status(404).json({ error: "Collab not found." });
    if (!store.roleOf(collab, req.user)) {
      return res.status(403).json({ error: "You are not part of this collab." });
    }
    req.collab = collab;
    next();
  }

  const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

  // ---------- routes ----------

  app.get("/api/health", (_req, res) => res.json({ ok: true, service: "one-collab-api" }));

  app.post(
    "/api/auth/register",
    wrap((req, res) => {
      const { name, email, password, handle } = req.body ?? {};
      if (!name || !email || !password) {
        throw store.httpError(400, "name, email and password are required.");
      }
      const user = store.createUser({ name, email, password, handle });
      const token = store.issueToken(user.id);
      res.status(201).json({ token, user: me(user) });
    })
  );

  app.post(
    "/api/auth/login",
    wrap((req, res) => {
      const { email, password } = req.body ?? {};
      const user = email ? store.findUserByEmail(email) : null;
      if (!user || user.password !== password) {
        throw store.httpError(401, "Invalid email or password.");
      }
      const token = store.issueToken(user.id);
      res.json({ token, user: me(user) });
    })
  );

  app.get("/api/users/me", auth, (req, res) => res.json({ user: me(req.user) }));

  app.post(
    "/api/collabs",
    auth,
    wrap((req, res) => {
      const { payeeEmail, title, description, amountCents, depositCents, scheduledAt, location } = req.body ?? {};
      if (!payeeEmail || !title || !amountCents || !scheduledAt) {
        throw store.httpError(400, "payeeEmail, title, amountCents and scheduledAt are required.");
      }
      const collab = store.createCollab({
        payer: req.user,
        payeeEmail,
        title,
        description,
        amountCents: Number(amountCents),
        depositCents: Number(depositCents ?? amountCents),
        scheduledAt,
        location,
      });
      res.status(201).json({ collab: store.collabView(collab, req.user) });
    })
  );

  app.get("/api/collabs", auth, (req, res) => {
    const collabs = store.collabsForUser(req.user.id).map((c) => store.collabView(c, req.user));
    res.json({ collabs });
  });

  app.get("/api/collabs/:id", auth, loadCollab, (req, res) => {
    res.json({ collab: store.collabView(req.collab, req.user) });
  });

  app.post(
    "/api/collabs/:id/accept",
    auth,
    loadCollab,
    wrap((req, res) => {
      res.json({ collab: store.collabView(store.acceptCollab(req.collab, req.user), req.user) });
    })
  );

  app.post(
    "/api/collabs/:id/fund",
    auth,
    loadCollab,
    wrap((req, res) => {
      res.json({ collab: store.collabView(store.fundCollab(req.collab, req.user), req.user) });
    })
  );

  app.post(
    "/api/collabs/:id/checkin",
    auth,
    loadCollab,
    wrap((req, res) => {
      const { token } = req.body ?? {};
      if (!token) throw store.httpError(400, "Scanned token is required.");
      res.json({ collab: store.collabView(store.checkIn(req.collab, req.user, token), req.user) });
    })
  );

  app.post(
    "/api/collabs/:id/cancel",
    auth,
    loadCollab,
    wrap((req, res) => {
      res.json({ collab: store.collabView(store.cancelCollab(req.collab, req.user), req.user) });
    })
  );

  // ---------- errors ----------

  app.use((err, _req, res, _next) => {
    const status = err.status ?? 500;
    if (status >= 500) console.error(err);
    res.status(status).json({ error: err.message ?? "Something went wrong." });
  });

  return app;
}

function me(user) {
  return { ...store.publicUser(user), balanceCents: user.balanceCents };
}
