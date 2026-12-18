const socket = io();
const $ = id => document.getElementById(id);
let roomCode = null, myPlayer = null, room = null, mode = "move", legal = [];
const profileId = (() => {
  let id = localStorage.getItem("blockadeProfileId");
  if (!id) { id = "bp_" + Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem("blockadeProfileId", id); }
  return id;
})();
let profile = null, catalog = [];
socket.on("connect", () => socket.emit("profile:get", { id:profileId }));
socket.on("profile:update", data => { profile = data.profile; catalog = data.catalog || catalog; renderShop(); });
const lobby = $("lobby"), game = $("game"), boardEl = $("board");

function renderShop() {
  if (!profile) return;
  $("coinBalance").textContent = `${profile.coins} 🪙`;
  $("shopGrid").innerHTML = "";
  catalog.forEach(item => {
    const owned = profile.owned.includes(item.id);
    const card = document.createElement("div"); card.className = "shop-item";
    const title = document.createElement("b"); title.textContent = item.name;
    const desc = document.createElement("small"); desc.textContent = item.desc;
    const button = document.createElement("button");
    button.className = owned ? "owned-btn" : "buy-btn";
    button.textContent = owned ? "OWNED" : `${item.price} 🪙`;
    button.disabled = owned || profile.coins < item.price;
    button.onclick = () => socket.emit("shop:buy", { id:item.id });
    card.append(title, desc, button); $("shopGrid").appendChild(card);
  });
  $("loadoutCount").textContent = `${profile.equipped.length} / 3 equipped`;
  $("loadoutGrid").innerHTML = "";
  $("gameLoadout").innerHTML = "";
  profile.owned.forEach(id => {
    const item = catalog.find(x => x.id === id); if (!item) return;
    const selected = profile.equipped.includes(id);
    const b = document.createElement("button");
    b.className = "loadout-chip" + (selected ? " selected" : "");
    b.textContent = (selected ? "✓ " : "+ ") + item.name;
    b.onclick = () => {
      const next = selected ? profile.equipped.filter(x => x !== id) :
        (profile.equipped.length < 3 ? [...profile.equipped, id] : profile.equipped);
      if (!selected && profile.equipped.length >= 3) return toast("Your loadout is full (3 items).");
      socket.emit("loadout:set", { items:next });
    };
    $("loadoutGrid").appendChild(b);
    const gameChip = document.createElement("span");
    gameChip.className = "loadout-chip" + (selected ? " selected" : "");
    gameChip.textContent = selected ? item.name : "";
    if (selected) $("gameLoadout").appendChild(gameChip);
  });
}
function name() { return $("playerName").value.trim().slice(0,16) || "Player"; }
function showGame() { lobby.classList.add("hidden"); game.classList.remove("hidden"); }
function toast(msg) { $("toast").textContent = msg; setTimeout(() => { if ($("toast").textContent === msg) $("toast").textContent = ""; }, 3200); }
$("createBtn").onclick = () => { $("lobbyError").textContent = ""; socket.emit("room:create", { name: name() }); };
$("joinBtn").onclick = () => { $("lobbyError").textContent = ""; socket.emit("room:join", { code: $("roomCode").value, name: name() }); };
$("roomCode").addEventListener("keydown", e => { if(e.key==="Enter") $("joinBtn").click(); });
$("copyInvite").onclick = async () => {
  const url = `${location.origin}/?room=${roomCode}`;
  try { await navigator.clipboard.writeText(url); toast("Invite link copied!"); }
  catch { prompt("Copy this invite link:", url); }
};
$("leaveBtn").onclick = () => { location.href = location.pathname; };
$("moveMode").onclick = () => setMode("move");
$("hMode").onclick = () => setMode("h");
$("vMode").onclick = () => setMode("v");
$("rematchBtn").onclick = () => socket.emit("game:rematch");

function setMode(m) {
  mode = m;
  ["moveMode","hMode","vMode"].forEach(id => $(id).classList.remove("active"));
  $(({move:"moveMode",h:"hMode",v:"vMode"})[m]).classList.add("active");
  render();
}
socket.on("room:joined", data => {
  roomCode = data.code; myPlayer = data.player;
  $("roomLabel").textContent = roomCode;
  showGame();
  const u = new URL(location.href); u.searchParams.set("room", roomCode); history.replaceState({}, "", u);
});
socket.on("room:update", data => { room = data; render(); });
socket.on("game:error", msg => toast(msg));

function getLegalMoves() {
  if (!room || myPlayer == null || room.state.turn !== myPlayer || room.state.winner !== null) return [];
  const s = room.state, me = s.pawns[myPlayer], other = s.pawns[1-myPlayer], out=[];
  const blocked = (a,b) => {
    if (b.r<0||b.r>8||b.c<0||b.c>8) return true;
    return s.walls.some(w => w.o==="h"
      ? a.c===b.c && Math.abs(a.r-b.r)===1 && a.r===w.r && (a.c===w.c||a.c===w.c+1)
      : a.r===b.r && Math.abs(a.c-b.c)===1 && a.c===w.c && (a.r===w.r||a.r===w.r+1));
  };
  for (const [dr,dc] of [[1,0],[-1,0],[0,1],[0,-1]]) {
    const n={r:me.r+dr,c:me.c+dc}; if(blocked(me,n)) continue;
    if(n.r===other.r&&n.c===other.c) {
      const jump={r:other.r+dr,c:other.c+dc};
      if(!blocked(other,jump)) out.push(jump);
      else for(const [sr,sc] of [[0,1],[0,-1],[1,0],[-1,0]]) {
        const side={r:other.r+sr,c:other.c+sc};
        if((sr===dr&&sc===dc)||(sr===-dr&&sc===-dc)) continue;
        if(!blocked(other,side)) out.push(side);
      }
    } else out.push(n);
  }
  return out.filter((p,i,a)=>a.findIndex(x=>x.r===p.r&&x.c===p.c)===i);
}
function render() {
  if (!room) return;
  const s=room.state, players=room.players;
  for(let i=0;i<2;i++){
    const p=players[i];
    $(`player${i}Name`).textContent=p ? p.name+(p.connected?"":" (disconnected)") : `Waiting for player ${i+1}`;
    $(`walls${i}`).textContent=`${s.wallsLeft[i]} walls left`;
    $(`turn${i}`).textContent=i===myPlayer?"YOU":(s.turn===i?"TURN":"");
    $(`playerCard${i}`).classList.toggle("current",s.turn===i && s.winner===null);
  }
  legal=getLegalMoves();
  const isMyTurn=s.turn===myPlayer && s.winner===null && players.filter(Boolean).length===2;
  $("moveMode").disabled=!isMyTurn;
  $("hMode").disabled=!isMyTurn || s.wallsLeft[myPlayer]===0;
  $("vMode").disabled=!isMyTurn || s.wallsLeft[myPlayer]===0;
  $("rematchBtn").classList.toggle("hidden",s.winner===null);
  if(s.winner!==null) $("status").textContent=`${players[s.winner]?.name || "Player"} wins! 🎉`;
  else if(players.filter(Boolean).length<2) $("status").textContent="Waiting for your friend…";
  else $("status").textContent=isMyTurn?"Your turn!":"Opponent's turn";
  $("phase").textContent=mode==="move"?"MOVE":mode==="h"?"H WALL":"V WALL";
  $("hint").textContent=mode==="move"?"Tap a highlighted square to move one space.":`Tap a gap between squares to place a ${mode==="h"?"horizontal":"vertical"} wall.`;
  boardEl.innerHTML="";
  const wallMap=new Map();
  s.walls.forEach(w=>{
    if(w.o==="h"){ wallMap.set(`${2*w.r+1},${2*w.c}`,w); wallMap.set(`${2*w.r+1},${2*w.c+1}`,w); }
    else { wallMap.set(`${2*w.r},${2*w.c+1}`,w); wallMap.set(`${2*w.r+1},${2*w.c+1}`,w); }
  });
  const pawns=new Map(s.pawns.map((p,i)=>[`${2*p.r},${2*p.c}`,i]));
  for(let gr=0;gr<17;gr++) for(let gc=0;gc<17;gc++){
    const el=document.createElement("button"); el.className="square";
    if(gr%2===0&&gc%2===0){
      const r=gr/2,c=gc/2, pi=pawns.get(`${gr},${gc}`);
      if(pi!==undefined) el.classList.add(`pawn${pi}`);
      if(legal.some(p=>p.r===r&&p.c===c)) el.classList.add("legal");
      el.setAttribute("aria-label",`Row ${r+1}, column ${c+1}${pi!==undefined?", player "+(pi+1):""}`);
      el.onclick=()=>{ if(mode==="move"&&isMyTurn) socket.emit("game:move",{r,c}); };
    } else {
      el.classList.add("wall-slot");
      const w=wallMap.get(`${gr},${gc}`);
      if(w){el.classList.add("occupied",w.player===0?"p0wall":"p1wall");el.disabled=true;}
      else if(gr%2===1&&gc%2===1) el.disabled=true;
      else {
        const r=Math.floor(gr/2),c=Math.floor(gc/2);
        const relevant=(mode==="h"&&gr%2===1&&gc%2===0)||(mode==="v"&&gr%2===0&&gc%2===1);
        if(relevant&&isMyTurn&&s.wallsLeft[myPlayer]>0){
          el.classList.add("preview");
          el.setAttribute("aria-label",`Place ${mode==="h"?"horizontal":"vertical"} wall`);
          el.onclick=()=>socket.emit("game:wall",{r,c,o:mode});
        } else el.disabled=true;
      }
    }
    boardEl.appendChild(el);
  }
}
const inviteRoom = new URLSearchParams(location.search).get("room");
if(inviteRoom){ $("roomCode").value=inviteRoom; setTimeout(()=>$("joinBtn").click(),250); }
