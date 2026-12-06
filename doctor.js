import { auth, db } from "./firebase.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { doc, getDoc, setDoc, updateDoc, collection, query, where, onSnapshot } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const $ = id => document.getElementById(id);
let uid = null;

onAuthStateChanged(auth, async user => {
  if (!user) { location.href = "login.html"; return; }
  const u = await getDoc(doc(db, "users", user.uid));
  if (!u.exists() || u.data().role !== "doctor") { location.href = "index.html"; return; }
  uid = user.uid;
  $("content").hidden = false;
  loadClinic();
  watchRequests();
});

$("logoutBtn").onclick = async () => { await signOut(auth); location.href = "index.html"; };

async function loadClinic() {
  const c = await getDoc(doc(db, "clinics", uid));
  if (c.exists()) {
    const d = c.data();
    $("cName").value = d.name; $("cPhone").value = d.phone; $("cAddress").value = d.address;
    $("cLat").value = d.lat; $("cLng").value = d.lng; $("cOpen").value = d.open; $("cClose").value = d.close;
    $("cClosed").value = (d.closedDays || []).join(","); $("cImage").value = d.image || "";
  }
  const p = await getDoc(doc(db, "clinicPrivate", uid));
  if (p.exists()) $("cFees").value = p.data().fees || "";
}

$("saveClinic").onclick = async () => {
  try {
    const lat = parseFloat($("cLat").value), lng = parseFloat($("cLng").value);
    if (!$("cName").value.trim() || isNaN(lat) || isNaN(lng)) { $("clinicMsg").textContent = "Enter name, latitude and longitude."; return; }
    const closedDays = $("cClosed").value.split(",").map(s => s.trim()).filter(s => s !== "").map(Number);
    await setDoc(doc(db, "clinics", uid), {
      ownerId: uid, name: $("cName").value.trim(), phone: $("cPhone").value.trim(),
      address: $("cAddress").value.trim(), lat, lng, open: $("cOpen").value, close: $("cClose").value,
      closedDays, image: $("cImage").value.trim() || "https://placehold.co/400x200?text=Clinic"
    });
    await setDoc(doc(db, "clinicPrivate", uid), { fees: $("cFees").value.trim() });
    $("clinicMsg").textContent = "✅ Clinic saved";
  } catch (e) { $("clinicMsg").textContent = e.message; }
};

function watchRequests() {
  onSnapshot(query(collection(db, "bookings"), where("clinicId", "==", uid)), snap => {
    const box = $("requests");
    box.innerHTML = "";
    if (snap.empty) { box.textContent = "No requests yet."; return; }
    snap.docs.forEach(d => {
      const b = d.data();
      const div = document.createElement("div");
      div.className = "booking";
      const text = document.createElement("div");
      text.textContent = `${b.clientName} · ${b.date} · Status: ${b.status}`;
      div.appendChild(text);
      if (b.status === "pending") {
        const row = document.createElement("div");
        row.className = "row";
        const yes = document.createElement("button");
        yes.textContent = "Accept";
        yes.onclick = () => updateDoc(doc(db, "bookings", d.id), { status: "accepted" });
        const no = document.createElement("button");
        no.textContent = "Reject";
        no.style.background = "#c62828";
        no.onclick = () => updateDoc(doc(db, "bookings", d.id), { status: "rejected" });
        row.append(yes, no);
        div.appendChild(row);
      }
      box.appendChild(div);
    });
  });
}