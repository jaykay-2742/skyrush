```jsx
import { useEffect, useState } from "react";
import Player from "./Player";
import "./App.css";
import skyRushLogo from "./assets/skyrush-logo.png";

function formatDate(dateValue) {
  if (!dateValue) return "Not available";

  const date = new Date(dateValue);

  if (Number.isNaN(date.getTime())) return "Not available";

  return date.toLocaleString("en-KE", {
    dateStyle: "medium",
    timeStyle: "short"
  });
}

function AdminPanel() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loggedIn, setLoggedIn] = useState(false);
  const [game, setGame] = useState(null);
  const [duration, setDuration] = useState(30);
  const [growthRate, setGrowthRate] = useState(0.15);
  const [message, setMessage] = useState("");

  const [players, setPlayers] = useState([]);
  const [playerCount, setPlayerCount] = useState(0);
  const [playersLoading, setPlayersLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [updatingPlayer, setUpdatingPlayer] = useState(null);

  useEffect(() => {
    fetch("/api/admin/check")
      .then((res) => res.json())
      .then((data) => setLoggedIn(data.loggedIn))
      .catch(() => setMessage("Cannot connect to server"));
  }, []);

  useEffect(() => {
    if (!loggedIn) return;

    async function updateGame() {
      try {
        const res = await fetch("/api/game/state");
        if (res.ok) setGame(await res.json());
      } catch {
        setMessage("Cannot load game");
      }
    }

    updateGame();
    const timer = setInterval(updateGame, 250);

    return () => clearInterval(timer);
  }, [loggedIn]);

  async function fetchPlayers() {
    setPlayersLoading(true);

    try {
      const res = await fetch("/api/admin/players");

      if (!res.ok) {
        throw new Error("Could not load registered players");
      }

      const data = await res.json();

      setPlayers(data.players || []);
      setPlayerCount(data.total ?? (data.players || []).length);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setPlayersLoading(false);
    }
  }

  useEffect(() => {
    if (loggedIn) fetchPlayers();
  }, [loggedIn]);

  async function changePlayerStatus(playerId, is_active) {
    setUpdatingPlayer(playerId);
    setMessage("");

    try {
      const res = await fetch(`/api/admin/players/${playerId}/status`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ is_active })
      });

      const data = await res.json();

      if (!res.ok) {
        setMessage(data.message || "Could not update player status.");
        return;
      }

      setMessage(data.message || "Player status updated successfully.");

      await fetchPlayers();
    } catch {
      setMessage("Cannot connect to server.");
    } finally {
      setUpdatingPlayer(null);
    }
  }

  const filteredPlayers = players.filter((player) => {
    const value = search.trim().toLowerCase();

    return (
      !value ||
      String(player.id).toLowerCase().includes(value) ||
      String(player.phone).toLowerCase().includes(value)
    );
  });

  async function login(e) {
    e.preventDefault();

    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password })
      });

      const data = await res.json();

      if (data.success) {
        setLoggedIn(true);
        setMessage("Login successful");
        setPassword("");
      } else {
        setMessage(data.message || "Login failed");
      }
    } catch {
      setMessage("Cannot connect to server");
    }
  }

  async function adminAction(action, body = {}) {
    try {
      const res = await fetch("/api/admin/game/" + action, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });

      const data = await res.json();

      setMessage(data.message || "Action completed");

      if (!res.ok) return;

      const state = await fetch("/api/game/state");

      if (state.ok) {
        setGame(await state.json());
      }
    } catch {
      setMessage("Cannot connect to server");
    }
  }

  async function logout() {
    await fetch("/api/admin/logout", { method: "POST" });

    setLoggedIn(false);
    setPlayers([]);
    setPlayerCount(0);
    setSearch("");
  }

  if (!loggedIn) {
    return (
      <div className="login-page">
        <form className="login-card" onSubmit={login}>
          <img
            src={skyRushLogo}
            alt="SkyRush Logo"
            style={{
              width: "260px",
              maxWidth: "100%",
              height: "120px",
              objectFit: "contain",
              display: "block",
              margin: "0 auto 15px"
            }}
          />

          <h1>ADMIN LOGIN</h1>

          <input
            placeholder="Username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
          />

          <input
            type="password"
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />

          <button type="submit">LOGIN</button>

          <p>{message}</p>
        </form>
      </div>
    );
  }

  const multiplier = Number(game?.multiplier || 1);
  const status = game?.status || "LOADING";
  const countdown = Number(game?.countdown || 0);
  const isFlying = status === "RUNNING";
  const isCountdown = status === "COUNTDOWN";
  const isCrashed = status === "CRASHED";

  const progress = Math.min(1, Math.max(0, (multiplier - 1) / 4));

  return (
    <div className="game-container">
      <header className="header">
        <div className="brand">
          <img
            src={skyRushLogo}
            alt="SkyRush Logo"
            style={{
              width: "250px",
              height: "90px",
              objectFit: "contain"
            }}
          />

          <span style={{ marginLeft: "10px", fontWeight: "bold" }}>
            ADMIN
          </span>
        </div>

        <span className="online-indicator">● ADMIN LIVE</span>
      </header>

      <section
        className={`game-screen admin-game-screen ${
          isCrashed ? "crashed-screen" : ""
        }`}
      >
        <div className="game-top">
          <span>ROUND #{game?.round || 0}</span>
          <span className="status">{status}</span>
        </div>

        <div className={`flight-area ${isFlying ? "active-flight" : ""}`}>
          <div className="flight-stars"></div>

          <svg
            className="flight-visual"
            viewBox="0 0 1000 500"
            preserveAspectRatio="none"
          >
            <path
              className="flight-path"
              d="M 30 450 C 180 440, 230 390, 360 360 S 570 270, 690 220 S 850 100, 970 45"
            />

            {isFlying && (
              <path
                className="flight-trail"
                d="M 30 450 C 180 440, 230 390, 360 360 S 570 270, 690 220 S 850 100, 970 45"
                pathLength="100"
                style={{
                  strokeDasharray: 100,
                  strokeDashoffset: 100 - progress * 100
                }}
              />
            )}
          </svg>

          <div
            className={`multiplier ${
              isFlying ? "multiplier-active" : ""
            } ${isCrashed ? "multiplier-crashed" : ""}`}
          >
            {multiplier.toFixed(2)}x
          </div>

          <div
            key={game?.round}
            className={`plane-graphic ${
              isFlying ? "plane-flying" : ""
            } ${isCrashed ? "plane-crashed" : ""}`}
            style={{
              left: `${8 + progress * 76}%`,
              bottom: `${8 + progress * 65}%`
            }}
          >
            <svg viewBox="0 0 120 80" className="aircraft">
              <path
                d="M8 39 L48 34 L75 8 L87 8 L78 35 L111 39 L116 44 L78 48 L88 69 L76 69 L48 49 L8 46 Z"
                fill="#ff3434"
                stroke="#ffffff"
                strokeWidth="2"
              />
            </svg>
          </div>

          {isCountdown && (
            <div className="countdown-overlay">
              <div className="countdown-title">GET READY!</div>

              <div key={countdown} className="countdown-number">
                {countdown}
              </div>

              <div className="countdown-subtitle">
                PLANE TAKING OFF
              </div>
            </div>
          )}

          {isFlying && (
            <div className="flight-label">
              ✈ FLIGHT IN PROGRESS
            </div>
          )}

          {isCrashed && (
            <>
              <div className="crash-explosion">
                <span></span>
                <span></span>
                <span></span>
                <span></span>
                <span></span>
                <span></span>
                <span></span>
                <span></span>
              </div>

              <div className="waiting-message crash-message">
                ROUND CRASHED!
              </div>
            </>
          )}

          {!isFlying && !isCountdown && !isCrashed && (
            <div className="waiting-message">
              WAITING FOR NEXT ROUND
            </div>
          )}
        </div>

        <div className="game-message">
          ADMIN GAME MONITOR
        </div>
      </section>

      <section className="settings">
        <h2>GAME SETTINGS &amp; CONTROLS</h2>

        <label>Round duration (seconds)</label>

        <input
          type="number"
          value={duration}
          onChange={(e) => setDuration(e.target.value)}
        />

        <label>Growth rate</label>

        <input
          type="number"
          step="0.01"
          value={growthRate}
          onChange={(e) => setGrowthRate(e.target.value)}
        />

        <div className="buttons">
          <button
            disabled={isFlying || isCountdown}
            onClick={() =>
              adminAction("settings", {
                duration: Number(duration),
                growthRate: Number(growthRate)
              })
            }
          >
            SAVE SETTINGS
          </button>

          <button
            disabled={isFlying || isCountdown}
            onClick={() => adminAction("start")}
          >
            START ROUND
          </button>

          <button
            disabled={!isFlying}
            onClick={() => adminAction("stop")}
          >
            STOP ROUND
          </button>
        </div>

        <p>{message}</p>
      </section>

      <section className="settings" style={{ marginTop: "25px" }}>
        <h2>REGISTERED PLAYERS</h2>

        <h3>Total Registered Players: {playerCount}</h3>

        <input
          type="text"
          placeholder="Search by Player ID or Phone Number"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{
            width: "100%",
            maxWidth: "450px",
            padding: "12px",
            boxSizing: "border-box"
          }}
        />

        <button
          onClick={() => setSearch("")}
          style={{ margin: "8px" }}
        >
          CLEAR SEARCH
        </button>

        <p>
          Showing {filteredPlayers.length} of {playerCount} players
        </p>

        <button onClick={fetchPlayers} disabled={playersLoading}>
          {playersLoading ? "LOADING..." : "REFRESH PLAYERS"}
        </button>

        <div style={{ overflowX: "auto", marginTop: "20px" }}>
          <table
            style={{
              width: "100%",
              borderCollapse: "collapse",
              textAlign: "left"
            }}
          >
            <thead>
              <tr>
                <th style={{ padding: "10px" }}>ID</th>
                <th style={{ padding: "10px" }}>PHONE</th>
                <th style={{ padding: "10px" }}>BALANCE</th>
                <th style={{ padding: "10px" }}>REGISTERED</th>
                <th style={{ padding: "10px" }}>STATUS</th>
                <th style={{ padding: "10px" }}>ACTION</th>
              </tr>
            </thead>

            <tbody>
              {filteredPlayers.length === 0 ? (
                <tr>
                  <td colSpan="6" style={{ padding: "15px" }}>
                    {playersLoading
                      ? "Loading players..."
                      : search
                        ? "No matching player found."
                        : "No registered players found."}
                  </td>
                </tr>
              ) : (
                filteredPlayers.map((player) => {
                  const isActive = player.is_active !== false;

                  return (
                    <tr key={player.id}>
                      <td style={{ padding: "10px" }}>
                        {player.id}
                      </td>

                      <td style={{ padding: "10px" }}>
                        {player.phone}
                      </td>

                      <td style={{ padding: "10px" }}>
                        KSh {Number(player.balance || 0).toFixed(2)}
                      </td>

                      <td style={{ padding: "10px" }}>
                        {formatDate(player.created_at)}
                      </td>

                      <td style={{ padding: "10px" }}>
                        <span
                          style={{
                            color: isActive ? "#16c784" : "#ff4545",
                            fontWeight: "bold"
                          }}
                        >
                          {isActive ? "ACTIVE" : "SUSPENDED"}
                        </span>
                      </td>

                      <td style={{ padding: "10px" }}>
                        <button
                          disabled={updatingPlayer === player.id}
                          onClick={() =>
                            changePlayerStatus(player.id, !isActive)
                          }
                          style={{
                            background: isActive ? "#dc3545" : "#16a34a",
                            color: "white",
                            padding: "9px 14px",
                            border: "none",
                            borderRadius: "5px",
                            cursor: updatingPlayer === player.id
                              ? "not-allowed"
                              : "pointer",
                            opacity: updatingPlayer === player.id ? 0.6 : 1
                          }}
                        >
                          {updatingPlayer === player.id
                            ? "UPDATING..."
                            : isActive
                              ? "SUSPEND"
                              : "ACTIVATE"}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <div style={{ marginTop: "25px" }}>
        <button onClick={logout}>ADMIN LOGOUT</button>
      </div>
    </div>
  );
}

function PlayerAuth() {
  const [mode, setMode] = useState("login");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [loggedIn, setLoggedIn] = useState(false);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/player/me")
      .then((res) => {
        if (res.ok) setLoggedIn(true);
      })
      .catch(() => setMessage("Cannot connect to server"))
      .finally(() => setLoading(false));
  }, []);

  async function submit(e) {
    e.preventDefault();
    setMessage("");

    if (!/^07\d{8}$/.test(phone)) {
      setMessage("Enter a valid Kenyan number, e.g. 0712345678.");
      return;
    }

    try {
      const endpoint =
        mode === "register"
          ? "/api/player/register"
          : "/api/player/login";

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, password })
      });

      const data = await res.json();

      if (res.ok && data.success !== false) {
        setLoggedIn(true);
        setMessage("");
      } else {
        setMessage(data.message || "Please check your details.");
      }
    } catch {
      setMessage("Cannot connect to server.");
    }
  }

  async function logout() {
    await fetch("/api/player/logout", { method: "POST" });

    setLoggedIn(false);
    setPassword("");
    setMessage("You have logged out.");
  }

  if (loading) {
    return <div className="login-page">Loading...</div>;
  }

  if (loggedIn) {
    return (
      <>
        <div style={{ textAlign: "right", padding: "12px" }}>
          <button onClick={logout}>PLAYER LOGOUT</button>
        </div>

        <Player />
      </>
    );
  }

  return (
    <div className="login-page">
      <form className="login-card" onSubmit={submit}>
        <img
          src={skyRushLogo}
          alt="SkyRush Logo"
          style={{
            width: "260px",
            maxWidth: "100%",
            height: "120px",
            objectFit: "contain",
            display: "block",
            margin: "0 auto 15px"
          }}
        />

        <h2>
          {mode === "register" ? "CREATE ACCOUNT" : "PLAYER LOGIN"}
        </h2>

        <input
          type="tel"
          placeholder="Phone number (07XXXXXXXX)"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          required
          maxLength={10}
        />

        <input
          type="password"
          placeholder="Password (at least 8 characters)"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          minLength={8}
        />

        <button type="submit">
          {mode === "register" ? "REGISTER" : "LOGIN"}
        </button>

        <p>{message}</p>

        <p>
          {mode === "register"
            ? "Already have an account?"
            : "New player?"}
        </p>

        <button
          type="button"
          onClick={() => {
            setMode(mode === "register" ? "login" : "register");
            setMessage("");
          }}
        >
          {mode === "register" ? "LOGIN HERE" : "CREATE ACCOUNT"}
        </button>
      </form>
    </div>
  );
}

function App() {
  if (window.location.pathname === "/admin") {
    return <AdminPanel />;
  }

  return <PlayerAuth />;
}

export default App;
```
