require("dotenv").config();

const express = require("express");
const session = require("express-session");
const crypto = require("crypto");
const path = require("path");

const { db, initializeDatabase } = require("./database.cjs");

const app = express();

app.set("trust proxy", 1);
app.use(express.json());

if (!process.env.SESSION_SECRET) {
  throw new Error("SESSION_SECRET is missing from .env");
}

// =================================
// SESSION CONFIGURATION
// =================================

app.use(session({
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 30 * 60 * 1000
  }
}));

// =================================
// PASSWORD SECURITY
// =================================

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");

  const hash = crypto.scryptSync(
    password,
    salt,
    64
  ).toString("hex");

  return salt + ":" + hash;
}

function verifyPassword(password, stored) {
  try {
    if (!stored || typeof stored !== "string") {
      return false;
    }

    const [salt, originalHash] = stored.split(":");

    if (!salt || !originalHash) {
      return false;
    }

    const calculated = crypto.scryptSync(
      password,
      salt,
      64
    );

    const original = Buffer.from(originalHash, "hex");

    return original.length === calculated.length &&
      crypto.timingSafeEqual(calculated, original);

  } catch {
    return false;
  }
}

// =================================
// ACCESS CONTROL
// =================================

function requireAdmin(req, res, next) {
  if (req.session.isAdmin !== true) {
    return res.status(401).json({
      success: false,
      message: "Administrator access required"
    });
  }

  next();
}

// Check that the player still exists and is active.
async function requirePlayer(req, res, next) {
  if (!req.session.playerId) {
    return res.status(401).json({
      message: "Player login required"
    });
  }

  try {
    const result = await db.query(
      `SELECT id, is_active FROM players WHERE id = $1`,
      [req.session.playerId]
    );

    const player = result.rows[0];

    if (!player || player.is_active === false) {
      req.session.destroy(() => {});

      return res.status(403).json({
        success: false,
        message: "Your account is suspended or unavailable."
      });
    }

    next();

  } catch (error) {
    console.error("Player access check error:", error);

    res.status(500).json({
      message: "Could not verify player account."
    });
  }
}

// =================================
// ADMIN LOGIN
// =================================

app.post("/api/admin/login", (req, res) => {
  const { username, password } = req.body;

  if (
    username !== process.env.ADMIN_USERNAME ||
    password !== process.env.ADMIN_PASSWORD
  ) {
    return res.status(401).json({
      success: false,
      message: "Invalid login details"
    });
  }

  req.session.regenerate((error) => {
    if (error) {
      return res.status(500).json({
        success: false,
        message: "Login failed"
      });
    }

    req.session.isAdmin = true;

    req.session.save((saveError) => {
      if (saveError) {
        return res.status(500).json({
          success: false,
          message: "Could not save admin session"
        });
      }

      res.json({ success: true });
    });
  });
});

// =================================
// CHECK ADMIN LOGIN
// =================================

app.get("/api/admin/check", (req, res) => {
  const authenticated = req.session.isAdmin === true;

  res.json({
    authenticated,
    loggedIn: authenticated
  });
});

// =================================
// ADMIN LOGOUT
// =================================

app.post("/api/admin/logout", (req, res) => {
  req.session.destroy((error) => {
    if (error) {
      return res.status(500).json({
        message: "Logout failed"
      });
    }

    res.clearCookie("connect.sid");

    res.json({ success: true });
  });
});

// =================================
// ADMIN: VIEW REGISTERED PLAYERS
// =================================

app.get("/api/admin/players", requireAdmin, async (req, res) => {
  try {
    const result = await db.query(`
      SELECT
        id,
        phone,
        balance,
        created_at,
        is_active
      FROM players
      ORDER BY created_at DESC
    `);

    res.json({
      success: true,
      total: result.rows.length,
      players: result.rows
    });

  } catch (error) {
    console.error("Player retrieval error:", error);

    res.status(500).json({
      success: false,
      message: "Could not retrieve players."
    });
  }
});

// =================================
// ADMIN: ACTIVATE OR SUSPEND PLAYER
// =================================

app.patch(
  "/api/admin/players/:id/status",
  requireAdmin,
  async (req, res) => {
    try {
      const playerId = req.params.id;
      const { is_active } = req.body;

      if (
        !/^\d+$/.test(playerId) ||
        typeof is_active !== "boolean"
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid player status request."
        });
      }

      const result = await db.query(`
        UPDATE players
        SET is_active = $1
        WHERE id = $2
        RETURNING id, phone, is_active
      `, [is_active, playerId]);

      if (result.rows.length === 0) {
        return res.status(404).json({
          success: false,
          message: "Player not found."
        });
      }

      res.json({
        success: true,
        message: is_active
          ? "Player activated successfully."
          : "Player suspended successfully.",
        player: result.rows[0]
      });

    } catch (error) {
      console.error("Player status update error:", error);

      res.status(500).json({
        success: false,
        message: "Could not update player status."
      });
    }
  }
);

// =================================
// PLAYER REGISTRATION
// =================================

app.post("/api/player/register", async (req, res) => {
  const phoneInput = String(req.body.phone || "").trim();
  const password = String(req.body.password || "");

  if (!/^07\d{8}$/.test(phoneInput)) {
    return res.status(400).json({
      message: "Enter a valid Kenyan phone number starting with 07."
    });
  }

  const phone = "+254" + phoneInput.substring(1);

  if (password.length < 8 || password.length > 128) {
    return res.status(400).json({
      message: "Password must be between 8 and 128 characters."
    });
  }

  try {
    const existing = await db.query(
      "SELECT id FROM players WHERE phone = $1",
      [phone]
    );

    if (existing.rows.length > 0) {
      return res.status(409).json({
        message: "Phone number already registered."
      });
    }

    const passwordHash = hashPassword(password);

    const result = await db.query(`
      INSERT INTO players (
        phone,
        password_hash,
        verified,
        balance
      )
      VALUES ($1, $2, 0, 0)
      RETURNING id, phone, balance
    `, [phone, passwordHash]);

    const player = result.rows[0];

    req.session.regenerate((error) => {
      if (error) {
        return res.status(500).json({
          message: "Account created. Please log in."
        });
      }

      req.session.playerId = player.id;

      req.session.save((saveError) => {
        if (saveError) {
          return res.status(500).json({
            message: "Account created. Please log in."
          });
        }

        res.status(201).json({
          success: true,
          player: {
            id: player.id,
            phone: player.phone,
            balance: Number(player.balance)
          }
        });
      });
    });

  } catch (error) {
    console.error("Registration error:", error);

    if (error.code === "23505") {
      return res.status(409).json({
        message: "Phone number already registered."
      });
    }

    res.status(500).json({
      message: "Could not create account."
    });
  }
});

// =================================
// PLAYER LOGIN
// =================================

app.post("/api/player/login", async (req, res) => {
  const phoneInput = String(req.body.phone || "").trim();
  const password = String(req.body.password || "");

  if (!/^07\d{8}$/.test(phoneInput)) {
    return res.status(400).json({
      message: "Enter a valid phone number."
    });
  }

  const phone = "+254" + phoneInput.substring(1);

  try {
    const result = await db.query(
      "SELECT * FROM players WHERE phone = $1",
      [phone]
    );

    const player = result.rows[0];

    if (
      !player ||
      player.is_active === false ||
      !verifyPassword(password, player.password_hash)
    ) {
      return res.status(401).json({
        message: "Incorrect phone number or password."
      });
    }

    req.session.regenerate((error) => {
      if (error) {
        return res.status(500).json({
          message: "Login failed."
        });
      }

      req.session.playerId = player.id;

      req.session.save((saveError) => {
        if (saveError) {
          return res.status(500).json({
            message: "Could not save player session."
          });
        }

        res.json({
          success: true,
          player: {
            id: player.id,
            phone: player.phone,
            balance: Number(player.balance)
          }
        });
      });
    });

  } catch (error) {
    console.error("Login error:", error);

    res.status(500).json({
      message: "Could not log in."
    });
  }
});

// =================================
// PLAYER PROFILE
// =================================

app.get("/api/player/me", requirePlayer, async (req, res) => {
  try {
    const result = await db.query(`
      SELECT
        id,
        phone,
        balance,
        created_at
      FROM players
      WHERE id = $1
    `, [req.session.playerId]);

    const player = result.rows[0];

    if (!player) {
      return res.status(401).json({
        message: "Player account not found."
      });
    }

    res.json({
      id: player.id,
      phone: player.phone,
      balance: Number(player.balance),
      created_at: player.created_at
    });

  } catch (error) {
    console.error("Account retrieval error:", error);

    res.status(500).json({
      message: "Could not retrieve account details."
    });
  }
});

// =================================
// PLAYER LOGOUT
// =================================

app.post("/api/player/logout", (req, res) => {
  if (!req.session) {
    return res.json({ success: true });
  }

  req.session.destroy((error) => {
    if (error) {
      return res.status(500).json({
        message: "Logout failed"
      });
    }

    res.clearCookie("connect.sid");

    res.json({ success: true });
  });
});

// =================================
// REAL-MONEY OPERATIONS DISABLED
// =================================

app.post("/api/player/bet", requirePlayer, (req, res) => {
  res.status(403).json({
    message: "Betting is disabled pending required authorisations."
  });
});

app.post("/api/player/cashout", requirePlayer, (req, res) => {
  res.status(403).json({
    message: "Cash-outs are disabled."
  });
});

// =================================
// GAME SETTINGS
// =================================

let settings = {
  duration: 30,
  growthRate: 0.15
};

// =================================
// GAME STATE
// =================================

let game = {
  round: 0,
  status: "WAITING",
  multiplier: 1,
  elapsed: 0,
  result: null,
  crashPoint: null,
  countdown: 0
};

let crashPoint = null;
let startedAt = null;
let countdownEndsAt = null;
let history = [];

function publicGameState() {
  return {
    ...game,

    countdown: game.status === "COUNTDOWN"
      ? Math.max(
          0,
          Math.ceil((countdownEndsAt - Date.now()) / 1000)
        )
      : 0,

    settings
  };
}

// =================================
// FINISH ROUND
// =================================

function finishRound(status, result) {
  game.status = status;
  game.result = result;

  if (status === "CRASHED") {
    game.multiplier = crashPoint;
  }

  game.crashPoint = crashPoint;
  game.countdown = 0;

  history.unshift({
    round: game.round,
    multiplier: Number(result.toFixed(2)),
    status,
    elapsed: game.elapsed,
    time: new Date().toLocaleTimeString()
  });

  history = history.slice(0, 50);
}

// =================================
// PUBLIC GAME STATE
// =================================

app.get("/api/game/state", (req, res) => {
  res.json(publicGameState());
});

// =================================
// ROUND HISTORY
// =================================

app.get("/api/game/history", (req, res) => {
  res.json(history);
});

// =================================
// ADMIN GAME SETTINGS
// =================================

app.post("/api/admin/game/settings", requireAdmin, (req, res) => {
  const duration = Number(req.body.duration);
  const growthRate = Number(req.body.growthRate);

  if (
    !Number.isFinite(duration) ||
    duration < 1 ||
    duration > 120 ||
    !Number.isFinite(growthRate) ||
    growthRate < 0.01 ||
    growthRate > 1
  ) {
    return res.status(400).json({
      message: "Invalid settings"
    });
  }

  if (
    game.status === "RUNNING" ||
    game.status === "COUNTDOWN"
  ) {
    return res.status(409).json({
      message: "Wait until the current round finishes."
    });
  }

  settings = { duration, growthRate };

  res.json({
    success: true,
    settings
  });
});

// =================================
// START ROUND - FIVE SECOND COUNTDOWN
// =================================

app.post("/api/admin/game/start", requireAdmin, (req, res) => {
  if (
    game.status === "RUNNING" ||
    game.status === "COUNTDOWN"
  ) {
    return res.status(409).json({
      message: "A round is already active"
    });
  }

  game = {
    round: game.round + 1,
    status: "COUNTDOWN",
    multiplier: 1,
    elapsed: 0,
    result: null,
    crashPoint: null,
    countdown: 5
  };

  countdownEndsAt = Date.now() + 5000;

  res.json({
    success: true,
    game: publicGameState()
  });
});

// =================================
// STOP ROUND
// =================================

app.post("/api/admin/game/stop", requireAdmin, (req, res) => {
  if (game.status !== "RUNNING") {
    return res.status(409).json({
      message: "No running round"
    });
  }

  finishRound("ADMIN_STOPPED", game.multiplier);

  res.json({
    success: true,
    game: publicGameState()
  });
});

// =================================
// AUTOMATIC GAME ENGINE
// =================================

setInterval(() => {

  // COUNTDOWN PHASE
  if (game.status === "COUNTDOWN") {
    const remaining = countdownEndsAt - Date.now();

    game.countdown = Math.max(
      0,
      Math.ceil(remaining / 1000)
    );

    if (remaining <= 0) {
      game.status = "RUNNING";
      game.countdown = 0;

      crashPoint = crypto.randomInt(120, 501) / 100;

      startedAt = Date.now();
    }

    return;
  }

  // FLIGHT PHASE
  if (game.status !== "RUNNING") {
    return;
  }

  const elapsed = (Date.now() - startedAt) / 1000;
  const next = 1 + elapsed * settings.growthRate;

  game.elapsed = Number(elapsed.toFixed(1));

  if (next >= crashPoint) {
    finishRound("CRASHED", crashPoint);

  } else if (elapsed >= settings.duration) {
    finishRound("ENDED", next);

  } else {
    game.multiplier = Number(next.toFixed(2));
  }

}, 100);

// =================================
// SERVE FRONTEND WEBSITE
// =================================

const frontendPath = path.join(__dirname, "dist");

app.use(express.static(frontendPath));

app.use((req, res, next) => {
  if (req.method !== "GET") {
    return next();
  }

  res.sendFile(
    path.join(frontendPath, "index.html"),
    (error) => {
      if (error) {
        next(error);
      }
    }
  );
});

// =================================
// START SERVER
// =================================

const PORT = process.env.PORT || 3000;

async function startServer() {
  try {
    await initializeDatabase();

    app.listen(PORT, () => {
      console.log(`SkyRush server running on port ${PORT}`);
    });

  } catch (error) {
    console.error("Failed to initialize database:", error);
    process.exit(1);
  }
}

startServer();
