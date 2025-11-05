// server.js
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const PORT = 3000;

// Serve inline UI
app.get("/", (req, res) => {
  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>Planning Poker</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
body { font-family:sans-serif; margin:0; background:#f6f7fb; text-align:center; color:#333; }
h1 { background:#4a6cf7; color:white; padding:12px 0; margin:0; font-size:2em; }
#you { font-size:2em; margin-top:10px; font-weight:bold; }
#main { max-width:800px; margin:20px auto; text-align:center; }
textarea { width:100%; height:80px; font-size:1em; padding:8px; border-radius:8px; border:1px solid #ccc; }
.card-row { display:flex; flex-wrap:wrap; justify-content:center; gap:10px; margin-top:15px; }
.card { padding:15px 25px; background:white; border:2px solid #4a6cf7; border-radius:8px; cursor:pointer; transition:0.2s; }
.card.selected { background:#4a6cf7; color:white; }
table { width:100%; border-collapse:collapse; margin-top:15px; }
th,td { border:1px solid #ccc; padding:6px; }
th { background:#eee; }
button { margin:6px; padding:8px 15px; border:none; border-radius:6px; background:#4a6cf7; color:white; cursor:pointer; font-size:1em; }
button:hover:not(:disabled){ background:#3555e0; }
button:disabled { opacity:0.5; cursor:not-allowed; }
#chart { width:100%; height:300px; }
.hidden { display:none; }
.card-box { background:white; padding:20px; border-radius:12px; box-shadow:0 2px 5px rgba(0,0,0,0.1); max-width:400px; margin:auto; }
input, select { width:90%; padding:10px; margin:8px 0; border:1px solid #ccc; border-radius:8px; font-size:1em; }
#roomInfo { font-size:1.1em; background:#eef; display:inline-block; padding:6px 12px; border-radius:8px; margin:10px; }
#err { color:red; margin-top:10px; }
</style>
</head>
<body>
<h1>Planning Poker</h1>
<div id="you"></div>
<div id="main"></div>

<script src="/socket.io/socket.io.js"></script>
<script src="https://cdn.jsdelivr.net/npm/chart.js"></script>
<script>
const socket = io();
let room=null, nickname=null, role=null, votedValue=null;
const main=document.getElementById('main');
const urlParams=new URLSearchParams(window.location.search);
const prefilledRoom=urlParams.get('room');
if(prefilledRoom) showHome(prefilledRoom); else showHome('');

function showHome(prefill){
  main.innerHTML=\`
  <div class="card-box">
    <input id="nick" placeholder="Enter nickname"><br>
    <select id="role">
      <option value="">Select role</option>
      <option>Estimator</option>
      <option>Observer</option>
    </select><br>
    <input id="room" placeholder="Room ID (for join only)" value="\${prefill||''}"><br>
    <button onclick="createRoom()">Create Room</button>
    <button onclick="joinRoom()">Join Room</button>
    <div id="err"></div>
  </div>\`;
}

function createRoom(){
  nickname=document.getElementById('nick').value.trim();
  role=document.getElementById('role').value;
  if(!nickname||!role){alert('Enter nickname and select role');return;}
  socket.emit('createRoom',{nickname,role});
}
function joinRoom(){
  nickname=document.getElementById('nick').value.trim();
  role=document.getElementById('role').value;
  const roomId=document.getElementById('room').value.trim().toUpperCase();
  if(!nickname||!role||!roomId){alert('Fill all fields');return;}
  socket.emit('joinRoom',{nickname,role,room:roomId});
}

socket.on('joinError',()=>{ document.getElementById('err').innerText='⚠️ Room not found. Please check the Room ID.'; });

socket.on('joined',data=>{
  room=data.room;
  history.replaceState(null,'',\`?room=\${room}\`);
  document.getElementById('you').innerText="You: "+nickname;
  renderRoom(data.state);
});

socket.on('update',st=>renderRoom(st));

function renderRoom(state){
  if(!state)return;
  let desc = state.description || '';
  let descBox = '';
  if(role==='Estimator' || role==='Observer'){
    descBox=\`<textarea id="descBox" placeholder="Story description...">\${desc}</textarea>\`;
  }

  let info=\`<div id="roomInfo">Room ID: \${room} <button onclick="copyRoom()">Copy</button></div>\`;

  let table='<table><tr><th>Nickname</th><th>Role</th><th>Voted?</th></tr>';
  for(const p of Object.values(state.players)){
    table+=\`<tr><td>\${p.nickname}</td><td>\${p.role}</td><td style="text-align:center">\${p.voted?'✅':'⏳'}</td></tr>\`;
  }
  table+='</table>';

  let controls='';
  if(!state.started && !state.revealed) controls+='<button onclick="startRound()">Start Round</button>';
  if(state.started && !state.revealed) controls+='<button onclick="reveal()">Reveal</button>';
  if(state.revealed) controls+='<button onclick="newRound()">New Round</button>';

  let cards='';
  if(role==='Estimator' && state.started && !state.revealed){
    const options=['1','2','3','5','8','Unsure/Opt-out/Coffee'];
    cards='<div class="card-row">'+options.map(c=>\`<div class="card \${votedValue===c?'selected':''}" onclick="vote('\${c}')">\${c}</div>\`).join('')+'</div>';
  }

  let results='';
  if(state.revealed){
    let votesCount={};
    for(const p of Object.values(state.players)){
      if(p.vote){votesCount[p.vote]=(votesCount[p.vote]||0)+1;}
    }
    let labels=Object.keys(votesCount);
    let counts=Object.values(votesCount);
    results='<canvas id="chart"></canvas><ul style="text-align:left">';
    for(const [k,v] of Object.entries(state.players)){
      results+=\`<li>\${v.nickname}: \${v.vote||'-'}</li>\`;
    }
    results+='</ul>';
    setTimeout(()=>drawChart(labels,counts),100);
  }

  main.innerHTML=\`
    \${info}
    \${descBox}
    \${cards}
    \${table}
    \${controls}
    \${results}
  \`;

  const descElem=document.getElementById('descBox');
  if(descElem){
    descElem.addEventListener('input',()=>{ socket.emit('desc',{room,desc:descElem.value}); });
  }
}

function drawChart(labels,counts){
  const ctx=document.getElementById('chart');
  if(!ctx)return;
  new Chart(ctx,{type:'pie',data:{labels,datasets:[{data:counts}]}});
}

function copyRoom(){
  navigator.clipboard.writeText(room);
  alert('Room ID copied: '+room);
}

function startRound(){ socket.emit('start',{room}); }
function reveal(){ socket.emit('reveal',{room}); }
function newRound(){ votedValue=null; socket.emit('newRound',{room}); }
function vote(val){ votedValue=val; socket.emit('vote',{room,vote:val}); }
</script>
</body>
</html>`);
});

// State management
const rooms = {};

io.on("connection", (socket) => {
  socket.on("createRoom", ({ nickname, role }) => {
    const room = Math.random().toString(36).substr(2, 6).toUpperCase();
    rooms[room] = { description: "", started: false, revealed: false, players: {} };
    rooms[room].players[socket.id] = { nickname, role, voted: false, vote: null };
    socket.join(room);
    socket.emit("joined", { room, state: rooms[room] });
    io.to(room).emit("update", rooms[room]);
  });

  socket.on("joinRoom", ({ nickname, role, room }) => {
    if (!rooms[room]) {
      socket.emit("joinError");
      return;
    }
    rooms[room].players[socket.id] = { nickname, role, voted: false, vote: null };
    socket.join(room);
    socket.emit("joined", { room, state: rooms[room] });
    io.to(room).emit("update", rooms[room]);
  });

  socket.on("desc", ({ room, desc }) => {
    if (rooms[room]) {
      rooms[room].description = desc;
      socket.to(room).emit("update", rooms[room]);
    }
  });

  socket.on("start", ({ room }) => {
    const r = rooms[room];
    if (!r) return;
    r.started = true;
    r.revealed = false;
    for (const p of Object.values(r.players)) { p.voted = false; p.vote = null; }
    io.to(room).emit("update", r);
  });

  socket.on("vote", ({ room, vote }) => {
    const r = rooms[room];
    if (!r) return;
    const p = r.players[socket.id];
    if (!p) return;
    p.voted = true;
    p.vote = vote;
    io.to(room).emit("update", r);
  });

  socket.on("reveal", ({ room }) => {
    const r = rooms[room];
    if (!r) return;
    r.revealed = true;
    r.started = false;
    io.to(room).emit("update", r);
  });

  socket.on("newRound", ({ room }) => {
    const r = rooms[room];
    if (!r) return;
    r.started = false;
    r.revealed = false;
    r.description = "";
    for (const p of Object.values(r.players)) { p.voted = false; p.vote = null; }
    io.to(room).emit("update", r);
  });

  socket.on("disconnect", () => {
    for (const [rid, r] of Object.entries(rooms)) {
      delete r.players[socket.id];
      if (Object.keys(r.players).length === 0) delete rooms[rid];
      else io.to(rid).emit("update", r);
    }
  });
});

server.listen(PORT, () => console.log("✅ Planning Poker running on http://localhost:" + PORT));
