// ---------- DATA (replace with your real clinics later) ----------
// NOTE: there is no fees field here on purpose, so fees are never shown.
const clinics = [
  { id: 1, name: "Ayush Ayurvedic Clinic", phone: "98765 43210", address: "Hampankatta, Mangaluru", lat: 12.8698, lng: 74.8430, open: "09:00", close: "20:00", closedDays: [0], image: "https://placehold.co/400x200?text=Ayush+Clinic" },
  { id: 2, name: "Dhanvantari Ayurveda Centre", phone: "91234 56789", address: "Kadri, Mangaluru", lat: 12.8890, lng: 74.8550, open: "08:00", close: "18:00", closedDays: [0], image: "https://placehold.co/400x200?text=Dhanvantari" },
  { id: 3, name: "Udupi Vedic Wellness", phone: "99887 76655", address: "Car Street, Udupi", lat: 13.3409, lng: 74.7421, open: "10:00", close: "19:00", closedDays: [3], image: "https://placehold.co/400x200?text=Vedic+Wellness" },
  { id: 4, name: "Vedic Wellness Centre", phone: "90000 11111", address: "Station Road, Belgaum", lat: 15.8497, lng: 74.4977, open: "09:00", close: "21:00", closedDays: [], image: "https://placehold.co/400x200?text=Belgaum" },
  { id: 5, name: "Sanjeevani Ayurveda", phone: "98888 22222", address: "Market Yard, Kolhapur", lat: 16.7050, lng: 74.2433, open: "09:30", close: "19:30", closedDays: [0], image: "https://placehold.co/400x200?text=Sanjeevani" }
];
const RADIUS_KM = 50;

// ---------- MAP SETUP ----------
const map = L.map("map").setView([15.3, 75.7], 6);
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19,
  attribution: "&copy; OpenStreetMap contributors"
}).addTo(map);

const markerLayer = L.layerGroup().addTo(map);
const markerById = {};
let routeLayer = null;
let originMarker = null;
let origin = null;

const statusEl = document.getElementById("status");
const listEl = document.getElementById("clinicList");

// ---------- DISTANCE (Haversine formula) ----------
function distanceKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const toRad = d => d * Math.PI / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 +
            Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

// ---------- OPEN / CLOSED ----------
function openStatus(c) {
  const now = new Date();
  if (c.closedDays.includes(now.getDay())) return { open: false, text: "Closed today" };
  const mins = now.getHours() * 60 + now.getMinutes();
  const [oh, om] = c.open.split(":").map(Number);
  const [ch, cm] = c.close.split(":").map(Number);
  const isOpen = mins >= oh * 60 + om && mins < ch * 60 + cm;
  return isOpen
    ? { open: true, text: `Open now · closes ${c.close}` }
    : { open: false, text: `Closed · timings ${c.open} - ${c.close}` };
}

// ---------- SHOW CLINICS NEAR A POINT ----------
function showClinics(lat, lng) {
  origin = { lat, lng };
  if (originMarker) map.removeLayer(originMarker);
  if (routeLayer) { map.removeLayer(routeLayer); routeLayer = null; }
  originMarker = L.circleMarker([lat, lng], { radius: 9, color: "#1565c0" })
    .addTo(map).bindPopup("Your search point");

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
      .bindPopup(`<b>${c.name}</b><br>${c.phone}<br>${c.address}`);
    bounds.extend([c.lat, c.lng]);

    const div = document.createElement("div");
    div.className = "clinic-card";
    div.innerHTML = `
      <img src="${c.image}" alt="${c.name}">
      <h3>${c.name}</h3>
      <p>📍 ${c.address} · ${c.dist.toFixed(1)} km away</p>
      <p>🌐 ${c.lat}, ${c.lng}</p>
      <p>📞 ${c.phone}</p>
      <p class="${st.open ? "open" : "closed"}">${st.open ? "🟢" : "🔴"} ${st.text}</p>
      <div class="row">
        <a class="btn" href="tel:${c.phone.replace(/\s/g, "")}">Call</a>
        <button data-mode="car">🚗 Car</button>
        <button data-mode="bike">🏍️ Bike</button>
        <button data-mode="foot">🚶 Walk</button>
        <button data-book="1">Book</button>
      </div>
      <p class="routeInfo"></p>`;
    div.querySelector("h3").onclick = () => {
      map.setView([c.lat, c.lng], 15);
      markerById[c.id].openPopup();
    };
    div.querySelectorAll("[data-mode]").forEach(b => {
      b.onclick = () => getRoute(c, b.dataset.mode, div.querySelector(".routeInfo"));
    });
    div.querySelector("[data-book]").onclick = () => openBooking(c);
    listEl.appendChild(div);
  });
  map.fitBounds(bounds, { padding: [40, 40] });
}

// ---------- SEARCH A PLACE NAME (Nominatim) ----------
async function searchPlace() {
  const q = document.getElementById("searchBox").value.trim();
  if (!q) return;
  statusEl.textContent = "Searching...";
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=in&q=${encodeURIComponent(q)}`
    );
    const data = await res.json();
    if (!data.length) { statusEl.textContent = "Place not found. Try another name."; return; }
    showClinics(parseFloat(data[0].lat), parseFloat(data[0].lon));
  } catch (e) {
    statusEl.textContent = "Search failed. Check your internet.";
  }
}
document.getElementById("searchBtn").onclick = searchPlace;
document.getElementById("searchBox").addEventListener("keydown", e => {
  if (e.key === "Enter") searchPlace();
});

// ---------- USE MY LOCATION ----------
document.getElementById("nearMeBtn").onclick = () => {
  statusEl.textContent = "Getting your location...";
  navigator.geolocation.getCurrentPosition(
    pos => showClinics(pos.coords.latitude, pos.coords.longitude),
    () => { statusEl.textContent = "Location blocked. Allow location in the browser or search a place."; }
  );
};

// ---------- DIRECTIONS (car / bike / foot) ----------
async function getRoute(c, mode, infoEl) {
  if (!origin) { infoEl.textContent = "Search a place first."; return; }
  infoEl.textContent = "Finding route...";
  const url = `https://routing.openstreetmap.de/routed-${mode}/route/v1/driving/${origin.lng},${origin.lat};${c.lng},${c.lat}?overview=full&geometries=geojson`;
  try {
    const res = await fetch(url);
    const data = await res.json();
    const r = data.routes[0];
    const km = (r.distance / 1000).toFixed(1);
    const totalMin = Math.round(r.duration / 60);
    const h = Math.floor(totalMin / 60), m = totalMin % 60;
    infoEl.textContent = `${km} km · ${h > 0 ? h + " h " : ""}${m} min`;
    if (routeLayer) map.removeLayer(routeLayer);
    routeLayer = L.geoJSON(r.geometry, { style: { color: "#d84315", weight: 5 } }).addTo(map);
    map.fitBounds(routeLayer.getBounds(), { padding: [40, 40] });
  } catch (e) {
    infoEl.textContent = "Could not get route.";
  }
}

// ---------- BOOKING (saved in browser for now) ----------
let bookingClinic = null;
const dialog = document.getElementById("bookDialog");

function openBooking(c) {
  bookingClinic = c;
  document.getElementById("bookTitle").textContent = "Book: " + c.name;
  document.getElementById("bookDate").min = new Date().toISOString().split("T")[0];
  dialog.showModal();
}
document.getElementById("cancelBook").onclick = () => dialog.close();
document.getElementById("confirmBook").onclick = () => {
  const name = document.getElementById("clientName").value.trim();
  const date = document.getElementById("bookDate").value;
  if (!name || !date) { alert("Enter your name and date"); return; }
  const bookings = JSON.parse(localStorage.getItem("bookings") || "[]");
  bookings.push({ id: Date.now(), clinicName: bookingClinic.name, clientName: name, date, status: "pending" });
  localStorage.setItem("bookings", JSON.stringify(bookings));
  dialog.close();
  renderBookings();
};

function renderBookings() {
  const box = document.getElementById("myBookings");
  const bookings = JSON.parse(localStorage.getItem("bookings") || "[]");
  if (!bookings.length) { box.textContent = "No bookings yet."; return; }
  box.innerHTML = bookings.map(b => {
    let msg = "⏳ Waiting for doctor to accept";
    if (b.status === "accepted") msg = `✅ Booked for ${b.date}. Fees to be paid at the clinic.`;
    if (b.status === "rejected") msg = "❌ Doctor is not available. Try another date.";
    return `<div class="booking"><b>${b.clinicName}</b><br>${b.clientName}, ${b.date}<br>${msg}</div>`;
  }).join("");
}
renderBookings();
window.addEventListener("storage", renderBookings);
setInterval(renderBookings, 3000);