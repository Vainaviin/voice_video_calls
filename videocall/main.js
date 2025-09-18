const localVideo = document.getElementById("localVideo");
const remoteVideo = document.getElementById("remoteVideo");
const ws = new WebSocket("ws://localhost:8765");

let peerConnection;
let localStream;
let pendingCandidates = [];

// --- Get user media ---
async function init() {
  try {
    localStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
    localVideo.srcObject = localStream;
    console.log("Got local stream", localStream);
  } catch (err) {
    console.error("Error accessing media devices", err);
  }
}
init();

// --- WebSocket signaling ---
ws.onopen = async () => {
  console.log("Connected to signaling server");
  await init(); // ensure localStream ready
  ws.send(JSON.stringify({ type: "ready" }));
};

ws.onmessage = async (msg) => {
  const data = JSON.parse(msg.data);
  console.log("Got message:", data);

  switch (data.type) {
    case "ready":
      if (!peerConnection) {
        await createPeerConnection();
        await makeOffer();
      }
      break;

    case "offer":
      if (!peerConnection) await createPeerConnection();
      await peerConnection.setRemoteDescription(new RTCSessionDescription(data.offer));
      const answer = await peerConnection.createAnswer();
      await peerConnection.setLocalDescription(answer);
      ws.send(JSON.stringify({ type: "answer", answer }));
      console.log("Sent answer");

      pendingCandidates.forEach(c => peerConnection.addIceCandidate(c));
      pendingCandidates = [];
      break;

    case "answer":
      await peerConnection.setRemoteDescription(new RTCSessionDescription(data.answer));
      pendingCandidates.forEach(c => peerConnection.addIceCandidate(c));
      pendingCandidates = [];
      break;

    case "candidate":
      const candidate = new RTCIceCandidate(data.candidate);
      if (peerConnection && peerConnection.remoteDescription && peerConnection.remoteDescription.type) {
        await peerConnection.addIceCandidate(candidate);
      } else {
        pendingCandidates.push(candidate);
      }
      break;
  }
};

// --- Create PeerConnection ---
async function createPeerConnection() {
  console.log("Creating RTCPeerConnection");
  peerConnection = new RTCPeerConnection({
    iceServers: [{ urls: "stun:stun.l.google.com:19302" }]
  });

  // Add local tracks
  localStream.getTracks().forEach(track => peerConnection.addTrack(track, localStream));

  // Remote stream
  peerConnection.ontrack = (event) => {
    if (remoteVideo.srcObject !== event.streams[0]) {
      remoteVideo.srcObject = event.streams[0];
      console.log("Got remote stream");
      remoteVideo.play().catch(err => console.log("Autoplay blocked", err));
    }
  };

  // ICE candidates
  peerConnection.onicecandidate = (event) => {
    if (event.candidate) ws.send(JSON.stringify({ type: "candidate", candidate: event.candidate }));
  };
}

// --- Make Offer ---
async function makeOffer() {
  const offer = await peerConnection.createOffer();
  await peerConnection.setLocalDescription(offer);
  ws.send(JSON.stringify({ type: "offer", offer }));
  console.log("Sent offer");
}

// --- Buttons logic ---

// Mic toggle
document.getElementById("toggleAudio").addEventListener("click", (e) => {
  const track = localStream.getAudioTracks()[0];
  if (track) {
    track.enabled = !track.enabled;
    e.target.classList.toggle("on", track.enabled);
    e.target.classList.toggle("off", !track.enabled);
  }
});

// Camera toggle
document.getElementById("toggleVideo").addEventListener("click", (e) => {
  const track = localStream.getVideoTracks()[0];
  if (track) {
    track.enabled = !track.enabled;
    e.target.classList.toggle("on", track.enabled);
    e.target.classList.toggle("off", !track.enabled);
  }
});

// End Call
document.getElementById("endCall").addEventListener("click", (e) => {
  if (peerConnection) peerConnection.close();
  peerConnection = null;
  if (remoteVideo.srcObject) {
    remoteVideo.srcObject.getTracks().forEach(track => track.stop());
    remoteVideo.srcObject = null;
  }
  e.target.classList.add("off");
});
