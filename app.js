import { auth, db } from "./firebase.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { doc, getDoc, collection, getDocs, addDoc, query, where, onSnapshot } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const RADIUS_KM = 50;
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// ---------- CLINICS FROM DATABASE ----------
let clinics = [];
const clinicsReady = getDocs(collection(db, "clinics")).then(snap => {
  clinics = snap.docs.map(d => ({ id: d.id, ...d.data() }));
});

// ---------- MAP ----------
const map = L.map("map").setView([15.3, 75.7], 6);
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19, attribution: "&copy; OpenStreetMap contributors"
}).addTo(map);

const markerLayer = L.layerGroup().addTo(map);
const markerById = {};
let routeLayer = null, originMarker = null, origin = null;
const statusEl = document.getElementById("status");
const listEl = document.getElementById("clinicList");

// ---------- DISTANCE (Haversine) ----------
function distanceKm(lat1, lon1, lat2, lon2) {
  const R = 6371, toRad = d => d * Math.PI / 180;
  const dLat = toRad(lat2 - lat1), dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

// ---------- OPEN / CLOSED ----------
function openStatus(c) {
  const now = new Date();
  if ((c.closedDays || []).includes(now.getDay())) return { open: false, text: "Closed today" };
  const mins = now.getHours() * 60 + now.getMinutes();
  const [oh, om] = c.open.split(":").map(Number);
  const [ch, cm] = c.close.split(":").map(Number);
  const isOpen = mins >= oh * 60 + om && mins < ch * 60 + cm;
  return isOpen ? { open: true, text: `Open now · closes ${c.close}` }
                : { open: false, text: `Closed · timings ${c.open} - ${c.close}` };
}

// ---------- SHOW CLINICS ----------
function showClinics(lat, lng) {
  origin = { lat, lng };
  if (originMarker) map.removeLayer(originMarker);
  if (routeLayer) { map.removeLayer(routeLayer); routeLayer = null; }
  originMarker = L.circleMarker([lat, lng], { radius: 9, color: "#1565c0" }).addTo(map).bindPopup("Your search point");

  const nearby = clinics
    .map(c => ({ ...c, dist: distanceKm(lat, lng, c.lat, c.lng) }))
    .filter(c => c.dist <= RADIUS_KM)
    .sort((a, b) => a.dist - b.dist);

  markerLayer.clearLayers();
  listEl.innerHTML = "";
  if (nearby.length === 0) {
    statusEl.textContent = `No Ayurvedic spots found within ${RADIUS_KM} km.`;
    map.setView([lat, lng], 11);
    return;
  }
  statusEl.textContent = `${nearby.length} Ayurvedic spot(s) found nearby`;

  const bounds = L.latLngBounds([[lat, lng]]);
  nearby.forEach(c => {
    const st = openStatus(c);
    markerById[c.id] = L.marker([c.lat, c.lng]).addTo(markerLayer)
      .bindPopup(`<b>${esc(c.name)}</b><br>${esc(c.phone)}<br>${esc(c.address)}`);
    bounds.extend([c.lat, c.lng]);

    const div = document.createElement("div");
    div.className = "clinic-card";
    div.innerHTML = `
      <img src="${esc(c.image)}" alt="${esc(c.name)}">
      <h3>${esc(c.name)}</h3>
      <p>📍 ${esc(c.address)} · ${c.dist.toFixed(1)} km away</p>
      <p>🌐 ${c.lat}, ${c.lng}</p>
      <p>📞 ${esc(c.phone)}</p>
      <p class="${st.open ? "open" : "closed"}">${st.open ? "🟢" : "🔴"} ${st.text}</p>
      <div class="row">
        <a class="btn" href="tel:${esc(c.phone).replace(/\s/g, "")}">Call</a>
        <button data-mode="car">🚗 Car</button>
        <button data-mode="bike">🏍️ Bike</button>
        <button data-mode="foot">🚶 Walk</button>
        <button data-book="1">Book</button>
      </div>
      <p class="routeInfo"></p>`;
    div.querySelector("h3").onclick = () => { map.setView([c.lat, c.lng], 15); markerById[c.id].openPopup(); };
    div.querySelectorAll("[data-mode]").forEach(b => {
      b.onclick = () => getRoute(c, b.dataset.mode, div.querySelector(".routeInfo"));
    });
    div.querySelector("[data-book]").onclick = () => openBooking(c);
    listEl.appendChild(div);
  });
  map.fitBounds(bounds, { padding: [40, 40], maxZoom: 15 });
}

// ---------- SEARCH ----------
async function searchPlace() {
  const q = document.getElementById("searchBox").value.trim();
  if (!q) return;
  statusEl.textContent = "Searching...";
  try {
    await clinicsReady;
    const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=in&q=${encodeURIComponent(q)}`);
    const data = await res.json();
    if (!data.length) { statusEl.textContent = "Place not found. Try another name."; return; }
    showClinics(parseFloat(data[0].lat), parseFloat(data[0].lon));
  } catch (e) { statusEl.textContent = "Search failed. Check your internet."; }
}
document.getElementById("searchBtn").onclick = searchPlace;
document.getElementById("searchBox").addEventListener("keydown", e => { if (e.key === "Enter") searchPlace(); });

document.getElementById("nearMeBtn").onclick = () => {
  statusEl.textContent = "Getting your location...";
  navigator.geolocation.getCurrentPosition(
    async pos => { await clinicsReady; showClinics(pos.coords.latitude, pos.coords.longitude); },
    () => { statusEl.textContent = "Location blocked. Allow location in the browser or search a place."; }
  );
};

// ---------- DIRECTIONS ----------
async function getRoute(c, mode, infoEl) {
  if (!origin) { infoEl.textContent = "Search a place first."; return; }
  infoEl.textContent = "Finding route...";
  const url = `https://routing.openstreetmap.de/routed-${mode}/route/v1/driving/${origin.lng},${origin.lat};${c.lng},${c.lat}?overview=full&geometries=geojson`;
  try {
    const data = await (await fetch(url)).json();
    const r = data.routes[0];
    const totalMin = Math.round(r.duration / 60);
    const h = Math.floor(totalMin / 60), m = totalMin % 60;
    infoEl.textContent = `${(r.distance / 1000).toFixed(1)} km · ${h > 0 ? h + " h " : ""}${m} min`;
    if (routeLayer) map.removeLayer(routeLayer);
    routeLayer = L.geoJSON(r.geometry, { style: { color: "#d84315", weight: 5 } }).addTo(map);
    map.fitBounds(routeLayer.getBounds(), { padding: [40, 40] });
  } catch (e) { infoEl.textContent = "Could not get route."; }
}

// ---------- LOGIN STATE ----------
let currentUser = null;
let stopWatching = null;
const authBar = document.getElementById("authBar");
const bookingsBox = document.getElementById("myBookings");

onAuthStateChanged(auth, async user => {
  currentUser = user;
  if (stopWatching) { stopWatching(); stopWatching = null; }
  if (!user) {
    authBar.innerHTML = `<a href="login.html">Login / Sign up</a>`;
    bookingsBox.textContent = "Login to see your bookings.";
    return;
  }
  const u = await getDoc(doc(db, "users", user.uid));
  const info = u.exists() ? u.data() : { name: "User", role: "client" };
  authBar.innerHTML = `Hi, ${esc(info.name)} · ` +
    (info.role === "doctor" ? `<a href="doctor.html">My dashboard</a> · ` : "") +
    `<a href="#" id="logoutLink">Logout</a>`;
  document.getElementById("logoutLink").onclick = e => { e.preventDefault(); signOut(auth); };
  watchMyBookings(user.uid);
});

// ---------- BOOKING ----------
let bookingClinic = null;
const dialog = document.getElementById("bookDialog");

function openBooking(c) {
  if (!currentUser) { location.href = "login.html"; return; }
  bookingClinic = c;
  document.getElementById("bookTitle").textContent = "Book: " + c.name;
  document.getElementById("bookDate").min = new Date().toISOString().split("T")[0];
  dialog.showModal();
}
document.getElementById("cancelBook").onclick = () => dialog.close();
document.getElementById("confirmBook").onclick = async () => {
  const name = document.getElementById("clientName").value.trim();
  const date = document.getElementById("bookDate").value;
  if (!name || !date) { alert("Enter your name and date"); return; }
  try {
    await addDoc(collection(db, "bookings"), {
      clientId: currentUser.uid, clinicId: bookingClinic.id, clinicName: bookingClinic.name,
      clientName: name, date, status: "pending"
    });
    dialog.close();
  } catch (e) { alert("Could not send request: " + e.message); }
};

function watchMyBookings(uid) {
  stopWatching = onSnapshot(query(collection(db, "bookings"), where("clientId", "==", uid)), snap => {
    if (snap.empty) { bookingsBox.textContent = "No bookings yet."; return; }
    bookingsBox.innerHTML = snap.docs.map(d => d.data()).sort((a, b) => a.date.localeCompare(b.date)).map(b => {
      let msg = "⏳ Waiting for doctor to accept";
      if (b.status === "accepted") msg = `✅ Booked for ${esc(b.date)}. Fees to be paid at the clinic.`;
      if (b.status === "rejected") msg = "❌ Doctor is not available. Try another date.";
      return `<div class="booking"><b>${esc(b.clinicName)}</b><br>${esc(b.clientName)}, ${esc(b.date)}<br>${msg}</div>`;
    }).join("");
  });
}