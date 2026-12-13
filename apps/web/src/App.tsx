import { useEffect, useState } from "react";
import { io, type Socket } from "socket.io-client";
import type { ClientTable, LobbySnapshot, PlayerSnapshot } from "../../../packages/shared/protocol";
import { apiUrl, socketUrl } from "./api";
import { Lobby } from "./Lobby";
import { TableView } from "./Table";

type Felt = "green" | "blue";

export function App() {
  const [player, setPlayer] = useState<PlayerSnapshot | null>(null);
  const [lobby, setLobby] = useState<LobbySnapshot | null>(null);
  const [table, setTable] = useState<ClientTable | null>(null);
  const [screen, setScreen] = useState<"lobby" | "table">("lobby");
  const [socket, setSocket] = useState<Socket | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [four, setFour] = useState(() => localStorage.getItem("sharkgg.four") === "1");
  const [felt, setFelt] = useState<Felt | "auto">(() => (localStorage.getItem("sharkgg.felt") as Felt | null) ?? "auto");

  useEffect(() => {
    let active = true;
    let current: Socket | null = null;
    void (async () => {
      const stored = localStorage.getItem("sharkgg.session");
      const response = await fetch(apiUrl("/api/session"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(stored ? { sessionKey: stored } : {}),
        credentials: socketUrl() ? "include" : "same-origin",
      });
      if (!response.ok) {
        setToast("Could not open a seat.");
        return;
      }
      const next = (await response.json()) as PlayerSnapshot;
      if (!active) return;
      localStorage.setItem("sharkgg.session", next.sessionKey);
      setPlayer(next);
      const shot = new URLSearchParams(window.location.search).get("shot");
      let forced: string | null = null;
      if (shot && shot !== "lobby") {
        const qa = await fetch(apiUrl("/api/qa/scenario"), {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ name: shot, sessionKey: next.sessionKey }),
          credentials: socketUrl() ? "include" : "same-origin",
        });
        if (qa.ok) {
          const body = (await qa.json()) as { tableId: string };
          forced = body.tableId;
        }
      }
      const target = socketUrl();
      const live = target
        ? io(target, { auth: { sessionKey: next.sessionKey }, transports: ["websocket", "polling"], withCredentials: true })
        : io({ auth: { sessionKey: next.sessionKey }, transports: ["websocket", "polling"] });
      current = live;
      live.on("player", (payload: { id: number; name: string; balance: number; bonus: number }) => {
        setPlayer((prev) => (prev ? { ...prev, ...payload, sessionKey: prev.sessionKey } : prev));
      });
      live.on("lobby", (payload: LobbySnapshot) => setLobby(payload));
      live.on("table", (payload: ClientTable) => setTable(payload));
      live.on("error", (payload: { message?: string }) => {
        if (payload?.message) {
          setToast(payload.message);
          window.setTimeout(() => setToast(null), 1800);
        }
      });
      live.on("connect", () => {
        const role = new URLSearchParams(window.location.search).get("role");
        if (role === "owner" || role === "manager" || role === "super" || role === "agent" || role === "player") {
          live.emit("setRole", { role });
        }
        if (forced) {
          live.emit("join", { tableId: forced });
          setScreen("table");
        }
      });
      setSocket(live);
    })();
    return () => {
      active = false;
      current?.close();
    };
  }, []);

  const feltTheme: Felt = felt === "auto" ? (table?.variant === "PLO4" || table?.variant === "PLO5" ? "blue" : "green") : felt;

  return (
    <div className="app">
      {screen === "lobby" || !table ? (
        lobby && player ? (
          <Lobby
            lobby={{ ...lobby, balance: player.balance, displayName: player.name }}
            onOpen={(id) => {
              socket?.emit("join", { tableId: id });
              setScreen("table");
            }}
            onRole={(role) => socket?.emit("setRole", { role })}
            onSend={(memberId, amount) => socket?.emit("sendOut", { memberId, amount })}
            onClaim={(memberId, amount) => socket?.emit("claimBack", { memberId, amount })}
            onRequest={(amount) => socket?.emit("chipRequest", { amount })}
            onNotice={(text) => socket?.emit("notice", { text })}
            onJackpot={(amount) => socket?.emit("jackpot", { amount })}
            onCreate={(variant) => socket?.emit("create", { variant })}
            onSignOut={() => {
              const key = localStorage.getItem("sharkgg.session");
              void fetch(apiUrl("/api/signout"), {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify(key ? { sessionKey: key } : {}),
                credentials: socketUrl() ? "include" : "same-origin",
              }).finally(() => {
                localStorage.removeItem("sharkgg.session");
                window.location.reload();
              });
            }}
          />
        ) : (
          <div className="screen boot">Opening SharkGG…</div>
        )
      ) : (
        <TableView
          table={table}
          balance={player?.balance ?? 0}
          four={four}
          felt={feltTheme}
          onFelt={(next) => {
            setFelt(next);
            localStorage.setItem("sharkgg.felt", next);
          }}
          onFour={(next) => {
            setFour(next);
            localStorage.setItem("sharkgg.four", next ? "1" : "0");
          }}
          onAction={(type, to) => socket?.emit("action", { tableId: table.tableId, type, to, turnSeq: table.turnSeq })}
          onPreaction={(mode) => socket?.emit("preaction", { tableId: table.tableId, mode })}
          onSit={(seat, buyIn) => socket?.emit("sit", { tableId: table.tableId, seat, buyIn })}
          onStand={() => socket?.emit("stand", { tableId: table.tableId })}
          onSitOut={(out) => socket?.emit("sitout", { tableId: table.tableId, out })}
          onTopUp={(amount) => socket?.emit("topup", { tableId: table.tableId, amount })}
          onRebuy={(amount) => socket?.emit("rebuy", { tableId: table.tableId, amount })}
          onLeave={() => {
            socket?.emit("stand", { tableId: table.tableId });
            setScreen("lobby");
            setTable(null);
          }}
        />
      )}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
