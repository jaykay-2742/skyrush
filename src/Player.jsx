import { useEffect, useState } from "react";
import "./App.css";
import skyRushLogo from "./assets/skyrush-logo.png";

function Player() {
  const [game, setGame] = useState({
    status: "WAITING",
    multiplier: 1,
    round: 0,
    countdown: 0
  });

  const [history, setHistory] = useState([]);
  const [balance, setBalance] = useState(0);
  const [phone, setPhone] = useState("");
  const [accountId, setAccountId] = useState("");
  const [createdAt, setCreatedAt] = useState("");
  const [message, setMessage] = useState("Welcome to SkyRush");
  const [showProfile, setShowProfile] = useState(false);

  useEffect(() => {
    let active = true;

    async function loadAccount() {
      try {
        const response = await fetch("/api/player/me");
        const data = await response.json();

        if (!active) return;

        if (!response.ok) {
          setMessage("Please log in again.");
          return;
        }

        setPhone(data.phone || "");
        setBalance(Number(data.balance || 0));
        setAccountId(data.id ?? "");

        setCreatedAt(
          data.created_at
            ? new Date(data.created_at).toLocaleDateString()
            : ""
        );
      } catch {
        if (active) setMessage("Account connection error.");
      }
    }

    loadAccount();
    const timer = setInterval(loadAccount, 10000);

    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    let active = true;

    async function updateGame() {
      try {
        const [gameResponse, historyResponse] = await Promise.all([
          fetch("/api/game/state"),
          fetch("/api/game/history")
        ]);

        if (!active) return;

        if (gameResponse.ok) {
          setGame(await gameResponse.json());
        }

        if (historyResponse.ok) {
          const data = await historyResponse.json();
          setHistory(Array.isArray(data) ? data : []);
        }
      } catch {
        console.log("Game connection error");
      }
    }

    updateGame();
    const timer = setInterval(updateGame, 500);

    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  const multiplier = Number(game.multiplier || 1);

  const isFlying = game.status === "RUNNING";
  const isCrashed = game.status === "CRASHED";
  const isCountdown = game.status === "COUNTDOWN";

  const displayStatus =
    game.status === "ADMIN_STOPPED" ? "WAITING" : game.status;

  const countdown = Number(game.countdown || 0);

  const progress = Math.min(1, Math.max(0, (multiplier - 1) / 4));

  const planePosition = {
    left: `${8 + progress * 76}%`,
    bottom: `${8 + progress * 65}%`
  };

  async function logout() {
    try {
      await fetch("/api/player/logout", {
        method: "POST"
      });

      window.location.reload();
    } catch {
      setMessage("Unable to log out.");
    }
  }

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
        </div>

        <div className="header-right">
          <span className="online-indicator">● LIVE</span>

          <button
            className="profile-button"
            onClick={() => setShowProfile(!showProfile)}
          >
            MY ACCOUNT ▾
          </button>
        </div>

      </header>

      {showProfile && (
        <section className="profile-details">
          <h2>MY PROFILE</h2>
          <p>Account ID: {accountId || "Loading..."}</p>
          <p>Phone: {phone}</p>
          <p>Registration: {createdAt || "Loading..."}</p>
          <p>Account status: Active</p>

          <button className="logout-button" onClick={logout}>
            LOG OUT
          </button>
        </section>
      )}

      <main className="game">

        <section className="round-history">
          <div className="history-heading">
            <strong>ROUND HISTORY</strong>
            <span>PREVIOUS RESULTS</span>
          </div>

          <div className="history-list">
            {history.length === 0 ? (
              <span className="no-history">Waiting for results...</span>
            ) : (
              history.slice(0, 15).map((round, index) => {
                const value = Number(round.multiplier || 0);

                return (
                  <span
                    key={round.round ?? index}
                    className={`history-item ${
                      value < 2
                        ? "low-multiplier"
                        : value < 5
                        ? "medium-multiplier"
                        : "high-multiplier"
                    }`}
                  >
                    {value.toFixed(2)}x
                  </span>
                );
              })
            )}
          </div>
        </section>

        <div className="main-game-layout">

          <section className={`game-screen ${isCrashed ? "crashed-screen" : ""}`}>

            <div className="game-top">
              <span>ROUND #{game.round || 0}</span>
              <span className={`status ${isFlying ? "running-status" : ""}`}>
                {displayStatus}
              </span>
            </div>

            <div className={`flight-area ${isFlying ? "active-flight" : ""}`}>

              <div className="flight-stars"></div>

              <svg
                className="flight-visual"
                viewBox="0 0 1000 500"
                preserveAspectRatio="none"
              >
                <defs>
                  <linearGradient id="flightGradient" x1="0" y1="1" x2="1" y2="0">
                    <stop offset="0%" stopColor="#ff3030" />
                    <stop offset="100%" stopColor="#ff7777" />
                  </linearGradient>
                </defs>

                <path
                  className="flight-path"
                  d="M 30 450 C 180 440, 230 390, 360 360 S 570 270, 690 220 S 850 100, 970 45"
                />

                {isFlying && (
                  <path
                    className="flight-trail"
                    d="M 30 450 C 180 440, 230 390, 360 360 S 570 270, 690 220 S 850 100, 970 45"
                    pathLength="100"
                    stroke="url(#flightGradient)"
                    style={{
                      strokeDasharray: 100,
                      strokeDashoffset: 100 - progress * 100
                    }}
                  />
                )}
              </svg>

              <div className={`multiplier ${
                isFlying ? "multiplier-active" : ""
              } ${isCrashed ? "multiplier-crashed" : ""}`}>
                {multiplier.toFixed(2)}x
              </div>

              <div
                key={game.round}
                className={`plane-graphic ${
                  isFlying ? "plane-flying" : ""
                } ${isCrashed ? "plane-crashed" : ""}`}
                style={planePosition}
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
                  <div className="countdown-subtitle">PLANE TAKING OFF</div>
                </div>
              )}

              {isFlying && (
                <div className="flight-label">
                  ✈ FLIGHT IN PROGRESS
                </div>
              )}

              {isCrashed && (
                <div className="waiting-message crash-message">
                  ROUND CRASHED!
                </div>
              )}

              {!isFlying && !isCountdown && !isCrashed && (
                <div className="waiting-message">
                  WAITING FOR NEXT ROUND
                </div>
              )}

            </div>

            <div className="game-message">{message}</div>

          </section>

          <aside className="game-sidebar">

            <div className="sidebar-card">
              <h3>GAME INFORMATION</h3>

              <div className="sidebar-row">
                <span>Game</span>
                <strong>SkyRush</strong>
              </div>

              <div className="sidebar-row">
                <span>Round</span>
                <strong>#{game.round || 0}</strong>
              </div>

              <div className="sidebar-row">
                <span>Status</span>
                <strong>{displayStatus}</strong>
              </div>

              <div className="sidebar-row">
                <span>Multiplier</span>
                <strong>{multiplier.toFixed(2)}x</strong>
              </div>

              {isCountdown && (
                <div className="sidebar-row">
                  <span>Take-off in</span>
                  <strong>{countdown}s</strong>
                </div>
              )}
            </div>

            <div className="sidebar-card">
              <h3>ACCOUNT SUMMARY</h3>
              <div className="sidebar-balance">
                KSh {balance.toFixed(2)}
              </div>
              <p>Available account balance</p>

              <button
                className="profile-button sidebar-profile"
                onClick={() => setShowProfile(!showProfile)}
              >
                VIEW PROFILE
              </button>
            </div>

            <div className="sidebar-card">
              <h3>GAME NOTICE</h3>
              <p>
                SkyRush game information is displayed here.
                Real-money betting and cash-out features
                are currently disabled.
              </p>
            </div>

          </aside>

        </div>

        <section className="player-panels">

          <div className="player-panel">
            <h2>PLAYER PANEL 1</h2>
            <div className="wallet">
              <p>ACCOUNT BALANCE</p>
              <h2>KSh {balance.toFixed(2)}</h2>
            </div>
            <button disabled className="bet-button">BET DISABLED</button>
            <button disabled className="cashout-button">CASH OUT DISABLED</button>
          </div>

          <div className="player-panel">
            <h2>PLAYER PANEL 2</h2>
            <div className="wallet">
              <p>GAME STATUS</p>
              <h2>{displayStatus}</h2>
            </div>
            <button disabled className="bet-button">BET DISABLED</button>
            <button disabled className="cashout-button">CASH OUT DISABLED</button>
          </div>

        </section>

        <section className="live-players">
          <h2>LIVE GAME ACTIVITY</h2>

          <div className="live-player-row">
            <span>✈ SkyRush Game</span>
            <span>
              {isCountdown
                ? "Preparing for take-off"
                : isFlying
                ? "Round in progress"
                : "Waiting for round"}
            </span>
          </div>

          <div className="live-player-row">
            <span>Round number</span>
            <span>#{game.round || 0}</span>
          </div>

          <div className="live-player-row">
            <span>Current multiplier</span>
            <span>{multiplier.toFixed(2)}x</span>
          </div>
        </section>

      </main>

      <footer>
        SKYRUSH © 2026 | REAL-MONEY FEATURES NOT ACTIVATED
      </footer>

    </div>
  );
}

export default Player;